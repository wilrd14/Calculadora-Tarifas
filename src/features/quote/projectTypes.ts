import { getDb } from "../../lib/db";
import { PROJECT_TYPES } from "./schema";

/** Ideas de tipos de proyecto para varios oficios; el usuario puede escribir el suyo. */
export const PROJECT_TYPE_IDEAS: readonly string[] = [
  ...PROJECT_TYPES.filter((type) => type !== "Otro"),
  "Diseño de logo",
  "Identidad de marca",
  "Diseño gráfico",
  "Fotografía",
  "Video",
  "Redacción",
  "Traducción",
  "Marketing digital",
  "Redes sociales",
  "Consultoría",
  "Contabilidad",
  "Clases / tutorías",
];

/** Tipos que el usuario ya usó en cotizaciones y plantillas, del más reciente al más antiguo. */
export async function listUsedProjectTypes(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select<{ type: string }[]>(
    `SELECT type FROM (
       SELECT project_type AS type, created_at AS at FROM quotes
       UNION ALL
       SELECT json_extract(data_json, '$.projectType'), '' FROM quote_templates
     ) WHERE TRIM(COALESCE(type, '')) <> '' GROUP BY type ORDER BY MAX(at) DESC, type`,
  );
  return rows.map(({ type }) => type);
}
