import Image from "next/image";
import { cn } from "@/lib/utils";

type LogoVariant = "mark" | "full";
/** "auto" follows the theme; "light"/"dark" force the file for a fixed ground (a navy band). */
type LogoGround = "auto" | "light" | "dark";

interface LogoProps {
  /**
   * "mark" (PM with the cart) is the logo everywhere under 96px tall: 28px in
   * the phone top bar, 32px in the sidebar. "full" (mark + words) is only for
   * 96px and up (sign-in, splash, desktop logged-out home), where its words
   * can still be read.
   */
  variant?: LogoVariant;
  ground?: LogoGround;
  /** Display height in px. next/image serves a file sized for it (1x and 2x). */
  height?: number;
  className?: string;
  priority?: boolean;
  alt?: string;
}

// The large source files; next/image resizes them to the displayed size.
const FILES = {
  mark: { light: "/brand/pakalale-mark-on-light.png", dark: "/brand/pakalale-mark-on-dark.png", ratio: 1294 / 559 },
  full: { light: "/brand/pakalale-logo-full-on-light.png", dark: "/brand/pakalale-logo-full-on-dark.png", ratio: 1406 / 860 },
} as const;

export default function Logo({
  variant = "mark",
  ground = "auto",
  height,
  className,
  priority = false,
  alt = "Pakalale",
}: LogoProps) {
  const file = FILES[variant];
  const h = height ?? (variant === "mark" ? 28 : 96);
  const w = Math.round(h * file.ratio);
  const imageClass = cn("max-w-full shrink-0 object-contain", className);
  const style = { height: h, width: "auto" } as const;

  if (ground !== "auto") {
    return (
      <Image src={file[ground]} alt={alt} width={w} height={h} priority={priority} className={imageClass} style={style} />
    );
  }

  // Both files are in the page; the pk-logo-on-* classes show the one that
  // suits the current theme, so the logo never flashes the wrong version.
  // The hidden one is display:none, so screen readers only hear one.
  return (
    <>
      <Image
        src={file.light}
        alt={alt}
        width={w}
        height={h}
        priority={priority}
        className={cn("pk-logo-on-light", imageClass)}
        style={style}
      />
      <Image
        src={file.dark}
        alt={alt}
        width={w}
        height={h}
        priority={priority}
        className={cn("pk-logo-on-dark", imageClass)}
        style={style}
      />
    </>
  );
}
