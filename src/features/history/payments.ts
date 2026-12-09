import { getDb } from "../../lib/db";

export interface PaymentRecord {
  id: string;
  quoteId: string;
  amount: number;
  paidAt: string;
  method: string;
  receiptPath: string;
}

interface RawPaymentRow {
  id: string;
  quote_id: string;
  amount: number;
  paid_at: string;
  method: string | null;
  receipt_path: string | null;
}

/** Centavos enteros para no arrastrar error de coma flotante. */
export const toCents = (amount: number) => Math.round(amount * 100);

export async function addPayment(p: {
  quoteId: string;
  amount: number;
  paidAt: string; // YYYY-MM-DD
  method: string;
  receiptPath: string;
}): Promise<void> {
  const db = await getDb();
  await db.execute(
    "INSERT INTO payments (id, quote_id, amount, paid_at, method, receipt_path, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [crypto.randomUUID(), p.quoteId, p.amount, p.paidAt, p.method.trim() || null, p.receiptPath, new Date().toISOString()],
  );
}

/** Todos los pagos agrupados por cotización (una sola consulta). */
export async function listPaymentsByQuote(): Promise<Record<string, PaymentRecord[]>> {
  const db = await getDb();
  const rows = await db.select<RawPaymentRow[]>("SELECT * FROM payments ORDER BY paid_at, created_at");
  const byQuote: Record<string, PaymentRecord[]> = {};
  for (const r of rows) {
    (byQuote[r.quote_id] ??= []).push({
      id: r.id,
      quoteId: r.quote_id,
      amount: r.amount,
      paidAt: r.paid_at,
      method: r.method ?? "",
      receiptPath: r.receipt_path ?? "",
    });
  }
  return byQuote;
}

export async function deletePayment(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM payments WHERE id = $1", [id]);
}

/** Total pagado en centavos. */
export const paidCents = (payments: PaymentRecord[] = []) =>
  payments.reduce((sum, p) => sum + toCents(p.amount), 0);
