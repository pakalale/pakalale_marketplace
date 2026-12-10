/** Browser side of push notifications: turns them on or off for this device. */

export type EnablePushResult = "enabled" | "blocked" | "dismissed" | "unsupported" | "failed";

export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window &&
    Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)
  );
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

export async function isPushEnabled() {
  if (!isPushSupported() || Notification.permission !== "granted") return false;
  return (await currentSubscription().catch(() => null)) !== null;
}

/** Call from a tap: browsers ignore or block permission requests made on their own. */
export async function enablePush(): Promise<EnablePushResult> {
  if (!isPushSupported()) return "unsupported";
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return permission === "denied" ? "blocked" : "dismissed";

    const key = decodeKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!);
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    // A subscription made with an old key can't receive our messages.
    if (subscription && !usesKey(subscription, key)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });

    const response = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription),
    });
    if (!response.ok) {
      // Don't leave the browser "on" when the server doesn't know the device.
      await subscription.unsubscribe();
      return "failed";
    }
    return "enabled";
  } catch (error) {
    console.error("Could not turn on push notifications:", error);
    return "failed";
  }
}

/**
 * Stops notifications on this device. Unsubscribing in the browser is what
 * guarantees it: the push service then rejects anything we still send, even if
 * the request to our server fails.
 */
export async function disablePush() {
  try {
    const subscription = await currentSubscription();
    if (!subscription) return;
    const { endpoint } = subscription;
    await Promise.allSettled([
      subscription.unsubscribe(),
      fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
        keepalive: true,
      }),
    ]);
  } catch (error) {
    console.error("Could not turn off push notifications:", error);
  }
}
