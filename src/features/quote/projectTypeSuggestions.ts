/** Sugerencias: primero los tipos propios del usuario, luego las ideas que no repitan uno propio. */
export function mergeProjectTypeSuggestions(used: readonly string[], ideas: readonly string[]): string[] {
  const seen = new Set(used.map((type) => type.toLocaleLowerCase("es")));
  return [...used, ...ideas.filter((type) => !seen.has(type.toLocaleLowerCase("es")))];
}
