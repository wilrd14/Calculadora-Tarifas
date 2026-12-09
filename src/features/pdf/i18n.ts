import { formatDateDMY } from "../../lib/date";

export const LANGUAGES = ["es", "en"] as const;
export type PdfLanguage = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<PdfLanguage, string> = { es: "Español", en: "English" };

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** es: DD/MM/AAAA; en: "Dec 9, 2026" (no ambiguo). */
export function formatPdfDate(date: Date, lang: PdfLanguage): string {
  return lang === "en"
    ? `${MONTHS_EN[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
    : formatDateDMY(date);
}

// Solo ASCII en los textos en inglés (bug de fuentes del PDF, ver CLAUDE.md).
const es = {
  quote: "Cotización",
  quoteTitle: "Cotización",
  receiptTitle: "RECIBO",
  preparedFor: "Preparada para",
  issuedOn: "Emitida el",
  validUntil: "Válida hasta el",
  revisionOf: "Revisión de",
  quoteTotal: "Total de la cotización",
  estimatedDelivery: "Entrega estimada",
  paymentTerms: "Forma de pago",
  paymentMethods: "Métodos de pago",
  transfer: "Transferencia",
  issuedBy: "Emitida por",
  clientContact: "Contacto del cliente",
  scope: "Alcance del proyecto",
  projectType: "Tipo de proyecto",
  featureModule: "Funcionalidad / módulo",
  hours: "Horas",
  ratePerHour: "Tarifa/h",
  amount: "Importe",
  complexity: "Complejidad",
  priceBreakdown: "Desglose del precio",
  labor: "Mano de obra",
  complexitySurcharge: "Recargo por complejidad",
  subtotalBeforeDiscount: "Subtotal antes de descuento",
  discount: "Descuento",
  total: "Total",
  paymentSchedule: "Calendario de pagos",
  payment: "Pago",
  date: "Fecha",
  monthAmount: "Monto",
  downPayment: "Anticipo",
  installment: (i: string, n: string) => `Cuota ${i} de ${n}`,
  page: (n: number, total: number) => `Página ${n} de ${total}`,
  // Recibo
  receivedFrom: "Recibido de",
  receipt: "Recibo",
  paymentDate: "Fecha de pago",
  issuedByReceipt: "Emitido por",
  client: "Cliente",
  amountReceived: "Monto recibido",
  concept: "Concepto",
  previousPayments: "Pagos anteriores",
  pendingBalance: "Saldo pendiente",
  paymentMethod: "Método de pago",
  docLang: "es-DO",
  complexityLevels: { Baja: "Baja", Media: "Media", Alta: "Alta" } as Record<string, string>,
  multipliers: {} as Record<string, string>,
  projectTypes: {} as Record<string, string>,
};

const en: typeof es = {
  quote: "Quote",
  quoteTitle: "Quote",
  receiptTitle: "RECEIPT",
  preparedFor: "Prepared for",
  issuedOn: "Issued on",
  validUntil: "Valid until",
  revisionOf: "Revision of",
  quoteTotal: "Quote total",
  estimatedDelivery: "Estimated delivery",
  paymentTerms: "Payment terms",
  paymentMethods: "Payment methods",
  transfer: "Bank transfer",
  issuedBy: "Issued by",
  clientContact: "Client contact",
  scope: "Project scope",
  projectType: "Project type",
  featureModule: "Feature / module",
  hours: "Hours",
  ratePerHour: "Rate/h",
  amount: "Amount",
  complexity: "Complexity",
  priceBreakdown: "Price breakdown",
  labor: "Labor",
  complexitySurcharge: "Complexity surcharge",
  subtotalBeforeDiscount: "Subtotal before discount",
  discount: "Discount",
  total: "Total",
  paymentSchedule: "Payment schedule",
  payment: "Payment",
  date: "Date",
  monthAmount: "Amount",
  downPayment: "Down payment",
  installment: (i, n) => `Installment ${i} of ${n}`,
  page: (n, total) => `Page ${n} of ${total}`,
  receivedFrom: "Received from",
  receipt: "Receipt",
  paymentDate: "Payment date",
  issuedByReceipt: "Issued by",
  client: "Client",
  amountReceived: "Amount received",
  concept: "Description",
  previousPayments: "Previous payments",
  pendingBalance: "Outstanding balance",
  paymentMethod: "Payment method",
  docLang: "en-US",
  complexityLevels: { Baja: "Low", Media: "Medium", Alta: "High" },
  multipliers: {
    cloud_infra: "Cloud infrastructure / Kubernetes",
    compliance: "Security and compliance (SOC2, GDPR)",
    cicd: "CI/CD and automated testing",
    rush: "Rush delivery",
    ai_ml: "AI / Machine learning",
  },
  projectTypes: {
    "App Móvil": "Mobile App",
    Escritorio: "Desktop",
    "Web + Escritorio": "Web + Desktop",
    "API / Integración": "API / Integration",
    Automatización: "Automation",
    IA: "AI",
    Otro: "Other",
  },
};

export function pdfText(lang: PdfLanguage) {
  return lang === "en" ? en : es;
}

/** Traduce las etiquetas que genera `calculatePaymentSchedule` ("Anticipo", "Cuota 1 de 3"). */
export function scheduleLabel(label: string, lang: PdfLanguage): string {
  const t = pdfText(lang);
  const match = /^Cuota (\d+) de (\d+)$/.exec(label);
  if (match) return t.installment(match[1], match[2]);
  return label === "Anticipo" ? t.downPayment : label;
}
