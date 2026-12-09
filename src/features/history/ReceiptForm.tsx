import { useState } from "react";
import { openPath } from "@tauri-apps/plugin-opener";
import { FormField, inputClassName } from "../../components/FormField";
import type { Currency } from "../../lib/currency";
import type { QuoteHistoryRecord } from "./db";

const buttonClassName =
  "rounded-md border border-border px-3 py-2 text-sm font-medium text-text hover:bg-surface-raised disabled:opacity-60";

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Formulario inline para generar un recibo de una cotización aceptada. No persiste nada. */
export function ReceiptForm({ record, onClose }: { record: QuoteHistoryRecord; onClose: () => void }) {
  // Anticipo si existe; si no, el total.
  const suggested = record.downPaymentPercent > 0
    ? Math.round((record.total * record.downPaymentPercent) / 100 * 100) / 100
    : record.total;
  const [amount, setAmount] = useState(String(suggested));
  const [date, setDate] = useState(todayIso());
  const [method, setMethod] = useState(record.paymentMethods.split("\n")[0]?.trim() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const amountNumber = Number(amount);
  const valid = Number.isFinite(amountNumber) && amountNumber > 0 && !!date;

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
        paymentDate: new Date(`${date}T00:00:00`),
        paymentMethod: method,
      });
      await openPath(path);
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
