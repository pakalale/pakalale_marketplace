import { prisma } from "@/lib/prisma";
import { LIVE_SHOP } from "@/lib/discover";
import { MARKET_WHERE } from "@/lib/markets";

/**
 * A person's public profile: what shops and other buyers see. Never the phone
 * number or email. The market shows only when they allow it in Privacy.
 */
export async function publicProfile(userId: string, viewerId: string | null) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, firstName: true, lastName: true, avatarUrl: true, bio: true, location: true, showMarketOnProfile: true, createdAt: true, status: true, role: true },
  });
  if (!user || user.status === "Suspended" || user.role === "Admin") return null;

  // A shop owner's profile is their shop.
  const shop = user.role === "ShopOwner" ? await prisma.shop.findFirst({ where: { ownerId: userId, ...LIVE_SHOP }, select: { id: true } }) : null;

  const [collected, reviewCount, postCount, reviews, market] = await Promise.all([
    prisma.order.count({ where: { customerId: userId, status: { in: ["Completed", "Delivered"] } } }),
    prisma.review.count({ where: { customerId: userId } }),
    // The same posts the feed shows: Looking-for posts leave once closed or after 7 days.
    prisma.feedPost.count({ where: { authorId: userId, NOT: { lookingFor: { is: { OR: [{ closedAt: { not: null } }, { expiresAt: { lte: new Date() } }] } } } } }),
    prisma.review.findMany({
      where: { customerId: userId },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, rating: true, comment: true, createdAt: true, shop: { select: { id: true, name: true, profileImageUrl: true } } },
    }),
    user.showMarketOnProfile && user.location
      ? prisma.location.findFirst({ where: { ...MARKET_WHERE, OR: [{ slug: user.location }, { name: { equals: user.location, mode: "insensitive" } }] }, select: { name: true } })
      : Promise.resolve(null),
  ]);

  return {
    person: {
      id: user.id,
      name: `${user.firstName} ${user.lastName}`.trim(),
      avatar: user.avatarUrl,
      bio: user.bio,
      market: market?.name ?? null,
      since: user.createdAt.toISOString(),
      shopId: shop?.id ?? null,
    },
    counts: { collected, reviews: reviewCount, posts: postCount },
    reviews: reviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      createdAt: r.createdAt.toISOString(),
      shop: { id: r.shop.id, name: r.shop.name, logo: r.shop.profileImageUrl },
    })),
    isSelf: viewerId === user.id,
  };
}
