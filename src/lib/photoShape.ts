/** A photo as the pages get it: its address, and its size and colour once measured. */
export interface Photo {
  url: string;
  width?: number;
  height?: number;
  colour?: string | null;
  showWhole?: boolean;
  /** Where the product is, as the seller tapped it: 0 to 1 from the left and the top. */
  focus?: [number, number];
  /** A cut-out with see-through pixels: fitted on a light tile, never cropped. */
  hasAlpha?: boolean;
}

/** Feed photos keep their own shape between 4:5 and 1.91:1, so one tall screenshot can't fill the feed. */
const TALLEST = 4 / 5;
const WIDEST = 1.91;

/**
 * The shape one photo is shown at, and the crop to ask Cloudinary for when the
 * photo is outside the range. Unmeasured photos (and videos) get a square.
 */
export function feedShape(photo: Photo): { ratio: number; crop?: string } {
  if (!photo.width || !photo.height) return { ratio: 1, crop: "1:1" };
  const own = photo.width / photo.height;
  if (own < TALLEST) return { ratio: TALLEST, crop: "4:5" };
  if (own > WIDEST) return { ratio: WIDEST, crop: "191:100" };
  return { ratio: own };
}

export function isLandscape(photo: Photo): boolean {
  return Boolean(photo.width && photo.height && photo.width / photo.height > 1.05);
}

/**
 * How a photo with a fixed box (a product card, a deal, the product page) is
 * shown, from what is known about it: the seller's point kept in view, a
 * cut-out on a light tile, a "show whole" photo fitted, otherwise Cloudinary's
 * crop around the subject (`crop`, when the box has a fixed shape). Spread the
 * result into Picture.
 */
export function photoLook(info: Photo | null | undefined, crop?: string, box = crop ? ratioOf(crop) : 1) {
  const special = Boolean(info?.focus || info?.hasAlpha || info?.showWhole);
  return {
    crop: special ? undefined : crop,
    focus: info ? focusPosition(info, box) : undefined,
    clear: info?.hasAlpha,
    whole: info?.showWhole,
    colour: info?.colour ?? undefined,
  };
}

/** "15:13" → 15/13. */
export function ratioOf(crop: string): number {
  const [w, h] = crop.split(":").map(Number);
  return w > 0 && h > 0 ? w / h : 1;
}

/**
 * Where to place a photo in a box of the given shape (width / height) so the
 * seller's point sits in the middle, as far as the photo reaches: the
 * `object-position` fractions for a covering photo. Plain percentages would
 * only line the point up with the same spot of the box, which can still cut
 * the product off near an edge.
 */
export function focusPosition(info: Photo, box: number): [number, number] | undefined {
  if (!info.focus) return undefined;
  if (!info.width || !info.height) return info.focus;
  const own = info.width / info.height;
  // The share of the photo's width and height that shows in the box.
  const seenX = own > box ? box / own : 1;
  const seenY = own < box ? own / box : 1;
  const place = (point: number, seen: number) => (seen >= 1 ? 0.5 : Math.min(1, Math.max(0, (point - seen / 2) / (1 - seen))));
  return [place(info.focus[0], seenX), place(info.focus[1], seenY)];
}
