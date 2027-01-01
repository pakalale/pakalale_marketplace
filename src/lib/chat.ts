import { isProductVideo } from "@/lib/product";

// What the server writes for a location, so previews can say so instead of showing the link.
const LOCATION = /^(?:My|Shop) location: https:\/\/www\.google\.com\/maps\//;

export const locationText = (at: { lat: number; lng: number }, shop: boolean) =>
  `${shop ? "Shop" : "My"} location: https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}`;

export function getMessageReplyPreview(content: string, type: string): string {
  if (type === "voice") return "Voice message";
  if (type === "file") return "File";
  if (type === "image") return isProductVideo(content) ? "Video" : "Photo";

  if (LOCATION.test(content)) return "Sent a location";

  const preview = content.replace(/\s+/g, " ").trim();
  return preview.length > 140 ? `${preview.slice(0, 140).trimEnd()}…` : preview;
}
