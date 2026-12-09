import { getDb } from "../../lib/db";
import type { Currency } from "../../lib/currency";

export interface Client {
  id: string;
  name: string;
  contact: string;
  createdAt: string;
  /** Tarifa por hora propia del cliente; null = usar la de Configuración. */
  hourlyRate: number | null;
  hourlyRateCurrency: Currency | null;
}

/** Tarifa opcional de un cliente (ambos null = sin tarifa propia). */
export interface ClientRate {
  hourlyRate: number | null;
  hourlyRateCurrency: Currency | null;
}

interface RawClientRow {
  id: string;
  name: string;
  contact: string;
  created_at: string;
  hourly_rate: number | null;
  hourly_rate_currency: Currency | null;
}

function mapRow(row: RawClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    contact: row.contact,
    createdAt: row.created_at,
    hourlyRate: row.hourly_rate,
    hourlyRateCurrency: row.hourly_rate_currency,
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
export async function addClient(
  name: string,
  contact: string,
  rate: ClientRate,
): Promise<void> {
  await upsertClientByName(name, contact);
  if (rate.hourlyRate === null) return; // no pisar la tarifa de un cliente existente
  const db = await getDb();
  await db.execute(
    "UPDATE clients SET hourly_rate = $1, hourly_rate_currency = $2 WHERE name = $3",
    [rate.hourlyRate, rate.hourlyRateCurrency, name.trim()],
  );
}

/** Edita nombre, contacto y tarifa. Lanza un Error con mensaje en español si el nombre ya existe (UNIQUE). */
export async function updateClient(
  id: string,
  name: string,
  contact: string,
  rate: ClientRate,
): Promise<void> {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("El nombre no puede estar vacío.");
  const db = await getDb();
  try {
    await db.execute(
      "UPDATE clients SET name = $1, contact = $2, hourly_rate = $3, hourly_rate_currency = $4 WHERE id = $5",
      [trimmedName, contact.trim(), rate.hourlyRate, rate.hourlyRateCurrency, id],
    );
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
