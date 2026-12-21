import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComponentGallery } from "./ComponentGallery";

export const metadata: Metadata = {
  title: "Components",
  robots: { index: false, follow: false },
};

/**
 * Every design-system component in light and dark, for checking the redesign
 * against the design. Development and preview deployments only: production
 * answers 404, so the page never ships to real users.
 */
export default function DevComponentsPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <ComponentGallery />;
}
