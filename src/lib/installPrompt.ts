/** Chrome, Edge and Samsung Internet only, so it is missing from TypeScript's DOM types. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __installPromptEvent?: BeforeInstallPromptEvent;
  }
}

/**
 * Inlined in <head>: the browser can offer installation before React has
 * loaded, and it doesn't repeat the offer for late listeners.
 */
export const installCaptureScript = `
window.addEventListener("beforeinstallprompt", function (event) {
  event.preventDefault();
  window.__installPromptEvent = event;
});
`;

/**
 * How this visitor can install the app:
 * - native: our button opens the browser's own install window
 * - ios / manual: the browser has no install button, so we show the steps
 * - in-app: a browser inside Facebook, WhatsApp etc. that can't install
 * - null: already in the installed app, or installing isn't possible
 */
export type InstallMode = "native" | "ios" | "manual" | "in-app" | null;

const IN_APP_BROWSER = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Snapchat|TikTok|musical_ly|BytedanceWebview|Twitter|LinkedInApp|; wv\)/i;

export function isInstalledApp() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // Safari's own flag for apps opened from the home screen.
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isAppleMobile() {
  // iPads report themselves as Macs, but no Mac has a touchscreen.
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function getInstallMode(hasPromptEvent: boolean): InstallMode {
  if (isInstalledApp()) return null;
  if (hasPromptEvent) return "native";
  if (IN_APP_BROWSER.test(navigator.userAgent)) return "in-app";
  if (isAppleMobile()) return "ios";
  // Chrome stays silent when the app is already installed, so only show manual
  // steps in Android browsers that never make the offer, such as Firefox.
  if (/Android/i.test(navigator.userAgent) && !("onbeforeinstallprompt" in window)) return "manual";
  return null;
}

const SNOOZE_KEY = "pakalale-install-snoozed-until";
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

export function isInstallSnoozed() {
  try {
    const until = localStorage.getItem(SNOOZE_KEY);
    return until === "forever" || Number(until) > Date.now();
  } catch {
    // Without storage "Not now" can't be remembered, so don't ask on every visit.
    return true;
  }
}

export function snoozeInstall(forever = false) {
  try {
    localStorage.setItem(SNOOZE_KEY, forever ? "forever" : String(Date.now() + SNOOZE_MS));
  } catch {
    /* storage disabled */
  }
}

const NO_POPUP_PATHS = [
  // Signing in and paying shouldn't be interrupted.
  "/login", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/google-done", "/customer/checkout",
  // Staff tools and delivery tracking links.
  "/admin", "/chickenpoop", "/track",
  // These have a message box fixed to the bottom, where the popup goes.
  "/customer/chat", "/shop/chat", "/post",
];

export function allowsInstallPopup(pathname: string) {
  return !NO_POPUP_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
