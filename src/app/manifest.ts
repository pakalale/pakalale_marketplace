import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    // A fixed id keeps existing installs attached to this app if start_url changes.
    id: "/",
    name: "Pakalale Market",
    short_name: "Pakalale",
    description:
      "Connect with local shops across Lusaka's major trading areas. Find products, compare prices, and support your community.",
    // Signed-in people are sent on from "/" to their own area.
    start_url: "/",
    scope: "/",
    display: "standalone",
    // Brand navy, the same as the icon artwork, so the icon blends into the splash screen.
    background_color: "#002583",
    theme_color: "#002583",
    lang: "en",
    categories: ["shopping", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // Extra padding: Android crops these to a circle or rounded square.
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
