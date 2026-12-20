/**
 * Photos are made smaller on the phone before they upload (prepaid data is
 * dear): turned upright from the camera's rotation tag, the long edge cut to
 * 2048px, and saved again as WebP (JPEG where the browser can't write WebP).
 * Saving again also drops the camera's metadata, GPS location included, so a
 * photo can't reveal where a seller lives.
 *
 * Anything the browser can't open (HEIC outside Safari, GIFs, SVGs) uploads
 * as it is; Cloudinary converts it.
 */
const LONG_EDGE = 2048;
const QUALITY = 0.82;

function encode(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
}

/** True when a PNG or WebP has see-through pixels (a product cut-out). */
function hasAlpha(bitmap: ImageBitmap): boolean {
  const probe = document.createElement("canvas");
  probe.width = Math.min(64, bitmap.width);
  probe.height = Math.min(64, bitmap.height);
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(bitmap, 0, 0, probe.width, probe.height);
  const data = ctx.getImageData(0, 0, probe.width, probe.height).data;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

/** The photo to upload, and whether it has see-through pixels (shown on a light tile). */
export async function shrinkPhoto(file: File): Promise<{ file: File; hasAlpha: boolean }> {
  const asIs = { file, hasAlpha: false };
  if (!/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type) || typeof createImageBitmap !== "function") return asIs;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return asIs;
  }
  try {
    const scale = Math.min(1, LONG_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return asIs;
    const clear = /png|webp/i.test(file.type) && hasAlpha(bitmap);
    // JPEG has no see-through pixels: paint white under a cut-out rather than black.
    if (!clear) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let blob = await encode(canvas, "image/webp");
    // Browsers that can't write WebP hand back a PNG instead.
    if (!blob || blob.type !== "image/webp") blob = await encode(canvas, clear ? "image/png" : "image/jpeg");
    if (!blob) return asIs;
    const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
    return { file: new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "photo"}.${ext}`, { type: blob.type, lastModified: file.lastModified }), hasAlpha: clear };
  } finally {
    bitmap.close();
  }
}
