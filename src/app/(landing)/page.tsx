import { redirect } from "next/navigation";
import { HomePage } from "@/components/home/HomePage";

// The old product-grid home kept its filters in the URL (/?q=, /?category=…).
// Those links now open the product search, which took that grid over.
const STOREFRONT_PARAMS = ["q", "category", "market", "sale", "sort", "page"];

export default async function StorePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  if (STOREFRONT_PARAMS.some((key) => params[key] !== undefined)) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string") query.set(key, value);
    }
    redirect(`/search?${query}`);
  }
  return <HomePage role="guest" />;
}
