/**
 * The one category a shop is shown under, on its page, in its market, on
 * orders and in Saved: the first thing the shop picked under "What you sell"
 * in Shop settings. Only a shop that never picked one falls back to what most
 * of its products are.
 */
export function mainCategory(specialties: string[], productCategories: string[] = []): string | null {
  return specialties.find((s) => s.trim() !== "") ?? productCategories[0] ?? null;
}
