import type { ImageLoader } from "next/image";

/**
 * Cloudinary photos are resized and converted on Cloudinary's CDN rather than
 * by Vercel's image optimizer (spec §11 "Images are heavy"): `f_auto` sends
 * WebP or AVIF to browsers that take them, `q_auto` picks the quality, and the
 * width follows the screen, so a phone gets a thumbnail-sized file and the
 * viewer the full one. It also keeps the photos off the Hobby plan's monthly
 * optimizer allowance.
 *
 * Only public image uploads are rewritten. Signed links (`s--…--`, verification
 * papers) would stop working if changed, and videos aren't images.
 */
const UPLOAD = "/image/upload/";

export function isPlainCloudinaryImage(src: string): boolean {
  return src.startsWith("https://res.cloudinary.com/") && src.includes(UPLOAD) && !src.includes("/s--");
}

/** The Cloudinary link with format, quality and (optionally) width chosen by Cloudinary. */
export function cdnUrl(src: string, width?: number, quality?: number): string {
  if (!isPlainCloudinaryImage(src)) return src;
  const t = ["f_auto", quality ? `q_${quality}` : "q_auto", ...(width ? ["c_limit", `w_${width}`] : [])].join(",");
  // A step in front of any the link already has; Cloudinary applies them in turn.
  return src.replace(UPLOAD, `${UPLOAD}${t}/`);
}

const cloudinaryLoader: ImageLoader = ({ src, width, quality }) => cdnUrl(src, width, quality);

/**
 * For a fixed-size next/image that may render on the server (a loader function
 * can't cross into a client component there): the Cloudinary link at twice the
 * box for sharp screens, and `unoptimized` so Next leaves it alone.
 */
export function cdnFixed(src: string, px: number): { src: string; unoptimized?: boolean } {
  return isPlainCloudinaryImage(src) ? { src: cdnUrl(src, px * 2), unoptimized: true } : { src };
}

/**
 * For a box with a fixed shape: Cloudinary crops to it around the subject
 * (g_auto), so the product stays in view and no cut-off pixels are downloaded.
 * `lfill` never enlarges a small photo.
 */
export function cdnCropLoader(src: string | null | undefined, ratio: string, maxWidth?: number): ImageLoader | undefined {
  if (!src || !isPlainCloudinaryImage(src)) return undefined;
  return ({ src: url, width, quality }) =>
    url.replace(UPLOAD, `${UPLOAD}f_auto,${quality ? `q_${quality}` : "q_auto"},c_lfill,g_auto,ar_${ratio},w_${Math.min(width, maxWidth ?? width)}/`);
}

/**
 * For next/image: Cloudinary's resizing for Cloudinary photos, Next's own for
 * the rest. `maxWidth` (data saver) caps what any screen downloads.
 */
export function cdnLoader(src: string | null | undefined, maxWidth?: number): ImageLoader | undefined {
  if (!src || !isPlainCloudinaryImage(src)) return undefined;
  return maxWidth ? ({ src: url, width, quality }) => cdnUrl(url, Math.min(width, maxWidth), quality) : cloudinaryLoader;
}
