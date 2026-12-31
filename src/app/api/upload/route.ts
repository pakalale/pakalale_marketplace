import { after, NextRequest, NextResponse } from "next/server";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { saveMedia } from "@/lib/media";
import { getSessionUser } from "@/lib/session";
import { broadcast } from "@/lib/realtime/server";
import { uploadTopic } from "@/lib/realtime/topics";

export const maxDuration = 60; // Vercel: allow up to 60s for large uploads

/**
 * POST /api/upload
 * Upload files to Cloudinary. Works on Vercel, Render, and standalone.
 */
export async function POST(request: NextRequest) {
  let sessionId: string | null = null;
  try {
    const session = await getSessionUser(request);
    if (!session) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    sessionId = session.id;

    const contentLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 52 * 1024 * 1024) {
      return NextResponse.json({ error: "Upload request is too large" }, { status: 413 });
    }

    const formData = await request.formData();
    const fileValue = formData.get("file");
    const file = fileValue instanceof File ? fileValue : null;
    const folder = (formData.get("folder") as string) || "pakalale";
    const resourceType = (formData.get("type") as string) || "auto";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    // Validate Cloudinary config
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY) {
      return NextResponse.json({ error: "Cloudinary not configured" }, { status: 500 });
    }

    // Determine the correct resource type. The client usually sends "auto", so
    // the file's MIME type has to be inspected before the size limit is applied.
    const isPdf = file.type.toLowerCase() === "application/pdf" || /\.pdf$/i.test(file.name);
    let detectedType: "image" | "video" | "audio" | "raw" | "auto" = "auto";
    if (isPdf) {
      detectedType = "raw";
    } else if (resourceType === "video" || file.type.startsWith("video/")) {
      detectedType = "video";
    } else if (resourceType === "audio" || file.type.startsWith("audio/")) {
      detectedType = "audio";
    } else if (resourceType === "image" || file.type.startsWith("image/")) {
      detectedType = "image";
    }

    // Validate file size (max 50MB for video, 10MB for images/audio)
    const maxSize = detectedType === "video" ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > maxSize) {
      return NextResponse.json(
        { error: `File too large. Max size: ${detectedType === "video" ? "50MB" : "10MB"}` },
        { status: 400 }
      );
    }

    // Convert file to buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Subfolder based on type
    const uploadCategory =
      detectedType === "auto"
        ? "misc"
        : detectedType === "raw"
        ? "documents"
        : `${detectedType}s`;
    const subFolder = `${folder}/${uploadCategory}`;

    // Apply transformations based on type
    let transformation: Record<string, unknown> | undefined;
    if (detectedType === "image") {
      transformation = {
        quality: "auto",
        fetch_format: "auto",
      };
    }

    // Cloudinary only supports "image", "video", and "raw" resource types.
    // Audio files must be uploaded as "video".
    const cloudinaryType: "image" | "video" | "raw" | "auto" =
      detectedType === "audio" ? "video" : detectedType;

    const result = await uploadToCloudinary(buffer, {
      folder: subFolder,
      resourceType: cloudinaryType,
      transformation,
      filename: file.name,
      mimeType: file.type,
    });

    // The phone found see-through pixels while shrinking the photo; only a display hint.
    if (result.resourceType === "image") await saveMedia(result.url, result.width, result.height, result.colour, formData.get("hasAlpha") === "true");

    // Broadcast upload completion after response returns so callers don't wait on realtime fan-out.
    if (sessionId) {
      const payload = {
        url: result.url,
        publicId: result.publicId,
        format: result.format,
        resourceType: result.resourceType,
      };
      const notify = () => broadcast(uploadTopic(sessionId!), "upload_completed", payload).catch(() => undefined);
      try {
        after(notify);
      } catch {
        void notify();
      }
    }

    return NextResponse.json({
      url: result.url,
      publicId: result.publicId,
      format: result.format,
      resourceType: result.resourceType,
      width: result.width,
      height: result.height,
    });
  } catch (error) {
    console.error("[Upload API] Error:", error);
    const message = error instanceof Error ? error.message : "Upload failed";
    if (sessionId) {
      await broadcast(uploadTopic(sessionId), "upload_failed", { message });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
