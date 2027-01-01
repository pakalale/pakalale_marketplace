"use client";

import { create } from "zustand";

interface ChatUnreadState {
  /** Chats with something unread, the same number as the "Unread" filter. */
  totalUnread: number;
  setTotalUnread: (count: number) => void;
  resetUnread: () => void;
}

/**
 * One shared chat badge count. The socket pushes the authoritative total after
 * every message and read, and the slow poll corrects it if a socket event was
 * missed (tab asleep, reconnect, another device).
 */
export const useChatStore = create<ChatUnreadState>()((set) => ({
  totalUnread: 0,
  setTotalUnread: (count) => set({ totalUnread: Math.max(0, count) }),
  resetUnread: () => set({ totalUnread: 0 }),
}));
