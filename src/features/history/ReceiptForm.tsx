import { useState } from "react";
import { openPath } from "@tauri-apps/plugin-opener";
import { FormField, inputClassName } from "../../components/FormField";
import type { Currency } from "../../lib/currency";
import { formatCurrency } from "../../lib/currency";
import type { QuoteHistoryRecord } from "./db";
import { addPayment, toCents } from "./payments";

const buttonClassName =
  "rounded-md border border-border px-3 py-2 text-sm font-medium text-text hover:bg-surface-raised disabled:opacity-60";

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Formulario inline para generar un recibo de una cotización aceptada y registrar el pago. */
export function ReceiptForm({ record, paidCents, onClose, onSaved }: {
  record: QuoteHistoryRecord;
  /** Suma de pagos ya registrados, en centavos. */
  paidCents: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const pendingCents = toCents(record.total) - paidCents;
  const money = (cents: number) => formatCurrency(cents / 100, record.currency as Currency);
  // Sin pagos: anticipo si existe; con pagos: lo que falta.
  const suggested = paidCents === 0 && record.downPaymentPercent > 0
    ? Math.min(Math.round((record.total * record.downPaymentPercent) / 100 * 100) / 100, pendingCents / 100)
    : pendingCents / 100;
  const [amount, setAmount] = useState(String(suggested));
  const [date, setDate] = useState(todayIso());
  const [method, setMethod] = useState(record.paymentMethods.split("\n")[0]?.trim() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const amountNumber = Number(amount);
  const tooMuch = Number.isFinite(amountNumber) && toCents(amountNumber) > pendingCents;
  const valid = Number.isFinite(amountNumber) && amountNumber > 0 && !tooMuch && !!date;

  async function handleGenerate() {
    setBusy(true);
    setError("");
    try {
      // Import dinámico: el chunk del PDF solo se descarga al usarlo.
      const { generateAndSaveReceiptPdf } = await import("../pdf/generateReceiptPdf");
      const path = await generateAndSaveReceiptPdf({
        quoteNumber: record.id,
        clientName: record.clientName,
        projectName: record.projectName,
        currency: record.currency as Currency,
        total: record.total,
        amountReceived: amountNumber,
        previouslyPaid: paidCents / 100,
        paymentDate: new Date(`${date}T00:00:00`),
        paymentMethod: method,
        language: record.language,
      });
      try {
        await addPayment({ quoteId: record.id, amount: amountNumber, paidAt: date, method, receiptPath: path });
      } catch (e) {
        console.error("Error guardando el pago:", e);
        setError(`El recibo se creó (${path}) pero no se pudo registrar el pago. No lo generes de nuevo: se duplicaría.`);
        return;
      }
      onSaved();
      await openPath(path).catch((e) => console.error("Error abriendo el recibo:", e));
      onClose();
    } catch (e) {
      console.error("Error generando el recibo:", e);
      setError("No se pudo generar el recibo. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3 rounded-md border border-border bg-well p-3 lg:col-span-2">
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label={`Monto recibido (${record.currency})`} htmlFor={`rec-amount-${record.id}`}>
          <input id={`rec-amount-${record.id}`} type="number" min="0" step="0.01" className={inputClassName} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </FormField>
        <FormField label="Fecha de pago" htmlFor={`rec-date-${record.id}`}>
          <input id={`rec-date-${record.id}`} type="date" className={inputClassName} value={date} onChange={(e) => setDate(e.target.value)} />
        </FormField>
        <FormField label="Método de pago" htmlFor={`rec-method-${record.id}`}>
          <input id={`rec-method-${record.id}`} type="text" className={inputClassName} value={method} onChange={(e) => setMethod(e.target.value)} />
        </FormField>
      </div>
      {tooMuch && (
        <p role="alert" className="text-sm text-danger">El monto supera el saldo pendiente ({money(pendingCents)}).</p>
      )}
      <div className="flex gap-3">
        <button type="button" className={buttonClassName} disabled={!valid || busy} onClick={handleGenerate}>
          {busy ? "Generando…" : "Generar PDF del recibo"}
        </button>
        <button type="button" className={buttonClassName} disabled={busy} onClick={onClose}>Cancelar</button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
