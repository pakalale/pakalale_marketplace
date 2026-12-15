import Logo from "@/components/brand/Logo";

interface BrandLogoProps {
  /** Display height in px. */
  height?: number;
  className?: string;
  priority?: boolean;
  alt?: string;
}

/** The Pakalale mark, which follows the theme. Kept for the admin pages that import it. */
export default function BrandLogo({ height = 32, className, priority = false, alt = "Pakalale" }: BrandLogoProps) {
  return <Logo variant="mark" height={height} className={className} priority={priority} alt={alt} />;
}
