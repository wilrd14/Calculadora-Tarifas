import { pdf } from "@react-pdf/renderer";
import { dirname, join } from "@tauri-apps/api/path";
import { mkdir, writeFile } from "@tauri-apps/plugin-fs";
import { calculateQuote } from "../../lib/calculate";
import { formatQuoteNumber } from "../../lib/quoteNumber";
import { claimQuoteSequence, getSettings, peekNextQuoteSequence, settingsToFreelancerProfile } from "../settings/db";
import { clientQuoteDirectory, sanitizeFileNamePart } from "../clients/quoteDirectory";
import { sumComplexityMultipliers } from "../quote/complexityMultipliers";
import type { QuoteFormValues } from "../quote/schema";
import { QuoteDocument } from "./QuoteDocument";

export interface PreparedQuotePdf {
  blob: Blob;
  path: string;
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

  const fileName = `${quoteNumber} - ${sanitizeFileNamePart(quote.clientName)}.pdf`;
  const path = await join(await clientQuoteDirectory(quote.clientName), fileName);
  return { blob, path, quoteNumber, sequence, date, total };
}

/** Guarda exactamente el PDF previsualizado, o prepara uno para una exportación directa. */
export async function generateAndSaveQuotePdf(
  quote: QuoteFormValues,
  prepared?: PreparedQuotePdf,
): Promise<GeneratedQuotePdf> {
  const { blob, path, quoteNumber, sequence, total } = prepared ?? await prepareQuotePdf(quote);
  await claimQuoteSequence(sequence);
  await mkdir(await dirname(path), { recursive: true });

  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));

  return { path, quoteNumber, total };
}
