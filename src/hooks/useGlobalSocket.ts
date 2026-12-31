"use client";

import { useEffect } from "react";
import toast from "react-hot-toast";
import { showToast } from "@/components/pk";
import { getMessageReplyPreview } from "@/lib/chat";
import { useNotificationStore } from "@/store/notificationStore";
import { useChatStore } from "@/store/chatStore";
import { useOnlineStore } from "@/store/onlineStore";
import { useTypingStore } from "@/store/typingStore";
import { FEED_TOPIC, PRESENCE_TOPIC, TYPING_TOPIC, uploadTopic, userTopic } from "@/lib/realtime/topics";

/**
 * The realtime library is large and only signed-in people use it, so it loads
 * after the page shows instead of holding every page back on slow data.
 */
function withRealtime(open: (realtime: typeof import("@/lib/realtime/client")) => () => void) {
  let left = false;
  let close: (() => void) | undefined;
  import("@/lib/realtime/client")
    .then((realtime) => {
      if (!left) close = open(realtime);
    })
    // Counts still refresh by themselves every 30 seconds (useCountPolling).
    .catch((error) => console.warn("[realtime] could not load:", error));
  return () => {
    left = true;
    close?.();
  };
}

/**
 * Global realtime connection that runs in the dashboard layout.
 *
 * Joins the signed-in user's private channel for notifications, order updates
 * and chat badges, plus the app-wide presence channel. Replaces the Socket.IO
 * connection that used to require a long-running Node server.
 */
export function useGlobalSocket(userId?: string) {
  const setUnreadCount = useNotificationStore((s) => s.setUnreadCount);
  const setChatUnread = useChatStore((s) => s.setTotalUnread);
  const setOnlineUsers = useOnlineStore((s) => s.setOnlineUsers);
  const addOnlineUser = useOnlineStore((s) => s.addUser);
  const removeOnlineUser = useOnlineStore((s) => s.removeUser);
  const setTyping = useTypingStore((s) => s.setTyping);
  const clearTyping = useTypingStore((s) => s.clearTyping);

  // ── Signed-in time tracking ──
  // Count visible signed-in time; the server caps gaps to avoid counting idle tabs.
  useEffect(() => {
    if (!userId) return;

    const sendHeartbeat = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/user/heartbeat", { method: "POST" }).catch(() => {});
    };
    const heartbeatInterval = setInterval(sendHeartbeat, 60_000);
    document.addEventListener("visibilitychange", sendHeartbeat);
    sendHeartbeat();

    return () => {
      clearInterval(heartbeatInterval);
      document.removeEventListener("visibilitychange", sendHeartbeat);
    };
  }, [userId]);

  // ── Personal channel: notifications, orders, chat badges and toasts ──
  useEffect(() => {
    if (!userId) return;

    return withRealtime(({ openPrivateChannel, cleanupChannel }) => {
      const opened = openPrivateChannel(userTopic(userId));
      if (!opened) return () => {};

      const { channel } = opened;

      channel
        .on("broadcast", { event: "new_notification" }, ({ payload }) => {
          const data = payload as { userId: string; unreadCount?: number };
          if (data.userId !== userId) return;
          if (data.unreadCount !== undefined) {
            setUnreadCount(data.unreadCount);
          } else {
            useNotificationStore.setState((s) => ({ unreadCount: s.unreadCount + 1 }));
          }
        })
        .on("broadcast", { event: "new_message_count" }, ({ payload }) => {
          const data = payload as { userId: string; totalUnread?: number };
          if (data.userId === userId && typeof data.totalUnread === "number") {
            setChatUnread(data.totalUnread);
          }
        })
        .on("broadcast", { event: "new_message" }, ({ payload }) => {
          const msg = payload as {
            chatId: string;
            senderId: string;
            senderName?: string;
            content?: string;
            type?: string;
            id?: string;
          };
          if (!msg || msg.senderId === userId) return;
          // /customer/chat/<id> and /shop/chat/<id>: the open chat shows it already.
          if (window.location.pathname.endsWith(`/chat/${msg.chatId}`)) return;

          // The badge number itself comes right after, in new_message_count.
          // The chat list (when nothing is open) refreshes itself on this event.
          window.dispatchEvent(new CustomEvent("chat-message-received", { detail: msg }));

          const body =
            msg.type === "image"
              ? "📷 Photo"
              : msg.type === "voice"
                ? "🎤 Voice message"
                : msg.type === "file"
                  ? "📎 File"
                  : getMessageReplyPreview(msg.content || "New message", "text").slice(0, 80);
          const preview = msg.senderName ? `${msg.senderName}: ${body}` : body;
          toast.success(preview, {
            id: `chat-message-${msg.chatId}`,
            duration: 6000,
            icon: "💬",
          });
        })
        .on("broadcast", { event: "order_status_changed" }, ({ payload }) => {
          const data = payload as {
            orderId: string;
            status: string;
            previousStatus?: string;
            title: string;
            message: string;
            actorId?: string;
          };
          window.dispatchEvent(new CustomEvent("order-status-changed", { detail: data }));
          if (data.actorId !== userId) {
            // Use a stable id per order so a new status replaces the old toast
            // instead of stacking up. pk toasts are swipeable to dismiss.
            showToast(data.message, { id: `order-status-${data.orderId}`, duration: 6000 });
          }
          // When user is the actor, just dispatch event - UI will handle it
        })
        .on("broadcast", { event: "delivery_stage_changed" }, ({ payload }) => {
          const data = payload as { orderId: string; title: string; message: string };
          window.dispatchEvent(new CustomEvent("order-status-changed", { detail: data }));
          showToast(data.message, { id: `order-stage-${data.orderId}`, duration: 6000 });
        })
        .on("broadcast", { event: "courier_location_updated" }, ({ payload }) => {
          window.dispatchEvent(new CustomEvent("courier-location-updated", { detail: payload }));
        })
        .on("broadcast", { event: "pickup_location_updated" }, ({ payload }) => {
          window.dispatchEvent(new CustomEvent("pickup-location-updated", { detail: payload }));
        })
        .on("broadcast", { event: "messages_read" }, ({ payload }) => {
          const data = payload as { chatId: string; readerId: string; messageIds: string[] };
          window.dispatchEvent(new CustomEvent("chat-messages-read", { detail: data }));
        })
        .on("broadcast", { event: "review_submitted" }, ({ payload }) => {
          const data = payload as { orderId: string; shopId: string; rating: number; comment: string | null };
          window.dispatchEvent(new CustomEvent("review-submitted", { detail: data }));
        })
        .subscribe();

      return () => {
        void cleanupChannel(opened);
      };
    });
  }, [
    userId,
    setUnreadCount,
    setChatUnread,
    setTyping,
    clearTyping,
  ]);

  // ── Typing previews for the conversation list ──
  useEffect(() => {
    if (!userId) return;

    return withRealtime(({ openPrivateChannel, cleanupChannel }) => {
      const opened = openPrivateChannel(TYPING_TOPIC);
      if (!opened) return () => {};

      const { channel } = opened;

      channel
        .on("broadcast", { event: "user_typing" }, ({ payload }) => {
          const data = payload as { chatId: string; userId: string; userName: string };
          if (!data || data.userId === userId) return;
          setTyping(data.chatId, data.userId, data.userName);
        })
        .on("broadcast", { event: "user_stop_typing" }, ({ payload }) => {
          const data = payload as { chatId: string; userId: string };
          if (!data) return;
          clearTyping(data.chatId, data.userId);
        })
        .subscribe();

      return () => {
        void cleanupChannel(opened);
      };
    });
  }, [userId, setTyping, clearTyping]);

  // ── App-wide presence: who is online right now ──
  useEffect(() => {
    if (!userId) return;

    return withRealtime(({ openPrivateChannel, cleanupChannel }) => {
      const opened = openPrivateChannel(PRESENCE_TOPIC, { presence: { key: userId } });
      if (!opened) return () => {};

      const { channel } = opened;

      channel
        .on("presence", { event: "sync" }, () => {
          setOnlineUsers(Object.keys(channel.presenceState()));
        })
        .on("presence", { event: "join" }, ({ key }) => {
          addOnlineUser(key);
        })
        .on("presence", { event: "leave" }, ({ key }) => {
          removeOnlineUser(key);
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void channel.track({ userId, onlineAt: new Date().toISOString() });
          }
        });

      return () => {
        void cleanupChannel(opened);
      };
    });
  }, [userId, setOnlineUsers, addOnlineUser, removeOnlineUser]);

  // ── Upload and feed updates ──
  useEffect(() => {
    if (!userId) return;

    return withRealtime(({ openPrivateChannel, cleanupChannel }) => {
      const uploadOpened = openPrivateChannel(uploadTopic(userId));
      const feedOpened = openPrivateChannel(FEED_TOPIC);

      uploadOpened?.channel
        .on("broadcast", { event: "upload_completed" }, ({ payload }) => {
          window.dispatchEvent(new CustomEvent("upload-completed", { detail: payload }));
        })
        .on("broadcast", { event: "upload_failed" }, ({ payload }) => {
          window.dispatchEvent(new CustomEvent("upload-failed", { detail: payload }));
        })
        .subscribe();

      feedOpened?.channel
        .on("broadcast", { event: "feed_updated" }, ({ payload }) => {
          window.dispatchEvent(new CustomEvent("feed-updated", { detail: payload }));
        })
        .subscribe();

      return () => {
        void cleanupChannel(uploadOpened);
        void cleanupChannel(feedOpened);
      };
    });
  }, [userId]);
}