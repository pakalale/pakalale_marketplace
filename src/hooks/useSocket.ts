"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { cleanupChannel, openPrivateChannel, type PrivateChannel } from "@/lib/realtime/client";
import { chatTopic, TYPING_TOPIC } from "@/lib/realtime/topics";

export interface SocketMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  content: string;
  type: string;
  timestamp: string;
  recipientIds?: string[];
}

interface UseSocketOptions {
  userId?: string;
  chatId?: string;
  onMessage?: (message: SocketMessage) => void;
  onTyping?: (data: { chatId: string; userId: string; userName: string }) => void;
  onStopTyping?: (data: { chatId: string; userId: string }) => void;
  onUserJoined?: (data: { chatId: string; userId: string }) => void;
  onUserLeft?: (data: { chatId: string; userId: string }) => void;
}

export function useSocket({
  userId,
  chatId,
  onMessage,
  onTyping,
  onStopTyping,
  onUserJoined,
  onUserLeft,
}: UseSocketOptions) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const typingChannelRef = useRef<RealtimeChannel | null>(null);
  const chatSubscribedRef = useRef(false);
  const typingSubscribedRef = useRef(false);
  const [isConnected, setIsConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  // Opening another chat starts disconnected with nobody online. Reset while
  // rendering, not inside the effect, so no stale "online" shows for a frame.
  const channelKey = userId && chatId ? `${userId}:${chatId}` : null;
  const [shownKey, setShownKey] = useState(channelKey);
  if (shownKey !== channelKey) {
    setShownKey(channelKey);
    setIsConnected(false);
    setOnlineUsers([]);
  }
  const handlersRef = useRef({ onMessage, onTyping, onStopTyping, onUserJoined, onUserLeft });

  useEffect(() => {
    handlersRef.current = { onMessage, onTyping, onStopTyping, onUserJoined, onUserLeft };
  }, [onMessage, onTyping, onStopTyping, onUserJoined, onUserLeft]);

  useEffect(() => {
    chatSubscribedRef.current = false;
    typingSubscribedRef.current = false;
    if (!userId || !chatId) return;

    const opened: PrivateChannel | null = openPrivateChannel(chatTopic(chatId), {
      presence: { key: userId },
    });
    if (!opened) return;

    const { channel } = opened;
    channelRef.current = channel;

    const openedTyping = openPrivateChannel(TYPING_TOPIC);
    typingChannelRef.current = openedTyping?.channel ?? null;

    openedTyping?.channel.subscribe((status) => {
      typingSubscribedRef.current = status === "SUBSCRIBED";
      setIsConnected(chatSubscribedRef.current && typingSubscribedRef.current);
    });

    channel
      .on("broadcast", { event: "new_message" }, ({ payload }) => {
        handlersRef.current.onMessage?.(payload as SocketMessage);
      })
      .on("broadcast", { event: "user_typing" }, ({ payload }) => {
        const data = payload as { chatId: string; userId: string; userName: string };
        if (!data || data.userId === userId) return;
        handlersRef.current.onTyping?.(data);
      })
      .on("broadcast", { event: "user_stop_typing" }, ({ payload }) => {
        const data = payload as { chatId: string; userId: string };
        if (!data || data.userId === userId) return;
        handlersRef.current.onStopTyping?.(data);
      })
      .on("broadcast", { event: "messages_read" }, ({ payload }) => {
        const data = payload as { chatId: string; readerId: string; messageIds: string[] };
        if (!data || data.chatId !== chatId || data.readerId === userId) return;
        window.dispatchEvent(new CustomEvent("chat-messages-read", { detail: data }));
      })
      .on("presence", { event: "sync" }, () => {
        setOnlineUsers(Object.keys(channel.presenceState()));
      })
      .on("presence", { event: "join" }, ({ key }) => {
        setOnlineUsers((prev) => (prev.includes(key) ? prev : [...prev, key]));
        handlersRef.current.onUserJoined?.({ chatId, userId: key });
      })
      .on("presence", { event: "leave" }, ({ key }) => {
        setOnlineUsers((prev) => prev.filter((id) => id !== key));
        handlersRef.current.onUserLeft?.({ chatId, userId: key });
      })
      .subscribe((status) => {
        chatSubscribedRef.current = status === "SUBSCRIBED";
        setIsConnected(chatSubscribedRef.current && typingSubscribedRef.current);
        if (chatSubscribedRef.current) {
          void channel.track({ userId, joinedAt: new Date().toISOString() });
        }
      });

    return () => {
      chatSubscribedRef.current = false;
      typingSubscribedRef.current = false;
      channelRef.current = null;
      typingChannelRef.current = null;
      setIsConnected(false);
      setOnlineUsers([]);
      void cleanupChannel(opened);
      void cleanupChannel(openedTyping);
    };
  }, [userId, chatId]);

  const startTyping = useCallback(
    (userName: string) => {
      if (!channelRef.current || !userId || !chatId || !chatSubscribedRef.current) return;
      const payload = { chatId, userId, userName };
      void channelRef.current.send({ type: "broadcast", event: "user_typing", payload });
      if (typingSubscribedRef.current) {
        void typingChannelRef.current?.send({ type: "broadcast", event: "user_typing", payload });
      }
    },
    [userId, chatId]
  );

  const stopTyping = useCallback(() => {
    if (!channelRef.current || !userId || !chatId || !chatSubscribedRef.current) return;
    const payload = { chatId, userId };
    void channelRef.current.send({ type: "broadcast", event: "user_stop_typing", payload });
    if (typingSubscribedRef.current) {
      void typingChannelRef.current?.send({ type: "broadcast", event: "user_stop_typing", payload });
    }
  }, [userId, chatId]);

  return { isConnected, onlineUsers, startTyping, stopTyping };
}
