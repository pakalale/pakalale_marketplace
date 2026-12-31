import { useSyncExternalStore } from "react";

export type DeviceWord = "phone" | "device";

/** "phone" on a phone, "device" on computers and tablets: "Saved on this phone". */
export function deviceWord(): DeviceWord {
  if (typeof window === "undefined") return "device";
  const touch = window.matchMedia("(pointer: coarse)").matches;
  return touch && Math.min(window.screen.width, window.screen.height) < 600 ? "phone" : "device";
}

const never = () => () => {};

/** The same word for text on the page; the server says "device", which is right everywhere. */
export function useDeviceWord(): DeviceWord {
  return useSyncExternalStore(never, deviceWord, () => "device" as const);
}
