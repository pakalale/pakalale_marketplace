import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandLogoProps {
  className?: string;
  priority?: boolean;
  alt?: string;
}

/**
 * Renders the Pakalale logo preserving its natural 3:2 aspect ratio (1536x1024)
 * and swaps to the light-ink dark-surface variant when `.dark` is active.
 */
export default function BrandLogo({
  className,
  priority = false,
  alt = "Pakalale Market",
}: BrandLogoProps) {
  const sharedClass = cn(
    "h-8 w-auto max-w-full shrink-0 self-start object-contain",
    className
  );

  return (
    <>
      <Image
        src="/logo.png"
        alt={alt}
        width={1536}
        height={1024}
        priority={priority}
        className={cn("block dark:hidden", sharedClass)}
      />
      <Image
        src="/brand/logo-dark.webp"
        alt={alt}
        width={1536}
        height={1024}
        priority={priority}
        className={cn("hidden dark:block", sharedClass)}
      />
    </>
  );
}
