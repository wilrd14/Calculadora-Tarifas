/** Número consecutivo legible: 1 -> COT-0001 (pasa de 4 dígitos sin truncar). */
export function formatQuoteNumber(sequence: number): string {
  return `COT-${sequence.toString().padStart(4, "0")}`;
}
