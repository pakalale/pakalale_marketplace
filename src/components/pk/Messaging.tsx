import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/format";
import { Picture } from "./Commerce";
import { Avatar } from "./Identity";

/* ---------------------------------------------------------------- Chat */

interface ChatBubbleProps {
  /** Mine: navy on the right. Theirs: grey on the left. */
  mine: boolean;
  children: ReactNode;
  sentAt?: string | Date;
  read?: boolean;
  /** Mine and not read yet: "· Sent". */
  sent?: boolean;
  /** Showing while the message is still being sent. */
  pending?: boolean;
  className?: string;
}

export function ChatBubble({ mine, children, sentAt, read, sent, pending, className }: ChatBubbleProps) {
  return (
    <div className={cn("pk-bubble pk-anim-rise", mine ? "pk-bubble-out" : "pk-bubble-in", className)}>
      <div className="whitespace-pre-line break-words">{children}</div>
      {sentAt && (
        <span className="pk-bubble-time">
          {formatTime(sentAt)}
          {mine && read ? " · Read" : mine && sent ? " · Sent" : pending ? " · Sending…" : ""}
        </span>
      )}
    </div>
  );
}

/** "Thursday", "Yesterday": instead of a timestamp on every message. */
export function ChatDay({ children }: { children: ReactNode }) {
  return <div className="pk-chat-day">{children}</div>;
}

/** Order events as small grey lines both sides see: "You placed order #D18026". */
export function ChatSystemLine({ children }: { children: ReactNode }) {
  return <div className="pk-chat-day max-w-[85%] text-center">{children}</div>;
}

/** The product or order a chat is about, pinned at the top. */
export function ChatContextCard({
  title,
  subtitle,
  photo,
  href,
  trailing,
}: {
  title: string;
  subtitle?: ReactNode;
  photo?: string | null;
  href?: string;
  trailing?: ReactNode;
}) {
  const body = (
    <>
      <Picture src={photo} alt={title} sizes="48px" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="pk-strip-name">{title}</span>
        {subtitle && <span className="text-caption text-ink-muted">{subtitle}</span>}
      </div>
      {trailing}
    </>
  );
  return href ? (
    <Link href={href} className="pk-chat-product w-full self-stretch">
      {body}
    </Link>
  ) : (
    <div className="pk-chat-product w-full self-stretch">{body}</div>
  );
}

export function ChatThread({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("pk-chat", className)}>{children}</div>;
}

/* ---------------------------------------------------------------- List row */

interface ListRowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** An avatar, or use `icon` for the 40px icon circle. */
  avatar?: { name: string; src?: string | null; isShop?: boolean };
  icon?: ElementType;
  /** Tint for the icon circle, e.g. "bg-success-soft text-success". */
  iconClassName?: string;
  /** Time or a value on the right. A chevron shows for links when nothing else does. */
  end?: ReactNode;
  unread?: boolean;
  href?: string;
  onClick?: () => void;
  className?: string;
}

/** The row for messages, notifications and settings: 64px tall at least. */
export function ListRow({ title, subtitle, avatar, icon: Icon, iconClassName, end, unread, href, onClick, className }: ListRowProps) {
  const inner = (
    <>
      {avatar ? (
        <Avatar name={avatar.name} src={avatar.src} kind={avatar.isShop ? "shop" : "person"} />
      ) : Icon ? (
        <span className={cn("pk-row-icon", iconClassName)}>
          <Icon className="pk-ico" aria-hidden />
        </span>
      ) : null}
      <span className="pk-row-main">
        <span className="pk-row-title">{title}</span>
        {subtitle && <span className="pk-row-sub">{subtitle}</span>}
      </span>
      <span className="pk-row-end">
        {end ?? (href ? <ChevronRight className="pk-ico text-ink-muted" aria-hidden /> : null)}
        {unread && (
          <>
            <span className="pk-unread" aria-hidden />
            <span className="sr-only">Unread</span>
          </>
        )}
      </span>
    </>
  );
  const classes = cn("pk-row", unread && "pk-row-unread", className);
  if (href) {
    return (
      <Link href={href} className={classes} onClick={onClick}>
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={cn(classes, "w-full text-left")} onClick={onClick}>
        {inner}
      </button>
    );
  }
  return <div className={classes}>{inner}</div>;
}

/** Rows run edge to edge on phones and sit in a 16px-corner card from 1024px. */
export function List({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <div className={cn("pk-list lg:overflow-hidden lg:rounded-[var(--radius-lg)] lg:border lg:border-line", className)} aria-label={label}>
      {children}
    </div>
  );
}

/** "Today", "This week": the headings between groups of rows. */
export function ListHeading({ children }: { children: ReactNode }) {
  return <h3 className="m-0 px-4 pb-1 pt-4 text-caption font-semibold text-ink-muted">{children}</h3>;
}

/* ---------------------------------------------------------------- Table */

export interface TableColumn<Row> {
  key: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  /** Numbers and money are right-aligned. */
  numeric?: boolean;
  className?: string;
}

interface TableProps<Row> {
  columns: TableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  /** Totals row. */
  foot?: ReactNode;
  caption?: string;
  className?: string;
}

/**
 * For records people scan on desktop (products, shop orders, sales book).
 * On phones, show the same records as ListRows: never scroll sideways.
 */
export function Table<Row>({ columns, rows, rowKey, foot, caption, className }: TableProps<Row>) {
  return (
    <div className={cn("pk-card", className)}>
      <table className="pk-table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn(c.numeric && "text-right", c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)}>
              {columns.map((c) => (
                <td key={c.key} className={cn(c.numeric && "pk-num text-right", c.className)}>
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && <tfoot>{foot}</tfoot>}
      </table>
    </div>
  );
}
