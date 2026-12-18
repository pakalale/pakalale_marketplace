import Image from "next/image";
import { cdnFixed } from "@/lib/cdnImage";
import { cn } from "@/lib/utils";

interface LogoSlotProps {
  /** The partner's name, shown as text until the approved logo file arrives. */
  name: string;
  /**
   * The official file from the partner's media kit. Leave it out until the
   * partner (and merchant agreement) allows it: the slot then stays dashed
   * with the name in text. Never redraw or recolour a partner logo.
   */
  src?: string;
  /** 32px in checkout and settings, 24px inside fields and lists. */
  size?: "md" | "sm";
  /** Not live yet: half strength with "coming soon". */
  comingSoon?: boolean;
  className?: string;
}

export function LogoSlot({ name, src, size = "md", comingSoon, className }: LogoSlotProps) {
  return (
    <span
      className={cn(
        "pk-logo-slot",
        size === "sm" && "pk-logo-slot-sm",
        !src && "pk-logo-slot-pending",
        comingSoon && "pk-logo-slot-off",
        className
      )}
    >
      {src ? <Image {...cdnFixed(src, 80)} alt={name} width={80} height={size === "sm" ? 16 : 20} /> : name}
      {comingSoon && <span className="sr-only"> coming soon</span>}
    </span>
  );
}
