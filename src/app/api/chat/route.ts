import { after, NextRequest, NextResponse } from "next/server";
import { MessageType, Prisma, SenderRole } from "@prisma/client";
import { isDeletedEmail } from "@/lib/accountDeletion";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { getMessageReplyPreview, locationText } from "@/lib/chat";
import { emitChatMessage, emitChatUnreadCount, emitChatRead } from "@/lib/chatRealtime";
import { getCached, setCache, invalidateCache } from "@/lib/cache";
import { ABOUT_SELECT, aboutOf, linkChat, senderFor, shopsOfOwners, type CardMeta } from "@/lib/chatThreads";
import { formatMoney, shortOrderId } from "@/lib/format";
import { unreadChatCount } from "@/lib/unreadCounts";
import { productHref } from "@/lib/productLink";

export const maxDuration = 30;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_VOICE_SECONDS = 60 * 60;
const MESSAGE_TYPES: Record<string, MessageType> = { text: MessageType.Text, image: MessageType.Image, file: MessageType.File, voice: MessageType.Voice, system: MessageType.System };
const API_ROLES: Record<string, string> = { Customer: "customer", ShopOwner: "shop_owner", Admin: "admin" };

function invalidateChat(chatId: string, participantIds: string[]) {
  invalidateCache(`chat:messages:${chatId}`);
  // The Notifications page lists unread chats too.
  participantIds.forEach((id) => invalidateCache(`notif:${id}:messages`));
}

function messageDto(message: {
  id: string; chatId: string; senderId: string; senderName: string; senderRole: SenderRole;
  content: string; type: MessageType; isRead: boolean; reads: Array<{ userId: string }>;
  replyToMessageId: string | null; replyContent: string | null; replySenderName: string | null; createdAt: Date; meta?: Prisma.JsonValue;
}) {
  return {
    id: message.id,
    chatId: message.chatId,
    senderId: message.senderId,
    senderName: message.senderName,
    senderRole: API_ROLES[message.senderRole] || "customer",
    content: message.content,
    type: message.type.toLowerCase(),
    isRead: message.isRead,
    readBy: message.reads.map((read) => read.userId),
    replyTo: message.replyToMessageId ? { messageId: message.replyToMessageId, content: message.replyContent || "", senderName: message.replySenderName || "" } : undefined,
    meta: message.meta ?? null,
    timestamp: message.createdAt,
  };
}

/** The buyer and the shop owner of a two-person chat, when it is one. */
async function chatPair(participantIds: string[]) {
  if (participantIds.length !== 2) return null;
  const users = await prisma.user.findMany({ where: { id: { in: participantIds } }, select: { id: true, role: true } });
  const shopOwner = users.find((user) => user.role === "ShopOwner");
  const customer = users.find((user) => user.id !== shopOwner?.id);
  return shopOwner && customer ? { customerId: customer.id, shopOwnerId: shopOwner.id } : null;
}

/**
 * A product, order or location card from the attach sheet. The server writes
 * the text that older screens and push previews show, and checks the card is
 * one this chat may carry: a product or order of the two people in it.
 */
async function readCard(raw: unknown, participantIds: string[], senderId: string): Promise<{ meta: CardMeta; content: string } | { error: string } | null> {
  if (!raw || typeof raw !== "object") return null;
  const card = raw as Record<string, unknown>;
  if (card.kind === "product") {
    if (typeof card.productId !== "string" || !UUID_PATTERN.test(card.productId)) return { error: "Invalid product" };
    const product = await prisma.product.findFirst({ where: { id: card.productId, shop: { ownerId: { in: participantIds } } }, select: { id: true, slug: true, name: true, price: true } });
    if (!product) return { error: "That product isn't from this shop" };
    return { meta: { kind: "product", productId: product.id }, content: `${product.name} · ${formatMoney(Number(product.price))}\n${productHref(product)}` };
  }
  if (card.kind === "order") {
    if (typeof card.orderId !== "string" || !UUID_PATTERN.test(card.orderId)) return { error: "Invalid order" };
    const order = await prisma.order.findFirst({ where: { id: card.orderId, customerId: { in: participantIds }, shop: { ownerId: { in: participantIds } } }, select: { id: true, total: true } });
    if (!order) return { error: "That order isn't between you two" };
    return { meta: { kind: "order", orderId: order.id }, content: `Order ${shortOrderId(order.id)} · ${formatMoney(Number(order.total))}` };
  }
  if (card.kind === "location" && card.shop === true) {
    // The shop's saved pin, read here: the phone may be far from the shop.
    const shop = await prisma.shop.findFirst({ where: { ownerId: senderId }, select: { latitude: true, longitude: true } });
    if (shop?.latitude == null || shop.longitude == null) return { error: "Place your shop's pin in Settings first" };
    const at = { lat: shop.latitude, lng: shop.longitude };
    return { meta: { kind: "location", ...at, shop: true }, content: locationText(at, true) };
  }
  if (card.kind === "location") {
    const lat = Number(card.lat);
    const lng = Number(card.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { error: "Invalid location" };
    const at = { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 };
    return { meta: { kind: "location", ...at }, content: locationText(at, false) };
  }
  return { error: "Invalid card" };
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const requestedUserId = searchParams.get("userId");
    if (requestedUserId && requestedUserId !== session.id && session.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const chatId = searchParams.get("chatId");
    if (chatId) {
      if (!UUID_PATTERN.test(chatId)) return NextResponse.json({ error: "Invalid chatId" }, { status: 400 });
      const chat = await prisma.chat.findFirst({ where: { id: chatId, isActive: true, participants: { some: { userId: session.id } } }, select: { id: true } });
      if (!chat) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
      const cleared = await prisma.chatArchive.findUnique({ where: { chatId_userId: { chatId, userId: session.id } }, select: { archivedAt: true } });
      // Per person: someone who deleted the chat only sees what came after.
      const cacheKey = `chat:messages:${chatId}:${cleared ? session.id : "all"}`;
      const cached = getCached(cacheKey);
      if (cached) return NextResponse.json(cached);
      const messages = await prisma.message.findMany({ where: { chatId, ...(cleared ? { createdAt: { gt: cleared.archivedAt } } : {}) }, orderBy: { createdAt: "asc" }, include: { reads: { select: { userId: true } } } });
      const result = { messages: messages.map(messageDto) };
      setCache(cacheKey, result, 10_000);
      return NextResponse.json(result);
    }

    // The badge alone, for the check every page makes.
    if (searchParams.get("countOnly") === "true") return NextResponse.json({ totalUnread: await unreadChatCount(session.id) });

    // Not cached: each server keeps its own copy, so a chat read through one
    // would show as unread again from another.
    const rows = await prisma.chat.findMany({
      where: { isActive: true, participants: { some: { userId: session.id } } },
      orderBy: { lastMessageAt: "desc" },
      take: 100,
      include: {
        participants: { include: { user: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, role: true, phone: true, lastActiveAt: true, shops: { take: 1, select: { id: true, name: true, profileImageUrl: true, contactPhone: true } } } } } },
        lastMessage: { include: { reads: { select: { userId: true } } } },
        ...ABOUT_SELECT,
        messages: { where: { senderId: { not: session.id }, isRead: false }, select: { id: true } },
        archivedBy: { where: { userId: session.id }, select: { archivedAt: true } },
      },
    });
    // A deleted chat stays away until something new is said in it.
    const chats = rows.filter((chat) => !chat.archivedBy[0] || chat.lastMessageAt > chat.archivedBy[0].archivedAt);
    const ownerIds = [...new Set(chats.flatMap((chat) => chat.participants.filter(({ user }) => user.id !== session.id && user.role === "ShopOwner").map(({ user }) => user.id)))];
    const shops = await shopsOfOwners(ownerIds);
    const result = {
      chats: chats.map((chat) => {
        const participants = chat.participants.map(({ user }) => {
          const shop = user.role === "ShopOwner" ? user.shops[0] : undefined;
          return { id: user.id, name: shop?.name || `${user.firstName} ${user.lastName}`.trim(), avatar: shop?.profileImageUrl || user.avatarUrl, role: API_ROLES[user.role], phone: shop?.contactPhone || user.phone || "", lastActiveAt: user.lastActiveAt.toISOString(), ...(shop ? { shopId: shop.id } : {}) };
        });
        const last = chat.lastMessage;
        return {
          id: chat.id,
          type: chat.type,
          participants,
          otherParticipant: participants.find((participant) => participant.id !== session.id) || null,
          lastMessage: last ? { id: last.id, content: last.content, senderId: last.senderId, type: last.type.toLowerCase(), isRead: last.isRead, readBy: last.reads.map((read) => read.userId), meta: last.meta, timestamp: last.createdAt } : null,
          // Phase 4: what the chat is about and the shop's card, for the new Messages list.
          about: aboutOf(chat),
          shop: (() => {
            const other = participants.find((participant) => participant.id !== session.id);
            return other ? shops.get(other.id) ?? null : null;
          })(),
          lastMessageTime: chat.lastMessageAt,
          unreadCount: chat.messages.length,
          isActive: chat.isActive,
          createdAt: chat.createdAt,
          updatedAt: chat.updatedAt,
        };
      }),
      totalUnread: chats.filter((chat) => chat.messages.length > 0).length,
    };
    return NextResponse.json(result);
  } catch (error) {
    console.error("Chat GET error:", error);
    return NextResponse.json({ error: "Failed to fetch chats" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const body = await request.json();
    if (body.chatId) {
      const chatId = body.chatId;
      if (typeof chatId !== "string" || !UUID_PATTERN.test(chatId)) return NextResponse.json({ error: "Invalid chatId" }, { status: 400 });
      if (body.senderId && body.senderId !== session.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      if (session.role === "admin") return NextResponse.json({ error: "This account cannot send chat messages" }, { status: 403 });
      const chat = await prisma.chat.findFirst({ where: { id: chatId, participants: { some: { userId: session.id } }, isActive: true }, include: { participants: { select: { userId: true, user: { select: { email: true } } } } } });
      if (!chat) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
      if (chat.participants.some((participant) => isDeletedEmail(participant.user.email))) return NextResponse.json({ error: "This person deleted their account", code: "ACCOUNT_DELETED" }, { status: 409 });
      const card = await readCard(body.meta, chat.participants.map((participant) => participant.userId), session.id);
      if (card && "error" in card) return NextResponse.json({ error: card.error, code: "INVALID_CARD" }, { status: 400 });
      if (card) body.content = card.content;
      if (typeof body.content !== "string" || !body.content.trim()) return NextResponse.json({ error: "Message content is required" }, { status: 400 });
      const messageType = typeof body.type === "string" ? MESSAGE_TYPES[body.type] : MessageType.Text;
      if (!messageType || messageType === MessageType.System) return NextResponse.json({ error: "Invalid message type" }, { status: 400 });
      // A recording's file doesn't say how long it is, so the phone that made it does.
      const seconds = messageType === MessageType.Voice && typeof body.seconds === "number" && body.seconds > 0 && body.seconds <= MAX_VOICE_SECONDS ? Math.round(body.seconds * 10) / 10 : null;
      const meta = card?.meta ?? (seconds ? { kind: "voice" as const, seconds } : null);
      const sender = await senderFor(session.id);
      if (!sender || API_ROLES[sender.role] !== session.role) return NextResponse.json({ error: "Account not found" }, { status: 404 });
      let reply: { id: string; content: string; senderName: string; type: MessageType } | null = null;
      if (body.replyTo) {
        const replyId = body.replyTo.messageId;
        if (typeof replyId !== "string" || !UUID_PATTERN.test(replyId)) return NextResponse.json({ error: "Invalid reply message" }, { status: 400 });
        reply = await prisma.message.findFirst({ where: { id: replyId, chatId }, select: { id: true, content: true, senderName: true, type: true } });
        if (!reply) return NextResponse.json({ error: "Reply message not found" }, { status: 404 });
      }
      const senderName = sender.name;
      const created = await prisma.$transaction(async (tx) => {
        const message = await tx.message.create({ data: {
          chatId,
          senderId: session.id,
          senderRole: sender.role === "ShopOwner" ? "ShopOwner" : "Customer",
          senderName,
          content: body.content.trim(),
          type: messageType,
          replyToMessageId: reply?.id,
          replyContent: reply ? getMessageReplyPreview(reply.content, reply.type.toLowerCase()) : undefined,
          replySenderName: reply?.senderName,
          ...(meta ? { meta: meta as unknown as Prisma.InputJsonValue } : {}),
        }, include: { reads: { select: { userId: true } } } });
        await tx.chat.update({ where: { id: chatId }, data: { lastMessageId: message.id, lastMessageAt: message.createdAt } });
        return message;
      });
      const participants = chat.participants.map((participant) => participant.userId);
      // Sending an order or product card makes it what the chat is about.
      if (card && card.meta.kind !== "location") {
        const pair = await chatPair(participants);
        if (pair) await linkChat({ id: chatId }, card.meta.kind === "order" ? { orderId: card.meta.orderId } : { productId: card.meta.productId }, pair).catch((error) => console.error("Chat link failed:", error));
      }
      invalidateChat(chatId, participants);
      const recipientIds = participants.filter((participantId) => participantId !== session.id);
      // Push notifications and realtime fan-out after sending the response so slow push/realtime endpoints never block chat send.
      const pushEvent = () => emitChatMessage({
        chatId,
        messageId: created.id,
        senderId: session.id,
        senderName,
        content: created.content,
        type: created.type.toLowerCase(),
        createdAt: created.createdAt.toISOString(),
        recipientIds,
      }).catch((error) => console.error("Chat realtime fan-out failed:", error));
      try {
        after(pushEvent);
      } catch {
        void pushEvent();
      }
      return NextResponse.json({ message: messageDto(created) }, { status: 201 });
    }

    const requestedParticipants: unknown[] = Array.isArray(body.participants) ? body.participants : [];
    if (requestedParticipants.length !== 2 || !requestedParticipants.every((id) => typeof id === "string" && UUID_PATTERN.test(id)) || new Set(requestedParticipants).size !== 2) return NextResponse.json({ error: "Exactly 2 valid participants are required" }, { status: 400 });
    const participantIds = requestedParticipants as string[];
    if (!participantIds.includes(session.id)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const users = await prisma.user.findMany({ where: { id: { in: participantIds } }, select: { id: true, role: true } });
    if (users.length !== 2) return NextResponse.json({ error: "One or more users not found" }, { status: 400 });
    if (users[0].role === users[1].role && users[0].role !== "Customer") return NextResponse.json({ error: "Cannot create chat between same account types" }, { status: 400 });
    const candidates = await prisma.chat.findMany({ where: { isActive: true, participants: { every: { userId: { in: participantIds } } }, AND: participantIds.map((userId) => ({ participants: { some: { userId } } })) }, include: { participants: true }, orderBy: { lastMessageAt: "desc" }, take: 10 });
    const existing = candidates.find((candidate) => candidate.participants.length === 2);
    // Opened from an order or a product: pin it, so the chat says what it's about.
    const about = { orderId: typeof body.orderId === "string" && UUID_PATTERN.test(body.orderId) ? body.orderId : undefined, productId: typeof body.productId === "string" && UUID_PATTERN.test(body.productId) ? body.productId : undefined };
    const pin = async (chatId: string) => {
      if (!about.orderId && !about.productId) return;
      const pair = await chatPair(participantIds);
      if (pair) await linkChat({ id: chatId }, about, pair).catch((error) => console.error("Chat link failed:", error));
    };
    if (existing) {
      await pin(existing.id);
      invalidateChat(existing.id, participantIds);
      return NextResponse.json({ chat: { id: existing.id, type: existing.type, participants: participantIds, isActive: existing.isActive, createdAt: existing.createdAt, updatedAt: existing.updatedAt } });
    }
    const chat = await prisma.chat.create({ data: { type: "general", participants: { create: participantIds.map((userId) => ({ userId })) } }, include: { participants: true } });
    await pin(chat.id);
    return NextResponse.json({ chat: { id: chat.id, type: chat.type, participants: participantIds, isActive: chat.isActive, createdAt: chat.createdAt, updatedAt: chat.updatedAt } }, { status: 201 });
  } catch (error) {
    console.error("Chat POST error:", error);
    return NextResponse.json({ error: "Failed to create chat/message" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    const body = await request.json();
    const { action, messageId, chatId, senderId, content } = body;
    if (action === "markRead" && typeof chatId === "string") {
      if (!UUID_PATTERN.test(chatId)) return NextResponse.json({ error: "Invalid chatId" }, { status: 400 });
      if (senderId && senderId !== session.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const chat = await prisma.chat.findFirst({ where: { id: chatId, participants: { some: { userId: session.id } }, isActive: true }, select: { id: true } });
      if (!chat) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
      const unread = await prisma.message.findMany({ where: { chatId, senderId: { not: session.id }, isRead: false }, select: { id: true } });
      await prisma.$transaction(async (tx) => {
        if (unread.length) await tx.message.updateMany({ where: { id: { in: unread.map((message) => message.id) } }, data: { isRead: true } });
        if (unread.length) await tx.messageRead.createMany({ data: unread.map((message) => ({ messageId: message.id, userId: session.id })), skipDuplicates: true });
      });
      invalidateChat(chatId, [session.id]);
      await prisma.notification.updateMany({
        where: { userId: session.id, type: "Message", isRead: false, actionUrl: { contains: chatId } },
        data: { isRead: true },
      });
      invalidateCache(`notif:${session.id}`);
      // The badge number goes back with the answer, so it clears at once even
      // where the live connection is down.
      const totalUnread = await emitChatUnreadCount(session.id);
      await emitChatRead(chatId, session.id, unread.map((message) => message.id));
      return NextResponse.json({ success: true, totalUnread });
    }
    if ((action === "edit" || action === "delete") && typeof messageId === "string") {
      if (!UUID_PATTERN.test(messageId)) return NextResponse.json({ error: "Invalid messageId" }, { status: 400 });
      // Order step lines are the record of the order, not anyone's words to edit.
      const message = await prisma.message.findFirst({ where: { id: messageId, senderId: session.id, type: { not: MessageType.System } }, include: { chat: { include: { participants: true } } } });
      if (!message) return NextResponse.json({ error: "Message not found" }, { status: 404 });
      if (!message.chat.participants.some((participant) => participant.userId === session.id)) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
      if (action === "edit") {
        if (typeof content !== "string" || !content.trim()) return NextResponse.json({ error: "Message content is required" }, { status: 400 });
        const updated = await prisma.message.update({ where: { id: messageId }, data: { content: content.trim() } });
        invalidateChat(message.chatId, message.chat.participants.map((participant) => participant.userId));
        return NextResponse.json({ message: { id: updated.id, content: updated.content } });
      }
      await prisma.$transaction(async (tx) => {
        if (message.chat.lastMessageId === message.id) {
          const previous = await tx.message.findFirst({ where: { chatId: message.chatId, id: { not: message.id } }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true } });
          await tx.chat.update({ where: { id: message.chatId }, data: { lastMessageId: previous?.id || null, lastMessageAt: previous?.createdAt || message.chat.createdAt } });
        }
        await tx.message.delete({ where: { id: message.id } });
      });
      invalidateChat(message.chatId, message.chat.participants.map((participant) => participant.userId));
      return NextResponse.json({ success: true });
    }
    if (action === "archive" && typeof chatId === "string") {
      if (!UUID_PATTERN.test(chatId)) return NextResponse.json({ error: "Invalid chatId" }, { status: 400 });
      if (body.userId && body.userId !== session.id) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      const chat = await prisma.chat.findFirst({ where: { id: chatId, participants: { some: { userId: session.id } }, isActive: true }, select: { id: true } });
      if (!chat) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
      // "Delete conversation": this person's copy is cleared up to now. The other
      // person keeps theirs, and new messages start this person's copy afresh.
      const archivedAt = new Date();
      await prisma.chatArchive.upsert({ where: { chatId_userId: { chatId, userId: session.id } }, create: { chatId, userId: session.id, archivedAt }, update: { archivedAt } });
      invalidateChat(chatId, [session.id]);
      return NextResponse.json({ success: true, totalUnread: await emitChatUnreadCount(session.id) });
    }
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Chat PUT error:", error);
    return NextResponse.json({ error: "Failed to update chat" }, { status: 500 });
  }
}
