"use client";

import { HomePage } from "@/components/home/HomePage";

/** A customer's home: the same feed as the logged-out home, signed in. */
export default function CustomerHomePage() {
  return <HomePage role="customer" />;
}
