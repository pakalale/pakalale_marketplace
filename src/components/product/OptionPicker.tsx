"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import type { ProductVariant } from "./types";

type Choice = Record<string, string>;

/** "Size (EU)" reads as "Size" in sentences, with "(EU)" muted in the label. */
const baseName = (name: string) => name.replace(/\s*\(.*\)\s*$/, "");

/** A version in a sentence: "White", "White, size 42". */
export const versionWords = (options: ProductVariant["options"]) =>
  options.map((o) => (/colou?r/i.test(o.name) ? o.value : `${baseName(o.name).toLowerCase()} ${o.value}`)).join(", ");

function valuesOf(variants: ProductVariant[], name: string): string[] {
  const seen: string[] = [];
  for (const v of variants) {
    const value = v.options.find((o) => o.name === name)?.value;
    if (value && !seen.includes(value)) seen.push(value);
  }
  return seen;
}

const valueOf = (v: ProductVariant, name: string) => v.options.find((o) => o.name === name)?.value;

/**
 * A value can be chosen when some version with it is in stock among the
 * versions that match the earlier choices. Only earlier ones count, so the
 * buyer can always change colour; sizes then follow the colour.
 */
function isAvailable(variants: ProductVariant[], names: string[], chosen: Choice, index: number, value: string) {
  return variants.some(
    (v) => v.stock > 0 && valueOf(v, names[index]) === value && names.slice(0, index).every((n) => !chosen[n] || valueOf(v, n) === chosen[n])
  );
}

/** After a choice, drop later choices that no longer exist and fill in any with only one way to go. */
function settle(variants: ProductVariant[], names: string[], chosen: Choice, from: number): Choice {
  const next = { ...chosen };
  for (let i = from; i < names.length; i++) {
    const name = names[i];
    if (next[name] && !isAvailable(variants, names, next, i, next[name])) delete next[name];
    if (!next[name]) {
      const open = valuesOf(variants, name).filter((value) => isAvailable(variants, names, next, i, value));
      // The first choice starts on the first colour in stock; later ones only
      // when there is a single possibility, so nobody orders a size they didn't pick.
      if (open.length === 1 || (i === 0 && open.length > 0)) next[name] = open[0];
    }
  }
  return next;
}

/** State for choosing a version: what's chosen, the matching version, and what's missing. */
export function useOptionChoice(names: string[], variants: ProductVariant[]) {
  const [chosen, setChosen] = useState<Choice>(() => settle(variants, names, {}, 0));
  const [showMissing, setShowMissing] = useState(false);
  const choose = (index: number, value: string) => {
    setShowMissing(false);
    setChosen((current) => settle(variants, names, { ...current, [names[index]]: value }, index + 1));
  };
  const variant = names.length > 0 && names.every((n) => chosen[n]) ? (variants.find((v) => names.every((n) => valueOf(v, n) === chosen[n])) ?? null) : null;
  const missing = names.find((n) => !chosen[n]) ?? null;
  return { chosen, choose, variant, missing, showMissing, setShowMissing };
}

export type OptionChoice = ReturnType<typeof useOptionChoice>;

/** The choice groups (Colour, then Size…), with the sold-out sizes struck through and said in words. */
export function OptionPicker({ names, variants, choice, className }: { names: string[]; variants: ProductVariant[]; choice: OptionChoice; className?: string }) {
  const { chosen, choose, missing, showMissing } = choice;
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {names.map((name, index) => {
        const values = valuesOf(variants, name);
        const soldOut = values.filter((value) => !isAvailable(variants, names, chosen, index, value));
        const earlier = names
          .slice(0, index)
          .map((n) => chosen[n])
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const unit = name.match(/\((.*)\)\s*$/)?.[1];
        const id = `option-${index}`;
        return (
          <div key={name} className="flex flex-col gap-2">
            <span id={id} className="text-body-sm font-medium text-ink">
              {baseName(name)}
              {unit && <span className="font-normal text-ink-muted"> ({unit})</span>}
            </span>
            <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
              {values.map((value) => {
                const out = soldOut.includes(value);
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={chosen[name] === value}
                    aria-disabled={out || undefined}
                    aria-label={out ? `${value}, sold out` : value}
                    className="pk-chip pk-chip-option"
                    onClick={() => !out && choose(index, value)}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
            {soldOut.length > 0 && (
              <p className="m-0 text-caption text-ink-muted">
                {index > 0 ? `${baseName(name)} ` : ""}
                {soldOut.join(", ")} {soldOut.length === 1 ? "is" : "are"} sold out{index > 0 && earlier ? ` in ${earlier}` : ""}.
              </p>
            )}
            {showMissing && missing === name && (
              <p className="m-0 text-caption font-medium text-danger" role="alert">
                Choose a {baseName(name).toLowerCase()}.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** "Choose size" when one of the choices is a size, else "Choose colour" or "Choose options". */
export function chooseTitle(names: string[]) {
  if (names.some((n) => /size/i.test(n))) return "Choose size";
  if (names.length === 1) return `Choose ${baseName(names[0]).toLowerCase()}`;
  return "Choose options";
}
