import { useSyncExternalStore } from "react";

/**
 * Data saver: smaller photos, and posts with several photos show one until
 * tapped. Off, on, or (never chosen) following the phone's own data saver,
 * which browsers report as `navigator.connection.saveData`, the same signal
 * as the Save-Data header. Kept on this device, like the theme.
 */
const KEY = "pakalale-data-saver";
const listeners = new Set<() => void>();

/** The widest photo data saver downloads. */
export const DATA_SAVER_WIDTH = 640;

function phoneSavesData(): boolean {
  return Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
}

function read(): boolean {
  try {
    const chosen = localStorage.getItem(KEY);
    if (chosen === "on" || chosen === "off") return chosen === "on";
  } catch {
    // Private mode without storage: follow the phone.
  }
  return phoneSavesData();
}

export function setDataSaver(on: boolean) {
  localStorage.setItem(KEY, on ? "on" : "off");
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => e.key === KEY && fn();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** Off during the server render, so the first paint matches; the real value right after. */
export function useDataSaver(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
