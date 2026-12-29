import { NotificationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { queuePush } from "@/lib/push";
import { broadcastToUser } from "@/lib/realtime/server";
import { wantsPush, type PushKind } from "@/lib/notificationPrefs";

const NOTIFICATION_TYPE_FROM_API: Record<
  "message" | "like" | "comment" | "review" | "shop" | "order" | "system" | "saved" | "followed_shop",
  NotificationType
> = {
  message: NotificationType.Message,
  like: NotificationType.Like,
  comment: NotificationType.Comment,
  review: NotificationType.Review,
  shop: NotificationType.Shop,
  order: NotificationType.Order,
  system: NotificationType.System,
  saved: NotificationType.Saved,
  followed_shop: NotificationType.FollowedShop,
};

interface NotificationContent {
  type: "message" | "like" | "comment" | "review" | "shop" | "order" | "system" | "saved" | "followed_shop";
  title: string;
  message: string;
  actionUrl?: string;
  relatedId?: string;
  /**
   * Text for the phone's lock screen when `message` is too private for it, or
   * false to keep this notification inside the app.
   */
  pushMessage?: string | false;
  /** The Settings switch this push answers to; orders default to Order updates. */
  pushKind?: PushKind;
}

async function pushToDevices(userIds: string[], data: NotificationContent) {
  // Likes can arrive in dozens; alerting on each would make people turn everything off.
  if (data.type === "like" || data.pushMessage === false) return;
  const kind = data.pushKind ?? (data.type === "order" ? "OrderUpdates" : undefined);
  const to = kind ? await wantsPush(userIds, kind) : userIds;
  if (to.length === 0) return;
  queuePush(to, {
    title: data.title,
    body: data.pushMessage ?? data.message,
    url: data.actionUrl,
    // Each order keeps one notification that shows its latest status.
    tag: data.type === "order" && data.relatedId ? `order:${data.relatedId}` : undefined,
    urgent: data.type === "order",
  });
}

/** Push the fresh unread count to the user's connected clients. */
async function emitUnreadCount(userId: string) {
  try {
    const unreadCount = await prisma.notification.count({
      where: { userId, isRead: false, type: { not: NotificationType.Message } },
    });
    await broadcastToUser(userId, "new_notification", { userId, unreadCount });
  } catch (e) {
    console.error("Failed to emit notification count:", e);
  }
}

/**
 * Create a notification for a user.
 * Call this from any API route to send notifications.
 */
export async function createNotification(data: NotificationContent & { userId: string }) {
  try {
    const notif = await prisma.notification.create({
      data: {
        userId: data.userId,
        type: NOTIFICATION_TYPE_FROM_API[data.type],
        title: data.title,
        message: data.message,
        actionUrl: data.actionUrl || undefined,
        relatedId: data.relatedId || undefined,
      },
    });
    invalidateCache(`notif:${data.userId}`);
    await pushToDevices([data.userId], data);
    await emitUnreadCount(data.userId);
    return notif;
  } catch (e) {
    console.error("Failed to create notification:", e);
    return null;
  }
}

/**
 * Bulk create notifications for multiple users.
 * Useful for notifying all shop owners in an area.
 */
export async function createBulkNotifications(userIds: string[], data: NotificationContent) {
  try {
    await prisma.notification.createMany({
      data: userIds.map((userId) => ({
        userId,
        type: NOTIFICATION_TYPE_FROM_API[data.type],
        title: data.title,
        message: data.message,
        actionUrl: data.actionUrl || undefined,
        relatedId: data.relatedId || undefined,
      })),
    });
    userIds.forEach((uid) => invalidateCache(`notif:${uid}`));
    await pushToDevices(userIds, data);
    await Promise.all(userIds.map((uid) => emitUnreadCount(uid)));
  } catch (e) {
    console.error("Failed to create bulk notifications:", e);
  }
}
