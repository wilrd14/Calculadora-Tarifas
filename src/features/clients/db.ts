import { getDb } from "../../lib/db";

export interface Client {
  id: string;
  name: string;
  contact: string;
  createdAt: string;
}

interface RawClientRow {
  id: string;
  name: string;
  contact: string;
  created_at: string;
}

function mapRow(row: RawClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    contact: row.contact,
    createdAt: row.created_at,
  };
}

/** Lista los clientes guardados, ordenados por nombre. */
export async function listClients(): Promise<Client[]> {
  const db = await getDb();
  const rows = await db.select<RawClientRow[]>(
    "SELECT * FROM clients ORDER BY name COLLATE NOCASE ASC",
  );
  return rows.map(mapRow);
}

/**
 * Crea el cliente si el nombre no existe, o actualiza su contacto si ya
 * existe. Se llama automáticamente al generar una cotización, para que la
 * próxima vez que ese cliente pida un proyecto ya esté guardado — y si el
 * contacto cambió, queda al día sin duplicar la fila.
 */
export async function upsertClientByName(
  name: string,
  contact: string,
): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) return;

  const db = await getDb();
  const existing = await db.select<{ id: string }[]>(
    "SELECT id FROM clients WHERE name = $1",
    [trimmedName],
  );

  if (existing[0]) {
    await db.execute("UPDATE clients SET contact = $1 WHERE id = $2", [
      contact,
      existing[0].id,
    ]);
    return;
  }

  await db.execute(
    "INSERT INTO clients (id, name, contact, created_at) VALUES ($1, $2, $3, $4)",
    [crypto.randomUUID(), trimmedName, contact, new Date().toISOString()],
  );
}

/** Agrega un cliente manualmente desde la pantalla de Clientes. */
export async function addClient(name: string, contact: string): Promise<void> {
  return upsertClientByName(name, contact);
}

/** Edita nombre y contacto. Lanza un Error con mensaje en español si el nombre ya existe (UNIQUE). */
export async function updateClient(
  id: string,
  name: string,
  contact: string,
): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("El nombre no puede estar vacío.");
  const db = await getDb();
  try {
    await db.execute("UPDATE clients SET name = $1, contact = $2 WHERE id = $3", [
      trimmedName,
      contact.trim(),
      id,
    ]);
  } catch (error) {
    if (String(error).includes("UNIQUE")) {
      throw new Error("Ya existe un cliente con ese nombre.");
    }
    throw error;
  }
}

export interface ClientQuoteStats {
  count: number;
  /** Total cotizado por moneda (ej. { DOP: 1000, USD: 50 }). */
  totals: Record<string, number>;
}

/** Cotizaciones y total cotizado por cliente, agrupado por nombre (sin distinguir mayúsculas) a partir del historial. */
export async function getClientQuoteStats(): Promise<Map<string, ClientQuoteStats>> {
  const { listQuoteHistory } = await import("../history/db");
  const stats = new Map<string, ClientQuoteStats>();
  for (const q of await listQuoteHistory()) {
    const key = q.clientName.trim().toLowerCase();
    const s = stats.get(key) ?? { count: 0, totals: {} };
    s.count += 1;
    s.totals[q.currency] = (s.totals[q.currency] ?? 0) + q.total;
    stats.set(key, s);
  }
  return stats;
}

export async function deleteClient(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM clients WHERE id = $1", [id]);
}
