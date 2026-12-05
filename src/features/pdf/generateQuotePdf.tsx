import { pdf } from "@react-pdf/renderer";
import { dirname, join } from "@tauri-apps/api/path";
import { mkdir, writeFile } from "@tauri-apps/plugin-fs";
import { calculateQuote } from "../../lib/calculate";
import { generateQuoteNumber } from "../../lib/quoteNumber";
import { getSettings, settingsToFreelancerProfile } from "../settings/db";
import { clientQuoteDirectory, sanitizeFileNamePart } from "../clients/quoteDirectory";
import { sumComplexityMultipliers } from "../quote/complexityMultipliers";
import type { QuoteFormValues } from "../quote/schema";
import { QuoteDocument } from "./QuoteDocument";

export interface PreparedQuotePdf {
  blob: Blob;
  path: string;
  quoteNumber: string;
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
  const quoteNumber = generateQuoteNumber(date);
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
  return { blob, path, quoteNumber, date, total };
}

/** Guarda exactamente el PDF previsualizado, o prepara uno para una exportación directa. */
export async function generateAndSaveQuotePdf(
  quote: QuoteFormValues,
  prepared?: PreparedQuotePdf,
): Promise<GeneratedQuotePdf> {
  const { blob, path, quoteNumber, total } = prepared ?? await prepareQuotePdf(quote);
  await mkdir(await dirname(path), { recursive: true });

  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));

  return { path, quoteNumber, total };
}
