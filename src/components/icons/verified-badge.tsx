import { cn } from "@/lib/utils";

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <img
      src="/verified-badge.svg"
      alt="Verified shop"
      className={cn("pk-verified-badge", className)}
    />
  );
}