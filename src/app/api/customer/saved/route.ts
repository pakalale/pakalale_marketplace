import { NextRequest, NextResponse } from "next/server";
import { LIVE_SHOP } from "@/lib/discover";
import { prisma } from "@/lib/prisma";
import { mainCategory } from "@/lib/shopCategory";
import { loadSavedProducts } from "@/lib/savedProducts";
import { getSessionUser } from "@/lib/session";

/** Everything on the Saved page: products, shops you follow, saved posts. */
export async function GET(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) return NextResponse.json({ error: "Sign in to see what you saved", code: "AUTH_REQUIRED" }, { status: 401 });
  try {
    const [products, follows, posts] = await Promise.all([
      loadSavedProducts(session.id),
      prisma.shopFollow.findMany({
        where: { userId: session.id, shop: LIVE_SHOP },
        orderBy: { createdAt: "desc" },
        take: 200,
        select: { shop: { select: { id: true, name: true, status: true, profileImageUrl: true, specialties: true, location: { select: { name: true } } } } },
      }),
      prisma.savedPost.findMany({
        where: { userId: session.id },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { createdAt: true, post: { select: { id: true, content: true, imagesUrl: true, createdAt: true, relatedShop: { select: { name: true } }, relatedProduct: { select: { imagesUrl: true } }, author: { select: { firstName: true, lastName: true } } } } },
      }),
    ]);
    return NextResponse.json({
      products,
      shops: follows.map(({ shop }) => ({
        id: shop.id,
        name: shop.name,
        logo: shop.profileImageUrl || null,
        verified: shop.status === "Verified",
        marketName: shop.location?.name ?? null,
        category: mainCategory(shop.specialties),
      })),
      posts: posts.map(({ post, createdAt }) => ({
        id: post.id,
        text: post.content,
        photo: post.imagesUrl[0] ?? post.relatedProduct?.imagesUrl[0] ?? null,
        by: post.relatedShop?.name ?? `${post.author.firstName} ${post.author.lastName}`.trim(),
        postedAt: post.createdAt.toISOString(),
        savedAt: createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Saved GET error:", error);
    return NextResponse.json({ error: "Couldn't load what you saved" }, { status: 500 });
  }
}
