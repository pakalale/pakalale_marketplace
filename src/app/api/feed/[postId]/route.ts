import { NextRequest, NextResponse } from "next/server";
import { closeLookingForPost } from "@/lib/lookingFor";
import { stopPostPromotion } from "@/lib/shopPosts";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { invalidateCache } from "@/lib/cache";
import { getShopAvailability } from "@/lib/shopAvailability";

interface Person { id: string; name: string; avatar?: string; role: string; isShopVerified?: boolean; shopId?: string }
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function buildPeople(ids: string[]): Promise<Map<string, Person>> {
  const uniqueIds = [...new Set(ids.filter((id) => UUID_PATTERN.test(id)))];
  const people = new Map<string, Person>();
  if (!uniqueIds.length) return people;
  const users = await prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, firstName: true, lastName: true, avatarUrl: true, role: true, shops: { take: 1, select: { id: true, name: true, profileImageUrl: true, status: true } } },
  });
  users.forEach((user) => {
    const shop = user.shops[0];
    const fullName = `${user.firstName} ${user.lastName}`.trim();
    people.set(user.id, {
      id: user.id,
      name: user.role === "ShopOwner" ? shop?.name || fullName || "Pakalale user" : fullName || "Pakalale user",
      avatar: shop?.profileImageUrl || user.avatarUrl || undefined,
      role: user.role === "ShopOwner" ? "shop_owner" : user.role.toLowerCase(),
      isShopVerified: shop?.status === "Verified",
      shopId: user.role === "ShopOwner" ? shop?.id : undefined,
    });
  });
  return people;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  try {
    const { postId } = await params;
    if (!UUID_PATTERN.test(postId)) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    const post = await prisma.feedPost.findUnique({
      where: { id: postId },
      include: {
        location: { select: { slug: true } },
        relatedProduct: { select: { id: true, name: true, price: true, originalPrice: true, discount: true, imagesUrl: true, shopId: true } },
        likes: { select: { userId: true } },
        sharedBy: { select: { userId: true } },
        comments: {
          orderBy: { createdAt: "asc" },
          include: {
            likes: { select: { userId: true } },
            dislikes: { select: { userId: true } },
          },
        },
      },
    });
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    const likedBy = post.likes.map((reaction) => reaction.userId);
    const sharedBy = post.sharedBy.map((share) => share.userId);
    const commenterIds = post.comments.map((comment) => comment.authorId);
    const people = await buildPeople([post.authorId, ...likedBy, ...sharedBy, ...commenterIds]);
    const author = people.get(post.authorId);
    // Suspension-aware unavailable presentation: a post belonging to a
    // non-trading shop must not show active promotional content.
    let unavailableMessage: string | undefined;
    const authorUser = await prisma.user.findUnique({
      where: { id: post.authorId },
      select: { shops: { take: 1, select: { id: true } } },
    });
    const shopId = authorUser?.shops[0]?.id ?? null;
    if (shopId) {
      const availability = await getShopAvailability(shopId);
      if (availability && !availability.trading) {
        unavailableMessage = availability.reason || "This shop is temporarily unavailable on Pakalale.";
      }
    }
    const snapshot = post.productSnapshot && typeof post.productSnapshot === "object" && !Array.isArray(post.productSnapshot)
      ? post.productSnapshot as Record<string, unknown>
      : null;
    const product = post.relatedProduct ? {
      name: post.relatedProduct.name,
      price: Number(post.relatedProduct.price),
      originalPrice: post.relatedProduct.originalPrice === null ? undefined : Number(post.relatedProduct.originalPrice),
      discount: post.relatedProduct.discount === null ? undefined : Number(post.relatedProduct.discount),
      image: post.relatedProduct.imagesUrl[0],
      shopId: post.relatedProduct.shopId,
    } : snapshot || undefined;
    return NextResponse.json({
      post: {
        id: post.id,
        content: post.content,
        images: post.imagesUrl,
        authorId: post.authorId,
        author: author ? { id: author.id, name: author.name, avatar: author.avatar, role: author.role, isShopVerified: author.isShopVerified } : null,
        locationId: post.location?.slug || post.locationId,
        likes: likedBy.length,
        likedBy,
        likers: likedBy.map((id) => people.get(id)).filter(Boolean),
        shares: post.shares,
        sharedBy: sharedBy.map((id) => people.get(id)).filter(Boolean),
        comments: post.comments.map((comment) => {
          const person = people.get(comment.authorId);
          return {
            id: comment.id,
            authorId: comment.authorId,
            authorName: person?.name || "Pakalale user",
            authorAvatar: person?.avatar,
            // Shops answer in their own name, marked "Shop", and link to their storefront.
            authorShopId: person?.shopId ?? null,
            authorVerified: Boolean(person?.isShopVerified),
            content: comment.content,
            createdAt: comment.createdAt,
            parentId: comment.parentId,
            likes: comment.likes.map((entry) => entry.userId),
            dislikes: comment.dislikes.map((entry) => entry.userId),
          };
        }),
        commentsCount: post.comments.length,
        isPromotion: post.isPromotion && !unavailableMessage ? post.isPromotion : false,
        unavailable: Boolean(unavailableMessage),
        unavailableMessage,
        postType: post.postType.toLowerCase(),
        product: product ? { ...product, unavailable: Boolean(unavailableMessage) } : undefined,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
      },
    });
  } catch (error) {
    console.error("Feed post GET error:", error);
    return NextResponse.json({ error: "Failed to load post" }, { status: 500 });
  }
}

async function handleUpdatePost(request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

    const { postId } = await params;
    if (!UUID_PATTERN.test(postId)) return NextResponse.json({ error: "Post not found" }, { status: 404 });

    const existing = await prisma.feedPost.findUnique({ where: { id: postId }, select: { id: true, authorId: true } });
    if (!existing) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    if (existing.authorId !== session.id && session.role !== "admin") {
      return NextResponse.json({ error: "You can only edit your own posts" }, { status: 403 });
    }
    // A Looking-for post is edited with its request (/api/looking/<id>), so
    // the budget and market can't drift from what the post says.
    if (await prisma.demandRecord.count({ where: { feedPostId: postId } })) {
      return NextResponse.json({ error: "Edit this post from its page", code: "LOOKING_FOR" }, { status: 409 });
    }

    const body = await request.json();
    const content = typeof body.content === "string" ? body.content.trim() : "";
    if (!content) return NextResponse.json({ error: "Post content is required" }, { status: 400 });

    const imagesUrl = Array.isArray(body.images)
      ? body.images.filter((image: unknown): image is string => typeof image === "string")
      : undefined;

    let locationId: string | null | undefined;
    if (body.locationId === null || body.locationId === "") {
      locationId = null;
    } else if (typeof body.locationId === "string" && body.locationId.trim()) {
      const loc = await prisma.location.findFirst({
        where: { OR: [{ slug: body.locationId.trim() }, ...(UUID_PATTERN.test(body.locationId.trim()) ? [{ id: body.locationId.trim() }] : [])] },
        select: { id: true },
      });
      locationId = loc?.id ?? undefined;
    }

    const updated = await prisma.feedPost.update({
      where: { id: postId },
      data: {
        content,
        ...(imagesUrl !== undefined ? { imagesUrl } : {}),
        ...(locationId !== undefined ? { locationId } : {}),
      },
      include: { location: { select: { slug: true } } },
    });

    invalidateCache("feed:");
    return NextResponse.json({
      post: {
        id: updated.id,
        content: updated.content,
        images: updated.imagesUrl,
        locationId: updated.location?.slug || updated.locationId || undefined,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (error) {
    console.error("Feed post PATCH error:", error);
    return NextResponse.json({ error: "Failed to update post" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ postId: string }> }) {
  return handleUpdatePost(request, context);
}

export async function PUT(request: NextRequest, context: { params: Promise<{ postId: string }> }) {
  return handleUpdatePost(request, context);
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

    const { postId } = await params;
    if (!UUID_PATTERN.test(postId)) return NextResponse.json({ error: "Post not found" }, { status: 404 });

    const existing = await prisma.feedPost.findUnique({ where: { id: postId }, select: { id: true, authorId: true } });
    if (!existing) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    if (existing.authorId !== session.id && session.role !== "admin") {
      return NextResponse.json({ error: "You can only delete your own posts" }, { status: 403 });
    }

    await closeLookingForPost(postId);
    await stopPostPromotion(postId);
    await prisma.feedPost.delete({ where: { id: postId } });
    invalidateCache("feed:");
    return NextResponse.json({ deleted: true, id: postId });
  } catch (error) {
    console.error("Feed post DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete post" }, { status: 500 });
  }
}
