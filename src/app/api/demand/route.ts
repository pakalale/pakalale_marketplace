import { NextRequest, NextResponse } from "next/server";
import { DemandResponseType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/session";
import { createBulkNotifications } from "@/lib/notifications";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RESPONSE_TYPES: Record<string, DemandResponseType> = {
  has_product: DemandResponseType.HasProduct,
  can_restock: DemandResponseType.CanRestock,
  similar_product: DemandResponseType.SimilarProduct,
};
function jsonValue(value: unknown): Prisma.InputJsonValue { return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue; }

function parseIntent(query: string) {
  const tokens = query.toLowerCase().split(/\s+/).filter((token) => token.length > 1);
  const brands = ["samsung", "apple", "iphone", "tecno", "hp", "nike", "adidas", "puma", "sony", "jbl", "xiaomi", "huawei", "infinix", "playstation", "xbox", "nintendo"];
  const colors = ["black", "white", "red", "blue", "green", "yellow", "pink", "purple", "orange", "grey", "gray", "brown", "gold", "silver", "navy", "beige"];
  const categories: Record<string, string> = { phone: "Mobile Phones", smartphone: "Mobile Phones", laptop: "Laptops", shoe: "Shoes", shoes: "Shoes", dress: "Women's Wear", shirt: "Men's Wear", jacket: "Outerwear", sofa: "Living Room", bed: "Bedroom", tv: "Electronics", headphone: "Accessories", headphones: "Accessories", console: "Consoles", game: "Games", mouse: "PC Gaming", keyboard: "PC Gaming", bag: "Accessories", watch: "Accessories" };
  let productType: string | undefined;
  for (const [key, value] of Object.entries(categories)) if (tokens.some((token) => token.includes(key) || key.includes(token))) { productType = value; break; }
  const price = query.toLowerCase().match(/(?:under|below|less than|max|up to)\s*(?:k|kwacha)?\s*(\d[\d,]*)/i) || query.toLowerCase().match(/k\s*(\d[\d,]*)/i);
  const size = query.toLowerCase().match(/(?:size|sz)\s*(\d+)/i);
  return { productType, brand: tokens.find((token) => brands.some((brand) => brand.includes(token) || token.includes(brand))), color: tokens.find((token) => colors.includes(token)), priceMax: price ? Number.parseInt(price[1].replace(/,/g, ""), 10) : undefined, attributes: size ? { size: size[1] } : undefined };
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const locationParam = searchParams.get("locationId");
    const category = searchParams.get("category");
    const status = searchParams.get("status") || "active";
    const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 20;
    const location = locationParam ? await prisma.location.findFirst({ where: { OR: [{ slug: locationParam }, ...(UUID_PATTERN.test(locationParam) ? [{ id: locationParam }] : [])] }, select: { id: true } }) : null;
    const recordsWhere: Prisma.DemandRecordWhereInput = {
      ...(status !== "all" ? { status } : {}),
      ...(locationParam ? { locationId: location?.id || "00000000-0000-0000-0000-000000000000" } : {}),
      ...(category ? { parsedIntent: { path: ["productType"], string_contains: category } } : {}),
    };
    const [records, total] = await Promise.all([
      prisma.demandRecord.findMany({
        where: recordsWhere,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, location: true } },
          location: { select: { slug: true } },
          responses: { include: {
            shop: { select: { id: true, name: true, locationId: true, rating: true, location: { select: { slug: true } } } },
            product: { select: { id: true, name: true, price: true } },
          } },
        },
      }),
      prisma.demandRecord.count({ where: recordsWhere }),
    ]);
    return NextResponse.json({
      demands: records.map((record) => ({
        id: record.id,
        customerId: record.customerId,
        customer: { id: record.customer.id, name: `${record.customer.firstName} ${record.customer.lastName}`.trim(), avatar: record.customer.avatarUrl, location: record.customer.location },
        query: record.query,
        parsedIntent: record.parsedIntent,
        locationId: record.location?.slug || record.locationId,
        status: record.status,
        responses: record.responses.map((response) => ({
          shopId: response.shopId,
          shop: response.shop ? { id: response.shop.id, name: response.shop.name, locationId: response.shop.location?.slug || response.shop.locationId, rating: response.shop.rating === null ? 0 : Number(response.shop.rating) } : null,
          responseType: response.responseType.toLowerCase(),
          message: response.message,
          productId: response.productId,
          product: response.product ? { id: response.product.id, name: response.product.name, price: Number(response.product.price) } : null,
          timestamp: response.timestamp,
        })),
        viewCount: record.viewCount,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Demand GET error:", error);
    return NextResponse.json({ error: "Failed to fetch demands" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json();
    const query = typeof body.query === "string" ? body.query.trim() : "";
    if (body.customerId && body.customerId !== session.id) return NextResponse.json({ error: "You can only create demands for your own account" }, { status: 403 });
    if (!query) return NextResponse.json({ error: "query is required" }, { status: 400 });
    const locationParam = typeof body.locationId === "string" ? body.locationId : undefined;
    const location = locationParam ? await prisma.location.findFirst({ where: { OR: [{ slug: locationParam }, ...(UUID_PATTERN.test(locationParam) ? [{ id: locationParam }] : [])] }, select: { id: true } }) : null;
    const coordinates = body.coordinates && typeof body.coordinates === "object" ? body.coordinates as { lat?: unknown; lng?: unknown } : {};
    const record = await prisma.demandRecord.create({
      data: {
        customerId: session.id,
        query,
        parsedIntent: jsonValue(parseIntent(query)),
        locationId: location?.id,
        latitude: typeof coordinates.lat === "number" ? coordinates.lat : undefined,
        longitude: typeof coordinates.lng === "number" ? coordinates.lng : undefined,
      },
    });
    const shops = await prisma.shop.findMany({ where: location ? { locationId: location.id } : {}, select: { ownerId: true } });
    const ownerIds = [...new Set(shops.map((shop) => shop.ownerId).filter((ownerId) => ownerId !== session.id))];
    if (ownerIds.length) await createBulkNotifications(ownerIds, { type: "shop", title: "New customer request", message: `A customer is looking for: ${query}`, actionUrl: "/shop" });
    return NextResponse.json({ demand: { id: record.id, query: record.query, parsedIntent: record.parsedIntent, locationId: locationParam, status: record.status, createdAt: record.createdAt } }, { status: 201 });
  } catch (error) {
    console.error("Demand POST error:", error);
    return NextResponse.json({ error: "Failed to create demand record" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    const body = await request.json();
    const id = typeof body.id === "string" ? body.id : "";
    if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Demand record ID is required" }, { status: 400 });
    const record = await prisma.demandRecord.findUnique({ where: { id } });
    if (!record) return NextResponse.json({ error: "Demand record not found" }, { status: 404 });
    if (body.action === "respond") {
      if (session.role !== "shop_owner" && session.role !== "admin") return NextResponse.json({ error: "Only shop owners can respond" }, { status: 403 });
      const shop = typeof body.shopId === "string" && UUID_PATTERN.test(body.shopId) ? await prisma.shop.findUnique({ where: { id: body.shopId } }) : await prisma.shop.findFirst({ where: { ownerId: session.id } });
      if (!shop || (session.role !== "admin" && shop.ownerId !== session.id)) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
      const responseType = typeof body.responseType === "string" ? RESPONSE_TYPES[body.responseType] : DemandResponseType.HasProduct;
      if (!responseType) return NextResponse.json({ error: "Invalid response type" }, { status: 400 });
      const productId = typeof body.productId === "string" && UUID_PATTERN.test(body.productId) ? body.productId : undefined;
      if (productId) {
        const product = await prisma.product.findFirst({ where: { id: productId, shopId: shop.id }, select: { id: true } });
        if (!product) return NextResponse.json({ error: "Product not found in your shop" }, { status: 400 });
      }
      const response = await prisma.demandResponse.upsert({
        where: { demandRecordId_shopId: { demandRecordId: id, shopId: shop.id } },
        create: { demandRecordId: id, shopId: shop.id, responseType, message: typeof body.message === "string" ? body.message.slice(0, 1000) : undefined, productId },
        update: { responseType, message: typeof body.message === "string" ? body.message.slice(0, 1000) : undefined, productId },
      });
      return NextResponse.json({ success: true, responseId: response.id });
    }
    if (body.action === "view") {
      await prisma.demandRecord.update({ where: { id }, data: { viewCount: { increment: 1 } } });
      return NextResponse.json({ success: true });
    }
    if (body.action === "fulfill") {
      if (session.id !== record.customerId && session.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      await prisma.demandRecord.update({ where: { id }, data: { status: "fulfilled" } });
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Demand PUT error:", error);
    return NextResponse.json({ error: "Failed to update demand record" }, { status: 500 });
  }
}
