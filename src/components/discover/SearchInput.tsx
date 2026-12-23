"use client";

import { X } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { Icons } from "@/components/icons";

interface SearchInputProps {
  value: string;
  onSubmit: (q: string) => void;
  /** The x also ends the search, instead of only emptying the box. */
  clearSubmits?: boolean;
  label?: string;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}

/** The search box: the site search, and the search inside one shop. */
export function SearchInput({
  value,
  onSubmit,
  clearSubmits = false,
  label = "Search products, shops and markets",
  placeholder = "Search products, shops, markets",
  autoFocus,
  className,
  inputRef,
}: SearchInputProps) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(value);
  }
  const own = useRef<HTMLInputElement>(null);
  const input = inputRef ?? own;
  return (
    <form
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        input.current?.blur();
        onSubmit(text.trim());
      }}
    >
      <label className="pk-search min-w-0 flex-1">
        <Icons.search className="pk-ico flex-none" aria-hidden />
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          aria-label={label}
          placeholder={placeholder}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
        />
        {text && (
          <button
            type="button"
            className="grid size-8 flex-none place-items-center rounded-full text-ink-muted hover:text-ink"
            aria-label="Clear search"
            onClick={() => {
              setText("");
              if (clearSubmits && value) onSubmit("");
              else input.current?.focus();
            }}
          >
            <X className="pk-ico-sm" aria-hidden />
          </button>
        )}
      </label>
    </form>
  );
}
