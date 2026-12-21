import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMessageReplyPreview } from "@/lib/chat";
import { getSessionUser } from "@/lib/session";
import { getCached, setCache, invalidateCache } from "@/lib/cache";
import { broadcastToUser } from "@/lib/realtime/server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function unreadChats(userId: string, role: string) {
  const chats = await prisma.chat.findMany({
    where: { isActive: true, participants: { some: { userId } }, messages: { some: { senderId: { not: userId }, isRead: false } } },
    orderBy: { lastMessageAt: "desc" },
    take: 20,
    select: {
      id: true,
      lastMessageAt: true,
      participants: { where: { userId: { not: userId } }, select: { user: { select: { firstName: true, lastName: true, role: true, shops: { take: 1, select: { name: true } } } } } },
      messages: { where: { senderId: { not: userId }, isRead: false, type: { not: "System" } }, orderBy: { createdAt: "desc" }, take: 1, select: { content: true, type: true } },
    },
  });
  const base = role === "shop_owner" ? "/shop/chat?chatId=" : "/customer/chat/";
  return chats
    .filter((c) => c.messages.length)
    .map((c) => {
      const other = c.participants[0]?.user;
      const name = (other?.role === "ShopOwner" ? other.shops[0]?.name : null) ?? (other ? `${other.firstName} ${other.lastName}`.trim() : "Someone");
      return {
        id: `chat:${c.id}`,
        type: "message",
        title: `${name} replied`,
        message: getMessageReplyPreview(c.messages[0].content, c.messages[0].type.toLowerCase()),
        isRead: false,
        actionUrl: `${base}${c.id}`,
        createdAt: c.lastMessageAt,
      };
    });
}

export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const userId = session.id;

    // Phase 4b: the Notifications page also lists unread chats ("SUPPERTECH
    // replied"). They're read from the chats, not stored twice, and count on
    // the Messages badge, not this one.
    const withMessages = new URL(request.url).searchParams.get("include") === "messages";
    const cacheKey = withMessages ? `notif:${userId}:messages` : `notif:${userId}`;
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId, type: { not: "Message" } },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, userId: true, type: true, title: true, message: true, isRead: true, actionUrl: true, createdAt: true },
      }),
      prisma.notification.count({ where: { userId, isRead: false, type: { not: "Message" } } }),
    ]);

    const replies = withMessages ? await unreadChats(userId, session.role) : [];
    const result = {
      ...(withMessages ? { messages: replies } : {}),
      notifications: notifications.map((n) => ({
        id: n.id,
        userId: n.userId,
        type: n.type.toLowerCase(),
        title: n.title,
        message: n.message,
        isRead: n.isRead,
        actionUrl: n.actionUrl,
        createdAt: n.createdAt,
      })),
      unreadCount,
    };
    // Chats change without touching notifications, so their version lives briefly.
    setCache(cacheKey, result, withMessages ? 10_000 : 30_000);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Notifications GET error:", error);
    return NextResponse.json({ error: "Failed to fetch notifications" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json();
    const { action } = body;

    if (action === "markAllRead") {
      await prisma.notification.updateMany({ where: { userId: session.id, isRead: false }, data: { isRead: true } });
      invalidateCache(`notif:${session.id}`);
      await emitUnreadCount(session.id);
      return NextResponse.json({ success: true });
    }

    if (body.id) {
      if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) {
        return NextResponse.json({ error: "Invalid notification ID" }, { status: 400 });
      }
      await prisma.notification.updateMany({
        where: { id: body.id, userId: session.id },
        data: { isRead: body.isRead ?? true },
      });
      invalidateCache(`notif:${session.id}`);
      await emitUnreadCount(session.id);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  } catch (error) {
    console.error("Notifications PUT error:", error);
    return NextResponse.json({ error: "Failed to update notifications" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json();

    if (body.id) {
      if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) {
        return NextResponse.json({ error: "Invalid notification ID" }, { status: 400 });
      }
      await prisma.notification.deleteMany({ where: { id: body.id, userId: session.id } });
      invalidateCache(`notif:${session.id}`);
      await emitUnreadCount(session.id);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Notification ID is required" }, { status: 400 });
  } catch (error) {
    console.error("Notifications DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete notification" }, { status: 500 });
  }
}

async function emitUnreadCount(userId: string) {
  const unreadCount = await prisma.notification.count({ where: { userId, isRead: false, type: { not: "Message" } } });
  await broadcastToUser(userId, "new_notification", { userId, unreadCount });
}
