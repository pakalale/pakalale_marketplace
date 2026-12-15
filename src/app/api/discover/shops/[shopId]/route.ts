import { NextRequest, NextResponse } from "next/server";
import { LIVE_SHOP } from "@/lib/discover";
import { readShopWeek, shopStatus, weekSummary } from "@/lib/openingHours";
import { prisma } from "@/lib/prisma";
import { fairRating } from "@/lib/rating";
import { getSessionUser } from "@/lib/session";
import { getShopAvailability, redactShopContact } from "@/lib/shopAvailability";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MOBILE_MONEY = new Set(["AirtelMoney", "MtnMomo", "ZamtelKwacha"]);

/** "Cash or mobile money at pickup", from the methods the shop has switched on. */
function paymentLine(methods: string[]): string | null {
  const cash = methods.includes("Cash");
  const mobile = methods.some((m) => MOBILE_MONEY.has(m));
  if (cash && mobile) return "Cash or mobile money at pickup";
  if (cash) return "Cash at pickup";
  if (mobile) return "Mobile money at pickup";
  return null;
}

/**
 * A shop's storefront: who they are, when they're open, how to reach them and
 * what they sell. Contact details follow the shop availability rules (a
 * suspended shop's phone and address are never shown), and the phone number
 * goes only to signed-in visitors.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ shopId: string }> }) {
  try {
    const { shopId } = await params;
    if (!UUID.test(shopId)) return NextResponse.json({ error: "Shop not found", code: "NOT_FOUND" }, { status: 404 });

    const [shop, availability, session] = await Promise.all([
      prisma.shop.findFirst({
        where: { id: shopId, ...LIVE_SHOP },
        select: {
          id: true,
          ownerId: true,
          name: true,
          description: true,
          status: true,
          profileImageUrl: true,
          coverImageUrl: true,
          hours: true,
          contactPhone: true,
          contactWhatsapp: true,
          physicalAddress: true,
          latitude: true,
          longitude: true,
          location: { select: { name: true, slug: true, latitude: true, longitude: true } },
          paymentMethods: { where: { isActive: true }, select: { method: true } },
          specialDays: { where: { date: { gte: new Date(Date.now() - 86_400_000) } }, select: { date: true, isClosed: true, opensAt: true, closesAt: true } },
          _count: { select: { followers: true, feedPosts: true } },
        },
      }),
      getShopAvailability(shopId),
      getSessionUser(request),
    ]);
    if (!shop || !availability?.browsable) return NextResponse.json({ error: "Shop not found", code: "NOT_FOUND" }, { status: 404 });

    const [products, reviews, following] = await Promise.all([
      prisma.product.findMany({
        where: { shopId, isAvailable: true },
        select: { categoryRef: { select: { slug: true, name: true, parent: { select: { slug: true, name: true } } } } },
      }),
      prisma.review.aggregate({ where: { shopId }, _sum: { rating: true }, _count: { _all: true } }),
      session ? prisma.shopFollow.findUnique({ where: { userId_shopId: { userId: session.id, shopId } }, select: { userId: true } }) : null,
    ]);

    // Chips: the categories this shop actually sells in, most products first.
    const chipCounts = new Map<string, { slug: string; name: string; count: number }>();
    const topCounts = new Map<string, number>();
    for (const p of products) {
      const c = p.categoryRef;
      if (!c || c.slug === "other") continue;
      const entry = chipCounts.get(c.slug) ?? { slug: c.slug, name: c.name, count: 0 };
      entry.count += 1;
      chipCounts.set(c.slug, entry);
      const top = c.parent?.name ?? c.name;
      topCounts.set(top, (topCounts.get(top) ?? 0) + 1);
    }

    const contact = redactShopContact(shop, availability);
    const week = readShopWeek(shop.hours);
    const specialDays = shop.specialDays.map((d) => ({ date: d.date.toISOString().slice(0, 10), isClosed: d.isClosed, opensAt: d.opensAt, closesAt: d.closesAt }));
    const reviewCount = reviews._count._all;
    // The shop's own pin, else its market's, for Directions.
    const lat = contact.latitude ?? (availability.canViewLocation ? shop.location?.latitude ?? null : null);
    const lng = contact.longitude ?? (availability.canViewLocation ? shop.location?.longitude ?? null : null);

    return NextResponse.json({
      shop: {
        id: shop.id,
        ownerId: shop.ownerId,
        name: shop.name,
        description: shop.description || null,
        verified: shop.status === "Verified",
        logo: shop.profileImageUrl || null,
        cover: shop.coverImageUrl || null,
        market: shop.location ? { name: shop.location.name, slug: shop.location.slug } : null,
        category: [...topCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        status: availability.trading ? shopStatus(week, specialDays) : null,
        hours: weekSummary(week),
        trading: availability.trading,
        productCount: products.length,
        followerCount: shop._count.followers,
        postCount: shop._count.feedPosts,
        rating: reviewCount ? Math.round(fairRating(reviews._sum.rating ?? 0, reviewCount) * 10) / 10 : null,
        reviewCount,
        address: contact.physicalAddress || null,
        lat,
        lng,
        hasPhone: Boolean(contact.contactPhone),
        phone: session ? contact.contactPhone || null : null,
        payment: paymentLine(shop.paymentMethods.map((m) => m.method)),
        following: Boolean(following),
        isOwner: session?.id === shop.ownerId,
      },
      categories: [...chipCounts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    });
  } catch (error) {
    console.error("Discover shop error:", error);
    return NextResponse.json({ error: "Failed to load shop" }, { status: 500 });
  }
}
