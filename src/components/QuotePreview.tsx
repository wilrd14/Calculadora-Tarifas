import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { calculatePaymentSchedule, calculateQuote } from "../lib/calculate";
import { formatCurrency } from "../lib/currency";
import { formatDateDMY } from "../lib/date";
import { normalizeMultipliers, sumComplexityMultipliers } from "../features/quote/complexityMultipliers";
import { SCOPE_TIERS } from "../features/quote/scopeTiers";
import type { QuoteFormInput } from "../features/quote/schema";

function useQuoteBreakdown() {
  const { control } = useFormContext<QuoteFormInput>();
  const items = useWatch({ control, name: "items" });
  const hourlyRate = useWatch({ control, name: "hourlyRate" });
  const complexityMultiplierIds = useWatch({
    control,
    name: "complexityMultiplierIds",
  });
  const additionalCharges = useWatch({ control, name: "additionalCharges" });
  const discountPercent = useWatch({ control, name: "discountPercent" });
  const currency = useWatch({ control, name: "currency" });
  const downPaymentPercent = useWatch({ control, name: "downPaymentPercent" });
  const installments = useWatch({ control, name: "installments" });

  const complexityMultiplierPercent = sumComplexityMultipliers(
    normalizeMultipliers(complexityMultiplierIds),
  );

  const result = calculateQuote({
    items: (items ?? []).map((item) => ({ hours: Number(item?.hours) || 0 })),
    hourlyRate: Number(hourlyRate) || 0,
    complexityMultiplierPercent,
    additionalCharges: (additionalCharges ?? []).map((charge) => ({
      amount: Number(charge?.amount) || 0,
    })),
    discountPercent: Number(discountPercent) || 0,
  });

  const schedule = calculatePaymentSchedule(
    result.total,
    Number(downPaymentPercent) || 0,
    Number(installments) || 1,
    new Date(),
  );

  return { result, schedule, currency, hourlyRate, discountPercent, complexityMultiplierPercent };
}

export function QuoteScopeReference() {
  const { result } = useQuoteBreakdown();
  const [scopeTierId, setScopeTierId] = useState<string | null>(null);
  const scopeTier = SCOPE_TIERS.find((tier) => tier.id === scopeTierId);
  const scopeStatus = scopeTier
    ? result.totalHours < scopeTier.minHours
      ? "por debajo del rango"
      : result.totalHours > scopeTier.maxHours
        ? "por encima del rango"
        : "dentro del rango"
    : null;

  return (
    <div>
      <h3 className="font-bold">Referencia de alcance</h3>
      <div className="my-2 flex flex-wrap gap-2">
        {SCOPE_TIERS.map((tier) => (
          <button
            key={tier.id}
            type="button"
            className="secondary-action scope-tier"
            aria-pressed={scopeTierId === tier.id}
            onClick={() => setScopeTierId((current) => current === tier.id ? null : tier.id)}
          >
            {tier.label} · {tier.minHours}–{tier.maxHours} h
          </button>
        ))}
      </div>
      {scopeTier && (
        <p className="text-sm text-text-soft" role="status">
          {result.totalHours} h · {scopeStatus} de {scopeTier.label}.
        </p>
      )}
    </div>
  );
}

export function QuotePaymentSchedule() {
  const { schedule, currency } = useQuoteBreakdown();
  return (
    <div>
      <h3 className="font-bold">Calendario de pagos</h3>
      {schedule.length > 0 ? (
        <dl className="my-2 grid gap-2 text-sm amount">
          {schedule.map((row) => (
            <Row
              key={row.label}
              label={`${row.label} · ${formatDateDMY(row.date)}`}
              value={formatCurrency(row.amount, currency)}
            />
          ))}
        </dl>
      ) : <p className="text-text-soft">Pago único.</p>}
    </div>
  );
}

export function QuotePreview({ id, preparing, message }: {
  id: string;
  preparing: boolean;
  message?: { text: string; error: boolean };
}) {
  const { result, schedule, currency, hourlyRate, discountPercent, complexityMultiplierPercent } = useQuoteBreakdown();
  const downPayment = schedule.find((row) => row.label === "Anticipo")?.amount ?? 0;

  return (
    <aside id={id} tabIndex={-1} className="quote-summary" aria-label="Resumen de la cotización">
      <div className="summary-price">
        <h2 className="mb-2 text-sm font-bold text-text-soft">Total estimado</h2>
        <strong>{formatCurrency(result.total, currency)}</strong>
        <span className="ml-2 text-xs font-medium text-text-soft">{currency}</span>
      </div>
      <div className="summary-breakdown">
        <dl className="my-3 grid gap-2 text-sm amount">
          <Row label="Horas estimadas" value={`${result.totalHours} h`} />
          <Row label="Tarifa por hora" value={formatCurrency(Number(hourlyRate) || 0, currency)} />
          <Row label="Mano de obra" value={formatCurrency(result.laborSubtotal, currency)} />
          <Row label={`Complejidad (+${complexityMultiplierPercent}%)`} value={formatCurrency(result.complexityAmount, currency)} />
          <Row label="Cargos adicionales" value={formatCurrency(result.additionalChargesTotal, currency)} />
          <Row label={`Descuento (${Number(discountPercent) || 0}%)`} value={`− ${formatCurrency(result.discountAmount, currency)}`} />
        </dl>
        <dl className="grid gap-2 border-t border-border pt-3 text-sm amount">
          <Row label="Anticipo" value={formatCurrency(downPayment, currency)} />
          <Row label="Saldo" value={formatCurrency(result.total - downPayment, currency)} />
        </dl>
      </div>
      <div className="summary-actions">
        <button type="submit" className="primary-action preview-action" disabled={preparing}>
          {preparing ? "Preparando PDF…" : "Vista previa del PDF"}
        </button>
      </div>
      <p className={message ? `summary-output text-sm ${message.error ? "text-danger" : "text-success"}` : ""} role="status">
        {message?.text}
      </p>
    </aside>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-text-soft">
      <dt className="font-sans">{label}</dt>
      <dd className="text-right text-text wrap-anywhere">{value}</dd>
    </div>
  );
}
