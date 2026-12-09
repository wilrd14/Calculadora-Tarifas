import { QUOTE_VALIDITY_DAYS } from "../pdf/quoteConditions";
import { addDays } from "../../lib/date";

const WARN_DAYS = 3;
const DAY_MS = 86_400_000;

/** Días (redondeados hacia arriba) que le quedan a la vigencia; <= 0 significa vencida. */
export function daysUntilExpiry(createdAt: string, now: Date = new Date()): number {
  const validUntil = addDays(new Date(createdAt), QUOTE_VALIDITY_DAYS);
  return Math.ceil((validUntil.getTime() - now.getTime()) / DAY_MS);
}

/** Texto del badge para una cotización "Enviada" vencida o por vencer; null si no aplica. */
export function expiryBadge(status: string, createdAt: string, now?: Date) {
  if (status !== "Enviada") return null;
  const days = daysUntilExpiry(createdAt, now);
  if (days <= 0) return { label: "Vencida", expired: true };
  if (days <= WARN_DAYS) {
    return { label: `Vence en ${days} ${days === 1 ? "día" : "días"}`, expired: false };
  }
  return null;
}
