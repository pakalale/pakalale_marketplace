"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect } from "react";
import { CartButton } from "@/components/app/TopActions";
import { DesktopBar } from "@/components/discover/shared";
import { Icons } from "@/components/icons";
import { EmptyState, useIsWide } from "@/components/pk";
import { useChats } from "@/hooks/useApi";
import { useAuthStore } from "@/store/authStore";
import { ChatConversation } from "./ChatConversation";
import { ChatList } from "./ChatList";
import type { ChatListItem } from "./chatShared";

/**
 * Messages (Phase 4a). Phones show the list or one conversation at
 * /customer/chat/<id>; from 1024px both sit side by side in one card.
 */
export function MessagesView({ basePath = "/customer/chat", ordersBase = "/customer/orders", profileBase = "/customer/profile" }: { basePath?: string; ordersBase?: string; profileBase?: string } = {}) {
  const params = useParams<{ chatId?: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const wide = useIsWide("(min-width: 1024px)");
  const user = useAuthStore((s) => s.user);
  const chatId = params.chatId;
  const BASE = basePath;

  // Links from before Phase 4 (and push notifications already sent) use ?chatId=.
  const legacy = search.get("chatId");
  useEffect(() => {
    if (legacy && !chatId) router.replace(`${BASE}/${legacy}`);
  }, [legacy, chatId, router, BASE]);

  const { data, error, refetch, setData } = useChats(user?.id ?? null);
  const chats = data?.chats as unknown as ChatListItem[] | undefined;
  const refresh = useCallback(() => void refetch(), [refetch]);
  // The list and its Unread filter clear together with the menu badge.
  const read = useCallback(
    (id: string) => {
      setData((d) => (d ? { ...d, chats: d.chats.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)) } : d)!);
      refresh();
    },
    [setData, refresh],
  );
  useEffect(() => {
    window.addEventListener("chat-message-received", refresh);
    return () => window.removeEventListener("chat-message-received", refresh);
  }, [refresh]);

  if (!user) return null;
  const viewer = { id: user.id, name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || "You" };
  const list = (
    <ChatList chats={chats} failed={!!error} onRetry={refresh} viewerId={viewer.id} viewerName={viewer.name} viewerIsShop={user.role === "shop_owner"} activeId={chatId} hrefFor={(id) => `${BASE}/${id}`} />
  );
  const conversation = chatId ? <ChatConversation key={chatId} chatId={chatId} viewer={viewer} backHref={BASE} onChanged={refresh} onRead={read} ordersBase={ordersBase} profileBase={profileBase} /> : null;

  if (!wide) {
    if (conversation) return <div className="flex h-dvh flex-col bg-bg">{conversation}</div>;
    return (
      <div className="flex min-h-dvh flex-col">
        <header className="pk-topbar pk-shell-mobile-only pl-4">
          <h1 className="pk-topbar-title m-0">Messages</h1>
          <CartButton />
        </header>
        {list}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <DesktopBar />
      <div className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-4 px-6 pb-8 pt-6">
        <h1 className="m-0 text-headline font-bold">Messages</h1>
        {chats && chats.length === 0 && !chatId ? (
          // Nothing to pick from: one message, not an empty list beside an empty pane.
          <div className="flex min-h-[520px] items-center justify-center rounded-[var(--radius-lg)] border border-line bg-surface">{list}</div>
        ) : (
        <div className="flex h-[calc(100dvh-196px)] min-h-[520px] overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface">
          <div className="flex w-[340px] shrink-0 flex-col border-r border-line">{list}</div>
          <div className="flex min-w-0 flex-1 flex-col">
            {conversation ?? (
              <EmptyState icon={Icons.messages} title="Pick a conversation" className="m-auto">
                Messages with shops show here. Order chats stay linked to the order.
              </EmptyState>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
