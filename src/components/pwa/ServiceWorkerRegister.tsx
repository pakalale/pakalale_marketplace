"use client";

import { useEffect } from "react";

/** Registers the service worker behind the offline page (and, later, push notifications). */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // updateViaCache "none": always check the server for a new worker, so fixes reach installed apps.
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((error) => console.error("Service worker registration failed:", error));
  }, []);

  return null;
}
