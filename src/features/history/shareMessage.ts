import { formatCurrency, type Currency } from "../../lib/currency";
import { addDays } from "../../lib/date";
import { formatPdfDate, type PdfLanguage } from "../pdf/i18n";
import { QUOTE_VALIDITY_DAYS } from "../pdf/quoteConditions";

interface ShareMessageInput {
  clientName: string;
  quoteNumber: string;
  projectName: string;
  total: number;
  currency: Currency;
  createdAt: string;
  freelancerName?: string;
  language?: PdfLanguage;
}

/** Texto listo para pegar en WhatsApp/correo; sin firma si no hay nombre del freelancer. */
export function buildShareMessage(input: ShareMessageInput): string {
  const en = input.language === "en";
  const validUntil = formatPdfDate(addDays(new Date(input.createdAt), QUOTE_VALIDITY_DAYS), en ? "en" : "es");
  const lines = en ? [
    `Hi ${input.clientName},`,
    "",
    `I am sharing quote ${input.quoteNumber} for the project "${input.projectName}".`,
    `Total: ${formatCurrency(input.total, input.currency)}`,
    `Valid until ${validUntil} (${QUOTE_VALIDITY_DAYS} days).`,
    "",
    "Looking forward to your feedback.",
  ] : [
    `Hola ${input.clientName},`,
    "",
    `Te comparto la cotización ${input.quoteNumber} del proyecto "${input.projectName}".`,
    `Total: ${formatCurrency(input.total, input.currency)}`,
    `Vigencia: hasta el ${validUntil} (${QUOTE_VALIDITY_DAYS} días).`,
    "",
    "Quedo atento a tus comentarios.",
  ];
  if (input.freelancerName) lines.push("", input.freelancerName);
  return lines.join("\n");
}
