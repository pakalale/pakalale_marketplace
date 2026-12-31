import bcrypt from "bcryptjs";
import type { Prisma } from "@prisma/client";
import { AccountError } from "@/lib/account";
import { invalidateCache } from "@/lib/cache";
import cloudinary from "@/lib/cloudinary";
import { prisma } from "@/lib/prisma";

/**
 * Deleting a customer's account. Asking starts a 30-day wait during which the
 * account is closed but untouched (session.ts treats it as signed out); the
 * daily job then erases the person and keeps what shops and other people rely
 * on: ratings, comments, messages and order amounts, all under "Deleted user".
 * The row itself stays, because orders and reviews point at it.
 */

export const DELETION_DAYS = 30;
const DELETED_FIRST = "Deleted";
const DELETED_LAST = "user";
export const DELETED_NAME = `${DELETED_FIRST} ${DELETED_LAST}`;
/** ".invalid" can never be a real address, so the person's own email is free to sign up again. */
const DELETED_EMAIL_DOMAIN = "@deleted.invalid";
export const isDeletedEmail = (email: string) => email.endsWith(DELETED_EMAIL_DOMAIN);

const openOrderWhere = (customerId: string): Prisma.OrderWhereInput => ({ customerId, status: { notIn: ["Delivered", "Completed", "Cancelled"] } });

/** What the "Delete my account" page needs to know first. */
export async function deletionCheck(userId: string) {
  const [user, openOrders] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true, passwordHash: true } }),
    prisma.order.findMany({ where: openOrderWhere(userId), orderBy: { createdAt: "desc" }, take: 5, select: { id: true, shop: { select: { name: true } } } }),
  ]);
  if (!user) throw new AccountError("Not signed in", 401);
  return {
    allowed: user.role === "Customer",
    email: user.email,
    hasPassword: Boolean(user.passwordHash),
    openOrders: openOrders.map((o) => ({ id: o.id, shopName: o.shop.name })),
  };
}

// Best-effort per instance, like the password reset limit.
const tries = new Map<string, { count: number; resetAt: number }>();
function tooManyTries(userId: string) {
  const now = Date.now();
  const seen = tries.get(userId);
  if (!seen || seen.resetAt <= now) {
    tries.set(userId, { count: 1, resetAt: now + 15 * 60_000 });
    return false;
  }
  seen.count += 1;
  return seen.count > 5;
}

/** Starts the 30 days. Every device is signed out and push alerts stop. */
export async function requestDeletion(userId: string, input: { password?: unknown; confirm?: unknown }) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, email: true, firstName: true, passwordHash: true } });
  if (!user) throw new AccountError("Not signed in", 401);
  if (user.role !== "Customer") throw new AccountError("Message us to close a shop account.", 403, "NOT_CUSTOMER");
  if (tooManyTries(userId)) throw new AccountError("Too many tries. Wait 15 minutes and try again.", 429);
  if (user.passwordHash) {
    if (typeof input.password !== "string" || !(await bcrypt.compare(input.password, user.passwordHash))) throw new AccountError("That isn't your password", 400, "PASSWORD");
  } else if (typeof input.confirm !== "string" || input.confirm.trim().toUpperCase() !== "DELETE") {
    throw new AccountError("Type DELETE to confirm", 400, "CONFIRM");
  }

  const now = new Date();
  const on = new Date(now.getTime() + DELETION_DAYS * 86_400_000);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    if (await tx.order.count({ where: openOrderWhere(userId) })) throw new AccountError("You have an open order. Collect it or cancel it first.", 409, "OPEN_ORDER");
    await tx.user.update({ where: { id: userId }, data: { deletionRequestedAt: now, deletionScheduledFor: on, passwordChangedAt: now } });
    await tx.pushSubscription.deleteMany({ where: { userId } });
  });
  tries.delete(userId);
  return { on, email: user.email, firstName: user.firstName };
}

/** "Keep my account". False once the account has been erased. */
export async function cancelDeletion(userId: string) {
  const kept = await prisma.user.updateMany({ where: { id: userId, deletionScheduledFor: { not: null } }, data: { deletionRequestedAt: null, deletionScheduledFor: null } });
  return kept.count === 1;
}

type Outcome = "deleted" | "waiting" | "skipped";

/** Erases one account whose 30 days are over. Everything happens or nothing does. */
async function eraseAccount(userId: string, now: Date): Promise<Outcome> {
  const photos: string[] = [];
  const outcome = await prisma.$transaction(async (tx): Promise<Outcome> => {
    await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true, status: true, email: true, firstName: true, lastName: true, avatarUrl: true, deletionScheduledFor: true } });
    // They may have come back since the list was read. A suspended account is
    // under review, so it isn't erased until that ends.
    if (!user?.deletionScheduledFor || user.deletionScheduledFor > now || user.role !== "Customer" || user.status !== "Active") return "skipped";
    const [openOrders, openReports] = [await tx.order.count({ where: openOrderWhere(userId) }), await tx.report.count({ where: { reporterId: userId, status: "Open" } })];
    if (openOrders || openReports) return "waiting";

    // 1. Their name where it was copied into other people's alerts. This needs
    //    the orders, likes and follows as they are, so it goes first.
    const fullName = `${user.firstName} ${user.lastName}`.trim();
    const orders = await tx.order.findMany({ where: { customerId: userId }, select: { id: true, customerName: true } });
    const orderIds = orders.map((o) => o.id);
    const names = [...new Set([fullName, ...orders.map((o) => o.customerName?.trim() ?? "")])].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
    if (orderIds.length) {
      for (const name of names) {
        await tx.$executeRaw`UPDATE notifications SET title = replace(title, ${name}, ${DELETED_NAME}), message = replace(message, ${name}, ${DELETED_NAME})
          WHERE related_id = ANY(${orderIds}) AND user_id <> ${userId}::uuid AND (strpos(title, ${name}) > 0 OR strpos(message, ${name}) > 0)`;
      }
      // Some alerts start with the first name only ("Mary will collect on…").
      for (const first of new Set(names.map((n) => n.split(/\s+/)[0]))) {
        await tx.$executeRaw`UPDATE notifications SET message = ${DELETED_NAME} || substr(message, char_length(${first}) + 1)
          WHERE related_id = ANY(${orderIds}) AND user_id <> ${userId}::uuid AND starts_with(message, ${`${first} `})`;
      }
    }
    if (fullName.length > 1) {
      const [likes, comments, commentLikes, follows] = [
        await tx.feedLike.findMany({ where: { userId }, select: { postId: true } }),
        await tx.feedComment.findMany({ where: { authorId: userId }, select: { postId: true } }),
        await tx.feedCommentLike.findMany({ where: { userId }, select: { comment: { select: { postId: true } } } }),
        await tx.shopFollow.findMany({ where: { userId }, select: { shopId: true } }),
      ];
      const postIds = [...new Set([...likes.map((l) => l.postId), ...comments.map((c) => c.postId), ...commentLikes.map((l) => l.comment.postId)])];
      if (postIds.length) {
        await tx.$executeRaw`UPDATE notifications SET title = ${DELETED_NAME} || substr(title, char_length(${fullName}) + 1)
          WHERE type::text IN ('like', 'comment') AND related_id = ANY(${postIds}) AND user_id <> ${userId}::uuid AND starts_with(title, ${`${fullName} `})`;
      }
      if (follows.length) {
        await tx.$executeRaw`UPDATE notifications SET message = ${`${DELETED_NAME} started following your shop.`}
          WHERE type::text = 'followed_shop' AND action_url = ANY(${follows.map((f) => `/s/${f.shopId}`)}) AND message = ${`${fullName} started following your shop.`}`;
      }
    }

    // 2. Kept for the shop, without the person.
    await tx.order.updateMany({
      where: { customerId: userId },
      data: { customerName: DELETED_NAME, customerPhone: null, deliveryAddress: null, notes: null, customerLocationLat: null, customerLocationLng: null, customerLocationUpdatedAt: null },
    });
    await tx.orderDelivery.updateMany({ where: { order: { customerId: userId } }, data: { dropoffLat: null, dropoffLng: null } });
    await tx.message.updateMany({ where: { senderId: userId }, data: { senderName: DELETED_NAME } });
    await tx.message.updateMany({ where: { replyToMessage: { senderId: userId } }, data: { replySenderName: DELETED_NAME } });
    await tx.adminLog.updateMany({ where: { targetId: userId }, data: { targetLabel: DELETED_NAME } });

    // 3. Theirs alone: gone. Likes stay, or the counts on other people's posts would be wrong.
    const posts = await tx.feedPost.findMany({ where: { authorId: userId }, select: { imagesUrl: true } });
    photos.push(...posts.flatMap((p) => p.imagesUrl), ...(user.avatarUrl ? [user.avatarUrl] : []));
    await tx.feedPost.deleteMany({ where: { authorId: userId } });
    await tx.demandRecord.deleteMany({ where: { customerId: userId } });
    await tx.savedProduct.deleteMany({ where: { userId } });
    await tx.savedPost.deleteMany({ where: { userId } });
    await tx.shopFollow.deleteMany({ where: { userId } });
    await tx.shopInterest.deleteMany({ where: { customerId: userId } });
    await tx.searchHistory.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.notificationPreference.deleteMany({ where: { userId } });
    await tx.pushSubscription.deleteMany({ where: { userId } });
    await tx.authToken.deleteMany({ where: { userId } });
    await tx.userDevice.deleteMany({ where: { userId } });
    await tx.newsletterSubscriber.deleteMany({ where: { email: user.email } });

    // What they looked at still counts for shops, but no longer points at them.
    await tx.productView.updateMany({ where: { userId }, data: { userId: null } });
    await tx.feedEvent.updateMany({ where: { userId }, data: { userId: null } });
    await tx.locationActivity.updateMany({ where: { userId }, data: { userId: null } });
    await tx.shopActivityEvent.updateMany({ where: { customerId: userId }, data: { customerId: null } });
    await tx.shopView.deleteMany({ where: { visitorId: userId } });

    // 4. The person. "Suspended" keeps the account closed everywhere that already checks it.
    await tx.user.update({
      where: { id: userId },
      data: {
        email: `${userId}${DELETED_EMAIL_DOMAIN}`,
        firstName: DELETED_FIRST,
        lastName: DELETED_LAST,
        passwordHash: null,
        googleId: null,
        avatarUrl: null,
        phone: null,
        phoneVerifiedAt: null,
        bio: null,
        location: null,
        defaultAddress: null,
        latitude: null,
        longitude: null,
        interestedCategories: [],
        totpSecret: null,
        totpEnabledAt: null,
        emailVerifiedAt: null,
        isVerified: false,
        showMarketOnProfile: false,
        status: "Suspended",
        suspendedAt: now,
        suspendedReason: "Deleted by the person",
        passwordChangedAt: now,
        deletionScheduledFor: null,
      },
    });
    return "deleted";
    // Many small steps: a slow link to the database shouldn't undo them halfway.
  }, { timeout: 50_000 });
  if (outcome === "deleted") {
    for (const key of [`profile:${userId}`, "feed:", "shops:", "products:"]) invalidateCache(key);
    await removePhotos(photos);
  }
  return outcome;
}

/** Their photo files, unless something else on Pakalale still shows the same one. */
async function removePhotos(urls: string[]) {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud) return;
  for (const url of new Set(urls)) {
    const match = url.match(/^https:\/\/res\.cloudinary\.com\/([^/]+)\/(image|video)\/upload\/(?:v\d+\/)?(.+)\.\w+$/);
    if (!match || match[1] !== cloud) continue;
    try {
      const used =
        (await prisma.user.count({ where: { avatarUrl: url } })) ||
        (await prisma.feedPost.count({ where: { imagesUrl: { has: url } } })) ||
        (await prisma.product.count({ where: { imagesUrl: { has: url } } })) ||
        (await prisma.shop.count({ where: { profileImageUrl: url } })) ||
        (await prisma.message.count({ where: { content: { contains: url } } })) ||
        (await prisma.report.count({ where: { photos: { has: url } } }));
      if (used) continue;
      await cloudinary.uploader.destroy(decodeURIComponent(match[3]), { resource_type: match[2], invalidate: true });
      await prisma.media.deleteMany({ where: { url } });
    } catch (error) {
      console.error("Deleted account: a photo could not be removed:", error);
    }
  }
}

/** The daily job: erases every account whose 30 days are over. One that fails is tried again the next day. */
export async function finishDueDeletions(now = new Date()) {
  const due = await prisma.user.findMany({
    where: { deletionScheduledFor: { lte: now }, role: "Customer", status: "Active" },
    orderBy: { deletionScheduledFor: "asc" },
    take: 20,
    select: { id: true },
  });
  const result = { deleted: 0, waiting: 0, failed: 0 };
  for (const { id } of due) {
    try {
      const outcome = await eraseAccount(id, now);
      if (outcome !== "skipped") result[outcome] += 1;
    } catch (error) {
      result.failed += 1;
      console.error(`Account deletion failed for ${id}:`, error);
    }
  }
  return result;
}
