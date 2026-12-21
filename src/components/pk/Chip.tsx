"use client";

import { ChevronDown, X } from "lucide-react";
import type { ComponentPropsWithoutRef, ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatNumber } from "@/lib/format";

interface ChipProps extends Omit<ComponentPropsWithoutRef<"button">, "children"> {
  children: ReactNode;
  /** Filled chips pick one category; exactly one is selected. */
  selected?: boolean;
  /** Outline chips open a filter (sheet on phones, menu on desktop). */
  variant?: "filled" | "outline";
  /** Only when the count is real. */
  count?: number;
  icon?: ElementType;
  /** An active filter: shows an x, and tapping the chip removes it. */
  onRemove?: () => void;
}

export function Chip({ children, selected, variant = "filled", count, icon: Icon, onRemove, className, type = "button", onClick, ...rest }: ChipProps) {
  // An active filter is one button: tapping it removes the filter. (A button
  // inside a button can't be reached properly by keyboard or screen reader.)
  if (onRemove) {
    return (
      <button
        type={type}
        className={cn("pk-chip", className)}
        aria-pressed
        aria-label={typeof children === "string" ? `Remove filter: ${children}` : undefined}
        onClick={onRemove}
        {...rest}
      >
        {Icon && <Icon className="pk-ico-sm" aria-hidden />}
        <span>{children}</span>
        <X className="pk-ico-sm" aria-hidden />
      </button>
    );
  }
  return (
    <button
      type={type}
      className={cn("pk-chip", variant === "outline" && "pk-chip-outline", className)}
      aria-pressed={variant === "filled" ? Boolean(selected) : undefined}
      onClick={onClick}
      {...rest}
    >
      {Icon && <Icon className="pk-ico-sm" aria-hidden />}
      <span>{children}</span>
      {typeof count === "number" && <span className="pk-chip-n">{formatNumber(count)}</span>}
      {variant === "outline" && <ChevronDown className="pk-ico-sm" aria-hidden />}
    </button>
  );
}

/** One row of chips that scrolls sideways on phones; never wraps above the feed. */
export function ChipRow({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <div className={cn("pk-chips min-h-11 items-center", className)} role="group" aria-label={label}>
      {children}
    </div>
  );
}
