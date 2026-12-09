import { formatCurrency, type Currency } from "../../lib/currency";
import { addDays, formatDateDMY } from "../../lib/date";
import { QUOTE_VALIDITY_DAYS } from "../pdf/quoteConditions";

interface ShareMessageInput {
  clientName: string;
  quoteNumber: string;
  projectName: string;
  total: number;
  currency: Currency;
  createdAt: string;
  freelancerName?: string;
}

/** Texto listo para pegar en WhatsApp/correo; sin firma si no hay nombre del freelancer. */
export function buildShareMessage(input: ShareMessageInput): string {
  const validUntil = formatDateDMY(addDays(new Date(input.createdAt), QUOTE_VALIDITY_DAYS));
  const lines = [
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
