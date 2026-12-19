import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeMultipliers, sumComplexityMultipliers } from "../src/features/quote/complexityMultipliers.ts";

test("los ids viejos se completan con el catálogo anterior y los desconocidos se descartan", () => {
  assert.deepEqual(normalizeMultipliers(["rush", "borrado"]), [
    { id: "rush", label: "Entrega urgente (rush)", percent: 25 },
  ]);
});

test("las copias guardadas se respetan tal cual, aunque el recargo haya cambiado", () => {
  const saved = [{ id: "rush", label: "Urgente", percent: 30 }, { id: "x", label: "Feriados", percent: 20 }];
  assert.deepEqual(normalizeMultipliers(saved), saved);
  assert.equal(sumComplexityMultipliers(normalizeMultipliers(saved)), 50);
  assert.deepEqual(normalizeMultipliers(null), []);
});
