import { prisma } from "@/lib/prisma";
import { effectiveSubscriptionStatus, getShopSubscriptionState } from "@/lib/monetisation";
import { ShopStatus } from "@prisma/client";

/**
 * Central shop availability service.
 *
 * A shop has separate state dimensions:
 * - subscription state (from the subscription lifecycle: Free / NoticePeriod /
 *   Active / PaymentPending / Suspended / Expired)
 * - verification status (ShopStatus: Pending / Verified / Rejected / Suspended)
 * - administrative status (shop.suspendedAt / suspendedReason)
 *
 * The service is the authoritative source for whether a shop may trade,
 * whether its historical catalogue may be browsed, and which personal
 * contact/location data may be shown to customers. Frontend hiding alone
 * is never trusted; every customer-facing API checks this service.
 */

export type ShopAvailabilityState = "Active" | "NoticePeriod" | "Suspended" | "Rejected";

export interface ShopAvailability {
  shopId: string;
  state: ShopAvailabilityState;
  /** Whether the shop may accept new orders / display active products and promotions. */
  trading: boolean;
  /** Whether the historical product catalogue may be browsed (read-only). */
  browsable: boolean;
  /** Whether registered contact info (phone/whatsapp/email) may be shown. */
  canViewContact: boolean;
  /** Whether physical location (address/GPS) may be shown. */
  canViewLocation: boolean;
  reason?: string;
}

export interface ShopAvailabilityResult {
  availability: ShopAvailability | null;
  shop?: {
    id: true;
    name: true;
    status: true;
    description: true;
    profileImageUrl: true;
    coverImageUrl: true;
    verificationNotes: true;
  };
}

function unavailable(state: ShopAvailabilityState, reason?: string): ShopAvailability {
  return {
    shopId: "",
    state,
    trading: false,
    browsable: state === "Rejected" ? false : true,
    canViewContact: false,
    canViewLocation: false,
    reason,
  };
}

/**
 * Determine the availability of a shop from subscription, verification and
 * administrative state. Returns null when the shop does not exist.
 */
export async function getShopAvailability(shopId: string): Promise<ShopAvailability | null> {
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) return null;
  // Rejected and suspended shops are decided before the subscription is read.
  const early = availabilityBeforeSubscription(shop);
  if (early) return early;

  let subscriptionState: string;
  try {
    const state = await getShopSubscriptionState(shop.id);
    subscriptionState = state.status;
  } catch {
    subscriptionState = "Free";
  }
  return availabilityFor(shop, subscriptionState);
}

type AvailabilityShop = { id: string; status: ShopStatus; rejectedReason: string | null; suspendedAt: Date | null; suspendedReason: string | null; locationId: string | null };

function availabilityBeforeSubscription(shop: AvailabilityShop): ShopAvailability | null {
  if (shop.status === ShopStatus.Rejected) {
    return unavailable("Rejected", shop.rejectedReason || "This shop was rejected");
  }
  if (shop.suspendedAt || shop.suspendedReason) {
    return unavailable("Suspended", shop.suspendedReason || "This shop is suspended");
  }
  return null;
}

/** The one set of rules, shared by the single and the batch lookup. */
function availabilityFor(shop: AvailabilityShop, subscriptionState: string): ShopAvailability {
  const early = availabilityBeforeSubscription(shop);
  if (early) return early;
  if (subscriptionState === "Suspended") {
    return unavailable("Suspended", "This shop's subscription has expired.");
  }
  if (subscriptionState === "NoticePeriod" || subscriptionState === "PaymentPending") {
    // During the notice period the shop may be discovered and its historical
    // catalogue browsed, but it cannot trade.
    return { ...unavailable("NoticePeriod"), browsable: true, reason: "This shop's subscription is in its notice period." };
  }

  return {
    shopId: shop.id,
    state: "Active",
    trading: true,
    browsable: true,
    canViewContact: true,
    canViewLocation: !!shop.locationId,
  };
}

/**
 * Redact personal/contact data from a shop for customer-facing output when
 * the shop is not allowed to show contact info.
 */
export function redactShopContact<T extends { contactPhone: string; contactWhatsapp: string | null; physicalAddress: string | null; latitude: number | null; longitude: number | null }>(shop: T, availability: ShopAvailability): T {
  if (availability.canViewContact) return shop;
  return {
    ...shop,
    contactPhone: "",
    contactWhatsapp: null,
    physicalAddress: null,
    latitude: null,
    longitude: null,
  };
}

/**
 * Redact the physical location (address/GPS) from a shop for customer-facing
 * output when the location must not be disclosed.
 */
export function redactShopLocation<T extends { physicalAddress: string | null; latitude: number | null; longitude: number | null }>(shop: T, availability: ShopAvailability): T {
  if (availability.canViewLocation) return shop;
  return {
    ...shop,
    physicalAddress: null,
    latitude: null,
    longitude: null,
  };
}

const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const WHATSAPP_LINK_PATTERN = /(?:wa\.me\/|https?:\/\/(?:www\.)?wa\.me\/)\S+/gi;
const EXTERNAL_URL_PATTERN = /https?:\/\/\S+/gi;
const ADDRESS_LABEL_PATTERN = /^\s*(?:address|location)\s*[:\-]\s*.+$/gim;

/**
 * Redact off-platform contact details from free text (e.g. product
 * descriptions) when the product belongs to a suspended shop.
 */
export function redactContactInfoFromText(text: string): string {
  if (!text) return text;
  return text
    .replace(WHATSAPP_LINK_PATTERN, "")
    .replace(EXTERNAL_URL_PATTERN, "")
    .replace(PHONE_PATTERN, "")
    .replace(ADDRESS_LABEL_PATTERN, "");
}

/**
 * Whether a product may be traded: the owning shop must be trading and the
 * product itself must be available.
 */
export async function isProductTradeable(productId: string): Promise<boolean> {
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, isAvailable: true, shopId: true } });
  if (!product || !product.isAvailable) return false;
  const availability = await getShopAvailability(product.shopId);
  return availability !== null && availability.trading;
}

/**
 * Batch availability lookup for a list of shop ids.
 * Returns a map of shopId -> availability (shops that do not exist are absent).
 */
export async function getShopsAvailability(shopIds: string[]): Promise<Map<string, ShopAvailability>> {
  const map = new Map<string, ShopAvailability>();
  if (!shopIds.length) return map;
  const uniqueIds = [...new Set(shopIds)];
  // Two queries for the whole list rather than two or three per shop: lists
  // (search, markets) check every shop on the page.
  const [shops, subscriptions] = await Promise.all([
    prisma.shop.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, status: true, rejectedReason: true, suspendedAt: true, suspendedReason: true, locationId: true },
    }),
    prisma.shopSubscription
      .findMany({ where: { shopId: { in: uniqueIds } }, select: { shopId: true, status: true, expiresAt: true, nextPaymentAt: true } })
      // Same fallback as the single lookup: an unreadable subscription counts as Free.
      .catch(() => []),
  ]);
  const subscriptionStatus = new Map(subscriptions.map((sub) => [sub.shopId, effectiveSubscriptionStatus(sub)]));
  for (const shop of shops) {
    map.set(shop.id, availabilityFor(shop, subscriptionStatus.get(shop.id) ?? "Free"));
  }
  return map;
}
