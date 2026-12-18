import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface CoverProps {
  title: ReactNode;
  text?: ReactNode;
  /** Buttons. On the navy band, secondary buttons use `className="pk-btn-on-cover"`. */
  actions?: ReactNode;
  note?: ReactNode;
  /** Logged-out home, sign-up, "Open your shop": the cover is the page's welcome. */
  as?: "section" | "header";
  className?: string;
}

/**
 * The one decorative element: a navy band opened by the logo's speed lines.
 * At most one per page, and never on task pages such as checkout or orders.
 */
export function Cover({ title, text, actions, note, as: Tag = "section", className }: CoverProps) {
  return (
    <Tag className={cn("pk-cover pk-anim-fade", className)}>
      <div className="pk-cover-lines" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <h1 className="pk-cover-title">{title}</h1>
      {text && <p className="pk-cover-text">{text}</p>}
      {actions && <div className="pk-cover-actions">{actions}</div>}
      {note && <p className="pk-cover-note">{note}</p>}
    </Tag>
  );
}
