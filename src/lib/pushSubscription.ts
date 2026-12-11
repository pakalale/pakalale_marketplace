import { z } from "zod";

// Our server sends requests to these addresses, so accept only the browsers' own
// push services. Anything else could point it at a private or hostile server.
const PUSH_HOSTS = ["fcm.googleapis.com", "jmt17.google.com"];
const PUSH_HOST_SUFFIXES = [".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com"];

export function isPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      (PUSH_HOSTS.includes(url.hostname) || PUSH_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix)))
    );
  } catch {
    return false;
  }
}

const base64Url = (bytes: number) =>
  z.string().max(200).regex(/^[A-Za-z0-9_-]+=*$/).refine((value) => Buffer.from(value, "base64url").length === bytes);

const endpoint = z.string().max(2048).refine(isPushEndpoint);

/** The shape of PushSubscription.toJSON() in the browser. */
export const pushSubscriptionSchema = z.object({
  endpoint,
  keys: z.object({ p256dh: base64Url(65), auth: base64Url(16) }),
});

export const pushEndpointSchema = z.object({ endpoint });
