import { pdf } from "@react-pdf/renderer";
import { join } from "@tauri-apps/api/path";
import { mkdir, writeFile } from "@tauri-apps/plugin-fs";
import type { Currency } from "../../lib/currency";
import type { PdfLanguage } from "./i18n";
import { getSettings, settingsToFreelancerProfile } from "../settings/db";
import { clientQuoteDirectory, sanitizeFileNamePart } from "../clients/quoteDirectory";
import { ReceiptDocument } from "./ReceiptDocument";

export interface ReceiptInput {
  quoteNumber: string;
  clientName: string;
  projectName: string;
  currency: Currency;
  total: number;
  amountReceived: number;
  previouslyPaid: number;
  paymentDate: Date;
  paymentMethod: string;
  language: PdfLanguage;
}

/** Recibo sin estado: mismo consecutivo que la cotización (COT-0001 -> REC-0001). Devuelve la ruta guardada. */
export async function generateAndSaveReceiptPdf(input: ReceiptInput): Promise<string> {
  const receiptNumber = input.quoteNumber.replace(/^COT-/, "REC-");
  const settings = await getSettings();
  const blob = await pdf(
    <ReceiptDocument {...input} receiptNumber={receiptNumber} freelancer={settingsToFreelancerProfile(settings)} />,
  ).toBlob();

  const dir = await clientQuoteDirectory(input.clientName);
  await mkdir(dir, { recursive: true });
  // Sufijo con hora: varios recibos de una misma cotización (anticipo, cuotas) no se pisan.
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  const path = await join(dir, `${receiptNumber} - ${sanitizeFileNamePart(input.clientName)} - ${stamp}.pdf`);
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  return path;
}
