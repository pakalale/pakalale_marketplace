import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { ABOUT_SELECT, aboutOf, resolveCards, shopsOfOwners, type CardMeta } from "@/lib/chatThreads";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const API_ROLES: Record<string, string> = { Customer: "customer", ShopOwner: "shop_owner", Admin: "admin" };
// The newest messages; older ones are rarely read and would slow the first paint.
const PAGE = 300;

/** One conversation for the Phase 4 chat: who it's with, what it's about, and the thread. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ chatId: string }> }) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Authentication required", code: "AUTH_REQUIRED" }, { status: 401 });
    const { chatId } = await params;
    if (!UUID_PATTERN.test(chatId)) return NextResponse.json({ error: "Chat not found", code: "NOT_FOUND" }, { status: 404 });
    const chat = await prisma.chat.findFirst({
      where: { id: chatId, isActive: true, participants: { some: { userId: session.id } } },
      select: {
        id: true,
        ...ABOUT_SELECT,
        archivedBy: { where: { userId: session.id }, select: { archivedAt: true } },
        participants: { select: { user: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, role: true, phone: true, lastActiveAt: true } } } },
      },
    });
    if (!chat) return NextResponse.json({ error: "Chat not found", code: "NOT_FOUND" }, { status: 404 });

    // A shop can send its saved pin, if it has placed one.
    const ownShop = session.role === "shop_owner" ? await prisma.shop.findFirst({ where: { ownerId: session.id }, select: { latitude: true, longitude: true } }) : null;

    const other = chat.participants.map((p) => p.user).find((u) => u.id !== session.id) ?? null;
    const shops = await shopsOfOwners(other?.role === "ShopOwner" ? [other.id] : []);
    const shop = other ? shops.get(other.id) ?? null : null;

    const rows = await prisma.message.findMany({
      // Someone who deleted this chat only sees what came after.
      where: { chatId, ...(chat.archivedBy[0] ? { createdAt: { gt: chat.archivedBy[0].archivedAt } } : {}) },
      orderBy: { createdAt: "desc" },
      take: PAGE,
      include: { reads: { select: { userId: true } } },
    });
    rows.reverse();
    const metas = rows.map((m) => m.meta as unknown as CardMeta | null).filter((m): m is CardMeta => !!m && (m.kind === "product" || m.kind === "order"));
    const cards = await resolveCards(metas);

    return NextResponse.json({
      chat: {
        id: chat.id,
        about: aboutOf(chat),
        myShop: ownShop ? { hasPin: ownShop.latitude != null && ownShop.longitude != null } : null,
        other: other
          ? {
              id: other.id,
              role: API_ROLES[other.role] ?? "customer",
              name: shop?.name ?? `${other.firstName} ${other.lastName}`.trim(),
              avatar: shop ? shop.logo : other.avatarUrl,
              // Shops can call their buyers; one buyer never sees another's number.
              phone: shop?.phone || (session.role === "customer" ? null : other.phone) || null,
              lastActiveAt: other.lastActiveAt.toISOString(),
              shop,
            }
          : null,
      },
      messages: rows.map((m) => {
        const meta = m.meta as unknown as (CardMeta | { kind: string }) | null;
        const card =
          meta?.kind === "product" ? cards.products.get((meta as { productId: string }).productId) ?? null
          : meta?.kind === "order" ? cards.orders.get((meta as { orderId: string }).orderId) ?? null
          : null;
        return {
          id: m.id,
          chatId: m.chatId,
          senderId: m.senderId,
          senderName: m.senderName,
          content: m.content,
          type: m.type.toLowerCase(),
          isRead: m.isRead,
          readBy: m.reads.map((r) => r.userId),
          replyTo: m.replyToMessageId ? { messageId: m.replyToMessageId, content: m.replyContent ?? "", senderName: m.replySenderName ?? "" } : undefined,
          meta,
          card,
          timestamp: m.createdAt,
        };
      }),
      hasOlder: rows.length === PAGE,
    });
  } catch (error) {
    console.error("Chat thread GET error:", error);
    return NextResponse.json({ error: "Couldn't load this chat" }, { status: 500 });
  }
}
