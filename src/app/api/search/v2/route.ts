import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { getCached, setCache } from "@/lib/cache";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface Keywords { tokens: string[]; brands: string[]; colors: string[]; category: string | null; priceMax: number | null }
function extractKeywords(query: string): Keywords {
  const lower = query.toLowerCase();
  const tokens = lower.split(/\s+/).filter((token) => token.length > 1);
  const knownBrands = ["samsung", "apple", "iphone", "tecno", "hp", "lenovo", "dell", "sony", "jbl", "nike", "adidas", "puma", "canon", "nikon", "lg", "xiaomi", "huawei", "infinix", "playstation", "xbox", "nintendo", "logitech", "anker"];
  const knownColors = ["black", "white", "red", "blue", "green", "yellow", "pink", "purple", "orange", "grey", "gray", "brown", "gold", "silver", "navy", "beige", "teal", "olive", "khaki", "coral", "maroon", "turquoise"];
  const categoryMap: Record<string, string> = { phone: "Mobile Phones", smartphone: "Mobile Phones", laptop: "Laptops", computer: "Laptops", headphone: "Accessories", earphone: "Accessories", tv: "Electronics", speaker: "Electronics", shoe: "Shoes", sneaker: "Shoes", dress: "Women's Wear", shirt: "Men's Wear", tomato: "Vegetables", fruit: "Fruits", medicine: "Medicine", console: "Consoles", watch: "Accessories", bag: "Accessories", fan: "Appliances", mouse: "PC Gaming", sunscreen: "Skincare", perfume: "Skincare" };
  let category: string | null = null;
  for (const [key, value] of Object.entries(categoryMap)) if (tokens.some((token) => token.includes(key) || key.includes(token))) { category = value; break; }
  const budget = lower.match(/(?:under|below|less than|max|up to|cheaper than)\s*(?:k|kwacha)?\s*(\d[\d,]*)/i) || lower.match(/k\s*(\d[\d,]*)/i);
  return { tokens, brands: tokens.filter((token) => knownBrands.some((brand) => brand.includes(token) || token.includes(brand))), colors: tokens.filter((token) => knownColors.includes(token)), category, priceMax: budget ? Number.parseInt(budget[1].replace(/,/g, ""), 10) : null };
}
function scoreProduct(product: {
  name: string; description: string; tags: string[]; category: string; brand: string | null; price: number;
  stock: number; isAvailable: boolean; views: number; reviews: number; rating: number; discount: number; createdAt: Date;
  latitude?: number | null; longitude?: number | null;
}, keywords: Keywords, userLat?: number, userLng?: number, shopLat?: number | null, shopLng?: number | null) {
  let score = 0;
  const name = product.name.toLowerCase();
  const description = product.description.toLowerCase();
  const category = product.category.toLowerCase();
  const brand = (product.brand || "").toLowerCase();
  const tags = product.tags.map((tag) => tag.toLowerCase());
  for (const token of keywords.tokens) {
    if (name.includes(token)) score += 15;
    if (tags.some((tag) => tag.includes(token))) score += 10;
    if (description.includes(token)) score += 5;
    if (category.includes(token)) score += 8;
    if (brand.includes(token)) score += 12;
  }
  if (keywords.brands.some((candidate) => name.includes(candidate) || brand.includes(candidate))) score += 20;
  if (keywords.colors.some((color) => name.includes(color) || description.includes(color) || tags.some((tag) => tag.includes(color)))) score += 10;
  if (keywords.category && category.includes(keywords.category.toLowerCase())) score += 15;
  if (product.isAvailable && product.stock > 0) score += 15 + (product.stock > 10 ? 3 : 0);
  score += Math.min(5, product.views / 100) + Math.min(3, product.reviews / 20) + Math.min(2, product.rating / 5 * 2);
  if (keywords.priceMax !== null) score += product.price <= keywords.priceMax ? 10 : -Math.min(10, (product.price - keywords.priceMax) / keywords.priceMax * 10);
  if (userLat !== undefined && userLng !== undefined && shopLat != null && shopLng != null) {
    const radians = (value: number) => value * Math.PI / 180;
    const deltaLat = radians(shopLat - userLat);
    const deltaLng = radians(shopLng - userLng);
    const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(radians(userLat)) * Math.cos(radians(shopLat)) * Math.sin(deltaLng / 2) ** 2;
    const distance = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    score += Math.max(0, 10 - distance * 0.5);
  }
  if (product.discount > 0) score += Math.min(5, product.discount / 5);
  const ageDays = (Date.now() - product.createdAt.getTime()) / 86_400_000;
  score += ageDays < 7 ? 5 : ageDays < 30 ? 3 : ageDays < 90 ? 1 : 0;
  return score;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.trim() || "";
    const userLat = searchParams.has("lat") ? Number(searchParams.get("lat")) : undefined;
    const userLng = searchParams.has("lng") ? Number(searchParams.get("lng")) : undefined;
    const locationParam = searchParams.get("locationId");
    const categoryParam = searchParams.get("category");
    const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 20;
    if (!query) return NextResponse.json({ products: [], shops: [], locations: [], posts: [], totalCount: 0 });
    const cacheKey = `search:${query}:${locationParam || ""}:${categoryParam || ""}:${page}:${limit}`;
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);
    const keywords = extractKeywords(query);
    const location = locationParam ? await prisma.location.findFirst({ where: { OR: [{ slug: locationParam }, ...(UUID_PATTERN.test(locationParam) ? [{ id: locationParam }] : [])] }, select: { id: true } }) : null;
    const tokenFilters = keywords.tokens.length ? keywords.tokens.flatMap((token) => [
      { name: { contains: token, mode: "insensitive" as const } },
      { description: { contains: token, mode: "insensitive" as const } },
      { category: { contains: token, mode: "insensitive" as const } },
      { brand: { contains: token, mode: "insensitive" as const } },
      { tags: { has: token } },
    ]) : [];
    const candidates = await prisma.product.findMany({
      where: {
        ...(tokenFilters.length ? { OR: tokenFilters } : {}),
        ...(keywords.category ? { category: { contains: keywords.category, mode: "insensitive" } } : {}),
        ...(categoryParam && categoryParam !== "all" ? { category: categoryParam } : {}),
        ...(locationParam ? { shop: { is: location ? { locationId: location.id } : { id: "00000000-0000-0000-0000-000000000000" } } } : {}),
      },
      take: 1000,
      include: { shop: { select: { id: true, name: true, locationId: true, latitude: true, longitude: true, rating: true, contactPhone: true, specialties: true, location: { select: { slug: true } } } } },
    });
    const scored = candidates.map((product) => {
      const normalized = {
        name: product.name,
        description: product.description,
        tags: product.tags,
        category: product.category,
        brand: product.brand,
        price: Number(product.price),
        stock: product.stock,
        isAvailable: product.isAvailable,
        views: product.views,
        reviews: product.reviews,
        rating: Number(product.ratingScore ?? 0),
        discount: product.discount === null ? 0 : Number(product.discount),
        createdAt: product.createdAt,
      };
      return { product, score: scoreProduct(normalized, keywords, userLat, userLng, product.shop.latitude, product.shop.longitude) };
    }).sort((a, b) => b.score - a.score);
    const totalProducts = scored.length;
    const pageProducts = scored.slice((page - 1) * limit, page * limit);
    const shops = totalProducts ? await prisma.shop.findMany({
      where: {
        ...(tokenFilters.length ? { OR: keywords.tokens.flatMap((token) => [
          { name: { contains: token, mode: "insensitive" as const } },
          { description: { contains: token, mode: "insensitive" as const } },
          { specialties: { has: token } },
        ]) } : {}),
        ...(location ? { locationId: location.id } : {}),
      },
      take: 10,
      include: { location: { select: { slug: true } } },
    }) : [];
    const locations = await prisma.location.findMany({
      where: { status: { not: "Inactive" }, ...(tokenFilters.length ? { OR: keywords.tokens.flatMap((token) => [ { name: { contains: token, mode: "insensitive" as const } }, { description: { contains: token, mode: "insensitive" as const } }, { specialties: { has: token } } ]) } : {}) },
      take: 5,
    });
    const posts = await prisma.feedPost.findMany({
      where: { OR: keywords.tokens.map((token) => ({ content: { contains: token, mode: "insensitive" } })) },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { author: { select: { id: true, firstName: true, lastName: true, role: true } }, relatedProduct: { select: { name: true, price: true, shopId: true } }, _count: { select: { likes: true, comments: true } } },
    });
    const session = await getSessionUser(request);
    if (session) {
      const linkedLocation = locationParam ? await prisma.location.findFirst({ where: { OR: [{ slug: locationParam }, ...(UUID_PATTERN.test(locationParam) ? [{ id: locationParam }] : [])] }, select: { id: true } }) : null;
      void prisma.searchHistory.create({ data: { userId: session.id, query, resultCount: totalProducts, locationId: linkedLocation?.id } }).catch(() => {});
    }
    const result = {
      products: pageProducts.map(({ product, score }) => ({
        id: product.id,
        name: product.name,
        description: product.description.slice(0, 200),
        price: Number(product.price),
        originalPrice: product.originalPrice === null ? undefined : Number(product.originalPrice),
        discount: product.discount === null ? undefined : Number(product.discount),
        category: product.category,
        brand: product.brand,
        color: product.color,
        stock: product.stock,
        isAvailable: product.isAvailable,
        rating: product.rating === null ? 0 : Number(product.rating),
        reviews: product.reviews,
        views: product.views,
        tags: product.tags,
        shopId: { id: product.shop.id, name: product.shop.name, locationId: product.shop.location?.slug || product.shop.locationId, rating: product.shop.rating === null ? 0 : Number(product.shop.rating), phone: product.shop.contactPhone },
        score: Math.round(score * 100) / 100,
        createdAt: product.createdAt,
      })),
      shops: shops.map((shop) => ({ id: shop.id, name: shop.name, description: shop.description.slice(0, 150), specialties: shop.specialties, rating: shop.rating === null ? 0 : Number(shop.rating), totalReviews: shop.totalReviews, locationId: shop.location?.slug || shop.locationId, status: shop.status.toLowerCase(), phone: shop.contactPhone })),
      locations: locations.map((loc) => ({ id: loc.id, name: loc.name, slug: loc.slug, description: (loc.description || "").slice(0, 150), specialties: loc.specialties, shopCount: loc.shopCount })),
      posts: posts.map((post) => ({ id: post.id, content: post.content, author: { id: post.author.id, name: `${post.author.firstName} ${post.author.lastName}`.trim(), role: post.author.role === "ShopOwner" ? "shop_owner" : post.author.role.toLowerCase() }, likes: post._count.likes, commentsCount: post._count.comments, isPromotion: post.isPromotion, postType: post.postType.toLowerCase(), product: post.relatedProduct ? { name: post.relatedProduct.name, price: Number(post.relatedProduct.price), shopId: post.relatedProduct.shopId } : undefined, createdAt: post.createdAt })),
      totalCount: totalProducts,
      page,
      totalPages: Math.ceil(totalProducts / limit),
      keywords,
    };
    setCache(cacheKey, result, 15_000);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Search v2 GET error:", error);
    return NextResponse.json({ error: "Search failed" }, { status: 500 });
  }
}
