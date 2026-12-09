import { useEffect, useMemo, useState } from "react";
import { formatCurrency, type Currency } from "../../lib/currency";
import { listQuoteHistory, type QuoteHistoryRecord } from "../history/db";
import { computeStats } from "./stats";

const money = (amount: number, currency: string) =>
  currency === "DOP" || currency === "USD"
    ? formatCurrency(amount, currency as Currency)
    : `${amount.toFixed(2)} ${currency}`;

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="settings-card">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

/** Panel de estadísticas del historial. Montos por moneda, sin conversión. */
export function StatsPage() {
  const [records, setRecords] = useState<QuoteHistoryRecord[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    listQuoteHistory().then(setRecords).catch((e: unknown) => {
      console.error("Error cargando estadísticas:", e);
      setError(true);
    });
  }, []);

  const stats = useMemo(() => (records ? computeStats(records) : null), [records]);

  if (error) return <p role="alert" className="text-sm text-danger">No se pudieron cargar las estadísticas.</p>;
  if (!stats) return <p role="status" className="text-sm text-text-soft">Cargando estadísticas…</p>;

  const currencies = [...new Set(stats.monthly.flatMap((m) => Object.keys(m.byCurrency)))];
  const topCurrencies = Object.keys(stats.topClients);

  return (
    <div className="grid max-w-5xl gap-4 md:grid-cols-2">
      <Panel title="Resumen">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-text-soft">Total</dt><dd className="amount text-right">{stats.total}</dd>
          <dt className="text-text-soft">Enviadas</dt><dd className="amount text-right">{stats.counts.Enviada}</dd>
          <dt className="text-text-soft">Aceptadas</dt><dd className="amount text-right">{stats.counts.Aceptada}</dd>
          <dt className="text-text-soft">Rechazadas</dt><dd className="amount text-right">{stats.counts.Rechazada}</dd>
          <dt className="text-text-soft">Tasa de cierre</dt>
          <dd className="amount text-right font-bold text-accent">
            {stats.closeRate === null ? "—" : `${Math.round(stats.closeRate * 100)}%`}
          </dd>
        </dl>
        <p className="mt-3 text-xs text-text-faint">
          Cierre = aceptadas / (aceptadas + rechazadas + enviadas). Las "Generada" no cuentan.
        </p>
      </Panel>

      <Panel title="Top 5 clientes (aceptado)">
        {topCurrencies.length === 0 && <p className="text-sm text-text-soft">Sin cotizaciones aceptadas.</p>}
        {topCurrencies.map((cur) => (
          <div key={cur} className="mb-3 last:mb-0">
            <p className="mb-1 text-xs text-text-faint">{cur}</p>
            <ol className="space-y-1 text-sm">
              {stats.topClients[cur].map((c) => (
                <li key={c.clientName} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{c.clientName}</span>
                  <span className="amount">{money(c.total, cur)}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </Panel>

      <div className="md:col-span-2">
        <Panel title="Ingresos aceptados por mes (últimos 6)">
          {currencies.length === 0 && <p className="text-sm text-text-soft">Sin ingresos aceptados en este periodo.</p>}
          {currencies.map((cur) => {
            const max = Math.max(...stats.monthly.map((m) => m.byCurrency[cur] ?? 0), 1);
            return (
              <div key={cur} className="mb-4 last:mb-0">
                <p className="mb-1 text-xs text-text-faint">{cur}</p>
                <div className="flex h-32 items-end gap-2">
                  {stats.monthly.map((m) => {
                    const value = m.byCurrency[cur] ?? 0;
                    return (
                      <div key={m.month} className="flex h-full min-w-0 flex-1 flex-col justify-end text-center">
                        <span className="amount truncate text-[11px] text-text-soft">{value ? money(value, cur) : ""}</span>
                        <div
                          className="w-full rounded-t-md bg-accent"
                          style={{ height: `${(value / max) * 100}%`, minHeight: value ? 2 : 0 }}
                          title={`${m.month}: ${money(value, cur)}`}
                        />
                        <span className="amount mt-1 text-[11px] text-text-soft">{m.month.slice(2)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </Panel>
      </div>
    </div>
  );
}
