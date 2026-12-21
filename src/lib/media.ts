import { prisma } from "@/lib/prisma";
import type { Photo } from "@/lib/photoShape";

/** Keeps a new upload's size and colour. A failure never fails the upload: the photo just shows in a square. */
export async function saveMedia(url: string, width?: number, height?: number, colour?: string | null, hasAlpha = false) {
  if (!width || !height) return;
  const values = { width, height, colour: colour ?? null, hasAlpha };
  try {
    await prisma.media.upsert({ where: { url }, create: { url, ...values }, update: values });
  } catch (error) {
    console.error("[media] couldn't save the photo's size:", error);
  }
}

/** Looks up many photos at once; returns each list with what is known about its photos. */
export async function describePhotos(lists: string[][]): Promise<Photo[][]> {
  const urls = [...new Set(lists.flat())];
  const rows = urls.length
    ? await prisma.media.findMany({ where: { url: { in: urls } }, select: { url: true, width: true, height: true, colour: true, showWhole: true, focusX: true, focusY: true, hasAlpha: true } })
    : [];
  const known = new Map<string, Photo>(
    rows.map(({ focusX, focusY, hasAlpha, ...row }) => [
      row.url,
      { ...row, ...(focusX !== null && focusY !== null ? { focus: [focusX, focusY] as [number, number] } : {}), ...(hasAlpha ? { hasAlpha } : {}) },
    ]),
  );
  return lists.map((list) => list.map((url) => known.get(url) ?? { url }));
}
