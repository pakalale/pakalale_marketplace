"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Only where it helps. */
  count?: number;
}

interface SegmentedProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}

/** Arrow keys move between options, as in a native tab list. */
function useArrowKeys<T extends string>(options: SegmentOption<T>[], value: T, onChange: (v: T) => void) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: KeyboardEvent) => {
    const i = options.findIndex((o) => o.value === value);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % options.length;
    if (e.key === "ArrowLeft") next = (i - 1 + options.length) % options.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = options.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return { refs, onKeyDown };
}

/** 2 to 4 equal options that filter the same list (All / Promos / Nearby). */
export function SegmentedControl<T extends string>({ options, value, onChange, label, className }: SegmentedProps<T>) {
  const { refs, onKeyDown } = useArrowKeys(options, value, onChange);
  return (
    <div className={cn("pk-seg", className)} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className="pk-seg-item"
            onClick={() => onChange(o.value)}
          >
            {o.label}
            {typeof o.count === "number" && <span className="pk-num text-ink-muted">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** 3 to 6 views with their own content (Active / Completed / Cancelled). Scrolls sideways if needed. */
export function Tabs<T extends string>({ options, value, onChange, label, className }: SegmentedProps<T>) {
  const { refs, onKeyDown } = useArrowKeys(options, value, onChange);
  return (
    <div className={cn("pk-tabs", className)} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className="pk-tab"
            onClick={() => onChange(o.value)}
          >
            {o.label}
            {typeof o.count === "number" && <span className="pk-num text-ink-muted">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
