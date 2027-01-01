import { formatMoney } from "@/lib/format";

/** "K650", "K 1,200.50", "ZMW 650", "650 kwacha". */
const PRICE = /\b(?:zmw|k)\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\w,]*\d|\w)|\b(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s?kwacha\b/gi;

/** Every price written in a post's text, in kwacha, without repeats. */
export function pricesInText(text: string): number[] {
  const found = new Set<number>();
  for (const m of text.matchAll(PRICE)) found.add(Number(`${(m[1] ?? m[3]).replace(/,/g, "")}${m[2] ?? m[4] ?? ""}`));
  return [...found];
}

/**
 * Tells the shop when its words name a price the product doesn't sell at, so a
 * buyer never reads two prices for one thing. Only a warning: "3 for K100" and
 * "free delivery over K500" are fine to post.
 */
export function priceMismatch(text: string, price: number, normalPrice?: number | null): string | null {
  const allowed = [price, ...(normalPrice ? [normalPrice, normalPrice - price] : [])].map((n) => Math.round(n * 100));
  const other = pricesInText(text).find((n) => !allowed.includes(Math.round(n * 100)));
  return other === undefined ? null : `Your text says ${formatMoney(other)}, but buyers pay ${formatMoney(price)}. Check it before you post.`;
}
