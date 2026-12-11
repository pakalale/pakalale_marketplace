import { after } from "next/server";
import webpush, { WebPushError, type RequestOptions } from "web-push";
import { prisma } from "@/lib/prisma";

export interface PushMessage {
  title: string;
  /** Shown on the lock screen, so leave out phone numbers and addresses. */
  body: string;
  /** Page inside the app to open on tap. */
  url?: string;
  /** A new notification replaces an earlier one with the same tag. */
  tag?: string;
  /** Wakes a sleeping phone. Only for things people wait for, like messages and orders. */
  urgent?: boolean;
}

/** How long the push service keeps trying to reach a phone that is off. */
const TTL_SECONDS = 3 * 24 * 60 * 60;
const BATCH_SIZE = 50;

function vapidDetails() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

async function sendPush(userIds: string[], message: PushMessage) {
  const vapid = vapidDetails();
  if (!vapid || !userIds.length) return;

  const devices = await prisma.pushSubscription.findMany({
    where: { userId: { in: userIds } },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  if (!devices.length) return;

  const payload = JSON.stringify({
    title: shorten(message.title, 80),
    body: shorten(message.body, 180),
    url: message.url,
    tag: message.tag,
  });
  const options: RequestOptions = {
    vapidDetails: vapid,
    TTL: TTL_SECONDS,
    urgency: message.urgent ? "high" : "normal",
    timeout: 10_000,
  };

  const gone: string[] = [];
  for (let start = 0; start < devices.length; start += BATCH_SIZE) {
    await Promise.all(
      devices.slice(start, start + BATCH_SIZE).map(async ({ id, endpoint, p256dh, auth }) => {
        try {
          await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, payload, options);
        } catch (error) {
          const status = error instanceof WebPushError ? error.statusCode : undefined;
          // The app was uninstalled or notifications were turned off in the browser.
          if (status === 404 || status === 410) gone.push(id);
          // Never log the endpoint itself: whoever has it can remove the device.
          else console.error(`Push to ${new URL(endpoint).hostname} failed:`, status ?? (error as Error).message);
        }
      })
    );
  }
  if (gone.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
}

/**
 * Send a push once the response is finished, so a slow or failing push service
 * can't delay or break the order or message that caused it.
 */
export function queuePush(userIds: string[], message: PushMessage) {
  const send = () => sendPush(userIds, message).catch((error) => console.error("Push notifications failed:", error));
  try {
    after(send);
  } catch {
    // Called from a script, where there is no request to wait for.
    void send();
  }
}
