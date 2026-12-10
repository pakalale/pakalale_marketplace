import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ShopActivityEventType, ShopActivitySource } from "@prisma/client";

export const ACTIVITY_EVENT_TYPES: Record<string, ShopActivityEventType> = {
  shop_impression: ShopActivityEventType.ShopImpression,
  shop_profile_view: ShopActivityEventType.ShopProfileView,
  product_impression: ShopActivityEventType.ProductImpression,
  product_view: ShopActivityEventType.ProductView,
  favourite: ShopActivityEventType.Favourite,
  add_to_cart_attempt: ShopActivityEventType.AddToCartAttempt,
  checkout_attempt: ShopActivityEventType.CheckoutAttempt,
  availability_request: ShopActivityEventType.AvailabilityRequest,
  product_enquiry_attempt: ShopActivityEventType.ProductEnquiryAttempt,
};

export const ACTIVITY_SOURCES: Record<string, ShopActivitySource> = {
  feed: ShopActivitySource.Feed,
  search: ShopActivitySource.Search,
  locations: ShopActivitySource.Locations,
  direct_link: ShopActivitySource.DirectLink,
  other: ShopActivitySource.Other,
};

export interface ShopActivityInput {
  eventType: string;
  shopId?: string;
  productId?: string;
  customerId?: string;
  anonymousSessionId?: string;
  source: string;
  metadata?: Record<string, unknown>;
  /** Optional idempotency key from the caller; otherwise a natural key is derived. */
  idempotencyKey?: string;
}

function isUuid(value: string | undefined | null): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function targetId(input: ShopActivityInput): string | null {
  return input.productId || input.shopId || null;
}

/**
 * Natural deduplication key: the same actor viewing the same target via the
 * same source is recorded once. This prevents repeated refreshes/impressions
 * from inflating event counts.
 */
export function buildDeduplicationKey(input: ShopActivityInput): string {
  const target = targetId(input);
  if (!target) return "";
  const actor = input.customerId || input.anonymousSessionId || "anonymous";
  return `${input.eventType}:${target}:${actor}:${input.source}`;
}

/**
 * Record a shop activity event. Deduplication is enforced by the unique
 * constraint on deduplication_key: repeated submissions of the same
 * natural key (or the same explicit idempotency key) are no-ops.
 */
export async function recordShopActivityEvent(input: ShopActivityInput) {
  const eventType = ACTIVITY_EVENT_TYPES[input.eventType];
  if (!eventType) return { ok: false as const, error: "Unknown event type" };
  const source = ACTIVITY_SOURCES[input.source];
  if (!source) return { ok: false as const, error: "Unknown source" };
  if (!isUuid(input.shopId) && !isUuid(input.productId)) {
    return { ok: false as const, error: "shopId or productId is required" };
  }

  let shopId = isUuid(input.shopId) ? input.shopId : null;
  const productId = isUuid(input.productId) ? input.productId : null;

  if (productId) {
    const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, shopId: true } });
    if (!product) return { ok: false as const, error: "Product not found" };
    if (shopId && product.shopId !== shopId) {
      return { ok: false as const, error: "Product does not belong to shop" };
    }
    shopId = shopId || product.shopId;
  }
  if (!shopId) return { ok: false as const, error: "shopId is required" };
  const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { id: true } });
  if (!shop) return { ok: false as const, error: "Shop not found" };

  const deduplicationKey = input.idempotencyKey || buildDeduplicationKey(input);
  if (!deduplicationKey) return { ok: false as const, error: "deduplicationKey could not be derived" };

  try {
    const created = await prisma.shopActivityEvent.create({
      data: {
        shopId,
        productId: productId ?? null,
        customerId: input.customerId ?? null,
        anonymousSessionId: input.anonymousSessionId ?? null,
        eventType,
        source,
        deduplicationKey,
        metadata: input.metadata ? (input.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    });
    return { ok: true as const, event: created };
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return { ok: false as const, duplicate: true, deduplicationKey };
    }
    throw error;
  }
}
