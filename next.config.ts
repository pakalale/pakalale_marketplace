import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['paging-undermost-ultra.ngrok-free.dev'],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
  async headers() {
    return [
      {
        // A cached service worker would keep installed apps on an old version.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/checkout", destination: "/customer/checkout", permanent: false },
      // Redesign: the public feed is the home page now.
      { source: "/feed", destination: "/", permanent: false },
      // The old product-grid home kept its filters in the URL; those links now
      // open search, which took the grid over. The query string is carried over.
      ...["q", "category", "market", "sale", "sort", "page"].map((key) => ({
        source: "/",
        has: [{ type: "query" as const, key }],
        destination: "/search",
        permanent: false,
      })),
    ];
  },
};

export default nextConfig;
