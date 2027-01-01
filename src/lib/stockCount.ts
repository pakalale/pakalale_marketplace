/**
 * Whether a product's stock is counted. Services and products the shop sells
 * without a count ("Track stock" off) never sell out: checkout neither checks
 * nor takes their stock, and buyers see no stock line. Buyer-facing data calls
 * this "isService", which every buyer page already reads as "no stock count".
 */
export function countsStock(p: { isService: boolean; trackStock: boolean }) {
  return !p.isService && p.trackStock;
}

/** The most of one uncounted product a cart line may hold. */
export const UNCOUNTED_MAX = 99;

/** At or below this, buyers read "Only 3 left". */
export const LOW_STOCK = 5;

/**
 * Stock in words. `of` names the version it counts ("White"), so it doesn't
 * read as the product's total. Above 99 the number says nothing useful (shops
 * type 999 for "always"), so it is left out.
 */
export function stockWords(stock: number, { lowAt = LOW_STOCK, of }: { lowAt?: number; of?: string | null } = {}): string {
  const inVersion = of ? ` in ${of}` : "";
  if (!Number.isFinite(stock) || stock <= 0) return `Sold out${inVersion}`;
  if (stock <= lowAt) return `Only ${stock} left${inVersion}`;
  if (stock > 99) return `In stock${inVersion}`;
  return of ? `${stock} left${inVersion}` : `${stock} in stock`;
}
