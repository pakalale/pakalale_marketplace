/** Maps a market slug to its public-folder image path. Falls back to null. */
export function marketImage(slug: string | null | undefined, dbImage?: string | null): string | null {
  if (dbImage && dbImage.trim()) return dbImage;
  const map: Record<string, string> = {
    "city-market": "/city market.jpeg",
    "town-center": "/town center.jpeg",
    "kamwala": "/kamwala.jpeg",
    "comesa": "/comesa.jpeg",
    "soweto-market": "/soweto.webp",
    "lima-tower": "/lima tower.jpeg",
    "kampasa": "/lima tower.jpeg",
  };
  return slug ? map[slug] ?? null : null;
}