import bcrypt from "bcryptjs";
import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { MIN_PASSWORD_LENGTH } from "@/lib/authTokens";
import { MARKET_WHERE } from "@/lib/markets";
import { pushPreferences } from "@/lib/notificationPrefs";

const DONE: OrderStatus[] = ["Delivered", "Completed", "Cancelled"];

export class AccountError extends Error {
  constructor(message: string, public status = 400, public code?: string) {
    super(message);
  }
}

/** Everything the Account page and its settings pages show. */
export async function accountSummary(userId: string) {
  const [user, activeOrders, savedProducts, followedShops, prefs] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true, googleId: true, location: true, showMarketOnProfile: true, phone: true },
    }),
    prisma.order.count({ where: { customerId: userId, status: { notIn: DONE } } }),
    prisma.savedProduct.count({ where: { userId } }),
    prisma.shopFollow.count({ where: { userId } }),
    pushPreferences(userId),
  ]);
  if (!user) throw new AccountError("Not signed in", 401);
  const market = user.location
    ? await prisma.location.findFirst({ where: { ...MARKET_WHERE, OR: [{ slug: user.location }, { name: { equals: user.location, mode: "insensitive" } }] }, select: { slug: true, name: true } })
    : null;
  return {
    activeOrders,
    savedProducts,
    followedShops,
    hasPassword: Boolean(user.passwordHash),
    google: Boolean(user.googleId),
    market,
    // Free text from the old settings page that matches no market.
    locationText: market ? null : user.location || null,
    showMarketOnProfile: user.showMarketOnProfile,
    push: prefs,
  };
}

export async function updateProfile(userId: string, input: { name?: unknown; phone?: unknown; marketSlug?: unknown; avatarUrl?: unknown; bio?: unknown }) {
  const data: { firstName?: string; lastName?: string; phone?: string; location?: string; avatarUrl?: string | null; bio?: string | null } = {};
  if (input.bio !== undefined) {
    const bio = (typeof input.bio === "string" ? input.bio : "").trim();
    if (bio.length > 300) throw new AccountError("Keep About you under 300 letters");
    data.bio = bio || null;
  }
  if (input.name !== undefined) {
    const parts = (typeof input.name === "string" ? input.name : "").trim().replace(/\s+/g, " ").split(" ");
    if (!parts[0]) throw new AccountError("Enter your name");
    data.firstName = parts[0].slice(0, 60);
    data.lastName = parts.slice(1).join(" ").slice(0, 60);
  }
  if (input.phone !== undefined) {
    const digits = (typeof input.phone === "string" ? input.phone : "").replace(/\D/g, "");
    if (!digits) data.phone = "";
    else {
      const local = digits.startsWith("260") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
      if (!/^[79]\d{8}$/.test(local)) throw new AccountError("Check the number: 9 digits after +260");
      data.phone = `+260${local}`;
    }
  }
  if (input.marketSlug !== undefined) {
    const slug = typeof input.marketSlug === "string" ? input.marketSlug : "";
    if (!slug) data.location = "";
    else {
      const market = await prisma.location.findFirst({ where: { ...MARKET_WHERE, slug }, select: { slug: true } });
      if (!market) throw new AccountError("Pick a market from the list");
      data.location = market.slug;
    }
  }
  if (input.avatarUrl !== undefined) {
    const url = typeof input.avatarUrl === "string" ? input.avatarUrl : "";
    if (url && !/^https:\/\/res\.cloudinary\.com\//.test(url)) throw new AccountError("Add the photo again");
    data.avatarUrl = url || null;
  }
  const user = await prisma.user.update({ where: { id: userId }, data });
  invalidateCache(`profile:${userId}`);
  return user;
}

export async function setShowMarket(userId: string, show: boolean) {
  await prisma.user.update({ where: { id: userId }, data: { showMarketOnProfile: show } });
  invalidateCache(`profile:${userId}`);
}

/** Change (or, for Google-only accounts, set) the password. Other devices are signed out. */
export async function changePassword(userId: string, current: unknown, next: unknown) {
  if (typeof next !== "string" || next.length < MIN_PASSWORD_LENGTH) throw new AccountError(`Use at least ${MIN_PASSWORD_LENGTH} characters`, 400, "NEW");
  if (next.length > 200) throw new AccountError("Use a shorter password", 400, "NEW");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user) throw new AccountError("Not signed in", 401);
  if (user.passwordHash) {
    if (typeof current !== "string" || !(await bcrypt.compare(current, user.passwordHash))) {
      throw new AccountError("That isn't your current password", 400, "CURRENT");
    }
    if (await bcrypt.compare(next, user.passwordHash)) throw new AccountError("That's your current password. Pick a new one.", 400, "NEW");
  }
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(next, 12), passwordChangedAt: new Date() } });
}

/**
 * Ends every session but the one the caller is about to get. Sessions are
 * stateless cookies, so this moves the same cut-off a password change uses:
 * cookies issued before it stop working. The caller then gets a new cookie.
 */
export async function signOutOtherSessions(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { passwordChangedAt: new Date() } });
}

/** "Download my data": what this person put into Pakalale, as JSON. Other people's messages are left out. */
export async function exportData(userId: string) {
  const [user, orders, messages, posts, comments, saved, follows] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true, lastName: true, phone: true, location: true, bio: true, avatarUrl: true, role: true, createdAt: true, emailVerifiedAt: true },
    }),
    prisma.order.findMany({
      where: { customerId: userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        status: true,
        subtotal: true,
        total: true,
        createdAt: true,
        customerName: true,
        customerPhone: true,
        shop: { select: { name: true } },
        items: { select: { productName: true, quantity: true, unitPrice: true } },
      },
    }),
    prisma.message.findMany({ where: { senderId: userId }, orderBy: { createdAt: "desc" }, select: { chatId: true, content: true, createdAt: true } }),
    prisma.feedPost.findMany({ where: { authorId: userId }, orderBy: { createdAt: "desc" }, select: { id: true, content: true, createdAt: true } }),
    prisma.feedComment.findMany({ where: { authorId: userId }, orderBy: { createdAt: "desc" }, select: { postId: true, content: true, createdAt: true } }),
    prisma.savedProduct.findMany({ where: { userId }, select: { createdAt: true, product: { select: { name: true } } } }),
    prisma.shopFollow.findMany({ where: { userId }, select: { createdAt: true, shop: { select: { name: true } } } }),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    account: user,
    orders: orders.map((o) => ({ ...o, subtotal: Number(o.subtotal), total: Number(o.total), items: o.items.map((i) => ({ ...i, unitPrice: Number(i.unitPrice) })) })),
    messagesYouSent: messages,
    posts,
    comments,
    savedProducts: saved.map((s) => ({ product: s.product?.name ?? null, savedAt: s.createdAt })),
    followedShops: follows.map((f) => ({ shop: f.shop?.name ?? null, followedAt: f.createdAt })),
  };
}
