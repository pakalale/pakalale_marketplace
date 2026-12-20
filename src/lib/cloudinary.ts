import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export default cloudinary;

/** Cloudinary lists a photo's colours by share: [["#E9ECF5", 62.1], …]. Anything else is ignored. */
export function mainColour(colors: unknown): string | null {
  const first = Array.isArray(colors) && Array.isArray(colors[0]) ? colors[0][0] : null;
  return typeof first === "string" && /^#[0-9a-f]{6}$/i.test(first) ? first.toLowerCase() : null;
}

/**
 * Upload a file buffer to Cloudinary.
 * Uses upload() instead of upload_stream() for serverless compatibility.
 */
export async function uploadToCloudinary(
  buffer: Buffer,
  options: {
    folder?: string;
    resourceType?: "image" | "video" | "audio" | "raw" | "auto";
    publicId?: string;
    transformation?: Record<string, unknown>;
    filename?: string;
    mimeType?: string;
    /** "authenticated" files open only through a signed link (ID documents). */
    deliveryType?: "upload" | "authenticated";
  } = {}
): Promise<{ url: string; publicId: string; format: string; resourceType: string; width?: number; height?: number; colour: string | null }> {
  const { folder = "pakalale", resourceType = "auto", publicId, transformation, filename, mimeType, deliveryType } = options;

  // Convert buffer to base64 data URI for serverless compatibility
  const base64 = buffer.toString("base64");
  const safeMime = mimeType && mimeType.includes("/") ? mimeType : "application/octet-stream";
  const dataUri = `data:${safeMime};base64,${base64}`;
  const safeFilename = filename?.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filenameId = safeFilename
    ? `${Date.now()}-${resourceType === "raw" ? safeFilename : safeFilename.replace(/\.[^.]+$/, "") || "upload"}`
    : undefined;

  const uploadOptions: Record<string, unknown> = {
    folder,
    resource_type: resourceType === "auto" ? "auto" : resourceType,
    ...(publicId ? { public_id: publicId } : {}),
    ...(transformation ? { transformation } : {}),
    ...(filenameId ? { public_id: filenameId } : {}),
    ...(deliveryType ? { type: deliveryType } : {}),
    // Ask for the main colours, which fill the photo's box while it loads.
    ...(resourceType === "image" ? { colors: true } : {}),
  };

  try {
    const result = await cloudinary.uploader.upload(dataUri, uploadOptions);
    return {
      url: result.secure_url,
      publicId: result.public_id,
      format: result.format,
      resourceType: result.resource_type,
      width: result.width,
      height: result.height,
      colour: mainColour(result.colors),
    };
  } catch (error) {
    console.error("[Cloudinary] Upload error:", error);
    throw error;
  }
}

/**
 * Generate optimized URL for images
 */
export function getOptimizedUrl(
  publicId: string,
  options: {
    width?: number;
    height?: number;
    crop?: string;
    quality?: string | number;
    format?: string;
  } = {}
): string {
  const { width = 800, height = 600, crop = "fill", quality = "auto", format = "auto" } = options;

  return cloudinary.url(publicId, {
    transformation: [{ width, height, crop, quality, format }],
    secure: true,
  });
}

/**
 * Delete a file from Cloudinary
 */
export async function deleteFromCloudinary(publicId: string): Promise<void> {
  await cloudinary.uploader.destroy(publicId);
}
