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
    return [{ source: "/checkout", destination: "/customer/checkout", permanent: false }];
  },
};

export default nextConfig;
