import { HomePage } from "@/components/home/HomePage";

// Old /?q= and /?category= links are sent to /search by next.config.ts.
export default function StorePage() {
  return <HomePage role="guest" />;
}
