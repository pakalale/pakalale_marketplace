"use client";

import Link from "next/link";
import { forwardRef, useEffect, useRef, useState, type ComponentPropsWithoutRef, type ElementType, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "brand" | "ghost" | "danger" | "danger-quiet";
export type ButtonSize = "sm" | "md" | "lg";

interface ButtonOwnProps {
  /** primary (yellow) is the ONE main action per view. */
  variant?: ButtonVariant;
  /** lg (48) for the main action on phones, md (40) default, sm (32) inside cards and strips. */
  size?: ButtonSize;
  block?: boolean;
  /** Keeps the label, adds a spinner and ignores taps. */
  loading?: boolean;
  /** Leading icon, drawn at icon-md (icon-sm in small buttons). */
  icon?: ElementType;
  /** Renders a Next.js link styled as a button. */
  href?: string;
  /** With href: another site (Google Maps, a phone call), opened outside the app. */
  external?: boolean;
  children: ReactNode;
}

type ButtonProps = ButtonOwnProps & Omit<ComponentPropsWithoutRef<"button">, "children">;

export function buttonClass({
  variant = "secondary",
  size = "md",
  block,
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string }) {
  return cn(
    "pk-btn",
    `pk-btn-${variant}`,
    size === "sm" && "pk-btn-sm",
    size === "lg" && "pk-btn-lg",
    block && "pk-btn-block",
    className
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", block, loading, icon: Icon, href, external, className, children, disabled, type = "button", onClick, ...rest },
  ref
) {
  const classes = buttonClass({ variant, size, block, className });
  const iconClass = size === "sm" ? "pk-ico-sm" : "pk-ico";
  const content = (
    <>
      {loading ? <span className="pk-spin" aria-hidden /> : Icon ? <Icon className={iconClass} aria-hidden /> : null}
      <span>{children}</span>
    </>
  );

  if (href && external && !disabled) {
    // tel: links stay in the same tab; web links open a new one.
    const web = /^https?:/.test(href);
    return (
      <a href={href} className={classes} target={web ? "_blank" : undefined} rel={web ? "noopener noreferrer" : undefined}>
        {content}
      </a>
    );
  }
  if (href && !disabled) {
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }

  return (
    <button
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled}
      aria-busy={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {content}
    </button>
  );
});

/** Unread or to-do count on a nav icon or icon button. Pulses once when it changes. */
export function CountBadge({ count, className }: { count: number; className?: string }) {
  const previous = useRef(count);
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (previous.current !== count) {
      previous.current = count;
      setChanged(true);
      const t = setTimeout(() => setChanged(false), 400);
      return () => clearTimeout(t);
    }
  }, [count]);
  if (count <= 0) return null;
  return (
    <span className={cn("pk-count", className)} data-changed={changed || undefined} aria-hidden>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export type IconButtonVariant = "plain" | "filled" | "primary" | "float";

interface IconButtonProps extends Omit<ComponentPropsWithoutRef<"button">, "children"> {
  icon: ElementType;
  /** Says what happens: "Back", "Cart, 2 items". Required: these buttons have no text. */
  label: string;
  variant?: IconButtonVariant;
  /** sm (32) only for buttons sitting on a product image. */
  size?: "md" | "sm";
  count?: number;
  /** A dot for "something new" without a number. */
  dot?: boolean;
  /** For toggles such as the save heart. */
  pressed?: boolean;
  href?: string;
  iconClassName?: string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, variant = "plain", size = "md", count, dot, pressed, href, className, iconClassName, type = "button", ...rest },
  ref
) {
  const classes = cn(
    "pk-iconbtn",
    variant === "filled" && "pk-iconbtn-filled",
    variant === "primary" && "pk-iconbtn-primary",
    variant === "float" && "pk-iconbtn-float",
    size === "sm" && variant !== "float" && "pk-iconbtn-sm",
    className
  );
  const iconSize = size === "sm" || variant === "float" ? "pk-ico-sm" : "pk-ico-lg";
  const inner = (
    <>
      <Icon
        // A toggle that is off is outlined, so an unsaved heart never looks saved.
        className={cn(iconSize, pressed === false && "pk-ico-off", iconClassName)}
        aria-hidden
        fill={pressed ? "currentColor" : "none"}
      />
      {typeof count === "number" && <CountBadge count={count} />}
      {dot && !count && <span className="pk-dot" aria-hidden />}
    </>
  );

  if (href) {
    return (
      <Link href={href} className={classes} aria-label={label}>
        {inner}
      </Link>
    );
  }

  return (
    <button ref={ref} type={type} className={classes} aria-label={label} aria-pressed={pressed} {...rest}>
      {inner}
    </button>
  );
});
