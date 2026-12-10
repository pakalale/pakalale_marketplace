import { isAppleMobile, isInstalledApp } from "@/lib/installPrompt";

/** Browser side of push notifications: turns them on or off for this device. */

/** needs-install: iPhones only allow push for apps on the home screen. */
export type PushStatus = "on" | "off" | "blocked" | "needs-install" | "unsupported";

export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)
  );
}

// Signing out, signing in and the settings switch can overlap. Running them one
// at a time stops a late "off" from undoing a newer "on", and the reverse.
let queue: Promise<unknown> = Promise.resolve();
function inOrder<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

// Remembers who turned push on here. Signing out removes the device, so this is
// how the same person gets it back when they return, and nobody else does.
const wantedKey = (userId: string) => `pakalale-push-on:${userId}`;

function isWanted(userId: string) {
  try {
    return localStorage.getItem(wantedKey(userId)) === "1";
  } catch {
    return false;
  }
}

function setWanted(userId: string, wanted: boolean) {
  try {
    if (wanted) localStorage.setItem(wantedKey(userId), "1");
    else localStorage.removeItem(wantedKey(userId));
  } catch {
    /* storage disabled */
  }
}

function decodeKey(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function usesKey(subscription: PushSubscription, key: Uint8Array) {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, index) => byte === key[index]);
}

async function currentSubscription() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  // Not `serviceWorker.ready`, which never resolves when no worker is registered.
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

async function subscribe() {
  const key = decodeKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!);
  // Returns the existing registration when there is one.
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  // `ready` can wait forever if the worker fails to start, which would also hold up signing out.
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("The service worker did not start")), 10_000)),
  ]);
  const existing = await registration.pushManager.getSubscription();
  if (existing && usesKey(existing, key)) return existing;
  // A subscription made with an old key can't receive our messages.
  await existing?.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

async function saveDevice(subscription: PushSubscription) {
  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(subscription),
  });
  return response.ok;
}

async function removeDevice() {
  const subscription = await currentSubscription();
  if (!subscription) return;
  const { endpoint } = subscription;
  // Unsubscribing in the browser is what guarantees silence: the push service then
  // rejects anything we still send, even if the request to our server fails.
  await Promise.allSettled([
    subscription.unsubscribe(),
    fetch("/api/push/subscribe", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint }),
      keepalive: true,
    }),
  ]);
}

export function getPushStatus(userId: string): Promise<PushStatus> {
  return inOrder(async () => {
    if (!isPushSupported()) {
      return typeof window !== "undefined" && isAppleMobile() && !isInstalledApp() ? "needs-install" : "unsupported";
    }
    if (Notification.permission === "denied") return "blocked";
    if (Notification.permission !== "granted" || !isWanted(userId)) return "off";
    return (await currentSubscription().catch(() => null)) ? "on" : "off";
  });
}

/** Call straight from a tap: browsers block permission requests made on their own. */
export async function enablePush(userId: string): Promise<"enabled" | "blocked" | "dismissed" | "unsupported" | "failed"> {
  if (!isPushSupported()) return "unsupported";
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return permission === "denied" ? "blocked" : "dismissed";
    return await inOrder(async () => {
      if (await saveDevice(await subscribe())) {
        setWanted(userId, true);
        return "enabled";
      }
      // Don't leave the browser "on" when the server doesn't know the device.
      await removeDevice();
      return "failed";
    });
  } catch (error) {
    console.error("Could not turn on push notifications:", error);
    return "failed";
  }
}

/** The settings switch: stays off until the person turns it on again. */
export async function turnOffPush(userId: string) {
  setWanted(userId, false);
  await disablePush();
}

/** Signing out: stops notifications here, but remembers the person's choice. */
export async function disablePush() {
  try {
    await inOrder(removeDevice);
  } catch (error) {
    console.error("Could not turn off push notifications:", error);
  }
}

/**
 * Run when a signed-in person opens the app. Browsers sometimes change a
 * device's address without telling us, so save it again if they want push.
 */
export async function syncPush(userId: string) {
  if (!isPushSupported() || Notification.permission !== "granted") return;
  try {
    await inOrder(async () => {
      if (isWanted(userId)) await saveDevice(await subscribe());
      // Left behind by someone else who used this device.
      else await removeDevice();
    });
  } catch (error) {
    console.error("Could not refresh push notifications:", error);
  }
}
