import { invalidateCache } from "@/lib/cache";
import { countsStock } from "@/lib/stockCount";
import { emitFeedUpdated } from "@/lib/feedRealtime";
import { formatDate, formatMoney } from "@/lib/format";
import { lusakaNow } from "@/lib/openingHours";
import { prisma } from "@/lib/prisma";
import { afterReply } from "@/lib/afterReply";
import { alertSavers } from "@/lib/savedProducts";
import { FEATURED_HOURS, featuredState, ownShop } from "@/lib/shopHome";

/**
 * A shop's posts (Phase 5a, B15). The design's four kinds map onto the post
 * types the feed already knows: New arrival → product_arrival, Promotion →
 * promotion (with a row in `promotions` that sets the price everywhere, cart
 * and checkout included, until it ends), Featured → general with
 * `featured_until`, Just a post → general.
 */

export type ShopPostKind = "arrival" | "promotion" | "featured" | "post";

export const POST_TEXT_MAX = 300;
export const POST_PHOTOS_MAX = 6;
// Long enough for a season; longer and it's the normal price.
export const PROMO_MAX_DAYS = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The last moment of a Lusaka calendar day: when "ends Fri 20 Dec" runs out. */
export function endOfLusakaDay(date: string) {
  return new Date(new Date(`${date}T00:00:00+02:00`).getTime() + 86_400_000 - 1);
}

export interface ShopPostInput {
  kind: ShopPostKind;
  text: string;
  images: string[];
  /** The seller's "Show whole photos": fit the post's photos, never crop them. */
  showWhole: boolean;
  /** Where the product is in each photo, as the seller tapped it (0 to 1). */
  focus?: Record<string, [number, number]>;
  productId: string | null;
  promoPrice: number | null;
  /** YYYY-MM-DD, the promotion's last day. */
  endsOn: string | null;
}

type Fail = { error: string; status: number; code?: string };

export function readShopPost(body: Record<string, unknown>): ShopPostInput | Fail {
  const kind = body.kind;
  if (kind !== "arrival" && kind !== "promotion" && kind !== "featured" && kind !== "post") return { error: "Choose what kind of post it is.", status: 400 };
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (text.length < 2) return { error: "Write a line or two about it.", status: 400 };
  if (text.length > POST_TEXT_MAX) return { error: `Keep it under ${POST_TEXT_MAX} characters.`, status: 400 };
  const rawImages = Array.isArray(body.images) ? body.images : [];
  // Only our own uploads: posts shouldn't hot-link pictures from anywhere.
  const images = rawImages.filter((u): u is string => typeof u === "string" && /^https:\/\/res\.cloudinary\.com\//.test(u));
  if (images.length !== rawImages.length) return { error: "A photo didn't upload. Remove it and add it again.", status: 400 };
  if (images.length > POST_PHOTOS_MAX) return { error: `Up to ${POST_PHOTOS_MAX} photos.`, status: 400 };
  const productId = typeof body.productId === "string" && UUID.test(body.productId) ? body.productId : null;
  if (kind !== "post" && !productId) return { error: "Choose the product this post is about.", status: 400 };
  let promoPrice: number | null = null;
  let endsOn: string | null = null;
  if (kind === "promotion") {
    promoPrice = Number(body.promoPrice);
    if (!Number.isFinite(promoPrice) || promoPrice <= 0) return { error: "Enter the promo price.", status: 400 };
    promoPrice = Math.round(promoPrice * 100) / 100;
    endsOn = typeof body.endsOn === "string" && DATE.test(body.endsOn) ? body.endsOn : null;
    if (!endsOn) return { error: "Choose when the promotion ends.", status: 400 };
    const today = lusakaNow().date;
    const last = new Date(Date.now() + PROMO_MAX_DAYS * 86_400_000).toISOString().slice(0, 10);
    if (endsOn < today) return { error: "Choose an end date from today on.", status: 400 };
    if (endsOn > last) return { error: `A promotion can run for up to ${PROMO_MAX_DAYS} days.`, status: 400 };
  }
  const focus: Record<string, [number, number]> = {};
  if (body.focus && typeof body.focus === "object") {
    for (const [url, point] of Object.entries(body.focus as Record<string, unknown>)) {
      // Only this post's own photos, and only points inside the photo.
      if (!images.includes(url) || !Array.isArray(point) || point.length !== 2) continue;
      const [x, y] = point.map(Number);
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) focus[url] = [x, y];
    }
  }
  return { kind, text, images, showWhole: body.showWhole === true, focus, productId, promoPrice, endsOn };
}

export async function createShopPost(ownerId: string, input: ShopPostInput): Promise<{ postId: string } | Fail> {
  const shop = await ownShop(ownerId);
  if (!shop) return { error: "Open your shop first.", status: 403 };
  if (shop.status === "Suspended" || shop.status === "Rejected") return { error: "Your shop can't post right now. Check Verification in My shop.", status: 403 };

  const product = input.productId
    ? await prisma.product.findFirst({
        where: { id: input.productId, shopId: shop.id },
        select: { id: true, slug: true, name: true, price: true, stock: true, isAvailable: true, isService: true, trackStock: true, imagesUrl: true },
      })
    : null;
  if (input.productId && !product) return { error: "Choose a product from your shop.", status: 400 };

  if (input.kind === "promotion" && product) {
    const normal = Number(product.price);
    if (input.promoPrice! >= normal) return { error: `The promo price has to be lower than the normal price, ${formatMoney(normal)}.`, status: 400 };
  }
  if (input.kind === "featured") {
    const state = await featuredState(shop.id, ownerId);
    if (state.activeUntil) return { error: "You already have a featured post running. One at a time.", status: 409, code: "FEATURED_ACTIVE" };
    if (state.nextAt) return { error: `You can feature again from ${formatDate(state.nextAt)}. One featured post every 7 days.`, status: 409, code: "FEATURED_WAIT" };
  }

  const now = new Date();
  const postType = input.kind === "arrival" ? "ProductArrival" : input.kind === "promotion" ? "Promotion" : "General";
  const post = await prisma.$transaction(async (tx) => {
    const created = await tx.feedPost.create({
      data: {
        authorId: ownerId,
        content: input.text,
        // A product post with no photos of its own shows the product's.
        imagesUrl: input.images.length ? input.images : product ? product.imagesUrl.slice(0, 1) : [],
        relatedShopId: shop.id,
        relatedProductId: product?.id,
        locationId: shop.locationId,
        postType,
        isPromotion: input.kind === "promotion",
        featuredUntil: input.kind === "featured" ? new Date(now.getTime() + FEATURED_HOURS * 3_600_000) : null,
      },
      select: { id: true },
    });
    if (input.kind === "promotion" && product) {
      // One promotion per product: a new one replaces any still running.
      await tx.promotion.updateMany({ where: { productId: product.id, stoppedAt: null, endsAt: { gt: now } }, data: { stoppedAt: now } });
      await tx.promotion.create({
        data: { shopId: shop.id, productId: product.id, postId: created.id, promoPrice: input.promoPrice!, normalPrice: product.price, startsAt: now, endsAt: endOfLusakaDay(input.endsOn!) },
      });
    }
    return created;
  });
  // The post's own photos follow the seller's crop choice (a product's fallback photo is left as it is).
  if (input.images.length) {
    await prisma.media
      .updateMany({ where: { url: { in: input.images } }, data: { showWhole: input.showWhole } })
      .catch((error) => console.error("[media] couldn't save the crop choice:", error));
    await Promise.all(
      Object.entries(input.focus ?? {}).map(([url, [x, y]]) =>
        prisma.media.updateMany({ where: { url }, data: { focusX: x, focusY: y } }).catch((error) => console.error("[media] couldn't save the focus:", error)),
      ),
    );
  }

  invalidateCache("feed:");
  invalidateCache("discover:");
  await emitFeedUpdated({ type: "post_created", postId: post.id });
  if (input.kind === "promotion" && product) {
    // People who saved it hear about the lower price (4b's alert, once a day).
    const shelf = { stock: countsStock(product) ? product.stock : 1, isAvailable: product.isAvailable };
    afterReply(() => alertSavers(product, { ...shelf, price: product.price }, { ...shelf, price: input.promoPrice! }));
  }
  return { postId: post.id };
}

/**
 * Ends the promotion a post started. Promotion keeps only the post id, not a
 * relation, so deleting or ending the post would otherwise leave the lower
 * price running in Discover deals and the feed until its end date.
 */
export async function stopPostPromotion(postId: string) {
  const { count } = await prisma.promotion.updateMany({ where: { postId, stoppedAt: null }, data: { stoppedAt: new Date() } });
  if (count) invalidateCache("discover:");
}
