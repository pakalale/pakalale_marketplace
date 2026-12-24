"use client";

import { X } from "lucide-react";
import { Icons } from "@/components/icons";
import { useEffect } from "react";
import type { CSSProperties, ElementType, ReactNode, TouchEvent } from "react";
import toastApi from "react-hot-toast";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- Banner */

export type BannerTone = "info" | "brand" | "warning" | "danger" | "success" | "plain";

const BANNER_ICON: Record<BannerTone, ElementType> = {
  info: Icons.info,
  brand: Icons.info,
  warning: Icons.warning,
  danger: Icons.error,
  success: Icons.success,
  plain: Icons.info,
};

interface BannerProps {
  tone?: BannerTone;
  /** The situation in plain words. */
  title?: ReactNode;
  /** One line on what to do. */
  children?: ReactNode;
  icon?: ElementType;
  /** At most two actions. */
  actions?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

/** A message inside the page, next to what it's about. Tint and icon, no stripe. */
export function Banner({ tone = "info", title, children, icon, actions, onDismiss, className }: BannerProps) {
  const Icon = icon ?? BANNER_ICON[tone];
  return (
    <div
      className={cn("pk-banner pk-anim-fade", tone !== "info" && `pk-banner-${tone}`, className)}
      role={tone === "danger" ? "alert" : "status"}
    >
      <Icon className="pk-ico" aria-hidden />
      <div className="pk-banner-main">
        {title && <div className="pk-banner-title">{title}</div>}
        {children && <div>{children}</div>}
        {actions && <div className="pk-banner-actions">{actions}</div>}
      </div>
      {onDismiss && (
        <button type="button" className="pk-iconbtn pk-iconbtn-sm -my-1 -mr-1" aria-label="Dismiss" onClick={onDismiss}>
          <X className="pk-ico-sm" aria-hidden />
        </button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Toast */

interface ToastOptions {
  /** One text action, such as "Undo" or "View cart". */
  action?: { label: string; onClick: () => void };
}

/**
 * A short confirmation in past tense ("Power bank added to cart"), with at
 * most one action. 4 seconds, or 8 when there is an action. Not for errors
 * the person must fix: use a Banner next to the problem. Swipe right to dismiss.
 */
export function showToast(message: string, { action }: ToastOptions = {}) {
  return toastApi.custom(
    (t) => {
      // Safety: force-dismiss after the duration so a stuck toast never stays forever.
      useEffect(() => {
        const ms = action ? 8000 : 4000;
        const timer = window.setTimeout(() => toastApi.dismiss(t.id), ms);
        return () => window.clearTimeout(timer);
      }, [t.id]);
      // Swipe-to-dismiss: a right swipe past the threshold dismisses the toast.
      const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        el.dataset.startX = String(e.touches[0].clientX);
        el.dataset.startY = String(e.touches[0].clientY);
        el.dataset.moved = "0";
      };
      const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        const startX = Number(el.dataset.startX || 0);
        const startY = Number(el.dataset.startY || 0);
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;
        if (Math.abs(dx) > Math.abs(dy) && dx > 0) {
          el.dataset.moved = "1";
          el.style.transform = `translateX(${Math.min(dx, 120)}px)`;
          el.style.opacity = String(Math.max(0.4, 1 - dx / 200));
        }
      };
      const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
        const el = e.currentTarget;
        const startX = Number(el.dataset.startX || 0);
        const dx = e.changedTouches[0].clientX - startX;
        if (dx > 60) {
          toastApi.dismiss(t.id);
        } else {
          el.style.transform = "";
          el.style.opacity = "";
        }
      };
      return (
        <div
          className="pk-toast"
          role="status"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{ opacity: t.visible ? 1 : 0, transition: "opacity var(--motion-base) var(--ease-out)", touchAction: "pan-y" } as CSSProperties}
        >
          <span className="pk-toast-msg">{message}</span>
          <button
            type="button"
            aria-label="Dismiss"
            className="pk-toast-close"
            onClick={() => toastApi.dismiss(t.id)}
          >
            <X className="pk-ico-sm" aria-hidden />
          </button>
          {action && (
            <button
              type="button"
              className="pk-btn pk-btn-ghost pk-btn-sm"
              onClick={() => {
                action.onClick();
                toastApi.dismiss(t.id);
              }}
            >
              {action.label}
            </button>
          )}
        </div>
      );
    },
    { duration: action ? 8000 : 4000 }
  );
}

/* ---------------------------------------------------------------- Skeleton */

interface SkeletonProps {
  className?: string;
  style?: CSSProperties;
  /** A text line (12px tall). */
  line?: boolean;
  round?: boolean;
}

/** Grey shapes matching the real layout while it loads; the shimmer stops under reduced motion. */
export function Skeleton({ className, style, line, round }: SkeletonProps) {
  return <span aria-hidden className={cn("pk-skel block", line && "pk-skel-line", round && "pk-skel-round", className)} style={style} />;
}

/** A product card's skeleton, the same size as the real card. */
export function ProductCardSkeleton() {
  return (
    <div className="pk-product" aria-hidden>
      <Skeleton className="pk-r1 w-full rounded-none" />
      <div className="pk-product-body">
        <Skeleton line className="w-2/3" />
        <Skeleton line className="w-full" />
        <Skeleton line className="w-1/2" />
        <Skeleton className="mt-2 h-5 w-16" />
      </div>
    </div>
  );
}

/** A feed post's skeleton. */
export function FeedPostSkeleton() {
  return (
    <div className="pk-post" aria-hidden>
      <div className="pk-post-head">
        <Skeleton round className="size-10" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton line className="w-1/3" />
          <Skeleton line className="w-1/4" />
        </div>
      </div>
      <div className="flex flex-col gap-2 px-4 pb-3">
        <Skeleton line className="w-full" />
        <Skeleton line className="w-4/5" />
      </div>
      <Skeleton className="pk-r1 w-full rounded-none" />
      <div className="h-14" />
    </div>
  );
}

/** A list row's skeleton (messages, notifications). */
export function ListRowSkeleton() {
  return (
    <div className="pk-row" aria-hidden>
      <Skeleton round className="size-10 flex-none" />
      <div className="pk-row-main gap-2">
        <Skeleton line className="w-1/2" />
        <Skeleton line className="w-3/4" />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Empty state */

interface EmptyStateProps {
  icon: ElementType;
  /** What is empty: "No orders yet". */
  title: ReactNode;
  /** One sentence that helps. */
  children?: ReactNode;
  /** One button that moves the person forward. */
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cn("pk-empty pk-anim-rise", className)}>
      <span className="pk-empty-icon">
        <Icon className="pk-ico-lg" aria-hidden />
      </span>
      <h2 className="pk-empty-title">{title}</h2>
      {children && <p className="pk-empty-text">{children}</p>}
      {action}
    </div>
  );
}
