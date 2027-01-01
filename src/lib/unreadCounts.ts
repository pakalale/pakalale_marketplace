import { NotificationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * The two badge numbers, counted in one place so the menu, the filters and the
 * live updates can't disagree. Never cached: a kept answer brings a badge back
 * after the person has read everything.
 */

/** Chats with something unread, which is also what the "Unread" filter lists. */
export async function unreadChatCount(userId: string): Promise<number> {
  const chats = await prisma.chat.findMany({
    where: { isActive: true, participants: { some: { userId } }, messages: { some: { senderId: { not: userId }, isRead: false } } },
    select: { lastMessageAt: true, archivedBy: { where: { userId }, select: { archivedAt: true } } },
  });
  // A deleted chat isn't in the list until something new is said in it.
  return chats.filter((c) => !c.archivedBy[0] || c.lastMessageAt > c.archivedBy[0].archivedAt).length;
}

/** Unread alerts. Chats have their own badge, so message alerts don't count here. */
export async function unreadNotificationCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, isRead: false, type: { not: NotificationType.Message } } });
}
