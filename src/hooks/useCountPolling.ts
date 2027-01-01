"use client";

import { useEffect, useRef } from "react";
import { useNotificationStore } from "@/store/notificationStore";
import { useChatStore } from "@/store/chatStore";
import { useOrderStore } from "@/store/orderStore";

const POLL_INTERVAL = 30_000; // 30 seconds

/** Polls for unread notifications, chats, and active orders. */
export function useCountPolling(userId?: string, { newOrders = false, shopId }: { newOrders?: boolean; shopId?: string } = {}) {
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);
  const setChatUnread = useChatStore((s) => s.setTotalUnread);
  const setActiveOrderCount = useOrderStore((s) => s.setActiveOrderCount);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const fetchCounts = async () => {
      if (!userId) return;
      try {
        const [notifRes, chatRes, ordersCount] = await Promise.all([
          fetch("/api/notifications?countOnly=true", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch("/api/chat?countOnly=true", { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
          // Shop owners count active orders from their shop's order list,
          // which is the same data their Orders page already shows.
          shopId
            ? fetch(`/api/shop/orders`, { cache: "no-store" })
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => {
                  if (!d?.orders) return null;
                  return (d.orders as { status?: string }[]).filter(
                    (o) => o.status !== "completed" && o.status !== "cancelled"
                  ).length;
                })
                .catch(() => null)
            : fetch(`/api/orders?countOnly=true${newOrders ? "&new=true" : ""}`, { cache: "no-store" })
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => (typeof d?.count === "number" ? d.count : null))
                .catch(() => null),
        ]);

        if (notifRes?.unreadCount !== undefined) {
          setUnreadCount(notifRes.unreadCount);
        }

        if (chatRes?.totalUnread !== undefined) {
          setChatUnread(chatRes.totalUnread);
        }
        if (typeof ordersCount === "number") {
          setActiveOrderCount(ordersCount);
        }
      } catch {
        // Silently fail — will retry on next interval
      }
    };

    if (!userId) return;

    // Initial fetch
    fetchCounts();

    // Poll every 30s
    intervalRef.current = setInterval(fetchCounts, POLL_INTERVAL);

    // Also refetch on visibility change (user comes back to tab)
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchCounts();
      }
    };
    const handleOrderStatusChanged = () => {
      fetchCounts();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("order-status-changed", handleOrderStatusChanged);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("order-status-changed", handleOrderStatusChanged);
    };
  }, [userId, newOrders, shopId, setUnreadCount, setChatUnread, setActiveOrderCount]);
}