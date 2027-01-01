"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icons } from "@/components/icons";
import { Avatar, Banner, Button, Chip, ChipRow, EmptyState, ListRowSkeleton, SearchField } from "@/components/pk";
import { formatRelative, formatTime } from "@/lib/format";
import { formatLastSeen } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { useOnlineStore } from "@/store/onlineStore";
import { useTypingStore } from "@/store/typingStore";
import { aboutLine, previewText, type ChatListItem } from "./chatShared";

type Filter = "all" | "unread" | "orders" | "shops";

/** Today's messages show the time; older ones the weekday, then the date. */
function listTime(iso: string) {
  const sameDay = new Date(iso).toDateString() === new Date().toDateString();
  return sameDay ? formatTime(iso) : formatRelative(iso);
}

function Row({
  chat,
  viewerId,
  viewerName,
  viewerIsShop,
  active,
  href,
  online,
  typing,
}: {
  chat: ChatListItem;
  viewerId: string;
  viewerName: string;
  viewerIsShop: boolean;
  active: boolean;
  href: string;
  online: boolean;
  typing: { userId: string; userName: string; timestamp: number } | null;
}) {
  const name = chat.shop?.name ?? chat.otherParticipant?.name ?? "Pakalale user";
  const unread = (chat.unreadCount ?? 0) > 0;
  const about = aboutLine(chat.about);
  const preview = previewText(chat.lastMessage, viewerId, !viewerIsShop, viewerIsShop ? { shop: viewerName, buyer: name } : { shop: name, buyer: viewerName });

  const otherId = chat.otherParticipant?.id ?? chat.shop?.id ?? null;
  const lastActiveAt = chat.otherParticipant?.lastActiveAt ?? null;
  const isOwnLastMessage = chat.lastMessage?.senderId === viewerId;
  const lastMessageRead =
    isOwnLastMessage &&
    (chat.lastMessage?.isRead === true ||
      (!!otherId && !!chat.lastMessage?.readBy?.includes(otherId)));

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn("pk-row items-start transition-colors duration-[120ms]", unread && "pk-row-unread", active ? "bg-brand-soft" : "hover:bg-fill-muted")}
    >
      <span className="relative shrink-0">
        <Avatar name={name} src={chat.shop ? chat.shop.logo : chat.otherParticipant?.avatar} kind={chat.shop ? "shop" : "person"} soft={!unread} />
        {/* Online indicator dot */}
        {otherId && (
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-surface",
              online ? "bg-emerald-500" : "bg-muted-foreground/40",
            )}
            aria-label={online ? "Online" : formatLastSeen(lastActiveAt, false)}
            title={online ? "Online" : formatLastSeen(lastActiveAt, false)}
          />
        )}
      </span>
      <span className="pk-row-main">
        <span className="pk-row-title flex items-center gap-1.5">
          {name}
        </span>
        {typing ? (
          <span className="pk-row-sub text-emerald-500 font-medium">typing...</span>
        ) : (
          <span className="pk-row-sub">{preview}</span>
        )}
        {about && <span className="truncate text-caption text-ink-muted">{about}</span>}
      </span>
      <span className="pk-row-end flex-col items-end gap-1.5 self-center">
        <span className="text-caption text-ink-muted">{listTime(chat.lastMessageTime)}</span>
        {unread ? (
          <>
            <span className="pk-unread" aria-hidden />
            <span className="sr-only">Unread</span>
          </>
        ) : lastMessageRead && !typing ? (
          <Avatar name={name} src={chat.shop ? chat.shop.logo : chat.otherParticipant?.avatar} kind={chat.shop ? "shop" : "person"} size="sm" soft className="!h-4 !w-4 !text-[8px]" />
        ) : (
          <span className="h-2" aria-hidden />
        )}
      </span>
    </Link>
  );
}

interface ChatListProps {
  chats: ChatListItem[] | undefined;
  failed: boolean;
  onRetry: () => void;
  viewerId: string;
  viewerName: string;
  /** Order lines read "You confirmed" for the shop and "You placed" for the buyer. */
  viewerIsShop: boolean;
  activeId?: string;
  /** Where a row goes: /customer/chat/<id>. */
  hrefFor: (chatId: string) => string;
}

/** Search, the four filters and the conversations, newest first. */
export function ChatList({ chats, failed, onRetry, viewerId, viewerName, viewerIsShop, activeId, hrefFor }: ChatListProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const unreadCount = chats?.filter((c) => (c.unreadCount ?? 0) > 0).length ?? 0;
  const onlineUserIds = useOnlineStore((s) => s.onlineUserIds);
  const typingStore = useTypingStore((s) => s.typingUsers);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (chats ?? []).filter((c) => {
      if (filter === "unread" && !(c.unreadCount ?? 0)) return false;
      if (filter === "orders" && c.about?.kind !== "order") return false;
      if (filter === "shops" && (!c.shop || c.about?.kind === "order")) return false;
      if (!q) return true;
      const name = (c.shop?.name ?? c.otherParticipant?.name ?? "").toLowerCase();
      return name.includes(q) || (c.lastMessage?.content ?? "").toLowerCase().includes(q) || (aboutLine(c.about) ?? "").toLowerCase().includes(q);
    });
  }, [chats, filter, query]);

  if (failed && !chats) {
    return (
      <div className="p-4">
        <Banner tone="danger" title="We couldn't load your messages" actions={<Button size="sm" onClick={onRetry}>Try again</Button>}>
          Check your connection and try again.
        </Banner>
      </div>
    );
  }
  if (chats && chats.length === 0) {
    return (
      <EmptyState icon={Icons.messages} title="No messages yet" action={<Button variant="primary" href="/markets">Browse markets</Button>} className="pt-24 lg:pt-32">
        Ask a shop about a product, the price or pickup. Tap Message on any product or shop.
      </EmptyState>
    );
  }

  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "unread", label: unreadCount ? `Unread (${unreadCount})` : "Unread" },
    { value: "orders", label: "Orders" },
    { value: "shops", label: "Shops" },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 px-4 pb-3 pt-3">
        <SearchField placeholder="Search messages" value={query} onChange={(e) => setQuery(e.target.value)} label="Search messages" />
        <ChipRow label="Show">
          {filters.map((f) => (
            <Chip key={f.value} selected={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </Chip>
          ))}
        </ChipRow>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line bg-surface lg:border-t-0">
        {!chats ? (
          Array.from({ length: 5 }, (_, i) => <ListRowSkeleton key={i} />)
        ) : shown.length === 0 ? (
          <EmptyState icon={Icons.search} title={query ? "No chats match" : "Nothing here"} className="pt-12">
            {query ? "Try another name or word." : filter === "unread" ? "You've read everything." : filter === "orders" ? "Chats about an order show here." : "Chats with shops show here."}
          </EmptyState>
        ) : (
          shown.map((c) => {
            const otherId = c.otherParticipant?.id ?? c.shop?.id ?? null;
            const online = otherId ? onlineUserIds.has(otherId) : false;
            const typing = otherId ? (typingStore.get(c.id) ?? null) : null;
            return (
              <Row
                key={c.id}
                chat={c}
                viewerId={viewerId}
                viewerName={viewerName}
                viewerIsShop={viewerIsShop}
                active={c.id === activeId}
                href={hrefFor(c.id)}
                online={online}
                typing={typing}
              />
            );
          })
        )}
      </div>
    </div>
  );
}