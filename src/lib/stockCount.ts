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
