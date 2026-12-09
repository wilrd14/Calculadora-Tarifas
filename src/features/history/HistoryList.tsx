import { useEffect, useState } from "react";
import { exists } from "@tauri-apps/plugin-fs";
import { openPath } from "@tauri-apps/plugin-opener";
import { RevisionDetails } from "./RevisionDetails";
import { ReceiptForm } from "./ReceiptForm";
import { expiryBadge } from "./expiry";
import { buildShareMessage } from "./shareMessage";
import { getSettings } from "../settings/db";
import { FormField, inputClassName } from "../../components/FormField";
import { formatCurrency, type Currency } from "../../lib/currency";
import type { QuoteFormValues } from "../quote/schema";
import {
  QUOTE_STATUSES,
  historyRecordToFormValues,
  listQuoteHistory,
  updateQuoteStatus,
  type QuoteHistoryRecord,
  type QuoteStatus,
} from "./db";
import { deletePayment, listPaymentsByQuote, paidCents, toCents, type PaymentRecord } from "./payments";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready" };

interface HistoryListProps {
  /** Crea un borrador independiente o una revisión vinculada. */
  onCreateDraft: (values: QuoteFormValues) => void;
}

function searchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es-DO");
}

const actionClassName = "secondary-action";

/** Listado del historial de cotizaciones: estado editable y duplicar como plantilla. */
export function HistoryList({ onCreateDraft }: HistoryListProps) {
  const [actionsId, setActionsId] = useState<string | null>(null);
  const [revisionId, setRevisionId] = useState<string | null>(null);
  const [records, setRecords] = useState<QuoteHistoryRecord[]>([]);
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [pendingStatuses, setPendingStatuses] = useState<Record<string, boolean>>({});
  const [opening, setOpening] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [payments, setPayments] = useState<Record<string, PaymentRecord[]>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function refreshPayments() {
    listPaymentsByQuote().then(setPayments).catch((error: unknown) => console.error("Error cargando pagos:", error));
  }

  const recordsById = new Map(records.map((record) => [record.id, record]));
  const query = searchText(search.trim());
  const fromTime = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : -Infinity;
  // "hasta" es inclusivo: tope = inicio del día siguiente.
  const toTime = dateTo ? new Date(`${dateTo}T00:00:00`).getTime() + 86_400_000 : Infinity;
  const filteredRecords = records.filter(
    (record) =>
      (!statusFilter || record.status === statusFilter) &&
      new Date(record.createdAt).getTime() >= fromTime &&
      new Date(record.createdAt).getTime() < toTime &&
      searchText(`${record.projectName} ${record.clientName} ${record.id}`).includes(query),
  );

  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    listQuoteHistory()
      .then((rows) => {
        if (cancelled) return;
        setRecords(rows);
        setState({ kind: "ready" });
      })
      .catch((error: unknown) => {
        console.error("Error cargando el historial:", error);
        if (cancelled) return;
        setState({
          kind: "error",
          message: "No se pudo cargar el historial de cotizaciones.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  useEffect(refreshPayments, [loadAttempt]);

  async function handleDeletePayment(record: QuoteHistoryRecord, payment: PaymentRecord) {
    setConfirmDeleteId(null);
    setErrors((current) => ({ ...current, [record.id]: "" }));
    try {
      await deletePayment(payment.id);
      refreshPayments();
    } catch (error) {
      console.error("Error eliminando el pago:", error);
      setErrors((current) => ({ ...current, [record.id]: "No se pudo eliminar el pago." }));
    }
  }

  async function handleOpenReceipt(record: QuoteHistoryRecord, path: string) {
    setErrors((current) => ({ ...current, [record.id]: "" }));
    try {
      if (!path || !(await exists(path))) {
        setErrors((current) => ({ ...current, [record.id]: "No se encontró el recibo. Si lo moviste, devuélvelo a Documentos/Cotizaciones." }));
        return;
      }
      await openPath(path);
    } catch (error) {
      console.error("Error abriendo el recibo:", error);
      setErrors((current) => ({ ...current, [record.id]: "No se pudo abrir el recibo." }));
    }
  }

  async function handleStatusChange(id: string, status: QuoteStatus) {
    setPendingStatuses((current) => ({ ...current, [id]: true }));
    setErrors((current) => ({ ...current, [id]: "" }));
    try {
      await updateQuoteStatus(id, status);
      setRecords((prev) =>
        prev.map((record) => (record.id === id ? { ...record, status } : record)),
      );
    } catch (error) {
      console.error("Error actualizando el estado:", error);
      setErrors((current) => ({
        ...current,
        [id]: "No se pudo actualizar el estado. Intenta de nuevo.",
      }));
    } finally {
      setPendingStatuses((current) => ({ ...current, [id]: false }));
    }
  }

  async function handleOpenPdf(record: QuoteHistoryRecord) {
    const { id, pdfPath } = record;
    setOpening((current) => ({ ...current, [id]: true }));
    setErrors((current) => ({ ...current, [id]: "" }));
    try {
      if (!pdfPath || !(await exists(pdfPath))) {
        setErrors((current) => ({
          ...current,
          [id]: "No se encontró el PDF. Si lo moviste, devuélvelo a Documentos/Cotizaciones.",
        }));
        return;
      }
      await openPath(pdfPath);
    } catch (error) {
      console.error("Error abriendo el PDF:", error);
      setErrors((current) => ({
        ...current,
        [id]: "No se pudo abrir el PDF. Comprueba el acceso al archivo y que tengas un lector de PDF.",
      }));
    } finally {
      setOpening((current) => ({ ...current, [id]: false }));
    }
  }

  async function handleCopyMessage(record: QuoteHistoryRecord) {
    const { id } = record;
    setErrors((current) => ({ ...current, [id]: "" }));
    try {
      // Sin firma si la configuración no carga.
      const freelancerName = await getSettings().then((s) => s.freelancerName, () => undefined);
      await navigator.clipboard.writeText(
        buildShareMessage({
          clientName: record.clientName,
          quoteNumber: record.id,
          projectName: record.projectName,
          total: record.total,
          currency: record.currency as Currency,
          createdAt: record.createdAt,
          freelancerName,
          language: record.language,
        }),
      );
      setCopiedId(id);
      setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 2000);
    } catch (error) {
      console.error("Error copiando el mensaje:", error);
      setErrors((current) => ({
        ...current,
        [id]: "No se pudo copiar al portapapeles.",
      }));
    }
  }

  if (state.kind === "loading") {
    return <p role="status" className="text-sm text-text-soft">Cargando historial…</p>;
  }

  if (state.kind === "error") {
    return (
      <div className="space-y-3 rounded-lg border border-border p-4">
        <p role="alert" className="text-sm text-danger">{state.message}</p>
        <button type="button" className={actionClassName} onClick={() => setLoadAttempt((value) => value + 1)}>
          Reintentar
        </button>
      </div>
    );
  }

  if (records.length === 0) {
    return (
      <div className="rounded-lg border border-border p-5">
        <h2 className="font-semibold">Aún no hay cotizaciones</h2>
        <p className="mt-1 text-sm text-text-soft">
          Genera un PDF desde Nueva cotización para guardarlo en el historial.
        </p>
      </div>
    );
  }

  const revision = revisionId ? recordsById.get(revisionId) : undefined;
  if (revision) {
    return (
      <RevisionDetails
        record={revision}
        source={revision.revisionOf ? recordsById.get(revision.revisionOf) : undefined}
        showSource={() => {
          setSearch(revision.revisionOf ?? "");
          setStatusFilter("");
          setRevisionId(null);
        }}
        onBack={() => setRevisionId(null)}
      />
    );
  }

  return (
    <section className="space-y-4" aria-label="Cotizaciones guardadas">
      <div className="settings-card sm:grid-cols-[minmax(0,1fr)_11rem_11rem_11rem]">
        <FormField label="Buscar por cliente, proyecto o número" htmlFor="quote-history-search">
          <input
            id="quote-history-search"
            type="search"
            className={inputClassName}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </FormField>
        <FormField label="Estado" htmlFor="quote-history-filter">
          <select
            id="quote-history-filter"
            className={inputClassName}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">Todos</option>
            {QUOTE_STATUSES.map((status) => <option key={status}>{status}</option>)}
          </select>
        </FormField>
        <FormField label="Desde" htmlFor="quote-history-from">
          <input id="quote-history-from" type="date" className={inputClassName} value={dateFrom} max={dateTo || undefined} onChange={(event) => setDateFrom(event.target.value)} />
        </FormField>
        <FormField label="Hasta" htmlFor="quote-history-to">
          <input id="quote-history-to" type="date" className={inputClassName} value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} />
        </FormField>
      </div>
      <p role="status" className="text-sm text-text-soft">
        {filteredRecords.length === 1 ? "1 cotización" : `${filteredRecords.length} cotizaciones`}
      </p>
      {filteredRecords.length === 0 ? (
        <div className="rounded-lg border border-border p-4">
          <p className="text-sm text-text-soft">Ninguna cotización coincide con los filtros.</p>
          <button
            type="button"
            className="mt-2 text-sm font-medium text-accent underline"
            onClick={() => {
              setSearch("");
              setStatusFilter("");
              setDateFrom("");
              setDateTo("");
            }}
          >
            Limpiar filtros
          </button>
        </div>
      ) : (
        <ul className="surface-list">
          {filteredRecords.map((record) => {
            const badge = expiryBadge(record.status, record.createdAt);
            const recordPayments = payments[record.id] ?? [];
            const paid = paidCents(recordPayments);
            const balance = toCents(record.total) - paid;
            const money = (cents: number) => formatCurrency(cents / 100, record.currency as Currency);
            return (
            <li key={record.id} className="px-4 py-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-6">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0 flex-[1_1_12rem]">
                  <h2 className="break-words text-sm font-semibold">{record.projectName}</h2>
                  <p className="mt-1 break-words text-sm text-text-soft">
                    {record.clientName} ·{" "}
                    <time dateTime={record.createdAt}>
                      {new Date(record.createdAt).toLocaleDateString("es-DO")}
                    </time>
                  </p>
                  <p className="mt-1 wrap-anywhere text-xs text-text-faint">{record.id}</p>
                  {record.status === "Aceptada" && (
                    <p className="mt-1 text-xs text-text-soft">
                      Pagado {money(paid)} de {money(toCents(record.total))} · Saldo {money(Math.max(balance, 0))}
                      {balance <= 0 && recordPayments.length > 0 && (
                        <span className="ml-2 inline-block rounded-md border border-success px-2 py-0.5 font-medium text-success">Pagada</span>
                      )}
                    </p>
                  )}
                  {badge && (
                    <span className={`mt-1 inline-block rounded-md border px-2 py-0.5 text-xs font-medium ${badge.expired ? "border-danger text-danger" : "border-accent text-accent"}`}>
                      {badge.label}
                    </span>
                  )}
                </div>
                <p className="max-w-full break-words text-right text-sm amount">
                  {formatCurrency(record.total, record.currency as Currency)}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 lg:mt-0">
                <span className="history-status">{record.status}</span>
                <button
                  type="button"
                  aria-label={`Abrir PDF de ${record.projectName}`}
                  onClick={() => handleOpenPdf(record)}
                  disabled={opening[record.id] || pendingStatuses[record.id]}
                  className={actionClassName}
                >
                  {opening[record.id] ? "Abriendo…" : "Abrir PDF"}
                </button>
                <button
                  type="button"
                  aria-label={`Copiar mensaje de ${record.projectName}`}
                  onClick={() => handleCopyMessage(record)}
                  className={actionClassName}
                >
                  {copiedId === record.id ? "Copiado" : "Copiar mensaje"}
                </button>
                <button type="button" className="secondary-action"
                  aria-label={`Acciones para ${record.projectName}`}
                  aria-expanded={actionsId === record.id}
                  onClick={() => setActionsId(actionsId === record.id ? null : record.id)}>
                  Acciones
                </button>
                {record.status === "Aceptada" && balance > 0 && (
                  <button
                    type="button"
                    aria-label={`Generar recibo de ${record.projectName}`}
                    onClick={() => setReceiptFor((current) => (current === record.id ? null : record.id))}
                    className={actionClassName}
                  >
                    Generar recibo
                  </button>
                )}
              </div>
              {receiptFor === record.id && record.status === "Aceptada" && (
                <ReceiptForm record={record} paidCents={paid} onClose={() => setReceiptFor(null)} onSaved={refreshPayments} />
              )}
              {recordPayments.length > 0 && (
                <details className="mt-2 text-sm lg:col-span-2">
                  <summary className="cursor-pointer text-text-soft">Pagos ({recordPayments.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {recordPayments.map((payment) => (
                      <li key={payment.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className="tabular-nums">{payment.paidAt}</span>
                        <span className="font-semibold tabular-nums">{money(toCents(payment.amount))}</span>
                        <span className="text-text-soft">{payment.method}</span>
                        {payment.receiptPath && (
                          <button type="button" className="text-accent underline" onClick={() => handleOpenReceipt(record, payment.receiptPath)}>
                            Abrir recibo
                          </button>
                        )}
                        {confirmDeleteId === payment.id ? (
                          <>
                            <span className="text-danger">¿Eliminar este pago? El recibo PDF no se borra.</span>
                            <button type="button" className="text-danger underline" onClick={() => handleDeletePayment(record, payment)}>Sí, eliminar</button>
                            <button type="button" className="text-text-soft underline" onClick={() => setConfirmDeleteId(null)}>Cancelar</button>
                          </>
                        ) : (
                          <button type="button" className="text-danger underline" onClick={() => setConfirmDeleteId(payment.id)}>Eliminar</button>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {actionsId === record.id && (
                <div className="history-actions lg:col-span-2">
                  <div className="flex flex-wrap items-end gap-2">
                    <button
                      type="button"
                      aria-label={`Crear revisión de ${record.projectName}`}
                      onClick={() => onCreateDraft({ ...historyRecordToFormValues(record), revisionOf: record.id })}
                      className={actionClassName}
                    >
                      Crear revisión
                    </button>
                    <button
                      type="button"
                      aria-label={`Duplicar cotización de ${record.projectName}`}
                      onClick={() => onCreateDraft(historyRecordToFormValues(record))}
                      className={actionClassName}
                    >
                      Duplicar
                    </button>
                    {record.revisionOf && (
                      <button type="button" className="secondary-action" onClick={() => setRevisionId(record.id)}>
                        Ver cambios de la revisión
                      </button>
                    )}
                    <label className="grid gap-1 font-bold text-sm">
                      Cambiar estado
                      <select
                        aria-label={`Estado de ${record.projectName}`}
                        value={record.status}
                        disabled={pendingStatuses[record.id] || opening[record.id]}
                        onChange={(event) =>
                          handleStatusChange(
                            record.id,
                            event.target.value as QuoteStatus,
                          )
                        }
                        className={inputClassName}
                      >
                        {QUOTE_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              )}
              {errors[record.id] && (
                <p role="alert" className="mt-2 text-sm text-danger lg:col-span-2">
                  {errors[record.id]}
                </p>
              )}
            </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
