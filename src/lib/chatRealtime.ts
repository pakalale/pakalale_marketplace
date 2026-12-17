import { getMessageReplyPreview } from "@/lib/chat";
import { prisma } from "@/lib/prisma";
import { queuePush } from "@/lib/push";
import { wantsPush } from "@/lib/notificationPrefs";
import { chatTopic, userTopic } from "@/lib/realtime/topics";
import { broadcast } from "@/lib/realtime/server";

/**
 * Realtime chat fan-out.
 *
 * Messages are written by the REST route, so the server has to push them onto
 * the Supabase channels itself — otherwise a badge only moves when the next
 * poll happens and the receiver's open conversation never refreshes.
 */

async function totalUnreadFor(userId: string) {
  return prisma.message.count({
    where: {
      isRead: false,
      senderId: { not: userId },
      chat: { isActive: true, participants: { some: { userId } } },
    },
  });
}

/** Push the recipient's fresh chat badge count. */
export async function emitChatUnreadCount(userId: string) {
  try {
    const totalUnread = await totalUnreadFor(userId);
    await broadcast(userTopic(userId), "new_message_count", { userId, totalUnread });
  } catch (error) {
    console.error("Failed to emit chat unread count:", error);
  }
}

export interface ChatMessageEvent {
  chatId: string;
  messageId: string;
  senderId: string;
  senderName: string;
  content: string;
  type: string;
  createdAt: string;
  recipientIds: string[];
}

/** Reach recipients who don't have the app open. */
async function pushChatMessage(message: ChatMessageEvent) {
  try {
    const allowed = await wantsPush(message.recipientIds, "Messages");
    if (allowed.length === 0) return;
    const recipients = await prisma.user.findMany({
      where: { id: { in: allowed } },
      select: { id: true, role: true },
    });
    for (const { id, role } of recipients) {
      queuePush([id], {
        title: message.senderName || "New message",
        body: getMessageReplyPreview(message.content, message.type),
        url: role === "ShopOwner" ? `/shop/chat?chatId=${message.chatId}` : `/customer/chat/${message.chatId}`,
        // One notification per conversation, however many messages arrive.
        tag: `chat:${message.chatId}`,
        urgent: true,
      });
    }
  } catch (error) {
    console.error("Failed to queue chat push:", error);
  }
}

/** Deliver a newly created message to the conversation and every recipient. */
export async function emitChatMessage(message: ChatMessageEvent) {
  const payload = {
    id: message.messageId,
    chatId: message.chatId,
    senderId: message.senderId,
    senderName: message.senderName,
    content: message.content,
    type: message.type,
    timestamp: message.createdAt,
    recipientIds: message.recipientIds,
  };

  // The conversation channel keeps an open chat in sync; the per-user channels
  // drive the global badge and toast for recipients elsewhere in the app.
  await Promise.all([
    pushChatMessage(message),
    broadcast(chatTopic(message.chatId), "new_message", payload),
    ...message.recipientIds.map((recipientId) => broadcast(userTopic(recipientId), "new_message", payload)),
  ]);

  await Promise.all(message.recipientIds.map((recipientId) => emitChatUnreadCount(recipientId)));
}

export async function emitChatRead(chatId: string, readerId: string, messageIds: string[]) {
  if (!messageIds.length) return;
  await broadcast(chatTopic(chatId), "messages_read", { chatId, readerId, messageIds });
}
