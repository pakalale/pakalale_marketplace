/** Markets whose address changed, old to new. Old links keep opening. */
const RENAMED: Record<string, string> = { kampasa: "lima-tower" };

/**
 * Every address a market link may have used. Both ways round, so links work
 * whether or not the market's row in the database has its new address yet;
 * the page then sends people to the address the row has.
 */
export function marketSlugs(slug: string): string[] {
  const old = Object.keys(RENAMED).filter((key) => RENAMED[key] === slug);
  return [slug, ...(RENAMED[slug] ? [RENAMED[slug]] : []), ...old];
}
