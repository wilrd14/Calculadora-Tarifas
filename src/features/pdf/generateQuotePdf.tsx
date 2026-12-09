import { pdf } from "@react-pdf/renderer";
import { documentDir, join } from "@tauri-apps/api/path";
import { mkdir, writeFile } from "@tauri-apps/plugin-fs";
import { calculateQuote } from "../../lib/calculate";
import { formatQuoteNumber } from "../../lib/quoteNumber";
import { claimQuoteSequence, getSettings, peekNextQuoteSequence, settingsToFreelancerProfile } from "../settings/db";
import { sumComplexityMultipliers } from "../quote/complexityMultipliers";
import type { QuoteFormValues } from "../quote/schema";
import { QuoteDocument } from "./QuoteDocument";

const QUOTES_SUBFOLDER = "Cotizaciones";

export function sanitizeFileNamePart(value: string): string {
  const cleaned = value.trim().replace(/[\\/:*?"<>|\x00-\x1f\x7f]+/g, "-");
  // Bound by UTF-16 length on Windows, keeping each Unicode character intact.
  const bounded = cleaned.match(/^(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[^\uD800-\uDFFF]){0,72}/)?.[0] ?? "";
  return bounded.replace(/[. ]+$/, "") || "cotizacion";
}

export interface PreparedQuotePdf {
  blob: Blob;
  quoteNumber: string;
  sequence: number;
  date: Date;
  total: number;
}

export interface GeneratedQuotePdf {
  path: string;
  quoteNumber: string;
  total: number;
}

/** Renderiza la cotización sin escribir archivos ni agregarla al historial. */
export async function prepareQuotePdf(quote: QuoteFormValues): Promise<PreparedQuotePdf> {
  const date = new Date();
  const sequence = await peekNextQuoteSequence();
  const quoteNumber = formatQuoteNumber(sequence);
  const settings = await getSettings();
  const blob = await pdf(
    <QuoteDocument
      quote={quote}
      freelancer={settingsToFreelancerProfile(settings)}
      quoteNumber={quoteNumber}
      date={date}
    />,
  ).toBlob();

  const { total } = calculateQuote({
    items: quote.items,
    hourlyRate: quote.hourlyRate,
    complexityMultiplierPercent: sumComplexityMultipliers(quote.complexityMultiplierIds),
    additionalCharges: quote.additionalCharges,
    discountPercent: quote.discountPercent,
  });

  return { blob, quoteNumber, sequence, date, total };
}

/** Carpeta del cliente dentro de Documentos/Cotizaciones (se crea si no existe). */
export async function ensureClientDir(clientName: string): Promise<string> {
  const dir = await join(await documentDir(), QUOTES_SUBFOLDER, sanitizeFileNamePart(clientName));
  await mkdir(dir, { recursive: true });
  return dir;
}

/** Guarda exactamente el PDF previsualizado, o prepara uno para una exportación directa. */
export async function generateAndSaveQuotePdf(
  quote: QuoteFormValues,
  prepared?: PreparedQuotePdf,
): Promise<GeneratedQuotePdf> {
  const { blob, quoteNumber, sequence, total } = prepared ?? await prepareQuotePdf(quote);
  await claimQuoteSequence(sequence);
  const quotesDir = await ensureClientDir(quote.clientName);

  const fileName = `${quoteNumber} - ${sanitizeFileNamePart(quote.clientName)}.pdf`;
  const path = await join(quotesDir, fileName);
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));

  return { path, quoteNumber, total };
}
