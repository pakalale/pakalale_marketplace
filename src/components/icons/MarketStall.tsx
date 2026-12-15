import { forwardRef, type SVGProps } from "react";

export interface MarketStallProps extends SVGProps<SVGSVGElement> {
  size?: number | string;
  strokeWidth?: number | string;
}

/**
 * The one custom icon: a market stall (awning, two poles, counter) for Markets.
 * Drawn on Lucide's 24px grid, so it takes the same size and stroke props.
 */
export const MarketStall = forwardRef<SVGSVGElement, MarketStallProps>(function MarketStall(
  { size = 24, strokeWidth = 1.75, className, ...props },
  ref
) {
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={props["aria-label"] ? undefined : true}
      className={["lucide", "lucide-market-stall", className].filter(Boolean).join(" ")}
      {...props}
    >
      <path d="M4.5 3.5h15L21 9H3z" />
      <path d="M8 3.5 7.5 9" />
      <path d="M12 3.5V9" />
      <path d="M16 3.5 16.5 9" />
      <path d="M3 9a2.25 2.25 0 0 0 4.5 0a2.25 2.25 0 0 0 4.5 0a2.25 2.25 0 0 0 4.5 0a2.25 2.25 0 0 0 4.5 0" />
      <path d="M5 11.4V20.5" />
      <path d="M19 11.4V20.5" />
      <path d="M2.5 20.5h19" />
      <path d="M8.5 16.5h7" />
    </svg>
  );
});
