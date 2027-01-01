"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ElementType } from "react";
import { useKept } from "@/lib/pageMemory";
import { DesktopBar } from "@/components/discover/shared";
import { Icons } from "@/components/icons";
import { Banner, Button, Chip, ChipRow, EmptyState, ListRowSkeleton, TopBar } from "@/components/pk";
import { calendarDaysBetween, formatRelative, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useNotificationStore } from "@/store/notificationStore";

interface Item {
  id: string;
  type: "order" | "message" | "saved" | "review" | "shop" | "like" | "comment" | "system" | "followedshop";
  title: string;
  message: string;
  isRead: boolean;
  actionUrl: string | null;
  createdAt: string;
}

type Filter = "all" | "orders" | "messages" | "saved";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "orders", label: "Orders" },
  { value: "messages", label: "Messages" },
  { value: "saved", label: "Saved" },
];

/** Shops get the same list with their own words and links; they have nothing saved. */
const SCOPES = {
  buyer: {
    home: "/customer",
    settings: "/customer/settings/notifications",
    filters: FILTERS,
    empty: "We’ll tell you here when a shop confirms an order, replies to you, or a saved item drops in price.",
    orders: "News about your orders shows here.",
    messages: "Unread replies from shops show here.",
  },
  shop: {
    home: "/shop",
    settings: "/shop/settings/notifications",
    filters: FILTERS.filter((f) => f.value !== "saved"),
    empty: "We’ll tell you here when a buyer places an order or sends you a message.",
    orders: "News about your shop’s orders shows here.",
    messages: "Unread messages from buyers show here.",
  },
} as const;

function inFilter(n: Item, f: Filter) {
  if (f === "all") return true;
  if (f === "orders") return n.type === "order" || n.type === "review";
  if (f === "messages") return n.type === "message";
  return n.type === "saved";
}

// The brand blue is too dark to see on the dark theme.
const BRAND_TINT = "bg-brand-soft text-brand dark:text-[var(--icon-tint)]";

/** The icon and its tint say what kind of news it is at a glance. */
function look(n: Item): { icon: ElementType; tint: string } {
  const t = n.title.toLowerCase();
  if (n.type === "order") {
    if (t.includes("cancel") || t.includes("declin")) return { icon: Icons.close, tint: "bg-danger-soft text-danger" };
    if (t.includes("confirm") || t.includes("collected")) return { icon: Icons.success, tint: "bg-success-soft text-success" };
    return { icon: Icons.ordersCustomer, tint: BRAND_TINT };
  }
  if (n.type === "message" || n.type === "comment") return { icon: Icons.messages, tint: BRAND_TINT };
  if (n.type === "saved") return { icon: Icons.promo, tint: "bg-warning-soft text-warning" };
  if (n.type === "review") return { icon: Icons.rating, tint: "bg-warning-soft text-warning" };
  if (n.type === "shop") return { icon: Icons.shop, tint: "bg-fill-muted text-ink-muted" };
  if (n.type === "followedshop") return { icon: Icons.users, tint: BRAND_TINT };
  if (n.type === "like") return { icon: Icons.likePost, tint: BRAND_TINT };
  if (t.includes("post")) return { icon: Icons.featured, tint: BRAND_TINT };
  return { icon: Icons.info, tint: "bg-fill-muted text-ink-muted" };
}

function when(iso: string) {
  return calendarDaysBetween(iso, new Date()) === 0 ? formatTime(iso) : formatRelative(iso);
}

function group(iso: string) {
  const days = calendarDaysBetween(iso, new Date());
  return days === 0 ? "Today" : days < 7 ? "This week" : "Earlier";
}

function Row({ n, onOpen }: { n: Item; onOpen: (n: Item) => void }) {
  const { icon: Icon, tint } = look(n);
  const body = (
    <>
      <span className={cn("pk-row-icon self-start", tint)}>
        <Icon className="pk-ico" aria-hidden />
      </span>
      <span className="pk-row-main">
        <span className={cn("text-[15px] leading-5", n.isRead ? "font-medium" : "font-bold")}>{n.title}</span>
        <span className={cn("line-clamp-2 text-body-sm", n.isRead ? "text-ink-muted" : "text-ink")}>{n.message}</span>
      </span>
      <span className="pk-row-end flex-col items-end gap-1.5 self-start">
        <span className="text-caption text-ink-muted">{when(n.createdAt)}</span>
        {!n.isRead && (
          <>
            <span className="pk-unread" aria-hidden />
            <span className="sr-only">Unread</span>
          </>
        )}
      </span>
    </>
  );
  const classes = "pk-row w-full items-start text-left transition-colors duration-[120ms] hover:bg-fill-muted";
  return n.actionUrl ? (
    <Link href={n.actionUrl} className={classes} onClick={() => onOpen(n)}>
      {body}
    </Link>
  ) : (
    <button type="button" className={classes} onClick={() => onOpen(n)}>
      {body}
    </button>
  );
}

/** Notifications (Phase 4b): orders, replies and saved-item news, newest first. Shops use it too (9d). */
export function NotificationsView({ scope = "buyer" }: { scope?: keyof typeof SCOPES }) {
  const words = SCOPES[scope];
  const [items, setItems] = useKept<Item[] | null | undefined>(`notifications:${scope}`, undefined);
  const [filter, setFilter] = useKept<Filter>(`notifications:${scope}:filter`, "all");
  const [attempt, setAttempt] = useState(0);
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);

  useEffect(() => {
    let active = true;
    fetch("/api/notifications?include=messages")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { notifications: Item[]; messages?: Item[]; unreadCount: number }) => {
        if (!active) return;
        const all = [...(d.messages ?? []), ...d.notifications].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setItems(all);
        setUnreadCount(d.unreadCount);
      })
      .catch(() => active && setItems((v) => v ?? null));
    return () => {
      active = false;
    };
  }, [attempt, setItems, setUnreadCount]);

  // New ones arrive while the page is open.
  useEffect(() => {
    const again = () => setAttempt((n) => n + 1);
    window.addEventListener("chat-message-received", again);
    window.addEventListener("order-status-changed", again);
    return () => {
      window.removeEventListener("chat-message-received", again);
      window.removeEventListener("order-status-changed", again);
    };
  }, []);

  const stored = useCallback((n: Item) => !n.id.startsWith("chat:"), []);
  const unread = (items ?? []).filter((n) => !n.isRead && stored(n)).length;

  const open = (n: Item) => {
    if (n.isRead || !stored(n)) return;
    setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    setUnreadCount(Math.max(0, unread - 1));
    void fetch("/api/notifications", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: n.id }) });
  };

  // Chats stay unread until they're opened: reading the list isn't reading the message.
  const markAll = () => {
    setItems((list) => list?.map((x) => (stored(x) ? { ...x, isRead: true } : x)));
    setUnreadCount(0);
    void fetch("/api/notifications", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "markAllRead" }) });
  };

  const shown = useMemo(() => (items ?? []).filter((n) => inFilter(n, filter)), [items, filter]);
  const groups = useMemo(() => {
    const out: { label: string; items: Item[] }[] = [];
    for (const n of shown) {
      const label = group(n.createdAt);
      const last = out[out.length - 1];
      if (last?.label === label) last.items.push(n);
      else out.push({ label, items: [n] });
    }
    return out;
  }, [shown]);

  const markAllButton = unread > 0 && (
    <button type="button" onClick={markAll} className="min-h-[44px] px-3 text-body-sm font-semibold text-ink-brand hover:underline">
      Mark all read
    </button>
  );

  const content =
    items === null ? (
      <div className="px-4 lg:px-0">
        <Banner tone="danger" title="We couldn't load your notifications" actions={<Button size="sm" onClick={() => setAttempt((n) => n + 1)}>Try again</Button>}>
          Check your connection and try again.
        </Banner>
      </div>
    ) : items && items.length === 0 ? (
      <EmptyState icon={Icons.notifications} title="You're all caught up" className="pt-24">
        {words.empty}
      </EmptyState>
    ) : (
      <>
        <ChipRow label="Show" className="px-4 lg:px-0">
          {words.filters.map((f) => (
            <Chip key={f.value} selected={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </Chip>
          ))}
        </ChipRow>
        <div className="bg-surface lg:overflow-hidden lg:rounded-[var(--radius-lg)] lg:border lg:border-line">
          {items === undefined ? (
            Array.from({ length: 6 }, (_, i) => <ListRowSkeleton key={i} />)
          ) : shown.length === 0 ? (
            <EmptyState icon={Icons.notifications} title="Nothing here" className="py-12">
              {filter === "orders" ? words.orders : filter === "messages" ? words.messages : "Price drops and restocks on things you saved show here."}
            </EmptyState>
          ) : (
            groups.map((g) => (
              <section key={g.label} aria-label={g.label}>
                <h2 className="m-0 bg-bg px-4 pb-2 pt-4 text-body-sm font-semibold text-ink-muted lg:bg-surface">{g.label}</h2>
                {g.items.map((n) => (
                  <Row key={n.id} n={n} onOpen={open} />
                ))}
              </section>
            ))
          )}
        </div>
        <p className="m-0 px-4 text-body-sm text-ink-muted lg:px-0">
          Choose what we send as push notifications in{" "}
          <Link href={words.settings} className="font-semibold text-ink-brand underline">
            Settings
          </Link>
          .
        </p>
      </>
    );

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar title="Notifications" backHref={words.home} actions={markAllButton || undefined} />
      {/* The shop frame has its own sidebar; the store's search bar is for buyers. */}
      {scope === "buyer" && <DesktopBar />}
      <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-3 pb-8 pt-3 lg:gap-4 lg:px-6 lg:pt-6">
        <div className="hidden items-center justify-between lg:flex">
          <h1 className="m-0 text-headline font-bold">Notifications</h1>
          {markAllButton}
        </div>
        {content}
      </div>
    </div>
  );
}
