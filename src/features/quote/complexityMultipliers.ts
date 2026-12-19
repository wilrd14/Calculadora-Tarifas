export interface ComplexityMultiplier {
  id: string;
  label: string;
  percent: number;
}

/**
 * Los 5 recargos que venían fijos en código antes de la migración 18. Solo se
 * usan para leer cotizaciones, borradores y plantillas viejas, que guardaban
 * únicamente el id marcado (p. ej. `"rush"`).
 */
export const LEGACY_COMPLEXITY_MULTIPLIERS: ComplexityMultiplier[] = [
  { id: "cloud_infra", label: "Infraestructura cloud / Kubernetes", percent: 15 },
  { id: "compliance", label: "Seguridad y cumplimiento (SOC2, GDPR)", percent: 20 },
  { id: "cicd", label: "CI/CD y pruebas automatizadas", percent: 10 },
  { id: "rush", label: "Entrega urgente (rush)", percent: 25 },
  { id: "ai_ml", label: "IA / Machine learning", percent: 15 },
];

/** Ideas de un clic para la bienvenida: sirven para cualquier oficio. */
export const SURCHARGE_IDEAS: Omit<ComplexityMultiplier, "id">[] = [
  { label: "Entrega urgente", percent: 25 },
  { label: "Fines de semana o feriados", percent: 20 },
  { label: "Revisiones adicionales", percent: 10 },
  { label: "Fuera de horario", percent: 15 },
];

/**
 * Cada cotización guarda una copia (id, nombre, %) de los recargos marcados,
 * para que editar o borrar un recargo no cambie el historial. Los registros
 * viejos traen solo ids: se completan con el catálogo anterior.
 */
export function normalizeMultipliers(raw: unknown): ComplexityMultiplier[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): ComplexityMultiplier[] => {
    if (typeof entry === "string") {
      const legacy = LEGACY_COMPLEXITY_MULTIPLIERS.find(({ id }) => id === entry);
      return legacy ? [legacy] : [];
    }
    if (entry && typeof entry === "object") {
      const { id, label, percent } = entry as Record<string, unknown>;
      if (typeof id === "string" && typeof label === "string" && typeof percent === "number") {
        return [{ id, label, percent }];
      }
    }
    return [];
  });
}

export function sumComplexityMultipliers(multipliers: ComplexityMultiplier[]): number {
  return multipliers.reduce((total, { percent }) => total + percent, 0);
}
