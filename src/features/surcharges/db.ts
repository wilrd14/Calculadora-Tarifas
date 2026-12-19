import { getDb } from "../../lib/db";
import type { ComplexityMultiplier } from "../quote/complexityMultipliers";

export async function listSurcharges(): Promise<ComplexityMultiplier[]> {
  const db = await getDb();
  return db.select<ComplexityMultiplier[]>(
    "SELECT id, label, percent FROM complexity_surcharges ORDER BY position, rowid",
  );
}

export async function addSurcharge(label: string, percent: number): Promise<ComplexityMultiplier> {
  const db = await getDb();
  const surcharge = { id: crypto.randomUUID(), label, percent };
  await db.execute(
    `INSERT INTO complexity_surcharges (id, label, percent, position)
     VALUES ($1, $2, $3, (SELECT COALESCE(MAX(position), -1) + 1 FROM complexity_surcharges))`,
    [surcharge.id, label, percent],
  );
  return surcharge;
}

export async function updateSurcharge({ id, label, percent }: ComplexityMultiplier): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE complexity_surcharges SET label = $1, percent = $2 WHERE id = $3", [label, percent, id]);
}

export async function deleteSurcharge(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM complexity_surcharges WHERE id = $1", [id]);
}
