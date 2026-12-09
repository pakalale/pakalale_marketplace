"use client";

import { useEffect, useRef } from "react";
import { useNotificationStore } from "@/store/notificationStore";
import { useChatStore } from "@/store/chatStore";
import { useOrderStore } from "@/store/orderStore";
import { normalizeOrderStatus } from "@/lib/orderStatus";

const POLL_INTERVAL = 30_000; // 30 seconds

/** Polls for chat unread count, notification count, and order count. */
export function useCountPolling(userId?: string) {
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);
  const setChatUnread = useChatStore((s) => s.setTotalUnread);
  const setOrderCount = useOrderStore((s) => s.setOpenCount);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchCounts = async () => {
    if (!userId) return;
    try {
      const [notifRes, chatRes, ordersRes] = await Promise.all([
        fetch(`/api/notifications?userId=${userId}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch(`/api/chat?userId=${userId}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch(`/api/orders?shopId=${userId}`)
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      if (notifRes?.unreadCount !== undefined) {
        setUnreadCount(notifRes.unreadCount);
      }
      if (chatRes?.totalUnread !== undefined) {
        setChatUnread(chatRes.totalUnread);
      }
      if (ordersRes?.orders) {
        setOrderCount(
          ordersRes.orders.filter(
            (o: { status: string }) =>
              !["delivered", "completed", "cancelled"].includes(
                normalizeOrderStatus(o.status)
              )
          ).length
        );
      }
    } catch {
      // Silently fail — will retry on next interval
    }
  };

  // Also expose a way to get chat unread count for components that need it locally
  useEffect(() => {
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
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [userId, setUnreadCount, setChatUnread, setOrderCount]);
}