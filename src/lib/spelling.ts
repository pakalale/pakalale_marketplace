import { getCached, setCache } from "@/lib/cache";
import { LIVE_SHOP } from "@/lib/discover";
import { MARKET_WHERE } from "@/lib/markets";
import { prisma } from "@/lib/prisma";

/**
 * "headfones" → "headphones". Only words that match nothing are looked at, and
 * they are compared with words that are really in the catalogue: product, shop,
 * market and category names. The catalogue is small, so this runs here from a
 * list kept for a few minutes. With many thousands of products, move it to
 * PostgreSQL's pg_trgm.
 */

const VOCABULARY_KEY = "spelling:vocabulary";
const VOCABULARY_MS = 5 * 60_000;

interface Vocabulary {
  /** Every word in the catalogue, with how often it appears. */
  words: Map<string, number>;
  /** The ones in names, where search also matches part of a word. Tags and search words only match whole. */
  names: Set<string>;
}

async function vocabulary(): Promise<Vocabulary> {
  const cached = getCached<Vocabulary>(VOCABULARY_KEY);
  if (cached) return cached;
  const [products, categories, shops, markets] = await Promise.all([
    prisma.product.findMany({ where: { isAvailable: true, shop: LIVE_SHOP }, select: { name: true, brand: true, tags: true }, orderBy: { createdAt: "desc" }, take: 5000 }),
    prisma.category.findMany({ where: { isActive: true }, select: { name: true, searchWords: true } }),
    prisma.shop.findMany({ where: LIVE_SHOP, select: { name: true } }),
    prisma.location.findMany({ where: MARKET_WHERE, select: { name: true } }),
  ]);
  const words = new Map<string, number>();
  const names = new Set<string>();
  const add = (text: string | null, inName: boolean) => {
    for (const word of (text ?? "").toLowerCase().split(/[^a-z0-9]+/)) {
      if (word.length < 3 || /^\d+$/.test(word)) continue;
      words.set(word, (words.get(word) ?? 0) + 1);
      if (inName) names.add(word);
    }
  };
  for (const p of products) {
    add(p.name, true);
    add(p.brand, true);
    p.tags.forEach((t) => add(t, false));
  }
  for (const c of categories) {
    add(c.name, true);
    c.searchWords.forEach((w) => add(w, false));
  }
  for (const s of [...shops, ...markets]) add(s.name, true);
  const found = { words, names };
  setCache(VOCABULARY_KEY, found, VOCABULARY_MS);
  return found;
}

/** How a word sounds, roughly: "headfones" and "headphones" come out the same. */
const sound = (word: string) => word.replace(/ph/g, "f").replace(/ck/g, "k").replace(/z/g, "s").replace(/(.)\1+/g, "$1");

/** Letters to add, drop, change or swap to get from one word to the other. */
export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The closest catalogue word, or null when nothing is close enough to be a slip. */
export function closestWord(word: string, words: Map<string, number>): string | null {
  // Short words are too close to too many others to guess at.
  if (word.length < 4 || /\d/.test(word)) return null;
  const slips = (length: number) => (length >= 6 ? 2 : length >= 4 ? 1 : 0);
  const allowed = slips(word.length);
  // "zzzqqq" sounds like two letters, which is one letter away from anything short.
  const soundsLike = sound(word);
  const allowedBySound = slips(soundsLike.length);
  let best: { word: string; distance: number; count: number } | null = null;
  for (const [candidate, count] of words) {
    if (Math.abs(candidate.length - word.length) > allowed + 1) continue;
    // Sounding the same counts as half a letter, so an exact near-miss still wins.
    const bySound = editDistance(soundsLike, sound(candidate));
    const distance = Math.min(editDistance(word, candidate), bySound <= allowedBySound ? bySound + 0.5 : Infinity);
    if (distance > allowed) continue;
    // Two letters out and a different start is another word, not a slip.
    if (distance > 1 && soundsLike[0] !== sound(candidate)[0]) continue;
    if (!best || distance < best.distance || (distance === best.distance && count > best.count)) best = { word: candidate, distance, count };
  }
  return best?.word ?? null;
}

/** The search with its misspelled words put right, or null when there is nothing to put right. */
export async function correctSpelling(searched: string[]): Promise<string[] | null> {
  const { words, names } = await vocabulary();
  const inNames = [...names];
  let changed = false;
  const fixed = searched.map((word) => {
    if (words.has(word) || inNames.some((name) => name.includes(word))) return word;
    const closest = closestWord(word, words);
    if (closest) changed = true;
    return closest ?? word;
  });
  return changed ? fixed : null;
}
