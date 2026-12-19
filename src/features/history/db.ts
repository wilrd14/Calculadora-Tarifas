import { normalizeMultipliers, type ComplexityMultiplier } from "../quote/complexityMultipliers";
import { getDb } from "../../lib/db";
import type { PdfLanguage } from "../pdf/i18n";
import { quoteExchangeRateSchema, type QuoteFormValues } from "../quote/schema";

export const QUOTE_STATUSES = ["Generada", "Enviada", "Aceptada", "Rechazada"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

export interface QuoteHistoryRecord {
  id: string;
  createdAt: string;
  clientName: string;
  clientContact: string;
  projectName: string;
  projectType: string;
  description: string;
  hourlyRate: number;
  complexityMultiplierIds: ComplexityMultiplier[];
  currency: string;
  language: PdfLanguage;
  discountPercent: number;
  paymentTerms: string;
  estimatedDelivery: string;
  downPaymentPercent: number;
  installments: number;
  paymentMethods: string;
  transferDetails: string;
  items: QuoteFormValues["items"];
  additionalCharges: QuoteFormValues["additionalCharges"];
  total: number;
  pdfPath: string;
  exchangeRate?: QuoteFormValues["exchangeRate"];
  status: QuoteStatus;
  revisionOf?: string;
}

/** Guarda una cotización recién generada en el historial. */
export async function saveQuoteToHistory(params: {
  id: string;
  quote: QuoteFormValues;
  total: number;
  pdfPath: string;
  createdAt: Date;
}): Promise<void> {
  const { id, quote, total, pdfPath, createdAt } = params;
  const db = await getDb();
  await db.execute(
    `INSERT INTO quotes (
      id, created_at, client_name, client_contact, project_name, project_type,
      description, hourly_rate, currency, discount_percent, payment_terms,
      estimated_delivery, items_json, additional_charges_json, total, pdf_path,
      status, complexity_multiplier_ids_json, exchange_rate_json, revision_of,
      down_payment_percent, installments, payment_methods, transfer_details, language
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
    ON CONFLICT (id) DO NOTHING`,
    [
      id,
      createdAt.toISOString(),
      quote.clientName,
      quote.clientContact,
      quote.projectName,
      quote.projectType,
      quote.description,
      quote.hourlyRate,
      quote.currency,
      quote.discountPercent,
      quote.paymentTerms,
      quote.estimatedDelivery,
      JSON.stringify(quote.items),
      JSON.stringify(quote.additionalCharges),
      total,
      pdfPath,
      "Generada" satisfies QuoteStatus,
      JSON.stringify(quote.complexityMultiplierIds),
      quote.exchangeRate ? JSON.stringify(quote.exchangeRate) : null,
      quote.revisionOf ?? null,
      quote.downPaymentPercent,
      quote.installments,
      quote.paymentMethods,
      quote.transferDetails,
      quote.language,
    ],
  );
}

/** Lista el historial de cotizaciones, más recientes primero. */
export async function listQuoteHistory(): Promise<QuoteHistoryRecord[]> {
  const db = await getDb();
  const rows = await db.select<RawQuoteRow[]>(
    "SELECT * FROM quotes ORDER BY created_at DESC",
  );
  return rows.map(mapRow);
}

/** Actualiza el estado (Enviada/Aceptada/Rechazada) de una cotización. */
export async function updateQuoteStatus(
  id: string,
  status: QuoteStatus,
): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE quotes SET status = $1 WHERE id = $2", [
    status,
    id,
  ]);
}

/** Convierte un registro del historial en valores listos para precargar el formulario (duplicar). */
export function historyRecordToFormValues(
  record: QuoteHistoryRecord,
): QuoteFormValues {
  return {
    clientName: record.clientName,
    clientContact: record.clientContact,
    projectName: record.projectName,
    projectType: record.projectType as QuoteFormValues["projectType"],
    description: record.description,
    items: record.items,
    hourlyRate: record.hourlyRate,
    complexityMultiplierIds: record.complexityMultiplierIds,
    additionalCharges: record.additionalCharges,
    discountPercent: record.discountPercent,
    currency: record.currency as QuoteFormValues["currency"],
    language: record.language,
    paymentTerms: record.paymentTerms,
    estimatedDelivery: record.estimatedDelivery,
    downPaymentPercent: record.downPaymentPercent,
    installments: record.installments,
    paymentMethods: record.paymentMethods,
    transferDetails: record.transferDetails,
    exchangeRate: record.exchangeRate,
  };
}

interface RawQuoteRow {
  id: string;
  created_at: string;
  client_name: string;
  client_contact: string;
  project_name: string;
  project_type: string;
  description: string;
  hourly_rate: number;
  currency: string;
  discount_percent: number;
  payment_terms: string;
  estimated_delivery: string;
  items_json: string;
  additional_charges_json: string;
  total: number;
  pdf_path: string;
  status: string;
  complexity_multiplier_ids_json: string;
  exchange_rate_json: string | null;
  revision_of: string | null;
  down_payment_percent: number;
  installments: number;
  payment_methods: string;
  transfer_details: string;
  language: string;
}

function mapRow(row: RawQuoteRow): QuoteHistoryRecord {
  return {
    id: row.id,
    createdAt: row.created_at,
    clientName: row.client_name,
    clientContact: row.client_contact,
    projectName: row.project_name,
    projectType: row.project_type,
    description: row.description,
    hourlyRate: row.hourly_rate,
    currency: row.currency,
    language: row.language === "en" ? "en" : "es",
    discountPercent: row.discount_percent,
    paymentTerms: row.payment_terms,
    estimatedDelivery: row.estimated_delivery,
    downPaymentPercent: row.down_payment_percent,
    installments: row.installments,
    paymentMethods: row.payment_methods,
    transferDetails: row.transfer_details,
    items: JSON.parse(row.items_json),
    complexityMultiplierIds: normalizeMultipliers(
      JSON.parse(row.complexity_multiplier_ids_json || "[]"),
    ),
    additionalCharges: JSON.parse(row.additional_charges_json),
    total: row.total,
    pdfPath: row.pdf_path,
    exchangeRate: readExchangeRate(row.exchange_rate_json),
    status: row.status as QuoteStatus,
    revisionOf: row.revision_of ?? undefined,
  };
}

function readExchangeRate(value: string | null): QuoteFormValues["exchangeRate"] {
  if (!value) return undefined;
  try {
    const parsed = quoteExchangeRateSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
