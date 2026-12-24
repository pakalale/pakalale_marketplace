import { NextRequest, NextResponse } from "next/server";
import { PostType, Prisma } from "@prisma/client";
import { closeLookingForPost } from "@/lib/lookingFor";
import { stopPostPromotion } from "@/lib/shopPosts";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { createNotification } from "@/lib/notifications";
import { getCached, setCache, invalidateCache } from "@/lib/cache";
import { emitFeedUpdated } from "@/lib/feedRealtime";
import { getShopsAvailability } from "@/lib/shopAvailability";
import { recordShopActivityEvent } from "@/lib/shopActivity";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const POST_TYPES: Record<string, PostType> = {
  promotion: PostType.Promotion, product_arrival: PostType.ProductArrival, price_drop: PostType.PriceDrop,
  customer_request: PostType.CustomerRequest, customer_review: PostType.CustomerReview,
  shop_announcement: PostType.ShopAnnouncement, demand_signal: PostType.DemandSignal, general: PostType.General,
};

function scorePost(post: { createdAt: Date; likesCount: number; commentsCount: number; shares: number; imagesUrl: string[]; isPromotion: boolean; postType: PostType; content: string; productSnapshot: Prisma.JsonValue | null }, interests: string[], postLocation?: string | null, viewerLocation?: string | null) {
  const ageHours = Math.max(1, (Date.now() - post.createdAt.getTime()) / 3_600_000);
  let score = ageHours < 1 ? 30 : ageHours < 6 ? 25 : ageHours < 24 ? 20 : ageHours < 72 ? 12 : ageHours < 168 ? 5 : 1;
  score += Math.min(15, post.likesCount * 1.5) + Math.min(8, post.commentsCount * 2) + Math.min(5, post.shares * 2);
  score += postLocation && viewerLocation ? (postLocation === viewerLocation ? 15 : 3) : 5;
  const postType = post.postType.toLowerCase();
  score += postType === "pricedrop" ? 10 : postType === "productarrival" ? 8 : postType === "promotion" ? 7 : postType === "customerrequest" ? 5 : postType === "customerreview" ? 4 : postType === "demandsignal" ? 6 : 0;
  if (post.isPromotion) score += 5;
  if (post.productSnapshot) score += 3;
  const content = post.content.toLowerCase();
  score += Math.min(10, interests.filter((interest) => content.includes(interest.toLowerCase())).length * 3);
  // A tiny random nudge breaks ties so the same posts don't line up the same way every time.
  score += Math.random() * 2;
  return score;
}

async function actorInfo(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, avatarUrl: true, role: true, shops: { take: 1, select: { id: true, name: true, profileImageUrl: true } } } });
  if (!user) return { name: "Someone", avatar: undefined, shopId: null };
  const name = user.role === "ShopOwner" ? user.shops[0]?.name : `${user.firstName} ${user.lastName}`.trim();
  return { name: name || "Pakalale user", avatar: user.role === "ShopOwner" ? (user.shops[0]?.profileImageUrl || null) : (user.avatarUrl || undefined), shopId: user.role === "ShopOwner" ? (user.shops[0]?.id ?? null) : null };
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const filter = searchParams.get("filter");
    const locationParam = searchParams.get("locationId");
    const authorParam = searchParams.get("authorId");
    const cursor = searchParams.get("cursor");
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const limit = Number.isFinite(requestedLimit) ? Math.min(60, Math.max(1, requestedLimit)) : 20;
    const mode = searchParams.get("mode") || "ranked";
    const session = await getSessionUser(request);
    const viewerId = session?.id;
    const location = locationParam ? await prisma.location.findFirst({ where: { OR: [{ slug: locationParam }, ...(UUID_PATTERN.test(locationParam) ? [{ id: locationParam }] : [])] }, select: { id: true, slug: true } }) : null;
    const where: Prisma.FeedPostWhereInput = {
      ...(filter === "promotions" ? { isPromotion: true } : {}),
      ...(filter === "requests" ? { postType: "CustomerRequest" } : {}),
      ...(filter === "reviews" ? { postType: "CustomerReview" } : {}),
      ...(location ? { locationId: location.id } : locationParam ? { id: "00000000-0000-0000-0000-000000000000" } : {}),
      ...(authorParam && UUID_PATTERN.test(authorParam) ? { authorId: authorParam } : {}),
      ...(searchParams.get("type") !== "shop" ? { NOT: { postType: "CustomerRequest" } } : {}),
      ...(cursor && !Number.isNaN(new Date(cursor).getTime()) ? { createdAt: { lt: new Date(cursor) } } : {}),
    };
    const cacheKey = `feed:${JSON.stringify({ filter, locationParam, authorParam, cursor, limit, mode, viewerId })}`;
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);
    const fetchLimit = mode === "ranked" ? Math.min(limit * 3, 60) : limit;
    const [posts, total, searches, viewer] = await Promise.all([
      prisma.feedPost.findMany({
        where, orderBy: { createdAt: "desc" }, take: fetchLimit,
        include: {
          author: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, role: true, shops: { take: 1, select: { id: true, name: true, profileImageUrl: true, locationId: true, status: true } } } },
          likes: viewerId ? { where: { userId: viewerId }, select: { id: true } } : false,
          _count: { select: { likes: true, comments: true } },
          relatedProduct: { select: { id: true, shopId: true } },
          location: { select: { slug: true } },
        },
      }),
      prisma.feedPost.count({ where }),
      viewerId ? prisma.searchHistory.findMany({ where: { userId: viewerId }, orderBy: { timestamp: "desc" }, take: 20, select: { query: true } }) : Promise.resolve([]),
      viewerId ? prisma.user.findUnique({ where: { id: viewerId }, select: { location: true } }) : Promise.resolve(null),
    ]);
    const interests = searches.map((row) => row.query);
    const mapped = posts.map((post) => {
      const ownerShop = post.author.shops[0];
      const authorName = post.author.role === "ShopOwner" ? ownerShop?.name : `${post.author.firstName} ${post.author.lastName}`.trim();
      const score = scorePost(post, interests, post.location?.slug, viewer?.location);
      const product = post.productSnapshot && typeof post.productSnapshot === "object" && !Array.isArray(post.productSnapshot)
        ? post.productSnapshot as Record<string, unknown>
        : null;
      return {
        id: post.id,
        content: post.content,
        images: post.imagesUrl,
        authorId: post.authorId,
        author: { id: post.author.id, name: authorName || "Pakalale user", avatar: (post.author.role === "ShopOwner" ? ownerShop?.profileImageUrl : post.author.avatarUrl) || null, role: post.author.role === "ShopOwner" ? "shop_owner" : post.author.role.toLowerCase(), shopId: ownerShop?.id || null, shopLocationId: ownerShop?.locationId || null, isShopVerified: ownerShop?.status === "Verified" },
        locationId: post.location?.slug || post.locationId,
        likes: post._count.likes,
        likedBy: post.likes?.length && viewerId ? [viewerId] : [],
        comments: [],
        commentsCount: post._count.comments,
        shares: post.shares,
        isPromotion: post.isPromotion,
        postType: post.postType.toLowerCase(),
        autoGenerated: post.autoGenerated,
        product: product ? { ...product, id: post.relatedProduct?.id, shopId: post.relatedProduct?.shopId } : undefined,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
        score,
      };
    });
    // Record shop impressions for shops appearing in the feed (fire and forget).
    const feedShopIds = [...new Set(mapped.map((p) => p.author.shopId).filter((id): id is string => !!id))];
    for (const shopId of feedShopIds) {
      void recordShopActivityEvent({ eventType: "shop_impression", shopId, source: "feed" });
    }
    // Annotate posts whose shop is not trading: the shop stays visible but
    // with an unavailable presentation and no active promotional calls.
    const availabilityMap = await getShopsAvailability(feedShopIds);
    const annotated = mapped.map((post) => {
      const availability = post.author.shopId ? availabilityMap.get(post.author.shopId) : undefined;
      if (!availability || availability.trading) return post;
      return {
        ...post,
        unavailable: true,
        unavailableMessage: availability.reason || "This shop is temporarily unavailable on Pakalale.",
        isPromotion: false,
        product: post.product ? { ...post.product, unavailable: true } : post.product,
      };
    });
    if (mode === "ranked") annotated.sort((a, b) => b.score - a.score);
    const pagePosts = annotated.slice(0, limit).map((post) => ({ ...post, score: Math.round(post.score * 100) / 100 }));
    const lastPost = pagePosts[pagePosts.length - 1];
    const result = { posts: pagePosts, total, cursor: lastPost?.createdAt || null, hasMore: pagePosts.length === limit };
    setCache(cacheKey, result, 30_000);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Feed GET error:", error);
    return NextResponse.json({ error: "Failed to fetch feed" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json();
    const content = typeof body.content === "string" ? body.content.trim() : "";
    if (!content) return NextResponse.json({ error: "Post content is required" }, { status: 400 });
    const location = typeof body.locationId === "string" ? await prisma.location.findFirst({ where: { OR: [{ slug: body.locationId }, ...(UUID_PATTERN.test(body.locationId) ? [{ id: body.locationId }] : [])] }, select: { id: true } }) : null;
    const relatedShopId = typeof body.relatedShopId === "string" && UUID_PATTERN.test(body.relatedShopId) ? body.relatedShopId : undefined;
    const relatedProductId = typeof body.relatedProductId === "string" && UUID_PATTERN.test(body.relatedProductId) ? body.relatedProductId : undefined;
    const postType = typeof body.postType === "string" && body.postType in POST_TYPES ? POST_TYPES[body.postType] : PostType.General;
    const productSnapshot = body.product && typeof body.product === "object" ? JSON.parse(JSON.stringify(body.product)) as Prisma.InputJsonValue : undefined;
    const post = await prisma.feedPost.create({ data: {
      authorId: session.id,
      content,
      imagesUrl: Array.isArray(body.images) ? body.images.filter((image: unknown): image is string => typeof image === "string") : [],
      locationId: location?.id,
      relatedShopId,
      relatedProductId,
      productSnapshot,
      isPromotion: session.role === "shop_owner" && body.isPromotion === true,
      postType,
      autoGenerated: body.autoGenerated === true,
    } });
    invalidateCache("feed:");
    await emitFeedUpdated({ type: "post_created", postId: post.id });
    return NextResponse.json({ post: { id: post.id, content: post.content, images: post.imagesUrl, authorId: post.authorId, locationId: body.locationId || null, likes: 0, comments: [], shares: 0, isPromotion: post.isPromotion, postType: post.postType.toLowerCase(), createdAt: post.createdAt, updatedAt: post.updatedAt } }, { status: 201 });
  } catch (error) {
    console.error("Feed POST error:", error);
    return NextResponse.json({ error: "Failed to create post" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json();
    const { id, action, comment, commentId, reaction } = body;
    if (typeof id !== "string" || !UUID_PATTERN.test(id)) return NextResponse.json({ error: "Post ID is required" }, { status: 400 });
    const post = await prisma.feedPost.findUnique({ where: { id }, select: { id: true, authorId: true } });
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    if (action === "like") {
      const existing = await prisma.feedLike.findUnique({ where: { postId_userId: { postId: id, userId: session.id } } });
      if (existing) await prisma.feedLike.delete({ where: { id: existing.id } });
      else await prisma.feedLike.create({ data: { postId: id, userId: session.id } });
      const likesCount = await prisma.feedLike.count({ where: { postId: id } });
      await prisma.feedPost.update({ where: { id }, data: { likesCount } });
      invalidateCache("feed:");
      await emitFeedUpdated({ type: "reaction_changed", postId: id });
      if (!existing && post.authorId !== session.id) {
        const actor = await actorInfo(session.id);
        await createNotification({ userId: post.authorId, type: "like", title: `${actor.name} liked your post`, message: "Tap to see everyone who reacted.", actionUrl: `/post/${id}/likes`, relatedId: id });
      }
      return NextResponse.json({ liked: !existing, likesCount });
    }
    if (action === "comment") {
      const content = typeof comment?.content === "string" ? comment.content.trim() : "";
      if (!content) return NextResponse.json({ error: "Comment is required" }, { status: 400 });
      if (content.length > 1000) return NextResponse.json({ error: "Comments can be up to 1000 characters" }, { status: 400 });
      const parentId = typeof comment.parentId === "string" && comment.parentId.trim()
        ? comment.parentId.trim()
        : undefined;
      const parent = parentId ? await prisma.feedComment.findFirst({ where: { id: parentId, postId: id } }) : null;
      if (parentId && !parent) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
      const actor = await actorInfo(session.id);
      const created = await prisma.$transaction(async (tx) => {
        const result = await tx.feedComment.create({ data: { postId: id, authorId: session.id, content, parentId } });
        await tx.feedPost.update({ where: { id }, data: { commentsCount: { increment: 1 } } });
        return result;
      });
      invalidateCache("feed:");
      await emitFeedUpdated({ type: "comment_changed", postId: id, commentId: created.id });
      const recipientId = parent?.authorId || post.authorId;
      if (recipientId !== session.id) await createNotification({ userId: recipientId, type: "comment", title: parent ? `${actor.name} replied to your comment` : `${actor.name} commented on your post`, message: content.length > 80 ? `${content.slice(0, 80)}...` : content, actionUrl: `/post/${id}?comment=${created.id}`, relatedId: id });
      const count = await prisma.feedComment.count({ where: { postId: id } });
      return NextResponse.json({ commentsCount: count, comment: { id: created.id, authorId: session.id, authorName: actor.name, authorAvatar: actor.avatar, authorShopId: actor.shopId, content, createdAt: created.createdAt, parentId: parentId || null, likes: [], dislikes: [] } });
    }
    if (action === "comment_reaction") {
      if (typeof commentId !== "string" || !UUID_PATTERN.test(commentId) || (reaction !== "like" && reaction !== "dislike")) return NextResponse.json({ error: "Invalid reaction" }, { status: 400 });
      const target = await prisma.feedComment.findFirst({ where: { id: commentId, postId: id } });
      if (!target) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
      const isLike = reaction === "like";
      const own = isLike
        ? await prisma.feedCommentLike.findUnique({ where: { commentId_userId: { commentId, userId: session.id } } })
        : await prisma.feedCommentDislike.findUnique({ where: { commentId_userId: { commentId, userId: session.id } } });
      await prisma.$transaction(async (tx) => {
        if (isLike) {
          await tx.feedCommentDislike.deleteMany({ where: { commentId, userId: session.id } });
          if (own) await tx.feedCommentLike.delete({ where: { id: own.id } });
          else await tx.feedCommentLike.create({ data: { commentId, userId: session.id } });
        } else {
          await tx.feedCommentLike.deleteMany({ where: { commentId, userId: session.id } });
          if (own) await tx.feedCommentDislike.delete({ where: { id: own.id } });
          else await tx.feedCommentDislike.create({ data: { commentId, userId: session.id } });
        }
      });
      const [likes, dislikes] = await Promise.all([prisma.feedCommentLike.count({ where: { commentId } }), prisma.feedCommentDislike.count({ where: { commentId } })]);
      if (isLike && !own && target.authorId !== session.id) {
        const actor = await actorInfo(session.id);
        await createNotification({ userId: target.authorId, type: "like", title: `${actor.name} liked your comment`, message: target.content.length > 80 ? `${target.content.slice(0, 80)}...` : target.content, actionUrl: `/post/${id}?comment=${commentId}`, relatedId: id });
      }
      await emitFeedUpdated({ type: "reaction_changed", postId: id });
      return NextResponse.json({ likes, dislikes, liked: isLike ? !own : false, disliked: isLike ? false : !own });
    }
    if (action === "end_promotion") {
      if (post.authorId !== session.id && session.role !== "admin") {
        return NextResponse.json({ error: "Only the shop that posted this promotion can end it" }, { status: 403 });
      }
      const full = await prisma.feedPost.findUnique({ where: { id }, select: { productSnapshot: true } });
      const snapshot = full?.productSnapshot;
      let nextSnapshot: Prisma.InputJsonValue | undefined;
      if (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)) {
        // Put the price back to what it was before the sale, so both the post and
        // checkout (which reads the same snapshot) return to the normal price.
        const record = { ...(snapshot as Record<string, unknown>) };
        const original = Number(record.originalPrice);
        if (Number.isFinite(original) && original > 0) record.price = original;
        delete record.originalPrice;
        delete record.discount;
        nextSnapshot = record as Prisma.InputJsonValue;
      }
      await prisma.feedPost.update({
        where: { id },
        data: { isPromotion: false, postType: PostType.General, ...(nextSnapshot ? { productSnapshot: nextSnapshot } : {}) },
      });
      await stopPostPromotion(id);
      invalidateCache("feed:");
      await emitFeedUpdated({ type: "post_updated", postId: id });
      return NextResponse.json({ ended: true });
    }
    if (action === "edit" || action === "update") {
      if (post.authorId !== session.id && session.role !== "admin") {
        return NextResponse.json({ error: "You can only edit your own posts" }, { status: 403 });
      }
      const nextContent = typeof body.content === "string" ? body.content.trim() : "";
      if (!nextContent) {
        return NextResponse.json({ error: "Post content is required" }, { status: 400 });
      }
      const nextImages = Array.isArray(body.images)
        ? body.images.filter((image: unknown): image is string => typeof image === "string")
        : undefined;
      let nextLocationId: string | null | undefined;
      if (body.locationId === null || body.locationId === "") {
        nextLocationId = null;
      } else if (typeof body.locationId === "string" && body.locationId.trim()) {
        const loc = await prisma.location.findFirst({
          where: { OR: [{ slug: body.locationId.trim() }, ...(UUID_PATTERN.test(body.locationId.trim()) ? [{ id: body.locationId.trim() }] : [])] },
          select: { id: true },
        });
        nextLocationId = loc?.id ?? undefined;
      }

      const updated = await prisma.feedPost.update({
        where: { id },
        data: {
          content: nextContent,
          ...(nextImages !== undefined ? { imagesUrl: nextImages } : {}),
          ...(nextLocationId !== undefined ? { locationId: nextLocationId } : {}),
        },
        include: { location: { select: { slug: true } } },
      });
      invalidateCache("feed:");
      await emitFeedUpdated({ type: "post_updated", postId: id });
      return NextResponse.json({
        post: {
          id: updated.id,
          content: updated.content,
          images: updated.imagesUrl,
          locationId: updated.location?.slug || updated.locationId || undefined,
          updatedAt: updated.updatedAt,
        },
      });
    }
    if (action === "edit_comment") {
      if (typeof commentId !== "string" || !UUID_PATTERN.test(commentId)) {
        return NextResponse.json({ error: "Comment ID is required" }, { status: 400 });
      }
      const target = await prisma.feedComment.findFirst({ where: { id: commentId, postId: id } });
      if (!target) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
      if (target.authorId !== session.id && session.role !== "admin") {
        return NextResponse.json({ error: "You can only edit your own comments" }, { status: 403 });
      }
      const nextContent = typeof body.content === "string" ? body.content.trim() : "";
      if (!nextContent) return NextResponse.json({ error: "Comment is required" }, { status: 400 });
      if (nextContent.length > 1000) return NextResponse.json({ error: "Comments can be up to 1000 characters" }, { status: 400 });
      const updated = await prisma.feedComment.update({
        where: { id: commentId },
        data: { content: nextContent },
      });
      invalidateCache("feed:");
      await emitFeedUpdated({ type: "comment_changed", postId: id, commentId: commentId });
      return NextResponse.json({ comment: { id: updated.id, content: updated.content } });
    }
    if (action === "delete_comment") {
      if (typeof commentId !== "string" || !UUID_PATTERN.test(commentId)) {
        return NextResponse.json({ error: "Comment ID is required" }, { status: 400 });
      }
      const target = await prisma.feedComment.findFirst({ where: { id: commentId, postId: id } });
      if (!target) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
      if (target.authorId !== session.id && post.authorId !== session.id && session.role !== "admin") {
        return NextResponse.json({ error: "You cannot delete this comment" }, { status: 403 });
      }
      const remainingCount = await prisma.$transaction(async (tx) => {
        await tx.feedComment.delete({ where: { id: commentId } });
        const count = await tx.feedComment.count({ where: { postId: id } });
        await tx.feedPost.update({ where: { id }, data: { commentsCount: count } });
        return count;
      });
      invalidateCache("feed:");
      await emitFeedUpdated({ type: "comment_changed", postId: id, commentId });
      return NextResponse.json({ deleted: true, commentId, commentsCount: remainingCount });
    }
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Feed PUT error:", error);
    return NextResponse.json({ error: "Failed to update post" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    let id = searchParams.get("id");
    if (!id) {
      const body = await request.json().catch(() => null);
      id = typeof body?.id === "string" ? body.id : null;
    }
    if (!id || !UUID_PATTERN.test(id)) {
      return NextResponse.json({ error: "Post ID is required" }, { status: 400 });
    }

    const post = await prisma.feedPost.findUnique({ where: { id }, select: { id: true, authorId: true } });
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });
    if (post.authorId !== session.id && session.role !== "admin") {
      return NextResponse.json({ error: "You can only delete your own posts" }, { status: 403 });
    }

    await closeLookingForPost(id);
    await stopPostPromotion(id);
    await prisma.feedPost.delete({ where: { id } });
    invalidateCache("feed:");
    await emitFeedUpdated({ type: "post_deleted", postId: id });
    return NextResponse.json({ deleted: true, id });
  } catch (error) {
    console.error("Feed DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete post" }, { status: 500 });
  }
}
