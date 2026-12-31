import type { Prisma } from "@prisma/client";
import { countsStock } from "@/lib/stockCount";
import { prisma } from "@/lib/prisma";
import { describePhotos } from "@/lib/media";
import type { Photo } from "@/lib/photoShape";

/**
 * Shared pieces of the discovery pages (search, category, deals): one product
 * card shape, one price rule, one category lookup.
 */

export const LIVE_SHOP: Prisma.ShopWhereInput = { status: { in: ["Verified", "Pending"] } };

/** A promotion counts from its start until its end or until the shop stops it. */
export function activePromotionWhere(now = new Date()): Prisma.PromotionWhereInput {
  return { startsAt: { lte: now }, endsAt: { gt: now }, stoppedAt: null };
}

/**
 * Posts whose promotion is over, with when it ended. Their words often name the
 * old price ("K650 this week only"), so feeds leave them out.
 */
export async function endedPromotionPosts(now = new Date()): Promise<Map<string, Date>> {
  const rows = await prisma.promotion.findMany({
    where: { postId: { not: null }, OR: [{ stoppedAt: { not: null } }, { endsAt: { lte: now } }] },
    select: { postId: true, endsAt: true, stoppedAt: true },
  });
  return new Map(rows.map((r) => [r.postId!, r.stoppedAt && r.stoppedAt < r.endsAt ? r.stoppedAt : r.endsAt]));
}

export const PRODUCT_CARD_SELECT = {
  id: true,
  name: true,
  description: true,
  price: true,
  originalPrice: true,
  stock: true,
  isService: true,
  trackStock: true,
  pickupNote: true,
  isAvailable: true,
  imagesUrl: true,
  rating: true,
  reviews: true,
  slug: true,
  optionNames: true,
  createdAt: true,
  soldCount: true,
  categoryId: true,
  categoryRef: { select: { slug: true, name: true, parent: { select: { slug: true, name: true } } } },
  shop: {
    select: {
      id: true,
      name: true,
      ownerId: true,
      status: true,
      location: { select: { name: true, slug: true } },
    },
  },
} satisfies Prisma.ProductSelect;

type CardRow = Prisma.ProductGetPayload<{ select: typeof PRODUCT_CARD_SELECT }>;
type PromoRow = { productId: string; promoPrice: Prisma.Decimal; normalPrice: Prisma.Decimal; endsAt: Date };

export interface DiscoverProduct {
  id: string;
  /** Public address part; null until the product has one (link by id then). */
  slug: string | null;
  /** Buyers choose a colour, size… before adding it (quick view). */
  hasOptions: boolean;
  name: string;
  /** What the buyer pays today: the promo price while a promotion runs. */
  price: number;
  /** The normal price, shown struck through, only when it is higher. */
  wasPrice: number | null;
  /** When the promotion ends; null for a plain sale price with no end. */
  endsAt: string | null;
  stock: number;
  /** No stock count: a service, or a product sold without one. */
  isService: boolean;
  /** A real service (a haircut, a photo shoot): buttons say Book. */
  bookable: boolean;
  /** The shop's note for collecting it: "Ready the same day. Ask at the front desk." */
  pickupNote: string | null;
  photo: string | null;
  /** Every photo, for the product view. */
  photos: string[];
  /**
   * The same photos with what is known about each (size, colour, the seller's
   * focus point, see-through background), once `withPhotoDetails` has run.
   */
  photoDetails?: Photo[];
  description: string;
  rating: number | null;
  reviewCount: number;
  shopId: string;
  shopOwnerId: string;
  shopName: string;
  shopVerified: boolean;
  marketName: string | null;
  marketSlug: string | null;
  createdAt: string;
  soldCount: number;
}

export async function activePromotions(productIds: string[]): Promise<Map<string, PromoRow>> {
  if (productIds.length === 0) return new Map();
  const rows = await prisma.promotion.findMany({
    where: { productId: { in: productIds }, ...activePromotionWhere() },
    orderBy: { endsAt: "asc" },
    select: { productId: true, promoPrice: true, normalPrice: true, endsAt: true },
  });
  const map = new Map<string, PromoRow>();
  // Two overlapping promotions: the one ending first is the one on show.
  for (const row of rows) if (!map.has(row.productId)) map.set(row.productId, row);
  return map;
}

/**
 * Adds each product's photo details in one query, for the page about to be
 * sent (not every candidate), so cards crop around the product and cut-outs
 * sit on a light tile, as post photos do.
 */
export async function withPhotoDetails<T extends Pick<DiscoverProduct, "photos" | "photoDetails">>(products: T[]): Promise<T[]> {
  if (!products.length) return products;
  const details = await describePhotos(products.map((p) => p.photos));
  return products.map((p, i) => ({ ...p, photoDetails: details[i] }));
}

export function toDiscoverProduct(row: CardRow, promo?: PromoRow): DiscoverProduct {
  const base = Number(row.price);
  const price = promo ? Number(promo.promoPrice) : base;
  const normal = promo ? Number(promo.normalPrice) : row.originalPrice === null ? null : Number(row.originalPrice);
  return {
    id: row.id,
    slug: row.slug,
    hasOptions: row.optionNames.length > 0,
    name: row.name,
    price,
    wasPrice: normal !== null && normal > price ? normal : null,
    endsAt: promo ? promo.endsAt.toISOString() : null,
    stock: row.isAvailable ? row.stock : 0,
    // Uncounted products read as services: no stock line, never sold out.
    isService: row.isAvailable && !countsStock(row),
    bookable: row.isService,
    pickupNote: row.pickupNote,
    photo: row.imagesUrl[0] ?? null,
    photos: row.imagesUrl,
    description: row.description,
    rating: row.rating === null ? null : Number(row.rating),
    reviewCount: row.reviews,
    shopId: row.shop.id,
    shopOwnerId: row.shop.ownerId,
    shopName: row.shop.name,
    shopVerified: row.shop.status === "Verified",
    marketName: row.shop.location?.name ?? null,
    marketSlug: row.shop.location?.slug ?? null,
    createdAt: row.createdAt.toISOString(),
    soldCount: row.soldCount,
  };
}

/** A category and everything under it, for filtering by a top-level category. */
export async function categoryWithChildren(slug: string) {
  const category = await prisma.category.findFirst({
    where: { slug, isActive: true },
    select: {
      id: true,
      name: true,
      slug: true,
      parent: { select: { name: true, slug: true } },
      children: { where: { isActive: true }, orderBy: { position: "asc" }, select: { id: true, name: true, slug: true } },
    },
  });
  if (!category) return null;
  return { ...category, ids: [category.id, ...category.children.map((c) => c.id)] };
}

/** Words of a search, lower-cased, without the very short ones that match everything. */
export function searchWords(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[\s,]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2)
    .slice(0, 6);
}
