import { NextRequest, NextResponse } from "next/server";
import cloudinary from "@/lib/cloudinary";
import { getSessionUser } from "@/lib/session";

/**
 * Permission to upload one chat video straight from the phone to Cloudinary.
 * Vercel refuses request bodies over 4.5 MB, so a video can't pass through
 * /api/upload. The signature covers the folder, the file's name and the
 * allowed formats, and can't replace a file that is already there.
 */
export async function POST(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Please sign in", code: "AUTH_REQUIRED" }, { status: 401 });
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: secret } = process.env;
  if (!cloud || !apiKey || !secret) return NextResponse.json({ error: "Video uploads aren't set up" }, { status: 500 });

  const fields = {
    allowed_formats: "mp4,mov,m4v,webm,3gp,mkv",
    folder: "pakalale/chat/videos",
    overwrite: "false",
    public_id: crypto.randomUUID(),
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const signature = cloudinary.utils.api_sign_request(fields, secret);
  return NextResponse.json({
    url: `https://api.cloudinary.com/v1_1/${cloud}/video/upload`,
    fields: { ...fields, api_key: apiKey, signature },
  });
}
