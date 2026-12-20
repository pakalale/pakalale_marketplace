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
