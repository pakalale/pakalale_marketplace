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
      // One cart for visitors and customers (Phase 3).
      { source: "/customer/cart", destination: "/cart", permanent: false },
      // Redesign: the public feed is the home page now.
      { source: "/feed", destination: "/", permanent: false },
      // Deals became Promotions; the query string is carried over.
      { source: "/deals", destination: "/promotions", permanent: false },
      // Markets and storefronts are public now. A market link that named a shop
      // (notifications still carry these) opens that shop's storefront.
      { source: "/customer/locations", destination: "/markets", permanent: false },
      // …and one that named a product opens the product page.
      {
        source: "/customer/locations/:market",
        has: [{ type: "query" as const, key: "productId", value: "(?<product>[0-9a-fA-F-]{36})" }],
        destination: "/p/:product",
        permanent: false,
      },
      {
        source: "/customer/locations/:market",
        has: [{ type: "query" as const, key: "shopId", value: "(?<shop>[0-9a-fA-F-]{36})" }],
        destination: "/s/:shop",
        permanent: false,
      },
      { source: "/customer/locations/:market", destination: "/markets/:market", permanent: false },
      // One search page for everyone; the query string is carried over.
      { source: "/customer/search", destination: "/search", permanent: false },
      // The old home's department tiles (src/lib/storeCategories.ts) now have
      // their own category pages. These run before the general rule below.
      ...Object.entries({
        Electronics: "electronics",
        "Computers & Laptops": "laptops",
        "Fashion & Footwear": "fashion",
        Clothing: "fashion",
        "Home & Kitchen": "home-and-kitchen",
        "Beauty & Health": "beauty-and-health",
        "Sports & Outdoor": "sports-and-outdoor",
      }).map(([label, slug]) => ({
        source: "/",
        has: [{ type: "query" as const, key: "category", value: label }],
        destination: `/c/${slug}`,
        permanent: false,
      })),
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
