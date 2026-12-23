import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getShopsAvailability } from "@/lib/shopAvailability";

export const SHOP_CARD_SELECT = {
  id: true, ownerId: true, name: true, status: true, profileImageUrl: true, rating: true, totalReviews: true,
  location: { select: { name: true } },
  _count: { select: { products: { where: { isAvailable: true } } } },
  products: { where: { isAvailable: true }, take: 3, orderBy: { soldCount: "desc" }, select: { name: true, imagesUrl: true } },
} satisfies Prisma.ShopSelect;

type ShopCardRow = Prisma.ShopGetPayload<{ select: typeof SHOP_CARD_SELECT }>;

/** What a shop card shows, wherever shops are listed (search, the Shops page). */
export interface ShopHit {
  id: string;
  ownerId: string;
  name: string;
  logo: string | null;
  verified: boolean;
  marketName: string | null;
  rating: number | null;
  reviewCount: number;
  productCount: number;
  thumbs: { src: string | null; alt: string }[];
  following: boolean;
}

/** Cards in the order given, without shops that can't trade right now. */
export async function toShopHits(rows: ShopCardRow[], viewerId: string | null): Promise<ShopHit[]> {
  const ids = rows.map((s) => s.id);
  const [availability, follows] = await Promise.all([
    getShopsAvailability(ids),
    viewerId ? prisma.shopFollow.findMany({ where: { userId: viewerId, shopId: { in: ids } }, select: { shopId: true } }) : [],
  ]);
  const followed = new Set(follows.map((f) => f.shopId));
  return rows
    .filter((s) => availability.get(s.id)?.trading !== false)
    .map((s) => ({
      id: s.id,
      ownerId: s.ownerId,
      name: s.name,
      logo: s.profileImageUrl,
      verified: s.status === "Verified",
      marketName: s.location?.name ?? null,
      rating: s.rating === null ? null : Number(s.rating),
      reviewCount: s.totalReviews,
      productCount: s._count.products,
      thumbs: s.products.map((p) => ({ src: p.imagesUrl[0] ?? null, alt: p.name })),
      following: followed.has(s.id),
    }));
}

/** Every word must match the shop's name, market, specialties or something it sells. */
export function shopSearchWhere(words: string[]): Prisma.ShopWhereInput[] {
  return words.map((w) => ({
    OR: [
      { name: { contains: w, mode: "insensitive" } },
      { description: { contains: w, mode: "insensitive" } },
      { specialties: { has: w } },
      { location: { name: { contains: w, mode: "insensitive" } } },
      { products: { some: { isAvailable: true, name: { contains: w, mode: "insensitive" } } } },
    ],
  }));
}
