import type { QuoteHistoryRecord, QuoteStatus } from "../history/db";

type StatsRecord = Pick<QuoteHistoryRecord, "createdAt" | "clientName" | "currency" | "total" | "status">;

export interface MonthlyRevenue { month: string; byCurrency: Record<string, number> }
export interface TopClient { clientName: string; currency: string; total: number }

export interface QuoteStats {
  total: number;
  counts: Record<QuoteStatus, number>;
  /** Tasa de cierre = Aceptadas / (Aceptadas + Rechazadas + Enviadas); "Generada" no cuenta (aún no se envía). null si el divisor es 0. */
  closeRate: number | null;
  /** Últimos 6 meses (el actual incluido), más antiguo primero. Sin conversión: montos separados por moneda. */
  monthly: MonthlyRevenue[];
  /** Top 5 por total aceptado, por moneda (no se mezclan DOP y USD). */
  topClients: Record<string, TopClient[]>;
}

export function computeStats(records: StatsRecord[], now = new Date()): QuoteStats {
  const counts: Record<QuoteStatus, number> = { Generada: 0, Enviada: 0, Aceptada: 0, Rechazada: 0 };
  const monthly: MonthlyRevenue[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthly.push({ month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, byCurrency: {} });
  }
  const clients = new Map<string, TopClient>();

  for (const r of records) {
    if (r.status in counts) counts[r.status]++;
    if (r.status !== "Aceptada") continue;
    const d = new Date(r.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const slot = monthly.find((m) => m.month === key);
    if (slot) slot.byCurrency[r.currency] = (slot.byCurrency[r.currency] ?? 0) + r.total;
    const name = r.clientName.trim() || "(sin cliente)";
    const ck = `${name}\u0000${r.currency}`;
    const entry = clients.get(ck) ?? { clientName: name, currency: r.currency, total: 0 };
    entry.total += r.total;
    clients.set(ck, entry);
  }

  const closed = counts.Aceptada + counts.Rechazada + counts.Enviada;
  const topClients: Record<string, TopClient[]> = {};
  for (const c of [...clients.values()].sort((a, b) => b.total - a.total)) {
    (topClients[c.currency] ??= []).length < 5 && topClients[c.currency].push(c);
  }
  return {
    total: records.length,
    counts,
    closeRate: closed ? counts.Aceptada / closed : null,
    monthly,
    topClients,
  };
}
