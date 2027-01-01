import { NextRequest, NextResponse } from "next/server";
import cloudinary from "@/lib/cloudinary";
import { getSessionUser } from "@/lib/session";

/**
 * Signed permission to upload one voice note straight from the browser to
 * Cloudinary, avoiding the extra Next.js server hop and base64 inflation.
 */
export async function POST(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: secret } = process.env;
  if (!cloud || !apiKey || !secret) return NextResponse.json({ error: "Voice uploads aren't set up" }, { status: 500 });

  const fields = {
    allowed_formats: "webm,ogg,mp4,m4a,mp3,wav,aac",
    folder: "pakalale/voice/audios",
    overwrite: "false",
    public_id: `voice-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const signature = cloudinary.utils.api_sign_request(fields, secret);
  return NextResponse.json({
    url: `https://api.cloudinary.com/v1_1/${cloud}/video/upload`,
    fields: { ...fields, api_key: apiKey, signature },
  });
}
