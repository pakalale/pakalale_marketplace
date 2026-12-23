/** The same limit /api/upload has for videos. */
export const MAX_VIDEO_MB = 50;

/** Sends a chat video from the phone straight to Cloudinary and returns its address. */
export async function uploadVideo(file: File): Promise<string> {
  const permission = await fetch("/api/upload/video", { method: "POST" });
  if (!permission.ok) throw new Error("Couldn't send the video. Try again.");
  const { url, fields } = (await permission.json()) as { url: string; fields: Record<string, string> };
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  form.append("file", file);
  const res = await fetch(url, { method: "POST", body: form });
  const data = (await res.json().catch(() => null)) as { secure_url?: string } | null;
  if (!res.ok || !data?.secure_url) throw new Error("Couldn't send the video. Try again.");
  return data.secure_url;
}
