"use client";

import { LucideProvider } from "lucide-react";

/**
 * Every Lucide icon in the app draws at the design's 1.75 stroke unless a
 * component passes its own strokeWidth.
 */
export function IconProvider({ children }: { children: React.ReactNode }) {
  return <LucideProvider strokeWidth={1.75}>{children}</LucideProvider>;
}
