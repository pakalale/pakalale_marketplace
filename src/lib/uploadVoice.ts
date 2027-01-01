"use client";

export interface VoiceUploadTicket {
  url: string;
  fields: Record<string, string>;
}

/** Speech-tuned mic constraints: mono + noise cleanup keeps voice notes crisp and small. */
export const VOICE_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
};

/** 24 kbps Opus gives clear speech at ~3 KB/sec (~90 KB for 30s) on mobile data. */
export const VOICE_RECORDER_BITRATE = 24_000;

export function preferredVoiceMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const candidate of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"]) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

/** Creates a speech-optimized MediaRecorder with graceful fallback for older browsers. */
export function createVoiceRecorder(stream: MediaStream): MediaRecorder {
  const mimeType = preferredVoiceMimeType();
  const options: MediaRecorderOptions = {
    ...(mimeType ? { mimeType } : {}),
    audioBitsPerSecond: VOICE_RECORDER_BITRATE,
  };
  try {
    return new MediaRecorder(stream, options);
  } catch {
    return mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  }
}

/** Pre-fetch the direct-upload signature while the user is still speaking. */
export async function prefetchVoiceUploadTicket(): Promise<VoiceUploadTicket | null> {
  try {
    const res = await fetch("/api/upload/voice", { method: "POST" });
    if (!res.ok) return null;
    return (await res.json()) as VoiceUploadTicket;
  } catch {
    return null;
  }
}

/**
 * Uploads a recorded voice blob straight to Cloudinary when possible, falling
 * back to /api/upload if direct upload is unavailable.
 */
export async function uploadVoice(
  blob: Blob,
  ticketPromise?: Promise<VoiceUploadTicket | null>
): Promise<string> {
  const rawType = blob.type || "audio/webm";
  const ext = rawType.includes("mp4") ? "m4a" : rawType.includes("ogg") ? "ogg" : "webm";
  const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: rawType });

  const ticket = (await ticketPromise) ?? (await prefetchVoiceUploadTicket());
  if (ticket) {
    try {
      const form = new FormData();
      for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value);
      form.append("file", file);
      const direct = await fetch(ticket.url, { method: "POST", body: form });
      const data = (await direct.json().catch(() => null)) as { secure_url?: string } | null;
      if (direct.ok && data?.secure_url) return data.secure_url;
    } catch {
      // Fall back to the server upload route below.
    }
  }

  const form = new FormData();
  form.append("file", file);
  form.append("folder", "pakalale/voice");
  form.append("type", "audio");
  const fallback = await fetch("/api/upload", { method: "POST", body: form });
  if (!fallback.ok) throw new Error("Couldn't send the voice note. Try again.");
  const { url } = (await fallback.json()) as { url: string };
  return url;
}
