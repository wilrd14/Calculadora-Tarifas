use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{sqlite::SqliteConnectOptions, Connection, Row, SqliteConnection};
use std::{
    collections::BTreeMap,
    fs::{self, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

// payments al final: referencia quotes (restore ya difiere las FK).
const TABLES: [&str; 7] = [
    "settings",
    "clients",
    "quotes",
    "quote_drafts",
    "quote_templates",
    "payments",
    "complexity_surcharges",
];
const LIMIT: usize = 64 * 1024 * 1024;

#[derive(Serialize, Deserialize)]
struct Backup {
    format: String,
    version: u32,
    theme: String,
    tables: BTreeMap<String, Vec<Value>>,
    pdfs: BTreeMap<String, String>,
}

#[derive(Serialize)]
pub struct BackupSummary {
    quotes: usize,
    clients: usize,
    drafts: usize,
    templates: usize,
    pdfs: usize,
}

async fn connect(app: &AppHandle) -> Result<SqliteConnection, String> {
    let path = app
        .path()
        .app_config_dir()
        .map_err(message)?
        .join("cotizaciones.db");
    SqliteConnection::connect_with(
        &SqliteConnectOptions::new()
            .filename(path)
            .busy_timeout(Duration::from_secs(5)),
    )
    .await
    .map_err(message)
}

fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

fn stamp() -> Result<u128, String> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(message)?
        .as_nanos())
}

fn output_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .document_dir()
        .map_err(message)?
        .join("Cotizaciones"))
}

async fn columns(
    conn: &mut SqliteConnection,
    table: &str,
) -> Result<Vec<(String, String, bool, Option<String>)>, String> {
    let columns = sqlx::query(&format!("PRAGMA table_info({table})"))
        .fetch_all(conn)
        .await
        .map_err(message)?
        .into_iter()
        .map(|column| {
            (
                column.get("name"),
                column.get("type"),
                column.get::<i64, _>("notnull") == 0 && column.get::<i64, _>("pk") == 0,
                column.get::<Option<String>, _>("dflt_value"),
            )
        })
        .collect::<Vec<_>>();
    if columns.is_empty() {
        return Err("La base local requiere una actualización.".into());
    }
    Ok(columns)
}

async fn snapshot(
    conn: &mut SqliteConnection,
    theme: String,
    dir: &Path,
) -> Result<Backup, String> {
    let mut tx = conn.begin().await.map_err(message)?;
    let mut tables = BTreeMap::new();
    for table in TABLES {
        let fields = columns(&mut tx, table)
            .await?
            .into_iter()
            .map(|(name, ..)| format!("'{name}', \"{name}\""))
            .collect::<Vec<_>>()
            .join(", ");
        let rows =
            sqlx::query_scalar::<_, String>(&format!("SELECT json_object({fields}) FROM {table}"))
                .fetch_all(&mut *tx)
                .await
                .map_err(message)?;
        let values = rows
            .iter()
            .map(|row| serde_json::from_str::<Value>(row))
            .collect::<Result<Vec<_>, _>>()
            .map_err(message)?;
        tables.insert(table.into(), values);
    }
    tx.commit().await.map_err(message)?;

    let mut pdfs = BTreeMap::new();
    let mut encoded_size = 0;
    if let Ok(root) = dir.canonicalize() {
        for record in &tables["quotes"] {
            let id = record["id"]
                .as_str()
                .ok_or("Identificador de cotización inválido.")?;
            let Some(path) = record["pdf_path"].as_str() else {
                continue;
            };
            let Ok(path) = Path::new(path).canonicalize() else {
                continue;
            };
            if path.parent() != Some(root.as_path())
                || !path
                    .extension()
                    .and_then(|ext| ext.to_str())
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("pdf"))
            {
                continue;
            }

            let mut bytes = Vec::new();
            fs::File::open(&path)
                .map_err(message)?
                .take(LIMIT as u64 + 1)
                .read_to_end(&mut bytes)
                .map_err(message)?;
            if !bytes.starts_with(b"%PDF-") {
                continue;
            }
            encoded_size += bytes.len().div_ceil(3) * 4;
            if encoded_size > LIMIT {
                return Err("Los PDF exceden el límite de 64 MB del respaldo.".into());
            }
            pdfs.insert(id.into(), STANDARD.encode(bytes));
        }
    }
    Ok(Backup {
        format: "calculadora-tarifas".into(),
        version: 1,
        theme,
        tables,
        pdfs,
    })
}

fn save_backup(backup: &Backup, dir: &Path, prefix: &str) -> Result<String, String> {
    let data = serde_json::to_vec(backup).map_err(message)?;
    if data.len() > LIMIT {
        return Err("El respaldo excede el límite de 64 MB.".into());
    }
    fs::create_dir_all(dir).map_err(message)?;
    let path = dir.join(format!("{prefix}-{}.tarifas.json", stamp()?));
    write_new(&path, &data)?;
    Ok(path.to_string_lossy().into_owned())
}

fn write_new(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(message)?;
    if let Err(err) = file.write_all(bytes).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(message(err));
    }
    Ok(())
}

async fn validate(
    conn: &mut SqliteConnection,
    content: &str,
) -> Result<(Backup, BackupSummary), String> {
    if content.len() > LIMIT {
        return Err("El respaldo excede el límite de 64 MB.".into());
    }
    let mut backup: Backup = serde_json::from_str(content)
        .map_err(|_| "El archivo no es un respaldo de Cotizo.".to_string())?;
    // Respaldos anteriores a la tabla payments no la traen: se restaura vacía.
    backup.tables.entry("payments".into()).or_default();
    // Respaldos anteriores a la migración 18 vienen de un usuario existente: se
    // restauran con los 5 recargos que entonces venían fijos, igual que la migración.
    backup.tables.entry("complexity_surcharges".into()).or_insert_with(|| {
        [
            ("cloud_infra", "Infraestructura cloud / Kubernetes", 15),
            ("compliance", "Seguridad y cumplimiento (SOC2, GDPR)", 20),
            ("cicd", "CI/CD y pruebas automatizadas", 10),
            ("rush", "Entrega urgente (rush)", 25),
            ("ai_ml", "IA / Machine learning", 15),
        ]
        .into_iter()
        .enumerate()
        .map(|(position, (id, label, percent))| {
            serde_json::json!({ "id": id, "label": label, "percent": percent as f64, "position": position })
        })
        .collect()
    });
    if backup.format != "calculadora-tarifas"
        || backup.version != 1
        || backup.tables.len() != TABLES.len()
        || !matches!(backup.theme.as_str(), "light" | "dark")
    {
        return Err("El formato o la versión del respaldo no es compatible.".into());
    }
    for table in TABLES {
        let fields = columns(conn, table).await?;
        let rows = backup
            .tables
            .get_mut(table)
            .ok_or("Faltan datos en el respaldo.")?;
        // Respaldos anteriores a quotes.language: se restauran en español.
        if table == "quotes" && fields.iter().any(|(name, _, _, _)| name == "language") {
            for row in rows.iter_mut() {
                if let Some(object) = row.as_object_mut() {
                    object.entry("language").or_insert_with(|| "es".into());
                }
            }
        }
        for row in rows {
            let object = row
                .as_object_mut()
                .ok_or("El respaldo contiene registros inválidos.")?;
            // Respaldos anteriores a una migración carecen de columnas nuevas:
            // se rellenan con su valor por defecto (1 en las banderas de bienvenida,
            // porque quien tiene un respaldo viejo ya es usuario existente).
            for (col, _, _, default) in &fields {
                if object.contains_key(col) {
                    continue;
                }
                let filled = match (table, col.as_str(), default) {
                    ("settings", "onboarding_done" | "builtin_archetypes", _) => Value::from(1),
                    (_, _, Some(d)) if d.eq_ignore_ascii_case("null") => Value::Null,
                    (_, _, Some(d)) => match (d.parse::<i64>(), d.parse::<f64>()) {
                        (Ok(n), _) => Value::from(n),
                        (_, Ok(x)) => Value::from(x),
                        _ => Value::String(d.trim_matches('\'').to_string()),
                    },
                    _ => return Err("El esquema del respaldo no coincide.".into()),
                };
                object.insert(col.clone(), filled);
            }
            if object.len() != fields.len() {
                return Err("El esquema del respaldo no coincide.".into());
            }
            for (col, kind, nullable, _) in &fields {
                let value = object.get(col).ok_or("Faltan campos en el respaldo.")?;
                let valid = if value.is_null() {
                    *nullable
                } else {
                    match kind.as_str() {
                        "TEXT" => value.is_string(),
                        "REAL" => value.is_number(),
                        "INTEGER" => value.is_i64(),
                        _ => false,
                    }
                };
                if !valid {
                    return Err("El respaldo contiene campos inválidos.".into());
                }
                if col.ends_with("_json")
                    && !value.is_null()
                    && serde_json::from_str::<Value>(value.as_str().unwrap_or_default()).is_err()
                {
                    return Err("El respaldo contiene datos internos inválidos.".into());
                }
            }
        }
    }
    let settings = &backup.tables["settings"];
    if settings.len() != 1 || settings[0]["id"] != "default" {
        return Err("El respaldo no tiene una configuración válida.".into());
    }
    let quotes = &backup.tables["quotes"];
    let ids: std::collections::HashSet<_> =
        quotes.iter().filter_map(|row| row["id"].as_str()).collect();
    for (id, pdf) in &backup.pdfs {
        if !ids.contains(id.as_str()) || !decode_pdf(pdf)?.starts_with(b"%PDF-") {
            return Err("El respaldo contiene un PDF inválido.".into());
        }
    }
    let summary = BackupSummary {
        quotes: quotes.len(),
        clients: backup.tables["clients"].len(),
        drafts: backup.tables["quote_drafts"].len(),
        templates: backup.tables["quote_templates"].len(),
        pdfs: backup.pdfs.len(),
    };
    Ok((backup, summary))
}

fn decode_pdf(encoded: &str) -> Result<Vec<u8>, String> {
    STANDARD
        .decode(encoded)
        .map_err(|_| "El respaldo contiene un PDF inválido.".into())
}

#[tauri::command]
pub async fn export_backup(app: AppHandle, theme: String) -> Result<String, String> {
    let mut conn = connect(&app).await?;
    let dir = output_dir(&app)?;
    let backup = snapshot(&mut conn, theme, &dir).await?;
    save_backup(&backup, &dir, "Respaldo")
}

#[tauri::command]
pub async fn inspect_backup(app: AppHandle, content: String) -> Result<BackupSummary, String> {
    let mut conn = connect(&app).await?;
    Ok(validate(&mut conn, &content).await?.1)
}

#[derive(Serialize)]
pub struct RestoreResult {
    precaution_path: String,
    theme: String,
}

#[tauri::command]
pub async fn restore_backup(
    app: AppHandle,
    content: String,
    current_theme: String,
) -> Result<RestoreResult, String> {
    let mut conn = connect(&app).await?;
    let (mut backup, _) = validate(&mut conn, &content).await?;
    let dir = output_dir(&app)?;
    let current = snapshot(&mut conn, current_theme, &dir).await?;
    let precaution_path = save_backup(&current, &dir, "Antes-de-restaurar")?;
    if let Err(error) = restore_data(&mut conn, &mut backup, &dir).await {
        return Err(format!(
            "No se pudo restaurar. Respaldo previo: {precaution_path}. {error}"
        ));
    }
    Ok(RestoreResult {
        precaution_path,
        theme: backup.theme,
    })
}

async fn restore_data(
    conn: &mut SqliteConnection,
    backup: &mut Backup,
    dir: &Path,
) -> Result<(), String> {
    let mut created = Vec::new();
    let result = async {
        let suffix = stamp()?;
        for (index, row) in backup
            .tables
            .get_mut("quotes")
            .ok_or("Faltan cotizaciones.")?
            .iter_mut()
            .enumerate()
        {
            let id = row["id"]
                .as_str()
                .ok_or("Identificador de cotización inválido.")?;
            row["pdf_path"] = if let Some(encoded) = backup.pdfs.get(id) {
                let path = dir.join(format!("Restaurado-{suffix}-{index}.pdf"));
                write_new(&path, &decode_pdf(encoded)?)?;
                let path_string = path.to_string_lossy().into_owned();
                created.push(path);
                Value::String(path_string)
            } else {
                Value::String(String::new())
            };
        }
        let mut tx = conn.begin().await.map_err(message)?;
        sqlx::query("PRAGMA defer_foreign_keys = ON")
            .execute(&mut *tx)
            .await
            .map_err(message)?;
        for table in TABLES {
            sqlx::query(&format!("DELETE FROM {table}"))
                .execute(&mut *tx)
                .await
                .map_err(message)?;
        }
        for table in TABLES {
            let cols = columns(&mut tx, table).await?;
            let names = cols
                .iter()
                .map(|(name, ..)| format!("\"{name}\""))
                .collect::<Vec<_>>()
                .join(", ");
            let extract = cols
                .iter()
                .map(|(name, ..)| format!("json_extract(value, '$.{name}')"))
                .collect::<Vec<_>>()
                .join(", ");
            sqlx::query(&format!(
                "INSERT INTO {table} ({names}) SELECT {extract} FROM json_each(?)"
            ))
            .bind(serde_json::to_string(&backup.tables[table]).map_err(message)?)
            .execute(&mut *tx)
            .await
            .map_err(message)?;
        }
        tx.commit().await.map_err(message)
    }
    .await;
    if let Err(error) = result {
        for path in created {
            let _ = fs::remove_file(path);
        }
        return Err(error);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn database() -> SqliteConnection {
        let mut db = SqliteConnection::connect(":memory:").await.unwrap();
        sqlx::raw_sql(
            "CREATE TABLE settings (id TEXT PRIMARY KEY, theme_note TEXT NOT NULL, onboarding_done INTEGER NOT NULL DEFAULT 0, builtin_archetypes INTEGER NOT NULL DEFAULT 0);
             INSERT INTO settings (id, theme_note) VALUES ('default', 'actual');
             CREATE TABLE quotes (id TEXT PRIMARY KEY, pdf_path TEXT NOT NULL, revision_of TEXT REFERENCES quotes(id));
             CREATE TABLE clients (id TEXT PRIMARY KEY);
             CREATE TABLE quote_drafts (id TEXT PRIMARY KEY);
             CREATE TABLE quote_templates (id TEXT PRIMARY KEY);
             CREATE TABLE payments (id TEXT PRIMARY KEY, quote_id TEXT NOT NULL REFERENCES quotes(id), amount REAL NOT NULL);
             CREATE TABLE complexity_surcharges (id TEXT PRIMARY KEY, label TEXT NOT NULL, percent REAL NOT NULL, position INTEGER NOT NULL);"
        ).execute(&mut db).await.unwrap();
        db
    }

    async fn row_extra_key_is_rejected(db: &mut SqliteConnection, portable: &str) {
        let mut extra: Value = serde_json::from_str(portable).unwrap();
        extra["tables"]["settings"][0]["desconocida"] = Value::from(1);
        assert!(validate(db, &extra.to_string()).await.is_err());
    }

    #[test]
    fn backup_roundtrip_and_rollback() {
        tauri::async_runtime::block_on(async {
            let root =
                std::env::temp_dir().join(format!("tarifas-backup-test-{}", stamp().unwrap()));
            let source_dir = root.join("source");
            let dest_dir = root.join("dest");
            fs::create_dir_all(&source_dir).unwrap();
            fs::create_dir_all(&dest_dir).unwrap();
            let source_pdf = source_dir.join("original.pdf");
            write_new(&source_pdf, b"%PDF-1.4 test fixture").unwrap();

            let mut source = database().await;
            sqlx::query("INSERT INTO quotes VALUES ('initial', ?, NULL), ('revision', 'missing.pdf', 'initial')")
                .bind(source_pdf.to_string_lossy().as_ref()).execute(&mut source).await.unwrap();
            sqlx::raw_sql("INSERT INTO clients VALUES ('c'); INSERT INTO quote_drafts VALUES ('b'); INSERT INTO quote_templates VALUES ('p'); INSERT INTO complexity_surcharges VALUES ('s', 'Urgente', 25, 0);")
                .execute(&mut source).await.unwrap();
            let source_backup = snapshot(&mut source, "dark".into(), &source_dir)
                .await
                .unwrap();
            let portable = serde_json::to_string(&source_backup).unwrap();

            let mut destination = database().await;
            sqlx::query("INSERT INTO clients VALUES ('previous')")
                .execute(&mut destination)
                .await
                .unwrap();
            assert!(validate(&mut destination, "{}").await.is_err());
            let (mut imported, summary) = validate(&mut destination, &portable).await.unwrap();
            assert_eq!(
                (
                    summary.quotes,
                    summary.pdfs,
                    summary.clients,
                    summary.drafts,
                    summary.templates
                ),
                (2, 1, 1, 1, 1)
            );
            restore_data(&mut destination, &mut imported, &dest_dir)
                .await
                .unwrap();
            let path: String =
                sqlx::query_scalar("SELECT pdf_path FROM quotes WHERE id = 'initial'")
                    .fetch_one(&mut destination)
                    .await
                    .unwrap();
            assert_eq!(fs::read(&path).unwrap(), b"%PDF-1.4 test fixture");
            assert_eq!(Path::new(&path).parent(), Some(dest_dir.as_path()));
            let missing: String =
                sqlx::query_scalar("SELECT pdf_path FROM quotes WHERE id = 'revision'")
                    .fetch_one(&mut destination)
                    .await
                    .unwrap();
            assert!(missing.is_empty());

            let (mut invalid, _) = validate(&mut destination, &portable).await.unwrap();
            let clients = invalid.tables.get_mut("clients").unwrap();
            clients.push(clients[0].clone());
            assert!(restore_data(&mut destination, &mut invalid, &dest_dir)
                .await
                .is_err());
            let ids: Vec<String> = sqlx::query_scalar("SELECT id FROM quotes ORDER BY id")
                .fetch_all(&mut destination)
                .await
                .unwrap();
            assert_eq!(ids, ["initial", "revision"]);
            assert_eq!(fs::read_dir(&dest_dir).unwrap().count(), 1);

            // Respaldo anterior a la migración 13: sin las dos banderas de bienvenida.
            let mut old: Value = serde_json::from_str(&portable).unwrap();
            let row = old["tables"]["settings"][0].as_object_mut().unwrap();
            row.remove("onboarding_done").unwrap();
            row.remove("builtin_archetypes").unwrap();
            let (mut legacy, _) = validate(&mut destination, &old.to_string()).await.unwrap();
            restore_data(&mut destination, &mut legacy, &dest_dir)
                .await
                .unwrap();
            let flags: (i64, i64) =
                sqlx::query_as("SELECT onboarding_done, builtin_archetypes FROM settings")
                    .fetch_one(&mut destination)
                    .await
                    .unwrap();
            assert_eq!(flags, (1, 1));
            row_extra_key_is_rejected(&mut destination, &portable).await;

            fs::remove_file(path).unwrap();
            fs::remove_file(source_pdf).unwrap();
            fs::remove_dir_all(dest_dir).unwrap();
            fs::remove_dir(source_dir).unwrap();
            fs::remove_dir(root).unwrap();
        });
    }

    #[test]
    fn legacy_backup_without_payments_or_language_restores() {
        tauri::async_runtime::block_on(async {
            let mut db = SqliteConnection::connect(":memory:").await.unwrap();
            sqlx::raw_sql(
                "CREATE TABLE settings (id TEXT PRIMARY KEY, theme_note TEXT NOT NULL);
                 CREATE TABLE quotes (id TEXT PRIMARY KEY, pdf_path TEXT NOT NULL, revision_of TEXT REFERENCES quotes(id), language TEXT NOT NULL DEFAULT 'es');
                 CREATE TABLE clients (id TEXT PRIMARY KEY);
                 CREATE TABLE quote_drafts (id TEXT PRIMARY KEY);
                 CREATE TABLE quote_templates (id TEXT PRIMARY KEY);
                 CREATE TABLE payments (id TEXT PRIMARY KEY, quote_id TEXT NOT NULL REFERENCES quotes(id), amount REAL NOT NULL);
                 CREATE TABLE complexity_surcharges (id TEXT PRIMARY KEY, label TEXT NOT NULL, percent REAL NOT NULL, position INTEGER NOT NULL);
                 INSERT INTO complexity_surcharges VALUES ('rush', 'Urgente', 25, 0);
                 INSERT INTO quotes VALUES ('q0', '', NULL, 'en');
                 INSERT INTO payments VALUES ('p0', 'q0', 10.0);",
            )
            .execute(&mut db)
            .await
            .unwrap();
            // Respaldo anterior a payments y a quotes.language.
            let legacy = serde_json::json!({
                "format": "calculadora-tarifas", "version": 1, "theme": "light", "pdfs": {},
                "tables": {
                    "settings": [{"id": "default", "theme_note": "x"}],
                    "quotes": [{"id": "q1", "pdf_path": "", "revision_of": null}],
                    "clients": [], "quote_drafts": [], "quote_templates": []
                }
            })
            .to_string();
            let (mut backup, summary) = validate(&mut db, &legacy).await.unwrap();
            assert_eq!(summary.quotes, 1);
            let dir = std::env::temp_dir();
            restore_data(&mut db, &mut backup, &dir).await.unwrap();
            let language: String = sqlx::query_scalar("SELECT language FROM quotes WHERE id = 'q1'")
                .fetch_one(&mut db)
                .await
                .unwrap();
            assert_eq!(language, "es");
            let payments: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM payments")
                .fetch_one(&mut db)
                .await
                .unwrap();
            assert_eq!(payments, 0);
            let surcharges: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM complexity_surcharges")
                .fetch_one(&mut db)
                .await
                .unwrap();
            assert_eq!(surcharges, 5);
        });
    }
}
