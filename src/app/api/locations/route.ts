import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCached, setCache } from "@/lib/cache";
import { getShopsAvailability } from "@/lib/shopAvailability";

const LOCATION_INCLUDE = {
  parent: {
    select: {
      id: true,
      name: true,
      locationType: true,
      status: true,
      parent: {
        select: {
          id: true,
          name: true,
          locationType: true,
          status: true,
        },
      },
    },
  },
  shops: {
    select: {
      id: true,
      specialties: true,
      rating: true,
      totalReviews: true,
      totalViews: true,
      _count: { select: { products: true } },
      products: {
        where: { isAvailable: true },
        orderBy: { updatedAt: "desc" as const },
        take: 9,
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          originalPrice: true,
          discount: true,
          imagesUrl: true,
          category: true,
          stock: true,
          isAvailable: true,
          views: true,
          rating: true,
          reviews: true,
          tags: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  },
} as const;

type LocationWithShops = Awaited<ReturnType<typeof prisma.location.findMany<{ include: typeof LOCATION_INCLUDE }>>>[number];

function serializeProduct(product: LocationWithShops["shops"][number]["products"][number], shopId: string) {
  return {
    ...product,
    price: Number(product.price),
    originalPrice: product.originalPrice === null ? undefined : Number(product.originalPrice),
    discount: product.discount === null ? undefined : Number(product.discount),
    rating: product.rating === null ? undefined : Number(product.rating),
    images: product.imagesUrl,
    id: product.id,
    shopId,
  };
}

function serializeLocation(location: LocationWithShops) {
  const { shops, parent, rating: storedRating, ...locationData } = location;
  const specialties = new Set<string>();
  let totalRating = 0;
  let ratedShops = 0;
  let totalViews = 0;
  let totalReviews = 0;
  let productCount = 0;

  for (const shop of shops) {
    if (shop.rating !== null) {
      totalRating += Number(shop.rating);
      ratedShops += 1;
    }
    totalViews += shop.totalViews;
    totalReviews += shop.totalReviews;
    productCount += shop._count.products;
    shop.specialties.forEach((specialty) => specialties.add(specialty));
  }

  const shopProductLists = shops.map((shop) => shop.products.map((product) => serializeProduct(product, shop.id)));
  const previewProducts: ReturnType<typeof serializeProduct>[] = [];
  const seen = new Set<string>();
  for (let productIndex = 0; previewProducts.length < 9; productIndex += 1) {
    let foundAtIndex = false;
    for (const products of shopProductLists) {
      const product = products[productIndex];
      if (!product) continue;
      foundAtIndex = true;
      if (!seen.has(product.id)) {
        seen.add(product.id);
        previewProducts.push(product);
        if (previewProducts.length === 9) break;
      }
    }
    if (!foundAtIndex) break;
  }

  return {
    ...locationData,
    id: location.id,
    provinceId: parent?.parent?.locationType === "Province" ? parent.parent.id : null,
    province: parent?.parent?.locationType === "Province" ? parent.parent.name : location.province,
    clusterId: parent?.locationType === "Cluster" ? parent.id : null,
    cluster: parent?.locationType === "Cluster" ? parent.name : location.cluster,
    hierarchy: {
      country: "Zambia",
      province: parent?.parent?.locationType === "Province" ? parent.parent.name : location.province || "",
      cluster: parent?.locationType === "Cluster" ? parent.name : location.cluster || "",
      location: location.name,
    },
    rating: ratedShops > 0 ? Math.round((totalRating / ratedShops) * 10) / 10 : Number(storedRating),
    shopCount: shops.length || location.shopCount,
    specialties: specialties.size > 0 ? [...specialties] : location.specialties,
    totalViews,
    totalReviews,
    productCount,
    previewProducts,
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function filterTradingShops(location: LocationWithShops) {
  if (!location.shops || location.shops.length === 0) return location;
  const availabilityMap = await getShopsAvailability(location.shops.map((shop) => shop.id));
  const shops = location.shops.filter((shop) => {
    const availability = availabilityMap.get(shop.id);
    return !availability || availability.trading;
  });
  return { ...location, shops };
}

async function findLocation(identifier: string) {
  return prisma.location.findFirst({
    where: {
      locationType: "Area",
      OR: [
        { slug: identifier },
        ...(UUID_PATTERN.test(identifier) ? [{ id: identifier }] : []),
      ],
    },
    include: LOCATION_INCLUDE,
  });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const identifier = searchParams.get("slug") || searchParams.get("id");

    if (identifier) {
      const location = await findLocation(identifier);
      if (!location) return NextResponse.json({ error: "Location not found" }, { status: 404 });
      return NextResponse.json({ location: serializeLocation(await filterTradingShops(location)) });
    }

    const search = searchParams.get("search")?.trim();
    const specialty = searchParams.get("specialty");
    const cacheKey = `loc:${JSON.stringify({ search, specialty })}`;
    const cached = getCached(cacheKey);
    if (cached) return NextResponse.json(cached);

    const locations = await prisma.location.findMany({
      where: {
        locationType: "Area",
        status: { not: "Inactive" },
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { description: { contains: search, mode: "insensitive" } },
                { specialties: { has: search } },
              ],
            }
          : {}),
        ...(specialty && specialty !== "all" ? { specialties: { has: specialty } } : {}),
      },
      orderBy: { name: "asc" },
      include: LOCATION_INCLUDE,
    });
    const result = {
      locations: await Promise.all(
        locations
          .filter((location) =>
            location.parent?.locationType === "Cluster" &&
            location.parent.parent?.locationType === "Province" &&
            location.parent.status !== "Inactive" &&
            location.parent.parent.status !== "Inactive"
          )
          .map(async (location) => serializeLocation(await filterTradingShops(location)))
      ),
    };
    setCache(cacheKey, result, 30_000);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Locations GET error:", error);
    return NextResponse.json({ error: "Failed to fetch locations" }, { status: 500 });
  }
}