"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, PhoneCall } from "lucide-react";
import MessageBubble from "@/components/MessageBubble";
import MessageInput from "@/components/MessageInput";
import ChatListSimple from "@/components/ChatListSimple";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuthStore } from "@/store/authStore";
import { usePushStore } from "@/store/pushStore";
import {
  useChats,
  useChatMessages,
  sendMessage,
  type ChatData,
  type MessageData,
} from "@/hooks/useApi";
import { useSocket, type SocketMessage } from "@/hooks/useSocket";
import { useOnlineStore } from "@/store/onlineStore";
import { formatLastSeen, groupMessagesByDay } from "@/lib/formatTime";
import { getMessageReplyPreview } from "@/lib/chat";

export default function ChatPage() {
  const searchParams = useSearchParams();
  const chatIdFromUrl = searchParams.get("chatId");
  const { user } = useAuthStore();
  const [showChatList, setShowChatList] = useState(!chatIdFromUrl);
  const [activeChat, setActiveChat] = useState<ChatData | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{
    messageId: string;
    content: string;
    senderName: string;
  } | null>(null);

  // Pending messages — messages sent locally but not yet confirmed by server
  const [pendingMessages, setPendingMessages] = useState<MessageData[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const unreadDividerRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasScrolledOnOpen = useRef(false);
  const isUserScrolledUp = useRef(false);

  // Fetch chat list to auto-select from URL
  const { data: chatsData } = useChats(user?.id || null);
  const chats = useMemo(() => chatsData?.chats || [], [chatsData]);

  // Only the ?chatId= we landed on opens a chat. Back/forward navigation is
  // handled by popstate; re-reading the param would reopen the chat on back.
  const initialChatIdRef = useRef(chatIdFromUrl);

  useEffect(() => {
    const id = initialChatIdRef.current;
    if (!id || activeChat || chats.length === 0) return;
    const found = chats.find((c) => c.id === id);
    if (!found) return;
    initialChatIdRef.current = null;
    setActiveChat(found);
    setShowChatList(false);
    hasScrolledOnOpen.current = false;
    isUserScrolledUp.current = false;
    setPendingMessages([]);
  }, [chats, activeChat]);

  // A deep link has no chat-list entry beneath it, so native back would leave
  // the page entirely. Seed one: back goes to the list, then to the app page
  // the user came from.
  useEffect(() => {
    if (!chatIdFromUrl || window.history.state?.chatId === chatIdFromUrl) return;
    // Keep Next's router state on the list entry so App Router navigation still works.
    window.history.replaceState(window.history.state, "", "/customer/chat");
    window.history.pushState(
      { chatId: chatIdFromUrl },
      "",
      `/customer/chat?chatId=${chatIdFromUrl}`
    );
  }, [chatIdFromUrl]);

  const {
    data: messagesData,
    refetch: refetchMessages,
    setData: setMessagesData,
  } = useChatMessages(activeChat?.id || null);
  const messages: MessageData[] = messagesData?.messages || [];

  // Combine server messages with pending messages
  const allMessages = useMemo(() => {
    const serverIds = new Set(messages.map((m) => m.id));
    const stillPending = pendingMessages.filter((m) => !serverIds.has(m.id));
    return [...messages, ...stillPending];
  }, [messages, pendingMessages]);

  // Calculate unread divider position
  const unreadDividerIndex = useMemo(() => {
    if (!user?.id || allMessages.length === 0) return -1;
    const idx = allMessages.findIndex(
      (m) => !m.isRead && m.senderId !== user.id
    );
    return idx;
  }, [allMessages, user?.id]);

  const hasUnread = unreadDividerIndex >= 0;

  // Messages grouped per day: every day owns its label, which pins to the top
  // of that day's messages until the next day's label pushes it away.
  const messageGroups = useMemo(() => groupMessagesByDay(allMessages), [allMessages]);

  // Track if user scrolled up
  const handleScroll = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const isAtBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight < 50;
    isUserScrolledUp.current = !isAtBottom;
  }, []);

  // ── Native back handling ──
  // When entering a chat, push state so native back goes to chatlist
  const goToChatList = useCallback(() => {
    setActiveChat(null);
    setReplyTo(null);
    setPendingMessages([]);
    setTypingUser(null);
    setShowChatList(true);
    hasScrolledOnOpen.current = false;
    isUserScrolledUp.current = false;
    window.history.replaceState(null, "", "/customer/chat");
  }, []);

  const enterChat = useCallback((chat: ChatData) => {
    setActiveChat(chat);
    setTypingUser(null);
    setReplyTo(null);
    setPendingMessages([]);
    setShowChatList(false);
    hasScrolledOnOpen.current = false;
    isUserScrolledUp.current = false;
    // Push a new history entry so native back returns to chatlist
    window.history.pushState(
      { chatId: chat.id },
      "",
      `/customer/chat?chatId=${chat.id}`
    );
  }, []);

  const handleBack = useCallback(() => {
    // enterChat pushes a { chatId } entry, so back lands on the chat list.
    if (window.history.state?.chatId) window.history.back();
    else goToChatList();
  }, [goToChatList]);

  // Native back/forward: the URL decides which view to show. A chat URL keeps
  // the conversation open, a bare /customer/chat shows the list.
  useEffect(() => {
    const handlePopState = () => {
      const id = new URLSearchParams(window.location.search).get("chatId");
      const found = id ? chats.find((c) => c.id === id) : undefined;
      setReplyTo(null);
      setPendingMessages([]);
      setTypingUser(null);
      hasScrolledOnOpen.current = false;
      isUserScrolledUp.current = false;
      if (found) {
        setActiveChat(found);
        setShowChatList(false);
      } else {
        setActiveChat(null);
        setShowChatList(true);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [chats]);

  // Socket.IO: receive messages from OTHER users only
  const handleNewMessage = useCallback(
    (msg: SocketMessage) => {
      if (msg.chatId !== activeChat?.id) return;
      refetchMessages();
    },
    [activeChat?.id, refetchMessages]
  );

  const handleTyping = useCallback(
    (data: { chatId: string; userId: string; userName: string }) => {
      if (data.chatId !== activeChat?.id || data.userId === user?.id) return;
      setTypingUser(data.userName);
    },
    [activeChat?.id, user?.id]
  );

  const handleStopTyping = useCallback(
    (data: { chatId: string; userId: string }) => {
      if (data.chatId !== activeChat?.id) return;
      setTypingUser(null);
    },
    [activeChat?.id]
  );

  const { startTyping, stopTyping } = useSocket({
    userId: user?.id,
    chatId: activeChat?.id || undefined,
    onMessage: handleNewMessage,
    onTyping: handleTyping,
    onStopTyping: handleStopTyping,
  });

  // Scroll to bottom on first load, then smooth on new messages
  useEffect(() => {
    if (!messagesEndRef.current || allMessages.length === 0) return;

    if (!hasScrolledOnOpen.current) {
      // On first load: scroll to unread divider if exists, otherwise bottom
      if (unreadDividerRef.current) {
        setTimeout(() => {
          unreadDividerRef.current?.scrollIntoView({
            behavior: "instant",
            block: "start",
          });
        }, 50);
      } else {
        // Scroll to absolute bottom so last message is above the input
        messagesEndRef.current.scrollIntoView({ behavior: "instant" });
      }
      hasScrolledOnOpen.current = true;
    } else if (!isUserScrolledUp.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [allMessages, hasUnread]);

  // Mark messages as read when chat is opened
  useEffect(() => {
    if (
      !activeChat?.id ||
      !user?.id ||
      !messagesData ||
      messagesData.messages.some((message) => message.chatId !== activeChat.id) ||
      !messagesData.messages.some((message) => message.senderId !== user.id && !message.isRead)
    ) return;

    const unreadMessageIds = new Set(
      messagesData.messages
        .filter((message) => message.senderId !== user.id && !message.isRead)
        .map((message) => message.id)
    );
    let cancelled = false;
    const markAsRead = async () => {
      try {
        const response = await fetch("/api/chat", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "markRead",
            chatId: activeChat.id,
            senderId: user.id,
          }),
        });
        if (!response.ok) throw new Error(`Failed to mark messages read (${response.status})`);
        if (cancelled) return;

        setMessagesData((previous) => ({
          messages: (previous?.messages || []).map((message) =>
            message.chatId === activeChat.id && unreadMessageIds.has(message.id)
              ? {
                  ...message,
                  isRead: true,
                  readBy: message.readBy.includes(user.id)
                    ? message.readBy
                    : [...message.readBy, user.id],
                }
              : message
          ),
        }));
      } catch (error) {
        if (!cancelled) console.error("Failed to mark chat messages as read:", error);
      }
    };
    void markAsRead();

    return () => {
      cancelled = true;
    };
  }, [activeChat?.id, user?.id, messagesData, setMessagesData]);

  // Clear typing indicator after 3 seconds
  useEffect(() => {
    if (typingUser) {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => setTypingUser(null), 3000);
    }
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [typingUser]);

  const pendingVoiceIdRef = useRef<string | null>(null);

  const handlePendingVoice = (blobUrl: string) => {
    if (!activeChat || !user) return;
    const senderName = `${user.firstName} ${user.lastName}`;
    const tempId = `pending-voice-${Date.now()}`;
    pendingVoiceIdRef.current = tempId;
    const pendingMsg: MessageData = {
      id: tempId,
      chatId: activeChat.id,
      senderId: user.id,
      senderName,
      senderRole: "customer",
      content: blobUrl,
      type: "voice",
      isRead: false,
      readBy: [],
      timestamp: new Date().toISOString(),
    };
    setPendingMessages((prev) => [...prev, pendingMsg]);
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      isUserScrolledUp.current = false;
    }, 50);
  };

  const handleSendMessage = async (
    content: string,
    type?: "text" | "image" | "file" | "voice"
  ) => {
    if (!content.trim() || !activeChat || !user) return;

    const senderName = `${user.firstName} ${user.lastName}`;
    const existingVoiceId = pendingVoiceIdRef.current;
    pendingVoiceIdRef.current = null;
    let tempId = `pending-${Date.now()}`;

    // For voice notes, the pending message was already shown with a blob URL.
    // Update it in place with the Cloudinary URL instead of creating a duplicate.
    if (existingVoiceId && type === "voice") {
      tempId = existingVoiceId;
      setPendingMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, content } : m))
      );
    } else {
      const pendingMsg: MessageData = {
        id: tempId,
        chatId: activeChat.id,
        senderId: user.id,
        senderName,
        senderRole: "customer",
        content,
        type: type || "text",
        isRead: false,
        readBy: [],
        replyTo: replyTo || undefined,
        timestamp: new Date().toISOString(),
      };
      setPendingMessages((prev) => [...prev, pendingMsg]);
    }

    // Scroll to bottom immediately for sent messages
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      isUserScrolledUp.current = false;
    }, 50);

    const payload: Record<string, unknown> = {
      chatId: activeChat.id,
      senderId: user.id,
      senderName,
      senderRole: "customer",
      content,
      type: type || "text",
    };
    if (replyTo) {
      payload.replyTo = replyTo;
      setReplyTo(null);
    }

    // The chat API delivers the message over the socket itself, so sending here
    // would duplicate the message and double the receiver's unread badge.
    try {
      await sendMessage(
        payload as Parameters<typeof sendMessage>[0]
      );
      setPendingMessages((prev) => prev.filter((m) => m.id !== tempId));
      refetchMessages();
      void usePushStore.getState().suggest("message");
    } catch (e) {
      console.error("Failed to send message:", e);
      setPendingMessages((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, content: `${content} (failed)` } : m
        )
      );
    }
  };

  const [imageUploading, setImageUploading] = useState(false);

  const handleSendImage = async (file: File) => {
    if (!activeChat || !user) return;
    setImageUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "pakalale/chat");
      formData.append("type", file.type.startsWith("video/") ? "video" : "image");
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      if (res.ok) {
        const data = await res.json();
        handleSendMessage(data.url, file.type.startsWith("video/") ? "image" : "image");
      }
    } catch (err) {
      console.error("Image upload failed:", err);
    } finally {
      setImageUploading(false);
    }
  };

  const handleReply = (message: MessageData) => {
    setReplyTo({
      messageId: message.id,
      content: getMessageReplyPreview(message.content, message.type),
      senderName: message.senderName,
    });
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (messageId.startsWith("pending-")) {
      setPendingMessages((prev) => prev.filter((m) => m.id !== messageId));
      return;
    }
    try {
      await fetch("/api/chat", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", messageId }),
      });
      refetchMessages();
    } catch (e) {
      console.error("Failed to delete message:", e);
    }
  };

  const handleEditMessage = async (messageId: string, newContent: string) => {
    if (messageId.startsWith("pending-")) {
      setPendingMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, content: newContent } : m
        )
      );
      return;
    }
    try {
      await fetch("/api/chat", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "edit",
          messageId,
          content: newContent,
        }),
      });
      refetchMessages();
    } catch (e) {
      console.error("Failed to edit message:", e);
    }
  };

  const handleChatSelect = (chat: ChatData) => {
    enterChat(chat);
  };

  // Show chat skeleton while a direct ?chatId= link is still resolving
  if (chatIdFromUrl && !activeChat && !chatsData) {
    return (
      <div className="h-[100dvh] bg-background flex flex-col">
        <header className="sticky top-0 z-50 bg-background/90 backdrop-blur-lg border-b border-border shrink-0">
          <div className="flex items-center justify-between px-4 h-14">
            <div className="h-8 w-20 bg-muted rounded animate-pulse" />
            <div className="text-center space-y-1">
              <div className="h-3 w-24 bg-muted rounded animate-pulse mx-auto" />
              <div className="h-2 w-16 bg-muted rounded animate-pulse mx-auto" />
            </div>
            <div className="h-8 w-8 bg-muted rounded animate-pulse" />
          </div>
        </header>
        <div className="flex-1 p-3 space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className={`flex ${i % 2 === 0 ? "justify-end" : "justify-start"}`}
            >
              <div
                className="bg-muted rounded-2xl px-4 py-2.5 space-y-1"
                style={{ width: `${60 + Math.random() * 30}%` }}
              >
                <div className="h-3 w-full bg-background/30 rounded animate-pulse" />
                <div className="h-2 w-12 bg-background/30 rounded animate-pulse" />
              </div>
            </div>
          ))}
        </div>
        <div className="shrink-0 p-3 border-t border-border">
          <div className="h-10 bg-muted rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (showChatList) {
    return (
      <div className="h-[100dvh] bg-background flex flex-col">
        <ChatListSimple
          userId={user?.id || ""}
          onChatSelect={handleChatSelect}
        />
      </div>
    );
  }

  const otherName = activeChat?.otherParticipant?.name || "Shop Owner";
  const otherId = activeChat?.otherParticipant?.id;
  const profileHref = otherId ? `/customer/profile/${otherId}` : null;
  // Normalise before handing to the dialer so "+254 712 345 678" still works.
  const otherPhone = (activeChat?.otherParticipant?.phone || "").replace(/[^\d+]/g, "");
  const phoneHref = otherPhone ? `tel:${otherPhone}` : null;
  const otherOnline =
    !!otherId && useOnlineStore.getState().onlineUserIds.has(otherId);
  const presenceLabel = otherOnline
    ? "Online"
    : formatLastSeen(activeChat?.otherParticipant?.lastActiveAt) || "Offline";

  return (
    <>
    <div className="h-[100dvh] bg-background flex flex-col">
      <header className="sticky top-0 z-50 bg-background/90 backdrop-blur-lg border-b border-border shrink-0">
        <div className="flex items-center justify-between px-4 h-14">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Back to chats"
              className="-ml-2 h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-full text-foreground hover:bg-muted transition-colors lg:hidden"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <div className="relative shrink-0">
              <a
                href={profileHref ?? undefined}
                aria-label={`Open ${otherName}'s profile`}
                className="block"
              >
                <Avatar className="h-8 w-8">
                  <AvatarImage src={activeChat?.otherParticipant?.avatar} alt={otherName} />
                  <AvatarFallback className="bg-primary/10 text-brand text-xs">{otherName?.charAt(0) || "?"}</AvatarFallback>
                </Avatar>
              </a>
              {activeChat?.otherParticipant?.id && useOnlineStore.getState().onlineUserIds.has(activeChat.otherParticipant.id) && (
                <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 border-2 border-background rounded-full" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold truncate">{otherName}</h1>
              <p className="text-[10px] text-muted-foreground">
                {typingUser
                  ? <span className="text-emerald-500">typing...</span>
                  : otherOnline
                    ? <span className="text-emerald-500">Online</span>
                    : presenceLabel}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {phoneHref && (
              <a
                href={phoneHref}
                aria-label={`Call ${otherName}`}
                className="h-8 w-8 inline-flex items-center justify-center rounded-md text-brand hover:bg-muted transition-colors"
              >
                <PhoneCall className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
      </header>

      <div
        ref={messagesContainerRef}
        className="relative flex-1 overflow-y-auto flex flex-col p-3 pb-24 lg:px-8"
        onScroll={handleScroll}
      >
        {/* Spacer pushes messages to the bottom — they grow upward from here */}
        <div className="flex-1" />
        {messageGroups.map((group) => (
          <section key={group.key} className="shrink-0">
            {/* Day label: pinned to the top of its own day, then pushed away by the next one. */}
            <div className="sticky top-0 z-20 flex justify-center py-2 pointer-events-none">
              <span className="rounded-full bg-muted px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground shadow-sm">
                {group.label}
              </span>
            </div>
        {group.entries.map(({ message, index: idx }) => (
          <div key={message.id} className="mb-3 shrink-0">
            {idx === unreadDividerIndex && (
              <div ref={unreadDividerRef} className="flex items-center gap-2 my-4">
                <div className="flex-1 h-px bg-primary/30" />
                <span className="text-[10px] font-semibold text-brand bg-primary/10 px-2 py-0.5 rounded-full">
                  Unread messages
                </span>
                <div className="flex-1 h-px bg-primary/30" />
              </div>
            )}
            <MessageBubble
              message={message}
              currentUserId={user?.id}
              onReply={handleReply}
              onDelete={handleDeleteMessage}
              onEdit={handleEditMessage}
              showAvatar={
                idx === 0 ||
                allMessages[idx - 1]?.senderId !== message.senderId
              }
              isConsecutive={
                idx > 0 &&
                allMessages[idx - 1]?.senderId === message.senderId
              }
              isPending={message.id.startsWith("pending-")}
              avatar={message.senderId !== user?.id ? activeChat?.otherParticipant?.avatar : undefined}
              isDelivered={message.senderId === user?.id && !message.id.startsWith("pending-") && activeChat?.otherParticipant?.id != null && useOnlineStore.getState().onlineUserIds.has(activeChat.otherParticipant.id)}
            />
          </div>
        ))}
          </section>
        ))}
        {typingUser && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground px-2">
            <div className="flex gap-1">
              <span
                className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce"
                style={{ animationDelay: "0ms" }}
              />
              <span
                className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce"
                style={{ animationDelay: "150ms" }}
              />
              <span
                className="w-1.5 h-1.5 bg-muted-foreground rounded-full animate-bounce"
                style={{ animationDelay: "300ms" }}
              />
            </div>
            <span>{typingUser} is typing...</span>
          </div>
        )}
        <div ref={messagesEndRef} className="h-0" />
      </div>
    </div>

    {/* Input — truly fixed, never moves */}
    <div className="fixed left-0 right-0 bottom-0 z-40 bg-background border-t border-border safe-area-bottom lg:left-64">
      <MessageInput
        onSendMessage={handleSendMessage}
        onSendImage={handleSendImage}
        onPendingVoice={handlePendingVoice}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        placeholder={`Message ${otherName}...`}
        uploading={imageUploading}
        onTyping={() => startTyping(`${user?.firstName} ${user?.lastName}`)}
        onStopTyping={() => stopTyping()}
      />
    </div>
    </>
  );
}
