import { z } from "zod";
import type { Currency } from "../../lib/currency";
import { normalizeMultipliers } from "./complexityMultipliers";
import {
  DEFAULT_ESTIMATED_DELIVERY,
  DEFAULT_PAYMENT_TERMS,
} from "../pdf/quoteConditions";

export const PROJECT_TYPES = [
  "Web",
  "Web App",
  "App Móvil",
  "Escritorio",
  "Web + Escritorio",
  "SaaS",
  "E-commerce",
  "CRM",
  "API / Integración",
  "Automatización",
  "IA",
  "Otro",
] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const COMPLEXITY_LEVELS = ["Personalizado", "Baja", "Media", "Alta"] as const;
export type ComplexityLevel = (typeof COMPLEXITY_LEVELS)[number];

/** Horas sugeridas por nivel de complejidad; el usuario puede editarlas luego. */
export const COMPLEXITY_HOURS: Record<
  Exclude<ComplexityLevel, "Personalizado">,
  number
> = {
  Baja: 4,
  Media: 10,
  Alta: 20,
};

// Fallback síncrono usado solo hasta que `QuoteForm` carga la Configuración
// guardada (`features/settings/db.ts`) y sobreescribe estos dos campos.
export const DEFAULT_HOURLY_RATE = 25;
export const DEFAULT_CURRENCY: Currency = "USD";

export const quoteItemSchema = z.object({
  name: z.string().min(1, "Ingresa un nombre"),
  complexity: z.enum(COMPLEXITY_LEVELS),
  hours: z.coerce.number().min(0.25, "Debe ser mayor a 0"),
});

export const additionalChargeSchema = z.object({
  name: z.string().min(1, "Ingresa un nombre"),
  amount: z.coerce.number().min(0, "No puede ser negativo"),
});

export const quoteExchangeRateSchema = z.object({
  rate: z.number().positive(),
  source: z.string(),
  effectiveDate: z.string().nullable(),
  side: z.enum(["buy", "sell"]).nullable(),
  variationPercent: z.number().nullable(),
});

export const quoteFormSchema = z.object({
  clientName: z.string().min(1, "Ingresa el cliente o la empresa"),
  clientContact: z.string(),
  projectName: z.string().min(1, "Ingresa el nombre del proyecto"),
  // Texto libre: cada usuario usa los tipos de su oficio (ver projectTypes.ts).
  projectType: z.string().trim().min(1, "Escribe o elige el tipo de proyecto").max(60, "Máximo 60 caracteres"),
  description: z.string(),
  items: z.array(quoteItemSchema).min(1, "Agrega al menos una funcionalidad"),
  hourlyRate: z.coerce.number().min(0, "No puede ser negativo"),
  /**
   * Copia (id, nombre, %) de los recargos marcados. El nombre del campo es
   * histórico: antes guardaba solo ids, y así sigue en borradores y plantillas.
   */
  complexityMultiplierIds: z.preprocess(
    normalizeMultipliers,
    z.array(z.object({ id: z.string(), label: z.string(), percent: z.number() })),
  ),
  additionalCharges: z.array(additionalChargeSchema),
  discountPercent: z.coerce.number().min(0, "No puede ser negativo").max(100, "Máximo 100%"),
  currency: z.enum(["DOP", "USD"]),
  /** Idioma del PDF (cotización y recibo). `.default` para borradores/filas viejas sin el campo. */
  language: z.enum(["es", "en"]).default("es"),
  paymentTerms: z.string(),
  estimatedDelivery: z.string(),
  /** % del total que se paga al aceptar. `.default` para que borradores/filas viejas sin el campo sigan siendo válidos. */
  downPaymentPercent: z.coerce.number().min(0, "No puede ser negativo").max(100, "Máximo 100%").default(0),
  /** Cuotas mensuales iguales para el resto (1 = sin fraccionar). */
  installments: z.coerce.number().int("Debe ser un número entero").min(1, "Mínimo 1").max(12, "Máximo 12").default(1),
  /** Métodos de pago y datos de transferencia de esta cotización (prellenados desde Configuración, editables). */
  paymentMethods: z.string().default(""),
  transferDetails: z.string().default(""),
  exchangeRate: quoteExchangeRateSchema.optional(),
  revisionOf: z.string().min(1).optional(),
});

// z.coerce.number() makes the schema's input type differ from its output type
// (input: unknown, output: number) — react-hook-form needs both: `QuoteFormInput`
// is what the form fields hold before validation, `QuoteFormValues` is what
// `onSubmit` receives after `zodResolver` parses it.
export type QuoteFormValues = z.output<typeof quoteFormSchema>;
export type QuoteFormInput = z.input<typeof quoteFormSchema>;

export const emptyQuoteItem: QuoteFormValues["items"][number] = {
  name: "",
  complexity: "Personalizado",
  hours: 1,
};

export const emptyAdditionalCharge: QuoteFormValues["additionalCharges"][number] =
  {
    name: "",
    amount: 0,
  };

export const defaultQuoteFormValues: QuoteFormInput = {
  clientName: "",
  clientContact: "",
  projectName: "",
  projectType: "",
  description: "",
  items: [emptyQuoteItem],
  hourlyRate: DEFAULT_HOURLY_RATE,
  complexityMultiplierIds: [],
  additionalCharges: [],
  discountPercent: 0,
  currency: DEFAULT_CURRENCY,
  language: "es",
  paymentTerms: DEFAULT_PAYMENT_TERMS,
  estimatedDelivery: DEFAULT_ESTIMATED_DELIVERY,
  downPaymentPercent: 0,
  installments: 1,
  paymentMethods: "",
  transferDetails: "",
};
