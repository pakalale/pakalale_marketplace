import { NextRequest, NextResponse } from "next/server";
import { countsStock } from "@/lib/stockCount";
import { Prisma } from "@prisma/client";
import { activePromotions, endedPromotionPosts } from "@/lib/discover";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { feedKind } from "@/lib/feedKind";
import { describePhotos } from "@/lib/media";
import { postsReach } from "@/lib/shopHome";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** How many posts the ranked feed is chosen from: the newest ones. */
const RANKED_POOL = 200;

/**
 * A tiny nudge that breaks ties, different each day so the same posts don't
 * always line up the same way. Never random: every page is ranked again, and
 * an order that moved between pages would repeat some posts and skip others.
 */
function dailyNudge(id: string) {
  let hash = 0;
  for (const c of id + new Date().toISOString().slice(0, 10)) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return (hash % 1000) / 1000;
}

function scorePost(post: {
  id: string; content: string; createdAt: Date; likesCount: number; commentsCount: number; shares: number;
  imagesUrl: string[]; isPromotion: boolean; postType: string; productSnapshot: Prisma.JsonValue | null;
  locationSlug?: string | null; featuredUntil?: Date | null; followed?: boolean;
}, interests: string[], userLocation?: string | null) {
  const ageHours = (Date.now() - post.createdAt.getTime()) / 3_600_000;
  const ageDays = ageHours / 24;
  const fresh = ageHours < 1 ? 30 : ageHours < 6 ? 25 : ageHours < 24 ? 20 : ageHours < 72 ? 12 : ageHours < 168 ? 5 : Math.max(0, 5 - (ageDays - 7) / 7);
  // Likes, the kind of post and who wrote it count in full for 3 days, then
  // fade to a tenth by day 10. Otherwise a liked promotion from last week
  // stays above what shops posted today.
  const fade = ageDays <= 3 ? 1 : Math.max(0.1, 1 - (ageDays - 3) / 7);
  let score = Math.min(15, post.likesCount * 1.5) + Math.min(8, post.commentsCount * 2) + Math.min(5, post.shares * 2);
  score += post.locationSlug && userLocation ? post.locationSlug === userLocation ? 15 : 3 : 5;
  const postType = post.postType.toLowerCase();
  score += postType === "pricedrop" ? 10 : postType === "productarrival" ? 8 : postType === "promotion" ? 7 : postType === "customerrequest" ? 5 : postType === "customerreview" ? 4 : postType === "demandsignal" ? 6 : 0;
  if (post.isPromotion) score += 5;
  if (post.productSnapshot) score += 3;
  const content = post.content.toLowerCase();
  score += Math.min(10, interests.filter((interest) => content.includes(interest.toLowerCase())).length * 3);
  // Shops the viewer follows come before shops they don't.
  if (post.followed) score += 20;
  score = fresh + score * fade;
  // A Featured post rides at the top of feeds in its own market, and high
  // elsewhere, until its time is up.
  if (post.featuredUntil && post.featuredUntil.getTime() > Date.now()) {
    score += !userLocation || post.locationSlug === userLocation ? 60 : 25;
  }
  return score + dailyNudge(post.id);
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type") || "customer";
    const locationParam = searchParams.get("locationId");
    const authorParam = searchParams.get("authorId");
    // One post in the same card shape, for the post page.
    const idParam = searchParams.get("id");
    const filter = searchParams.get("filter");
    // view=home is the redesigned home feed: everyone's posts, Looking for
    // included, with the extra fields the new cards need.
    const homeView = searchParams.get("view") === "home";
    const newestFirst = searchParams.get("sort") === "new";
    const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(60, Math.max(1, requestedLimit)) : 20;
    const session = await getSessionUser(request);
    const viewerLocation = filter === "nearby" && !locationParam && session
      ? (await prisma.user.findUnique({ where: { id: session.id }, select: { location: true } }))?.location ?? null
      : null;
    const nearbyParam = filter === "nearby" ? locationParam || viewerLocation : null;
    if (filter === "nearby" && !nearbyParam) {
      // Nobody to be near yet: the page asks the visitor to choose a market.
      return NextResponse.json({ posts: [], total: 0, page, totalPages: 0, needsLocation: true });
    }
    // Following: posts by the shops the viewer follows. Nobody follows anything signed out.
    const followedShopIds = filter === "following"
      ? session ? (await prisma.shopFollow.findMany({ where: { userId: session.id }, select: { shopId: true } })).map((f) => f.shopId) : []
      : null;
    const effectiveLocation = nearbyParam || locationParam;
    const location = effectiveLocation ? await prisma.location.findFirst({ where: { OR: [{ slug: effectiveLocation }, ...(UUID_PATTERN.test(effectiveLocation) ? [{ id: effectiveLocation }] : [])] }, select: { id: true, slug: true } }) : null;
    const where: Prisma.FeedPostWhereInput = {
      ...(filter === "promotions" ? { isPromotion: true } : {}),
      ...(filter === "promos" ? { OR: [{ isPromotion: true }, { postType: { in: ["Promotion", "PriceDrop"] } }] } : {}),
      ...(filter === "requests" ? { postType: "CustomerRequest" } : {}),
      ...(followedShopIds ? { author: { shops: { some: { id: { in: followedShopIds } } } } } : {}),
      ...(filter === "reviews" ? { postType: "CustomerReview" } : {}),
      // A market's posts: posts tagged with it, and posts by its shops (most
      // shop posts carry no market of their own).
      ...(location
        ? { AND: [{ OR: [{ locationId: location.id }, { author: { shops: { some: { locationId: location.id } } } }] }] }
        : effectiveLocation
          ? { id: "00000000-0000-0000-0000-000000000000" }
          : {}),
      ...(authorParam && UUID_PATTERN.test(authorParam) ? { authorId: authorParam } : {}),
      ...(idParam ? { id: UUID_PATTERN.test(idParam) ? idParam : "00000000-0000-0000-0000-000000000000" } : {}),
      ...(type === "customer" && !homeView ? { NOT: { postType: "CustomerRequest" } } : {}),
    };
    const endedPromos = await endedPromotionPosts();
    // A Looking-for post comes down when the buyer closes it or after 7 days.
    // Its own page still opens (id=), to say so.
    if (!idParam) {
      const and = Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];
      where.AND = [...and, { NOT: { lookingFor: { is: { OR: [{ closedAt: { not: null } }, { expiresAt: { lte: new Date() } }] } } } }];
      // A promotion's post comes down when the promotion ends, so nobody reads
      // the old price next to today's. The shop still sees its own, marked ended.
      if (endedPromos.size) {
        const over = { id: { in: [...endedPromos.keys()] } };
        where.AND.push(session ? { NOT: { ...over, authorId: { not: session.id } } } : { NOT: over });
      }
    }
    const [candidates, searches, viewer] = await Promise.all([
      prisma.feedPost.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        // The ranked feed is chosen from the same posts on every page, for the same reason.
        take: newestFirst ? Math.min(RANKED_POOL, page * limit) : RANKED_POOL,
        include: {
          author: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, role: true, shops: { take: 1, select: { id: true, name: true, profileImageUrl: true, locationId: true, status: true, specialties: true, location: { select: { name: true } } } } } },
          likes: session ? { where: { userId: session.id }, select: { userId: true } } : false,
          _count: { select: { likes: true, comments: true } },
          relatedProduct: { select: { id: true, name: true, price: true, originalPrice: true, discount: true, imagesUrl: true, shopId: true, stock: true, isService: true, trackStock: true, isAvailable: true, slug: true, optionNames: true } },
          location: { select: { slug: true, name: true } },
          savedBy: session && homeView ? { where: { userId: session.id }, select: { id: true } } : false,
        },
      }),
      session ? prisma.searchHistory.findMany({ where: { userId: session.id }, orderBy: { timestamp: "desc" }, take: 20, select: { query: true } }) : Promise.resolve([]),
      session ? prisma.user.findUnique({ where: { id: session.id }, select: { location: true } }) : Promise.resolve(null),
    ]);
    const followedShops = session && homeView
      ? new Set((await prisma.shopFollow.findMany({ where: { userId: session.id }, select: { shopId: true } })).map((f) => f.shopId))
      : new Set<string>();
    const interests = searches.map((entry) => entry.query);
    // A running promotion sets the price shown on the post, as everywhere else.
    const promos = await activePromotions(candidates.flatMap((post) => (post.relatedProduct ? [post.relatedProduct.id] : [])));
    // Ranked for the home feed; a storefront's or market's own list (sort=new) reads newest first.
    const scored = candidates.map((post) => {
      const shop = post.author.shops[0];
      const authorName = post.author.role === "ShopOwner" ? shop?.name : `${post.author.firstName} ${post.author.lastName}`.trim();
      const promo = post.relatedProduct ? promos.get(post.relatedProduct.id) : undefined;
      const promoEndedAt = endedPromos.get(post.id);
      const product = post.relatedProduct ? {
        id: post.relatedProduct.id,
        name: post.relatedProduct.name,
        price: promo ? Number(promo.promoPrice) : Number(post.relatedProduct.price),
        originalPrice: promo ? Number(promo.normalPrice) : post.relatedProduct.originalPrice === null ? undefined : Number(post.relatedProduct.originalPrice),
        endsAt: promo ? promo.endsAt.toISOString() : null,
        promoEndedAt: promoEndedAt ? promoEndedAt.toISOString() : null,
        discount: post.relatedProduct.discount === null ? undefined : Number(post.relatedProduct.discount),
        image: post.relatedProduct.imagesUrl[0],
        shopId: post.relatedProduct.shopId,
        // Live stock, never the snapshot taken when the post was written.
        stock: post.relatedProduct.stock,
        isService: !countsStock(post.relatedProduct),
        bookable: post.relatedProduct.isService,
        isAvailable: post.relatedProduct.isAvailable,
        slug: post.relatedProduct.slug,
        hasOptions: post.relatedProduct.optionNames.length > 0,
      } : post.productSnapshot;
      return {
        id: post.id,
        content: post.content,
        images: post.imagesUrl,
        authorId: post.authorId,
        author: {
          id: post.author.id,
          name: authorName || "Pakalale user",
          // A shop never falls back to its owner's own photo; buyers show theirs.
          avatar: (post.author.role === "ShopOwner" ? shop?.profileImageUrl : post.author.avatarUrl) || null,
          role: post.author.role === "ShopOwner" ? "shop_owner" : post.author.role.toLowerCase(),
          shopId: shop?.id || null,
          shopLocationId: shop?.locationId || null,
          isShopVerified: shop?.status === "Verified",
          specialties: shop?.specialties || [],
        },
        locationId: post.location?.slug || post.locationId,
        likes: post._count.likes,
        // Likes are only loaded for a signed-in viewer.
        likedBy: post.likes?.length && session ? [session.id] : [],
        comments: [],
        commentsCount: post._count.comments,
        shares: post.shares,
        isPromotion: post.isPromotion,
        postType: post.postType.toLowerCase(),
        autoGenerated: post.autoGenerated,
        product,
        kind: feedKind(post.postType, post.featuredUntil),
        featuredUntil: post.featuredUntil,
        marketName: post.location?.name || shop?.location?.name || null,
        saved: Array.isArray(post.savedBy) && post.savedBy.length > 0,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        score: scorePost({ ...post, locationSlug: post.location?.slug, followed: Boolean(shop && followedShops.has(shop.id)) }, interests, viewer?.location),
      };
    }).sort((a, b) => (newestFirst ? b.createdAt.getTime() - a.createdAt.getTime() : b.score - a.score));
    const total = await prisma.feedPost.count({ where });
    const pagePosts = scored.slice((page - 1) * limit, page * limit).map((post) => ({ ...post, score: Math.round(post.score * 100) / 100 }));
    const productOf = new Map(candidates.map((post) => [post.id, post.relatedProduct?.id]));
    const own = homeView && session ? pagePosts.filter((post) => post.authorId === session.id && post.author.shopId) : [];
    const [photos, reach] = await Promise.all([
      homeView ? describePhotos(pagePosts.map((post) => post.images)) : Promise.resolve(null),
      // A shop sees how its own posts did, on the post in the feed.
      postsReach(own.map((post) => ({ id: post.id, authorId: post.authorId, createdAt: post.createdAt, productId: productOf.get(post.id) ?? null, shopId: post.author.shopId }))),
    ]);
    const withExtras = pagePosts.map((post, i) => ({ ...post, ...(photos ? { photos: photos[i] } : {}), ...(reach.has(post.id) ? { reach: reach.get(post.id) } : {}) }));
    return NextResponse.json({ posts: withExtras, total, page, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    console.error("Feed v2 GET error:", error);
    return NextResponse.json({ error: "Failed to fetch feed" }, { status: 500 });
  }
}
