import { NextRequest, NextResponse, after } from "next/server";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getShopsAvailability } from "@/lib/shopAvailability";
import { redactContactInfoFromText } from "@/lib/shopAvailability";
import { recordShopActivityEvent } from "@/lib/shopActivity";
import { getSessionUser } from "@/lib/session";
import { productSlug } from "@/lib/productLink";
import { alertSavers } from "@/lib/savedProducts";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRODUCT_INCLUDE = {
  shop: {
    select: {
      id: true,
      name: true,
      locationId: true,
      rating: true,
      location: { select: { slug: true } },
    },
  },
} satisfies Prisma.ProductInclude;

type ProductWithShop = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;

const SORT_COLUMNS: Record<string, string> = {
  createdAt: 'p."created_at"',
  updatedAt: 'p."updated_at"',
  price: 'p."price"',
  rating: 'p."rating_score"',
  views: 'p."views"',
  soldCount: 'p."sold_count"',
  name: 'p."name"',
  demandScore: 'p."demand_score"',
};

function serializeProduct(product: ProductWithShop) {
  const { shop, imagesUrl, price, costPrice, originalPrice, discount, rating, ...fields } = product;
  return {
    ...fields,
    id: product.id,
    price: Number(price),
    costPrice: costPrice === null ? undefined : Number(costPrice),
    originalPrice: originalPrice === null ? undefined : Number(originalPrice),
    discount: discount === null ? undefined : Number(discount),
    images: imagesUrl,
    // No reviews yet means no rating; inventing a 5 would fake a reputation.
    rating: rating === null ? 0 : Number(rating),
    shopId: {
      id: shop.id,
      name: shop.name,
      locationId: shop.location?.slug || shop.locationId || "",
      rating: shop.rating === null ? 0 : Number(shop.rating),
    },
  };
}

async function findShop(identifier: unknown) {
  if (typeof identifier !== "string" || !UUID_PATTERN.test(identifier)) return null;
  const byId = await prisma.shop.findUnique({ where: { id: identifier } });
  if (byId) return byId;
  return prisma.shop.findFirst({ where: { ownerId: identifier } });
}

function serializeInputJson(value: unknown) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const filters: Prisma.Sql[] = [];
    const search = searchParams.get("search")?.trim();
    if (search) {
      const term = `%${search}%`;
      filters.push(Prisma.sql`(p."name" ILIKE ${term} OR p."description" ILIKE ${term} OR p."category" ILIKE ${term} OR EXISTS (SELECT 1 FROM unnest(p."tags") AS tag(value) WHERE tag.value ILIKE ${term}))`);
    }

    const categories = searchParams.getAll("category").filter((category) => category && category !== "all");
    if (categories.length) filters.push(Prisma.sql`p."category" IN (${Prisma.join(categories)})`);

    const shopIdParam = searchParams.get("shopId");
    if (shopIdParam) {
      const shop = await findShop(shopIdParam);
      if (!shop) return NextResponse.json({ products: [], total: 0, page: 1, totalPages: 0, categories: [] });
      filters.push(Prisma.sql`p."shop_id" = ${shop.id}::uuid`);
    }

    const available = searchParams.get("available");
    if (available === "true") filters.push(Prisma.sql`p."is_available" = true`);

    const locationId = searchParams.get("locationId");
    if (locationId && !shopIdParam) {
      const location = await prisma.location.findFirst({
        where: {
          OR: [
            { slug: locationId },
            ...(UUID_PATTERN.test(locationId) ? [{ id: locationId }] : []),
          ],
        },
        select: { id: true },
      });
      if (!location) return NextResponse.json({ products: [], total: 0, page: 1, totalPages: 0, categories: [] });
      filters.push(Prisma.sql`p."shop_id" IN (SELECT s."id" FROM "shops" s WHERE s."location_id" = ${location.id}::uuid)`);
    }

    // A product is on sale only while a promotion post prices it below its
    // normal price — the product row itself never carries a discount.
    if (searchParams.get("onSale") === "true") {
      filters.push(Prisma.sql`EXISTS (
        SELECT 1 FROM "feed_posts" fp
        WHERE fp."related_product_id" = p."id"
          AND fp."is_promotion" = true
          AND (fp."product_snapshot"->>'price')::numeric > 0
          AND (fp."product_snapshot"->>'originalPrice')::numeric > (fp."product_snapshot"->>'price')::numeric
      )`);
    }
    if (searchParams.get("hasMedia") === "true") {
      filters.push(Prisma.sql`EXISTS (SELECT 1 FROM unnest(p."images_url") AS media(url) WHERE btrim(media.url) <> '')`);
    } else if (searchParams.get("hasImage") === "true") {
      filters.push(Prisma.sql`EXISTS (
        SELECT 1 FROM unnest(p."images_url") AS media(url)
        WHERE btrim(media.url) <> ''
          AND position('/video/upload/' in lower(media.url)) = 0
          AND lower(split_part(media.url, '?', 1)) NOT LIKE '%.mp4'
          AND lower(split_part(media.url, '?', 1)) NOT LIKE '%.webm'
          AND lower(split_part(media.url, '?', 1)) NOT LIKE '%.mov'
          AND lower(split_part(media.url, '?', 1)) NOT LIKE '%.avi'
          AND lower(split_part(media.url, '?', 1)) NOT LIKE '%.mkv'
      )`);
    }

    if (filters.length === 0) filters.push(Prisma.sql`true`);
    const where = Prisma.join(filters, " AND ");
    const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "50", 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 50;
    const skip = (page - 1) * limit;
    const sortColumn = SORT_COLUMNS[searchParams.get("sort") || "createdAt"] || SORT_COLUMNS.createdAt;
    const direction = searchParams.get("order") === "asc" ? "ASC" : "DESC";

    const [countRows, productIds, categoryRows] = await Promise.all([
      prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`SELECT COUNT(*) AS total FROM "products" p WHERE ${where}`),
      prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT p."id" FROM "products" p WHERE ${where} ORDER BY ${Prisma.raw(sortColumn)} ${Prisma.raw(direction)} LIMIT ${limit} OFFSET ${skip}`),
      prisma.product.findMany({ where: { isAvailable: true }, distinct: ["category"], select: { category: true } }),
    ]);
    const total = Number(countRows[0]?.total || 0);
    const ids = productIds.map((product) => product.id);
    const products = ids.length
      ? await prisma.product.findMany({ where: { id: { in: ids } }, include: PRODUCT_INCLUDE })
      : [];
    const productsById = new Map(products.map((product) => [product.id, product]));
    const availabilityMap = await getShopsAvailability([...new Set(products.map((product) => product.shop.id).filter((id): id is string => !!id))]);

    return NextResponse.json({
      products: ids.flatMap((id) => {
        const product = productsById.get(id);
        if (!product) return [];
        const availability = availabilityMap.get(product.shop.id);
        const unavailable = availability ? !availability.trading : false;
        const serialized = serializeProduct(product);
        if (unavailable) {
          // The product appears in a customer-facing listing for a
          // non-trading shop: record a product impression (fire and forget).
          void recordShopActivityEvent({ eventType: "product_impression", productId: product.id, source: "other" });
        }
        return [{ ...serialized, unavailable, ...(unavailable ? { description: redactContactInfoFromText(product.description) } : {}) }];
      }),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      categories: categoryRows.map((row) => row.category).filter(Boolean).sort((a, b) => a.localeCompare(b)),
    });
  } catch (error) {
    console.error("Products GET error:", error);
    return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (session.role !== "shop_owner" && session.role !== "admin") {
      return NextResponse.json({ error: "Only shop owners can add products" }, { status: 403 });
    }

    const body = await request.json();
    const shop = await findShop(body.shopId);
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    if (session.role !== "admin" && shop.ownerId !== session.id) {
      return NextResponse.json({ error: "You can only add products to your own shop" }, { status: 403 });
    }
    if (typeof body.name !== "string" || !body.name.trim() || typeof body.description !== "string" || !body.description.trim()) {
      return NextResponse.json({ error: "Product name and description are required" }, { status: 400 });
    }
    if (typeof body.category !== "string" || !body.category.trim() || !Number.isFinite(Number(body.price)) || Number(body.price) < 0) {
      return NextResponse.json({ error: "A valid category and price are required" }, { status: 400 });
    }
    const images = Array.isArray(body.images) ? body.images.filter((image: unknown): image is string => typeof image === "string" && image.trim().length > 0) : [];
    if (!images.length) return NextResponse.json({ error: "At least one product photo or video is required" }, { status: 400 });

    // The id is chosen here so the public address can carry it from the start.
    const id = randomUUID();
    const product = await prisma.product.create({
      data: {
        id,
        slug: productSlug(body.name.trim(), id),
        shopId: shop.id,
        name: body.name.trim(),
        description: body.description,
        price: Number(body.price),
        costPrice: body.costPrice === undefined || body.costPrice === null ? undefined : Number(body.costPrice),
        // Discounts are not part of a product: they only exist while a promotion
        // post is running, so the product form never writes them.
        imagesUrl: images,
        category: body.category.trim(),
        stock: Number.isInteger(Number(body.stock)) && Number(body.stock) >= 0 ? Number(body.stock) : 0,
        isAvailable: body.isAvailable !== false,
        tags: Array.isArray(body.tags) ? body.tags.filter((tag: unknown): tag is string => typeof tag === "string") : [],
        brand: typeof body.brand === "string" ? body.brand : undefined,
        color: typeof body.color === "string" ? body.color : undefined,
        attributes: serializeInputJson(body.attributes),
      },
      include: PRODUCT_INCLUDE,
    });
    return NextResponse.json({ product: serializeProduct(product) }, { status: 201 });
  } catch (error) {
    console.error("Products POST error:", error);
    return NextResponse.json({ error: "Failed to create product" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (session.role !== "shop_owner" && session.role !== "admin") {
      return NextResponse.json({ error: "Only shop owners can update products" }, { status: 403 });
    }

    const body = await request.json();
    if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) {
      return NextResponse.json({ error: "Product ID is required" }, { status: 400 });
    }
    const existing = await prisma.product.findUnique({ where: { id: body.id }, include: { shop: { select: { ownerId: true } } } });
    if (!existing) return NextResponse.json({ error: "Product not found" }, { status: 404 });
    if (session.role !== "admin" && existing.shop.ownerId !== session.id) {
      return NextResponse.json({ error: "You can only update your own products" }, { status: 403 });
    }

    const data: Prisma.ProductUncheckedUpdateInput = {};
    for (const field of ["name", "description", "category", "brand", "color"] as const) {
      if (typeof body[field] === "string") data[field] = body[field];
    }
    for (const field of ["price", "costPrice"] as const) {
      if (body[field] === null && field !== "price") data[field] = null;
      else if (body[field] !== undefined && Number.isFinite(Number(body[field])) && Number(body[field]) >= 0) data[field] = Number(body[field]);
    }
    // A top-up adjusts the shelf count atomically, so two restocks of the same
    // product that overlap cannot overwrite each other.
    const stockDelta = Number(body.stockDelta);
    if (body.stockDelta !== undefined && Number.isInteger(stockDelta) && stockDelta > 0 && data.stock === undefined) {
      data.stock = { increment: stockDelta };
      data.isAvailable = true;
    } else if (body.stock !== undefined && Number.isInteger(Number(body.stock)) && Number(body.stock) >= 0) {
      data.stock = Number(body.stock);
    }
    if (typeof body.isAvailable === "boolean") data.isAvailable = body.isAvailable;
    if (Array.isArray(body.images)) data.imagesUrl = body.images.filter((image: unknown): image is string => typeof image === "string");
    if (Array.isArray(body.tags)) data.tags = body.tags.filter((tag: unknown): tag is string => typeof tag === "string");
    if (body.attributes !== undefined) data.attributes = serializeInputJson(body.attributes);

    const product = await prisma.product.update({ where: { id: existing.id }, data, include: PRODUCT_INCLUDE });
    // Cheaper or back on the shelf: tell the people who saved it, after the reply.
    after(() => alertSavers(product, existing, product));
    return NextResponse.json({ product: serializeProduct(product) });
  } catch (error) {
    console.error("Products PUT error:", error);
    return NextResponse.json({ error: "Failed to update product" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (session.role !== "shop_owner" && session.role !== "admin") {
      return NextResponse.json({ error: "Only shop owners can delete products" }, { status: 403 });
    }
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !UUID_PATTERN.test(id)) return NextResponse.json({ error: "Product ID is required" }, { status: 400 });

    const product = await prisma.product.findUnique({ where: { id }, include: { shop: { select: { ownerId: true } } } });
    if (!product) return NextResponse.json({ success: true });
    if (session.role !== "admin" && product.shop.ownerId !== session.id) {
      return NextResponse.json({ error: "You can only delete your own products" }, { status: 403 });
    }
    await prisma.product.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2003") {
      return NextResponse.json({ error: "This product is part of an order and cannot be deleted" }, { status: 409 });
    }
    console.error("Products DELETE error:", error);
    return NextResponse.json({ error: "Failed to delete product" }, { status: 500 });
  }
}
