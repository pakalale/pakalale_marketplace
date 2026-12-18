import { Prisma } from "@prisma/client";
import { invalidateCache } from "@/lib/cache";
import { emitChatMessage } from "@/lib/chatRealtime";
import { findPairChat, invalidateChatCaches, linkChat, type CardMeta } from "@/lib/chatThreads";
import { activePromotions, LIVE_SHOP, PRODUCT_CARD_SELECT, toDiscoverProduct, type DiscoverProduct } from "@/lib/discover";
import { formatMoney } from "@/lib/format";
import { MARKET_WHERE } from "@/lib/markets";
import { createBulkNotifications, createNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { productHref } from "@/lib/productLink";

/**
 * Looking-for posts (Phase 4c, B14). A buyer's request is two rows written
 * together: a feed post (what people see and react to) and a demand record
 * (the request itself: category, budget, market, expiry, and the shops'
 * replies, which also feed the shops' demand insights). Shops answer with a
 * product; the answer lands in the buyer's chat with that shop and on the
 * buyer's own post page, cheapest first.
 */

export const LOOKING_DAYS = 7;
export const LOOKING_MAX = 300;
const REPLY_MAX = 300;
// Telling every shop in the country about one request is noise, not reach.
const NOTIFY_MAX = 200;

export type LookingState = "open" | "closed" | "expired";

export function lookingState(record: { closedAt: Date | null; expiresAt: Date; status: string }, now = new Date()): LookingState {
  if (record.closedAt || record.status === "closed" || record.status === "fulfilled") return "closed";
  return record.expiresAt <= now ? "expired" : "open";
}

/** "Budget K150 to K300.", added to the post so the feed shows it. */
export function budgetSentence(min: number | null, max: number | null): string {
  if (min && max) return `Budget ${formatMoney(min)} to ${formatMoney(max)}.`;
  if (max) return `Budget up to ${formatMoney(max)}.`;
  if (min) return `Budget from ${formatMoney(min)}.`;
  return "";
}

export function postText(text: string, min: number | null, max: number | null) {
  const budget = budgetSentence(min, max);
  return budget ? `${text} ${budget}` : text;
}

export interface LookingInput {
  text: string;
  categoryId: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  locationId: string | null;
  image: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function money(raw: unknown): number | null | "bad" {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(String(raw).replace(/[,\sK]/gi, ""));
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return "bad";
  return n === 0 ? null : Math.round(n * 100) / 100;
}

/** Checks what the composer sent. Market and category arrive as slugs or ids. */
export async function readLookingInput(body: Record<string, unknown>): Promise<LookingInput | { error: string }> {
  const text = typeof body.text === "string" ? body.text.trim().replace(/\s+\n/g, "\n") : "";
  if (text.length < 5) return { error: "Say what you're looking for, for example the item, size and colour." };
  if (text.length > LOOKING_MAX) return { error: `Keep it under ${LOOKING_MAX} characters.` };
  const budgetMin = money(body.budgetMin);
  const budgetMax = money(body.budgetMax);
  if (budgetMin === "bad" || budgetMax === "bad") return { error: "Enter the budget in kwacha, for example 150." };
  if (budgetMin && budgetMax && budgetMin > budgetMax) return { error: "The first amount should be the lower one." };

  let categoryId: string | null = null;
  if (typeof body.category === "string" && body.category) {
    const category = await prisma.category.findFirst({
      where: { isActive: true, OR: [{ slug: body.category }, ...(UUID.test(body.category) ? [{ id: body.category }] : [])] },
      select: { id: true },
    });
    if (!category) return { error: "Choose a category from the list." };
    categoryId = category.id;
  }
  let locationId: string | null = null;
  if (typeof body.market === "string" && body.market) {
    const market = await prisma.location.findFirst({
      where: { ...MARKET_WHERE, OR: [{ slug: body.market }, ...(UUID.test(body.market) ? [{ id: body.market }] : [])] },
      select: { id: true },
    });
    if (!market) return { error: "Choose a market from the list." };
    locationId = market.id;
  }
  // Only our own uploads: a post shouldn't hot-link pictures from anywhere.
  const image = typeof body.image === "string" && /^https:\/\/res\.cloudinary\.com\//.test(body.image) ? body.image : null;
  if (body.image && !image) return { error: "That photo didn't upload. Try adding it again." };
  return { text, categoryId, budgetMin, budgetMax, locationId, image };
}

/** Shops that should hear about a new request. */
async function shopsToTell(input: LookingInput, buyerId: string, buyerMarket: string | null) {
  const market = input.locationId ?? null;
  const where: Prisma.ShopWhereInput = {
    ...LIVE_SHOP,
    ownerId: { not: buyerId },
    ...(market
      ? { locationId: market }
      : input.categoryId
        ? { products: { some: { isAvailable: true, OR: [{ categoryId: input.categoryId }, { categoryRef: { parentId: input.categoryId } }] } } }
        : buyerMarket
          ? { location: { OR: [{ slug: buyerMarket }, ...(UUID.test(buyerMarket) ? [{ id: buyerMarket }] : [])] } }
          : { id: "00000000-0000-0000-0000-000000000000" }),
  };
  const shops = await prisma.shop.findMany({ where, select: { ownerId: true }, take: NOTIFY_MAX });
  return [...new Set(shops.map((s) => s.ownerId))];
}

export async function createLookingFor(buyerId: string, input: LookingInput) {
  const intentWords = input.text.toLowerCase();
  const { post, record } = await prisma.$transaction(async (tx) => {
    const post = await tx.feedPost.create({
      data: {
        authorId: buyerId,
        content: postText(input.text, input.budgetMin, input.budgetMax),
        imagesUrl: input.image ? [input.image] : [],
        locationId: input.locationId,
        postType: "CustomerRequest",
      },
    });
    const record = await tx.demandRecord.create({
      data: {
        customerId: buyerId,
        query: input.text,
        parsedIntent: { words: intentWords.split(/\s+/).filter((w) => w.length > 1).slice(0, 30) } as Prisma.InputJsonValue,
        locationId: input.locationId,
        categoryId: input.categoryId,
        budgetMin: input.budgetMin,
        budgetMax: input.budgetMax,
        feedPostId: post.id,
      },
    });
    return { post, record };
  });
  invalidateCache("feed:");
  const buyer = await prisma.user.findUnique({ where: { id: buyerId }, select: { location: true } });
  const owners = await shopsToTell(input, buyerId, buyer?.location ?? null);
  if (owners.length) {
    await createBulkNotifications(owners, {
      type: "shop",
      title: "A buyer is looking for something",
      message: input.text.length > 90 ? `${input.text.slice(0, 90)}…` : input.text,
      actionUrl: `/post/${post.id}`,
      relatedId: post.id,
    });
  }
  return { postId: post.id, recordId: record.id };
}

/** The request behind a Looking-for post, for its author or a shop. */
export async function findLooking(postId: string) {
  return prisma.demandRecord.findUnique({
    where: { feedPostId: postId },
    select: {
      id: true,
      customerId: true,
      query: true,
      status: true,
      closedAt: true,
      expiresAt: true,
      createdAt: true,
      budgetMin: true,
      budgetMax: true,
      category: { select: { slug: true, name: true } },
      location: { select: { slug: true, name: true } },
      feedPost: { select: { id: true, imagesUrl: true } },
    },
  });
}

export async function editLookingFor(postId: string, recordId: string, input: LookingInput) {
  await prisma.$transaction([
    prisma.feedPost.update({
      where: { id: postId },
      data: { content: postText(input.text, input.budgetMin, input.budgetMax), imagesUrl: input.image ? [input.image] : [], locationId: input.locationId },
    }),
    prisma.demandRecord.update({
      where: { id: recordId },
      data: { query: input.text, categoryId: input.categoryId, budgetMin: input.budgetMin, budgetMax: input.budgetMax, locationId: input.locationId },
    }),
  ]);
  invalidateCache("feed:");
}

export async function closeLookingFor(recordId: string) {
  await prisma.demandRecord.update({ where: { id: recordId }, data: { status: "closed", closedAt: new Date() } });
  invalidateCache("feed:");
}

/** Deleting the post ends the request too; the record stays for insights. */
export async function closeLookingForPost(postId: string) {
  await prisma.demandRecord.updateMany({ where: { feedPostId: postId, closedAt: null }, data: { status: "closed", closedAt: new Date() } });
}

/** Distinct signed-in people, other than the buyer, who saw the post. */
async function seenBy(postId: string, authorId: string) {
  const rows = await prisma.feedEvent.findMany({
    where: { postId, eventType: "View", userId: { not: null, notIn: [authorId] } },
    distinct: ["userId"],
    select: { userId: true },
  });
  return rows.length;
}

export interface LookingReply {
  shop: { id: string; name: string; logo: string | null; verified: boolean; marketName: string | null; ownerId: string };
  message: string | null;
  repliedAt: string;
  product: DiscoverProduct | null;
}

async function repliesFor(recordId: string, shopId?: string): Promise<LookingReply[]> {
  const rows = await prisma.demandResponse.findMany({
    where: { demandRecordId: recordId, shop: LIVE_SHOP, ...(shopId ? { shopId } : {}) },
    select: {
      message: true,
      timestamp: true,
      shop: { select: { id: true, name: true, profileImageUrl: true, status: true, ownerId: true, location: { select: { name: true } } } },
      product: { select: PRODUCT_CARD_SELECT },
    },
  });
  const promos = await activePromotions(rows.flatMap((r) => (r.product ? [r.product.id] : [])));
  const replies = rows.flatMap((r) =>
    r.shop
      ? [{
          shop: { id: r.shop.id, name: r.shop.name, logo: r.shop.profileImageUrl, verified: r.shop.status === "Verified", marketName: r.shop.location?.name ?? null, ownerId: r.shop.ownerId },
          message: r.message,
          repliedAt: r.timestamp.toISOString(),
          product: r.product ? toDiscoverProduct(r.product, promos.get(r.product.id)) : null,
        }]
      : [],
  );
  // Cheapest first; a reply without a product (or out of stock) goes last.
  const rank = (r: LookingReply) => (r.product && (r.product.stock > 0 || r.product.isService) ? r.product.price : Number.MAX_SAFE_INTEGER);
  return replies.sort((a, b) => rank(a) - rank(b) || a.repliedAt.localeCompare(b.repliedAt));
}

export interface LookingDetail {
  state: LookingState;
  text: string;
  category: { slug: string; name: string } | null;
  market: { slug: string; name: string } | null;
  budgetMin: number | null;
  budgetMax: number | null;
  image: string | null;
  expiresAt: string;
  closedAt: string | null;
  /** The author's page only. */
  seenBy: number | null;
  replyCount: number;
  /** All replies for the author; a shop sees only its own. */
  replies: LookingReply[];
  viewer: "author" | "shop" | "other";
  /** The viewer's own shop, when it can reply. */
  myShopId: string | null;
}

export async function lookingDetail(postId: string, viewer: { id: string; role: string } | null): Promise<LookingDetail | null> {
  const record = await findLooking(postId);
  if (!record) return null;
  const isAuthor = viewer?.id === record.customerId;
  const myShop = !isAuthor && viewer && (viewer.role === "shop_owner" || viewer.role === "admin")
    ? await prisma.shop.findFirst({ where: { ownerId: viewer.id }, select: { id: true } })
    : null;
  const [replies, replyCount, seen] = await Promise.all([
    isAuthor ? repliesFor(record.id) : myShop ? repliesFor(record.id, myShop.id) : Promise.resolve([]),
    prisma.demandResponse.count({ where: { demandRecordId: record.id, shop: LIVE_SHOP } }),
    isAuthor ? seenBy(postId, record.customerId) : Promise.resolve(null),
  ]);
  return {
    state: lookingState(record),
    text: record.query,
    category: record.category,
    market: record.location,
    budgetMin: record.budgetMin === null ? null : Number(record.budgetMin),
    budgetMax: record.budgetMax === null ? null : Number(record.budgetMax),
    image: record.feedPost?.imagesUrl[0] ?? null,
    expiresAt: record.expiresAt.toISOString(),
    closedAt: record.closedAt?.toISOString() ?? null,
    seenBy: seen,
    replyCount,
    replies,
    viewer: isAuthor ? "author" : myShop ? "shop" : "other",
    myShopId: myShop?.id ?? null,
  };
}

/**
 * A shop answers with one of its products and a short note. Answering again
 * replaces the earlier answer on the post; in chat both stay, like any
 * conversation. The buyer's phone number is never part of it.
 */
export async function replyToLooking(args: { postId: string; ownerId: string; productId: string; message: string | null }) {
  const record = await findLooking(args.postId);
  if (!record) return { error: "This post isn't taking replies.", status: 404 } as const;
  if (lookingState(record) !== "open") return { error: "This post is closed, so it doesn't take replies any more.", status: 409 } as const;
  if (record.customerId === args.ownerId) return { error: "You can't reply to your own post.", status: 400 } as const;
  const shop = await prisma.shop.findFirst({ where: { ownerId: args.ownerId, ...LIVE_SHOP }, select: { id: true, name: true } });
  if (!shop) return { error: "Only open shops can reply.", status: 403 } as const;
  const product = await prisma.product.findFirst({
    where: { id: args.productId, shopId: shop.id, isAvailable: true },
    select: { id: true, slug: true, name: true, price: true },
  });
  if (!product) return { error: "Choose a product from your shop.", status: 400 } as const;
  const message = args.message?.trim().slice(0, REPLY_MAX) || null;

  await prisma.demandResponse.upsert({
    where: { demandRecordId_shopId: { demandRecordId: record.id, shopId: shop.id } },
    create: { demandRecordId: record.id, shopId: shop.id, responseType: "HasProduct", message, productId: product.id },
    update: { responseType: "HasProduct", message, productId: product.id, timestamp: new Date() },
  });

  // In chat, as the shop: the product card, then the note.
  const owner = await prisma.user.findUnique({ where: { id: args.ownerId }, select: { firstName: true, lastName: true } });
  const senderName = owner ? `${owner.firstName} ${owner.lastName}`.trim() : shop.name;
  let chat = await findPairChat(record.customerId, args.ownerId);
  if (!chat) {
    const created = await prisma.chat.create({
      data: { type: "general", participants: { create: [{ userId: record.customerId }, { userId: args.ownerId }] } },
      select: { id: true },
    });
    chat = { ...created, orderId: null, productId: null, _count: { participants: 2 } };
  }
  const promo = (await activePromotions([product.id])).get(product.id);
  const price = promo ? Number(promo.promoPrice) : Number(product.price);
  const card: CardMeta = { kind: "product", productId: product.id };
  const lines = [
    { content: `${product.name} · ${formatMoney(price)}\n${productHref(product)}`, meta: card as unknown as Prisma.InputJsonValue },
    ...(message ? [{ content: message, meta: undefined }] : []),
  ];
  const chatId = chat.id;
  const messages = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const line of lines) {
      const m = await tx.message.create({
        data: { chatId, senderId: args.ownerId, senderRole: "ShopOwner", senderName, content: line.content, type: "Text", ...(line.meta ? { meta: line.meta } : {}) },
      });
      out.push(m);
    }
    const last = out[out.length - 1];
    await tx.chat.update({ where: { id: chatId }, data: { lastMessageId: last.id, lastMessageAt: last.createdAt, archivedBy: { deleteMany: {} } } });
    return out;
  });
  await linkChat({ id: chatId }, { productId: product.id }, { customerId: record.customerId, shopOwnerId: args.ownerId }).catch((error) => console.error("Looking-for chat link failed:", error));
  invalidateChatCaches(chatId, [record.customerId, args.ownerId]);
  for (const m of messages) {
    await emitChatMessage({ chatId, messageId: m.id, senderId: args.ownerId, senderName, content: m.content, type: "text", createdAt: m.createdAt.toISOString(), recipientIds: [record.customerId] });
  }
  await createNotification({
    userId: record.customerId,
    type: "comment",
    title: `${shop.name} replied to your Looking for post`,
    message: `${product.name} · ${formatMoney(price)}`,
    actionUrl: `/post/${args.postId}`,
    relatedId: args.postId,
    // The chat message already reached their phone.
    pushMessage: false,
  });
  return { ok: true as const, chatId };
}

/** Markets and categories for the composer. */
export async function lookingOptions() {
  const [categories, markets] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true, parentId: null }, orderBy: { position: "asc" }, select: { slug: true, name: true } }),
    prisma.location.findMany({ where: MARKET_WHERE, orderBy: { name: "asc" }, select: { id: true, slug: true, name: true } }),
  ]);
  return { categories, markets };
}
