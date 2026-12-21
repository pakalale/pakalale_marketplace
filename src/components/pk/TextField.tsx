"use client";

import { forwardRef, useId, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { ChevronDown, CircleAlert } from "lucide-react";
import { Icons } from "@/components/icons";
import { cn } from "@/lib/utils";
import { LogoSlot } from "./LogoSlot";

interface FieldShellProps {
  label: string;
  /** Adds "(optional)" to the label. Required fields say nothing. */
  optional?: boolean;
  /** Explains the format or why we ask. Replaced by the error when there is one. */
  help?: ReactNode;
  /** Says how to fix it: "Enter a price above K0." */
  error?: string | null;
  htmlFor: string;
  helpId: string;
  className?: string;
  children: ReactNode;
}

function FieldShell({ label, optional, help, error, htmlFor, helpId, className, children }: FieldShellProps) {
  return (
    <div className={cn("pk-field", className)}>
      <label className="pk-label" htmlFor={htmlFor}>
        {label}
        {optional && <span className="pk-opt"> (optional)</span>}
      </label>
      {children}
      {error ? (
        <p id={helpId} className="pk-help pk-help-error m-0" role="alert">
          <CircleAlert className="pk-ico-sm" aria-hidden />
          <span>{error}</span>
        </p>
      ) : help ? (
        <p id={helpId} className="pk-help m-0">
          {help}
        </p>
      ) : null}
    </div>
  );
}

interface TextFieldProps extends Omit<ComponentPropsWithoutRef<"input">, "prefix"> {
  label: string;
  optional?: boolean;
  help?: ReactNode;
  error?: string | null;
  /** Inside the field with a hairline: "+260", "K". */
  prefix?: ReactNode;
  suffix?: ReactNode;
  fieldClassName?: string;
}

/** Label above, 48px field with 16px text (phones never zoom), help or error below. */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, optional, help, error, prefix, suffix, fieldClassName, className, id, disabled, ...rest },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const helpId = `${inputId}-help`;
  return (
    <FieldShell label={label} optional={optional} help={help} error={error} htmlFor={inputId} helpId={helpId} className={className}>
      <div className={cn("pk-input", error && "pk-input-error", disabled && "pk-input-disabled", fieldClassName)}>
        {prefix && <span className="pk-prefix">{prefix}</span>}
        <input
          ref={ref}
          id={inputId}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || help ? helpId : undefined}
          {...rest}
        />
        {suffix}
      </div>
    </FieldShell>
  );
});

interface SelectFieldProps extends ComponentPropsWithoutRef<"select"> {
  label: string;
  optional?: boolean;
  help?: ReactNode;
  error?: string | null;
  /** First, empty option: "Choose a market". */
  placeholder?: string;
  options: { value: string; label: string }[];
}

/** A short list in the native picker (the phone's own wheel or sheet). */
export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  { label, optional, help, error, placeholder, options, className, id, disabled, ...rest },
  ref
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const helpId = `${selectId}-help`;
  return (
    <FieldShell label={label} optional={optional} help={help} error={error} htmlFor={selectId} helpId={helpId} className={className}>
      <div className={cn("pk-input relative", error && "pk-input-error", disabled && "pk-input-disabled")}>
        <select
          ref={ref}
          id={selectId}
          disabled={disabled}
          className="appearance-none pr-8"
          aria-invalid={error ? true : undefined}
          aria-describedby={error || help ? helpId : undefined}
          {...rest}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pk-ico pointer-events-none absolute right-3 text-ink-muted" aria-hidden />
      </div>
    </FieldShell>
  );
});

interface TextAreaProps extends ComponentPropsWithoutRef<"textarea"> {
  label: string;
  optional?: boolean;
  help?: ReactNode;
  error?: string | null;
  /** Shows "68 of 300 characters" under the field. */
  maxLength?: number;
}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, optional, help, error, className, id, disabled, maxLength, value, ...rest },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const helpId = `${inputId}-help`;
  const length = typeof value === "string" ? value.length : undefined;
  const counter = maxLength && length !== undefined ? `${length} of ${maxLength} characters` : null;
  return (
    <FieldShell
      label={label}
      optional={optional}
      help={help ?? counter}
      error={error}
      htmlFor={inputId}
      helpId={helpId}
      className={className}
    >
      <div className={cn("pk-input pk-input-area", error && "pk-input-error", disabled && "pk-input-disabled")}>
        <textarea
          ref={ref}
          id={inputId}
          disabled={disabled}
          maxLength={maxLength}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || help || counter ? helpId : undefined}
          {...rest}
        />
      </div>
    </FieldShell>
  );
});

interface SearchFieldProps extends ComponentPropsWithoutRef<"input"> {
  /** No visible label on search; this is read out instead. */
  label?: string;
  className?: string;
  trailing?: ReactNode;
}

/** Pill on phones, 12px corners from 1024px. */
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  { label = "Search", className, trailing, placeholder = "Search products, shops and markets", type = "search", ...rest },
  ref
) {
  return (
    <div className={cn("pk-search", className)} role="search">
      <Icons.search className="pk-ico" aria-hidden />
      <input ref={ref} type={type} aria-label={label} placeholder={placeholder} {...rest} />
      {trailing}
    </div>
  );
});

export type MobileNetwork = "mtn" | "airtel" | "zamtel";

/** The network, as the design's phone field writes it ("Airtel"). */
const NETWORK_NAMES: Record<MobileNetwork, string> = {
  mtn: "MTN",
  airtel: "Airtel",
  zamtel: "Zamtel",
};

/**
 * Zambian network from the number's first two digits after +260 (or 0):
 * MTN 96/76, Airtel 97/77, Zamtel 95/75.
 */
export function detectNetwork(phone: string): MobileNetwork | null {
  const digits = phone.replace(/\D/g, "");
  const local = digits.startsWith("260") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  const prefix = local.slice(0, 2);
  if (prefix === "96" || prefix === "76") return "mtn";
  if (prefix === "97" || prefix === "77") return "airtel";
  if (prefix === "95" || prefix === "75") return "zamtel";
  return null;
}

type PhoneFieldProps = Omit<TextFieldProps, "prefix" | "suffix" | "type">;

/** Phone number with +260 and the detected network's logo slot. */
export const PhoneField = forwardRef<HTMLInputElement, PhoneFieldProps>(function PhoneField(
  { value, label, ...rest },
  ref
) {
  const network = typeof value === "string" ? detectNetwork(value) : null;
  return (
    <TextField
      ref={ref}
      label={label}
      type="tel"
      inputMode="tel"
      autoComplete="tel-national"
      prefix="+260"
      value={value}
      suffix={network ? <LogoSlot name={NETWORK_NAMES[network]} size="sm" /> : null}
      {...rest}
    />
  );
});
