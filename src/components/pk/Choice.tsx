"use client";

import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

interface CheckProps extends Omit<ComponentPropsWithoutRef<"input">, "type"> {
  label: ReactNode;
}

/** Several independent options. The whole row is the 44px tap target. */
export const Checkbox = forwardRef<HTMLInputElement, CheckProps>(function Checkbox({ label, className, ...rest }, ref) {
  return (
    <label className={cn("pk-check", className)}>
      <input ref={ref} type="checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
});

/** Pick exactly one from a short list (5 or fewer; more go in a sheet). */
export const Radio = forwardRef<HTMLInputElement, CheckProps>(function Radio({ label, className, ...rest }, ref) {
  return (
    <label className={cn("pk-check", className)}>
      <input ref={ref} type="radio" {...rest} />
      <span>{label}</span>
    </label>
  );
});

interface SwitchProps extends Omit<ComponentPropsWithoutRef<"input">, "type"> {
  label: ReactNode;
  description?: ReactNode;
}

/** A setting that applies straight away. Never inside a form with a Save button. */
export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  { label, description, className, ...rest },
  ref
) {
  return (
    <label className={cn("pk-check w-full justify-between gap-3", className)}>
      <span className="flex min-w-0 flex-col">
        <span>{label}</span>
        {description && <span className="text-caption text-ink-muted">{description}</span>}
      </span>
      <input ref={ref} type="checkbox" role="switch" className="pk-switch" {...rest} />
    </label>
  );
});

interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  /** The stock count: plus stops here. */
  max?: number;
  /** Removing a line is the trash button, so minus stops at 1. */
  min?: number;
  label?: string;
  className?: string;
}

/** Quantity in the cart and at checkout. */
export function QuantityStepper({ value, onChange, max, min = 1, label = "Quantity", className }: StepperProps) {
  const atMin = value <= min;
  const atMax = typeof max === "number" && value >= max;
  return (
    <div className={cn("pk-stepper", className)} role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={atMin} aria-label="One fewer">
        <Minus className="pk-ico-sm" aria-hidden />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(value + 1)} disabled={atMax} aria-label="One more">
        <Plus className="pk-ico-sm" aria-hidden />
      </button>
    </div>
  );
}

interface OptionCardProps {
  title: ReactNode;
  description?: ReactNode;
  checked: boolean;
  onSelect: () => void;
  disabled?: boolean;
  /** A LogoSlot or icon on the right. */
  trailing?: ReactNode;
  className?: string;
}

/** A large radio choice, such as a payment method at checkout. */
export function OptionCard({ title, description, checked, onSelect, disabled, trailing, className }: OptionCardProps) {
  return (
    <div
      role="radio"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      tabIndex={disabled ? -1 : 0}
      className={cn("pk-option", className)}
      onClick={() => !disabled && onSelect()}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <span className="pk-radio-dot" aria-hidden />
      <span className="pk-option-main">
        <span className="pk-option-title">{title}</span>
        {description && <span className="text-caption text-ink-muted">{description}</span>}
      </span>
      {trailing}
    </div>
  );
}
