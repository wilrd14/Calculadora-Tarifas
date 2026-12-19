import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeProjectTypeSuggestions } from "../src/features/quote/projectTypeSuggestions.ts";

test("los tipos propios van primero y no se repiten con las ideas", () => {
  assert.deepEqual(
    mergeProjectTypeSuggestions(["Boda", "fotografía"], ["Web", "Fotografía"]),
    ["Boda", "fotografía", "Web"],
  );
});
