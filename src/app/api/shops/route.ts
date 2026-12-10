import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCached, setCache, invalidateCache } from "@/lib/cache";
import { getSessionUser } from "@/lib/session";
import { getShopAvailability, getShopsAvailability, redactContactInfoFromText } from "@/lib/shopAvailability";
import { recordShopActivityEvent } from "@/lib/shopActivity";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUS_TO_API = { Pending: "pending", Verified: "verified", Rejected: "rejected", Suspended: "suspended" } as const;
const STATUS_FROM_API = { pending: "Pending", verified: "Verified", rejected: "Rejected", suspended: "Suspended" } as const;
const PRODUCT_PREVIEW_SELECT = {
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
} satisfies Prisma.ProductSelect;

function isVideo(url: string) {
  return /\/video\/upload\/|\.(mp4|webm|mov|avi|mkv)(\?|$)/i.test(url);
}

function hasVerificationDocuments(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const docs = value as Record<string, unknown>;
  return ["businessLicense", "taxCertificate", "nationalId"].some(
    (key) => typeof docs[key] === "string" && docs[key].trim().length > 0
  ) || (Array.isArray(docs.other) && docs.other.some((doc) => typeof doc === "string" && doc.trim().length > 0));
}

function jsonInput(value: unknown) {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function ownerDto(
  owner: { id: string; firstName: string; lastName: string; email: string; avatarUrl: string | null },
  canSeeAccountEmail: boolean
) {
  return {
    id: owner.id,
    firstName: owner.firstName,
    lastName: owner.lastName,
    ...(canSeeAccountEmail ? { email: owner.email } : {}),
    avatar: owner.avatarUrl,
  };
}

function productDto(product: {
  id: string;
  name: string;
  description: string;
  price: Prisma.Decimal;
  originalPrice: Prisma.Decimal | null;
  discount: Prisma.Decimal | null;
  imagesUrl: string[];
  category: string;
  stock: number;
  isAvailable: boolean;
  views: number;
  rating: Prisma.Decimal | null;
  reviews: number;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}, shopId: string) {
  return {
    ...product,
    shopId,
    price: Number(product.price),
    originalPrice: product.originalPrice === null ? undefined : Number(product.originalPrice),
    discount: product.discount === null ? undefined : Number(product.discount),
    rating: product.rating === null ? 0 : Number(product.rating),
    images: product.imagesUrl,
  };
}

async function resolveLocation(identifier: unknown) {
  if (typeof identifier !== "string" || !identifier.trim()) return null;
  const value = identifier.trim();
  return prisma.location.findFirst({
    where: { OR: [{ slug: value }, ...(UUID_PATTERN.test(value) ? [{ id: value }] : [])] },
    select: { id: true, slug: true },
  });
}

async function findShop(identifier: string) {
  if (UUID_PATTERN.test(identifier)) {
    const byId = await prisma.shop.findUnique({ where: { id: identifier } });
    if (byId) return byId;
    return prisma.shop.findFirst({ where: { ownerId: identifier } });
  }
  return null;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const session = await getSessionUser(request);
    const id = searchParams.get("id");

    if (id) {
      if (!UUID_PATTERN.test(id)) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
      const cacheKey = `shop:${id}`;
      if (!session) {
        const cached = getCached(cacheKey);
        if (cached) return NextResponse.json(cached);
      }
      const shopRecord = await findShop(id);
      if (!shopRecord) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
      const shop = await prisma.shop.findUnique({
        where: { id: shopRecord.id },
        include: {
          owner: { select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true } },
          location: { select: { slug: true } },
          verificationHistory: { orderBy: { createdAt: "desc" } },
          _count: { select: { products: true } },
        },
      });
      if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
      const canSeeVerification = Boolean(session && (session.role === "admin" || session.id === shop.ownerId));
      const canSeeOwnerAccountEmail = Boolean(session && (session.role === "admin" || session.id === shop.ownerId));
      // Privacy: for shops that are not trading (suspended/notice/rejected),
      // contact info and physical location must not be disclosed to
      // customers. The owner and admins still see everything.
      const availability = await getShopAvailability(shop.id);
      // A signed-in customer opening the profile of a non-trading shop
      // records a shop profile view (fire and forget).
      if (session && availability && !availability.trading) {
        void recordShopActivityEvent({ eventType: "shop_profile_view", shopId: shop.id, customerId: session.id, source: "other" });
      }
      const canSeeSensitive = Boolean(session && (session.role === "admin" || session.id === shop.ownerId));
      const showContact = canSeeSensitive || Boolean(availability?.canViewContact);
      const showLocation = canSeeSensitive || Boolean(availability?.canViewLocation);
      const result = {
        shop: {
          id: shop.id,
          name: shop.name,
          description: availability && !availability.trading ? redactContactInfoFromText(shop.description) : shop.description,
          ownerId: ownerDto(shop.owner, canSeeOwnerAccountEmail),
          locationId: shop.location?.slug || shop.locationId,
          physicalAddress: showLocation ? shop.physicalAddress : null,
          businessRegistrationNumber: canSeeVerification ? shop.businessRegistrationNumber : undefined,
          coordinates: showLocation && shop.latitude !== null && shop.longitude !== null ? { lat: shop.latitude, lng: shop.longitude } : undefined,
          status: STATUS_TO_API[shop.status],
          contact: showContact ? { phone: shop.contactPhone, email: shop.contactEmail, whatsapp: shop.contactWhatsapp || undefined } : { phone: "", email: "", whatsapp: undefined },
          hours: shop.hours,
          coverImage: shop.coverImageUrl,
          profileImage: shop.profileImageUrl,
          images: shop.imagesUrl,
          specialties: shop.specialties,
          rating: shop.rating === null ? undefined : Number(shop.rating),
          totalReviews: shop.totalReviews,
          totalViews: shop.totalViews,
          verificationDocuments: canSeeVerification ? shop.verificationDocuments : undefined,
          verificationNotes: canSeeVerification ? shop.verificationNotes : undefined,
          infoRequestMessage: canSeeVerification ? shop.infoRequestMessage : undefined,
          infoRequestedAt: canSeeVerification ? shop.infoRequestedAt : undefined,
          rejectedReason: canSeeVerification ? shop.rejectedReason : undefined,
          verificationHistory: canSeeVerification ? shop.verificationHistory.map((entry) => ({
            action: entry.action.toLowerCase(), note: entry.note, adminId: entry.adminId, adminName: entry.adminName, timestamp: entry.createdAt,
          })) : undefined,
          verifiedAt: shop.verifiedAt,
          productCount: shop._count.products,
          createdAt: shop.createdAt,
          updatedAt: shop.updatedAt,
        },
      };
      if (!canSeeVerification) setCache(cacheKey, result, 60_000);
      return NextResponse.json(result);
    }

    const search = searchParams.get("search")?.trim();
    const locationParam = searchParams.get("locationId");
    const ownerId = searchParams.get("ownerId");
    const statusParam = searchParams.get("status");
    const status = statusParam && statusParam in STATUS_FROM_API
      ? STATUS_FROM_API[statusParam as keyof typeof STATUS_FROM_API]
      : undefined;
    const trending = searchParams.get("trending") === "true";
    const sort = searchParams.get("sort") || "rating";
    const direction = searchParams.get("order") === "asc" ? "asc" : "desc";
    const cacheKey = `shops:${JSON.stringify({ locationParam, ownerId, search, status, sort, direction })}`;
    if (!session) {
      const cached = getCached(cacheKey);
      if (cached) return NextResponse.json(cached);
    }

    const location = locationParam ? await resolveLocation(locationParam) : null;
    const shops = locationParam && !location
      ? []
      : await prisma.shop.findMany({
          where: {
            ...(search ? { OR: [
              { name: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
              { specialties: { has: search } },
            ] } : {}),
            ...(location ? { locationId: location.id } : {}),
            ...(ownerId && UUID_PATTERN.test(ownerId) ? { ownerId } : {}),
            ...(status ? { status } : {}),
          },
          orderBy: trending ? { updatedAt: "desc" } : ({ [sort === "name" || sort === "createdAt" || sort === "totalViews" ? sort : "rating"]: direction } as Prisma.ShopOrderByWithRelationInput),
          take: 100,
          include: {
            owner: { select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true } },
            location: { select: { slug: true } },
            _count: { select: { products: true } },
            products: {
              where: { isAvailable: true, stock: { gt: 0 } },
              orderBy: { updatedAt: "desc" },
              take: 20,
              select: PRODUCT_PREVIEW_SELECT,
            },
          },
        });

    const usedMedia = new Set<string>();
    // Availability-aware redaction: a suspended shop's contact details
    // must not be exposed to customers in list results.
    const availabilityMap = await getShopsAvailability(shops.map((shop) => shop.id));
    const shopsWithScore = shops.map((shop) => {
      const availability = availabilityMap.get(shop.id);
      const previewProducts = [];
      for (const product of shop.products) {
        if (previewProducts.length >= 4) break;
        const media = product.imagesUrl.find((url) => url.trim() && !isVideo(url))?.trim()
          || product.imagesUrl.find((url) => url.trim())?.trim();
        if (!media || usedMedia.has(media)) continue;
        usedMedia.add(media);
        previewProducts.push(productDto(product, shop.id));
      }
      const daysSinceUpdate = (Date.now() - shop.updatedAt.getTime()) / 86_400_000;
      const trendingScore = shop.totalViews * 0.3 + shop._count.products * 10 + Number(shop.rating || 0) * 20 + shop.totalReviews * 5
        + (daysSinceUpdate < 1 ? 50 : daysSinceUpdate < 7 ? 30 : daysSinceUpdate < 30 ? 10 : 0);
      return {
        id: shop.id,
        name: shop.name,
        ownerId: ownerDto(shop.owner, Boolean(session && (session.role === "admin" || session.id === shop.ownerId))),
        locationId: shop.location?.slug || shop.locationId,
        status: STATUS_TO_API[shop.status],
        contact: (Boolean(session && (session.role === "admin" || session.id === shop.ownerId)) || Boolean(availability?.canViewContact))
          ? { phone: shop.contactPhone, email: shop.contactEmail, whatsapp: shop.contactWhatsapp || undefined }
          : { phone: "", email: undefined, whatsapp: undefined },
        coverImage: shop.coverImageUrl,
        profileImage: shop.profileImageUrl,
        images: shop.imagesUrl,
        specialties: shop.specialties,
        rating: shop.rating === null ? undefined : Number(shop.rating),
        totalReviews: shop.totalReviews,
        productCount: shop._count.products,
        totalViews: shop.totalViews,
        trendingScore,
        previewProducts,
        createdAt: shop.createdAt,
        updatedAt: shop.updatedAt,
      };
    });
    if (trending) shopsWithScore.sort((a, b) => b.trendingScore - a.trendingScore);
    const result = { shops: shopsWithScore };
    if (!session) setCache(cacheKey, result, 60_000);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Shops GET error:", error);
    return NextResponse.json({ error: "Failed to fetch shops" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    if (session.role !== "shop_owner" && session.role !== "admin") {
      return NextResponse.json({ error: "Only shop owners can update their shop" }, { status: 403 });
    }
    const body = await request.json();
    if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) {
      return NextResponse.json({ error: "Shop ID is required" }, { status: 400 });
    }
    const shopRecord = await findShop(body.id);
    if (!shopRecord) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    if (session.role !== "admin" && shopRecord.ownerId !== session.id) {
      return NextResponse.json({ error: "You can only update your own shop" }, { status: 403 });
    }
    const isAdmin = session.role === "admin";
    const protectedFields = ["status", "verifiedAt", "verificationNotes", "rejectedReason", "infoRequestMessage", "suspendedAt", "suspendedReason"];
    if (!isAdmin && protectedFields.some((field) => Object.prototype.hasOwnProperty.call(body, field))) {
      return NextResponse.json({ error: "Only an administrator can change verification status or notes" }, { status: 403 });
    }

    const current = await prisma.shop.findUnique({ where: { id: shopRecord.id } });
    if (!current) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    const documents = body.verificationDocuments;
    const submittingDocuments = !isAdmin && documents !== undefined;
    if (submittingDocuments) {
      if (current.status === "Verified") return NextResponse.json({ error: "A verified shop cannot change its documents" }, { status: 409 });
      if (!hasVerificationDocuments(documents)) return NextResponse.json({ error: "Upload at least one verification document" }, { status: 400 });
      if (current.status === "Pending" && !current.infoRequestedAt && hasVerificationDocuments(current.verificationDocuments)) {
        return NextResponse.json({ error: "Your documents are already under review" }, { status: 409 });
      }
    }

    const requestedLocation = body.locationId === undefined ? undefined : await resolveLocation(body.locationId);
    if (body.locationId && !requestedLocation) return NextResponse.json({ error: "Select a valid shop location" }, { status: 400 });
    const updateData: Prisma.ShopUncheckedUpdateInput = {};
    if (body.coordinates !== undefined) {
      const coordinates = body.coordinates;
      if (
        !coordinates ||
        typeof coordinates !== "object" ||
        typeof coordinates.lat !== "number" ||
        !Number.isFinite(coordinates.lat) ||
        Math.abs(coordinates.lat) > 90 ||
        typeof coordinates.lng !== "number" ||
        !Number.isFinite(coordinates.lng) ||
        Math.abs(coordinates.lng) > 180
      ) {
        return NextResponse.json({ error: "Capture a valid shop location using GPS" }, { status: 400 });
      }
      updateData.latitude = coordinates.lat;
      updateData.longitude = coordinates.lng;
    }
    const stringFields = ["name", "description", "physicalAddress", "businessRegistrationNumber", "contactPhone", "contactEmail", "contactWhatsapp", "coverImageUrl", "profileImageUrl", "verificationNotes", "infoRequestMessage", "rejectedReason", "suspendedReason"] as const;
    for (const field of stringFields) {
      const alias = field === "coverImageUrl" ? "coverImage" : field === "profileImageUrl" ? "profileImage" : field;
      const value = body[alias] ?? body[field];
      if (typeof value === "string") updateData[field] = value;
    }
    if (body.locationId !== undefined) updateData.locationId = requestedLocation?.id ?? null;
    if (body.contact && typeof body.contact === "object") {
      if (typeof body.contact.phone === "string") updateData.contactPhone = body.contact.phone;
      if (typeof body.contact.email === "string") updateData.contactEmail = body.contact.email;
      if (typeof body.contact.whatsapp === "string") updateData.contactWhatsapp = body.contact.whatsapp;
    }
    if (body.coordinates !== undefined) {
      if (body.coordinates === null) {
        updateData.latitude = null;
        updateData.longitude = null;
      } else {
        const point = body.coordinates as { lat?: unknown; lng?: unknown };
        if (
          typeof point?.lat !== "number" ||
          typeof point?.lng !== "number" ||
          !Number.isFinite(point.lat) ||
          !Number.isFinite(point.lng) ||
          Math.abs(point.lat) > 90 ||
          Math.abs(point.lng) > 180
        ) {
          return NextResponse.json({ error: "A valid map pin is required" }, { status: 400 });
        }
        updateData.latitude = point.lat;
        updateData.longitude = point.lng;
      }
    }
    if (body.profileImage !== undefined) updateData.profileImageUrl = body.profileImage;
    if (Array.isArray(body.images)) updateData.imagesUrl = body.images.filter((image: unknown): image is string => typeof image === "string");
    if (Array.isArray(body.specialties)) updateData.specialties = body.specialties.filter((value: unknown): value is string => typeof value === "string");
    if (body.hours !== undefined) updateData.hours = jsonInput(body.hours);
    if (body.verificationDocuments !== undefined && (isAdmin || submittingDocuments)) updateData.verificationDocuments = jsonInput(body.verificationDocuments);
    if (body.status && isAdmin && body.status in STATUS_FROM_API) updateData.status = STATUS_FROM_API[body.status as keyof typeof STATUS_FROM_API];
    if (body.verifiedAt !== undefined && isAdmin) updateData.verifiedAt = body.verifiedAt ? new Date(body.verifiedAt) : null;
    if (body.infoRequestedAt !== undefined && isAdmin) updateData.infoRequestedAt = body.infoRequestedAt ? new Date(body.infoRequestedAt) : null;
    if (body.suspendedAt !== undefined && isAdmin) updateData.suspendedAt = body.suspendedAt ? new Date(body.suspendedAt) : null;

    const respondingToRequest = Boolean(current.infoRequestedAt);
    const resubmitting = current.status === "Rejected";
    if (submittingDocuments && (respondingToRequest || resubmitting)) {
      updateData.status = "Pending";
      updateData.rejectedReason = null;
      updateData.verifiedAt = null;
      updateData.infoRequestedAt = null;
      updateData.infoRequestMessage = null;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.shop.update({ where: { id: current.id }, data: updateData });
      if (submittingDocuments) {
        await tx.shopVerificationHistory.create({
          data: {
            shopId: current.id,
            action: "Submitted",
            note: respondingToRequest ? "Submitted updated documents after information request" : resubmitting ? "Resubmitted verification documents" : "Submitted verification documents",
          },
        });
      }
      if (body.profileImage !== undefined) {
        await tx.user.update({ where: { id: current.ownerId }, data: { avatarUrl: body.profileImage } });
      }
      return result;
    });
    invalidateCache("shops:");
    invalidateCache("shop:");
    invalidateCache(`profile:${current.ownerId}`);
    const responseShop = await prisma.shop.findUnique({
      where: { id: updated.id },
      include: {
        owner: { select: { id: true, firstName: true, lastName: true, email: true, avatarUrl: true } },
        location: { select: { slug: true } },
        verificationHistory: { orderBy: { createdAt: "desc" } },
        _count: { select: { products: true } },
      },
    });
    if (!responseShop) return NextResponse.json({ error: "Failed to update shop" }, { status: 500 });
    return NextResponse.json({
      shop: {
        id: responseShop.id,
        name: responseShop.name,
        description: responseShop.description,
        ownerId: ownerDto(responseShop.owner, true),
        locationId: responseShop.location?.slug || responseShop.locationId,
        physicalAddress: responseShop.physicalAddress,
        businessRegistrationNumber: responseShop.businessRegistrationNumber,
        coordinates: responseShop.latitude === null || responseShop.longitude === null ? undefined : { lat: responseShop.latitude, lng: responseShop.longitude },
        status: STATUS_TO_API[responseShop.status],
        contact: { phone: responseShop.contactPhone, email: responseShop.contactEmail, whatsapp: responseShop.contactWhatsapp || undefined },
        hours: responseShop.hours,
        coverImage: responseShop.coverImageUrl,
        profileImage: responseShop.profileImageUrl,
        images: responseShop.imagesUrl,
        specialties: responseShop.specialties,
        rating: responseShop.rating === null ? undefined : Number(responseShop.rating),
        totalReviews: responseShop.totalReviews,
        totalViews: responseShop.totalViews,
        verificationDocuments: responseShop.verificationDocuments,
        verificationNotes: responseShop.verificationNotes,
        infoRequestMessage: responseShop.infoRequestMessage,
        infoRequestedAt: responseShop.infoRequestedAt,
        rejectedReason: responseShop.rejectedReason,
        verificationHistory: responseShop.verificationHistory.map((entry) => ({ action: entry.action.toLowerCase(), note: entry.note, adminId: entry.adminId, adminName: entry.adminName, timestamp: entry.createdAt })),
        verifiedAt: responseShop.verifiedAt,
        productCount: responseShop._count.products,
        createdAt: responseShop.createdAt,
        updatedAt: responseShop.updatedAt,
      },
    });
  } catch (error) {
    console.error("Shops PUT error:", error);
    return NextResponse.json({ error: "Failed to update shop" }, { status: 500 });
  }
}
