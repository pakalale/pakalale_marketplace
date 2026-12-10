import { prisma } from "@/lib/prisma";
import { ShopActivityEventType, ShopInterestStatus } from "@prisma/client";

/**
 * Missed-opportunity analytics derived from the recorded
 * shop_activity_events and shop_interests. No cached aggregates: every
 * query reads the underlying event records.
 */

export interface ProductOpportunityRow {
  productId: string;
  productName: string | null;
  historicalPrice: number | null;
  views: number;
  uniqueInterestedCustomers: number;
  favourites: number;
  addToCartAttempts: number;
  checkoutAttempts: number;
  availabilityRequests: number;
}

export interface ShopOpportunitySummary {
  shopId: string;
  totalShopImpressions: number;
  uniqueShopProfileVisitors: number;
  totalProductImpressions: number;
  uniqueProductViewers: number;
  uniqueInterestedCustomers: number;
  favourites: number;
  addToCartAttempts: number;
  checkoutAttempts: number;
  productEnquiryAttempts: number;
  availabilityRequests: number;
  bySource: Record<string, number>;
  products: ProductOpportunityRow[];
}

export interface AdminOpportunitySummary {
  totalShopImpressions: number;
  uniqueShopProfileVisitors: number;
  totalProductImpressions: number;
  uniqueProductViewers: number;
  uniqueInterestedCustomers: number;
  favourites: number;
  addToCartAttempts: number;
  checkoutAttempts: number;
  productEnquiryAttempts: number;
  availabilityRequests: number;
  bySource: Record<string, number>;
  topRequestedProducts: { productId: string; count: number }[];
}

function isDiscovery(eventType: ShopActivityEventType) {
  return eventType === ShopActivityEventType.ShopImpression || eventType === ShopActivityEventType.ProductImpression;
}

function isBrowsing(eventType: ShopActivityEventType) {
  return eventType === ShopActivityEventType.ShopProfileView || eventType === ShopActivityEventType.ProductView;
}

function isInterestEvent(eventType: ShopActivityEventType) {
  return eventType === ShopActivityEventType.Favourite || eventType === ShopActivityEventType.ProductEnquiryAttempt;
}

function isPurchaseIntentEvent(eventType: ShopActivityEventType) {
  return eventType === ShopActivityEventType.AddToCartAttempt || eventType === ShopActivityEventType.CheckoutAttempt;
}

/**
 * Summary for a single shop from its recorded events.
 */
export interface OpportunityTimeRange {
  since?: Date;
  until?: Date;
}

function eventTimeFilter(range?: OpportunityTimeRange) {
  if (!range) return undefined;
  const where: { createdAt?: { gte?: Date; lte?: Date } } = {};
  if (range.since) where.createdAt = { ...where.createdAt, gte: range.since };
  if (range.until) where.createdAt = { ...where.createdAt, lte: range.until };
  return Object.keys(where).length > 0 ? where : undefined;
}

export async function getShopOpportunitySummary(shopId: string, range?: OpportunityTimeRange): Promise<ShopOpportunitySummary> {
  const events = await prisma.shopActivityEvent.findMany({
    where: { shopId, ...eventTimeFilter(range) },
    orderBy: { createdAt: "desc" },
  });
  const interests = await prisma.shopInterest.findMany({
    where: { shopId, ...(range?.since ? { requestedAt: { gte: range.since } } : {}) },
  });

  const uniqueShopVisitors = new Set<string>();
  const uniqueProductViewers = new Set<string>();
  const interestedCustomers = new Set<string>();
  const totals = {
    shopImpressions: 0,
    productImpressions: 0,
    favourites: 0,
    addToCartAttempts: 0,
    checkoutAttempts: 0,
    productEnquiryAttempts: 0,
  };
  const bySource: Record<string, number> = {};
  const productAggregates = new Map<string, ProductOpportunityRow>();

  for (const event of events) {
    bySource[event.source] = (bySource[event.source] || 0) + 1;
    if (isDiscovery(event.eventType)) {
      if (event.eventType === ShopActivityEventType.ShopImpression) totals.shopImpressions += 1;
      else totals.productImpressions += 1;
    } else if (isBrowsing(event.eventType)) {
      if (event.customerId) {
        if (event.eventType === ShopActivityEventType.ShopProfileView) uniqueShopVisitors.add(event.customerId);
        if (event.eventType === ShopActivityEventType.ProductView) uniqueProductViewers.add(event.customerId);
      }
    } else if (isInterestEvent(event.eventType)) {
      if (event.customerId) interestedCustomers.add(event.customerId);
      if (event.eventType === ShopActivityEventType.Favourite) totals.favourites += 1;
      if (event.eventType === ShopActivityEventType.ProductEnquiryAttempt) totals.productEnquiryAttempts += 1;
    } else if (isPurchaseIntentEvent(event.eventType)) {
      if (event.eventType === ShopActivityEventType.AddToCartAttempt) totals.addToCartAttempts += 1;
      if (event.eventType === ShopActivityEventType.CheckoutAttempt) totals.checkoutAttempts += 1;
    }
    if (event.productId) {
      let row = productAggregates.get(event.productId);
      if (!row) {
        const product = await prisma.product.findUnique({ where: { id: event.productId }, select: { name: true, price: true } });
        row = {
          productId: event.productId,
          productName: product?.name ?? null,
          historicalPrice: product ? Number(product.price) : null,
          views: 0,
          uniqueInterestedCustomers: 0,
          favourites: 0,
          addToCartAttempts: 0,
          checkoutAttempts: 0,
          availabilityRequests: 0,
        };
        productAggregates.set(event.productId, row);
      }
      if (event.eventType === ShopActivityEventType.ProductImpression || event.eventType === ShopActivityEventType.ProductView) row.views += 1;
      if (event.eventType === ShopActivityEventType.Favourite) row.favourites += 1;
      if (event.eventType === ShopActivityEventType.AddToCartAttempt) row.addToCartAttempts += 1;
      if (event.eventType === ShopActivityEventType.CheckoutAttempt) row.checkoutAttempts += 1;
    }
  }

  // Unique interested customers per product (favourites + enquiries).
  const productInterested = new Map<string, Set<string>>();
  for (const event of events) {
    if ((event.eventType === ShopActivityEventType.Favourite || event.eventType === ShopActivityEventType.ProductEnquiryAttempt) && event.productId && event.customerId) {
      let set = productInterested.get(event.productId);
      if (!set) {
        set = new Set();
        productInterested.set(event.productId, set);
      }
      set.add(event.customerId);
    }
  }
  for (const [productId, set] of productInterested) {
    const row = productAggregates.get(productId);
    if (row) row.uniqueInterestedCustomers = set.size;
  }

  // Availability requests: active opt-ins, counted per product when the
  // request targets a product.
  for (const interest of interests) {
    if (interest.status !== ShopInterestStatus.Active) continue;
    if (interest.productId) {
      const row = productAggregates.get(interest.productId);
      if (row) row.availabilityRequests += 1;
    }
  }

  return {
    shopId,
    totalShopImpressions: totals.shopImpressions,
    uniqueShopProfileVisitors: uniqueShopVisitors.size,
    totalProductImpressions: totals.productImpressions,
    uniqueProductViewers: uniqueProductViewers.size,
    uniqueInterestedCustomers: interestedCustomers.size,
    favourites: totals.favourites,
    addToCartAttempts: totals.addToCartAttempts,
    checkoutAttempts: totals.checkoutAttempts,
    productEnquiryAttempts: totals.productEnquiryAttempts,
    availabilityRequests: interests.filter((i) => i.status === ShopInterestStatus.Active).length,
    bySource,
    products: [...productAggregates.values()],
  };
}

/**
 * Platform-wide missed-opportunity summary.
 */
export async function getAdminOpportunitySummary(range?: OpportunityTimeRange): Promise<AdminOpportunitySummary> {
  const events = await prisma.shopActivityEvent.findMany({
    select: { eventType: true, source: true, customerId: true, productId: true },
    where: eventTimeFilter(range),
  });
  const activeInterests = await prisma.shopInterest.findMany({
    where: { status: ShopInterestStatus.Active, ...(range?.since ? { requestedAt: { gte: range.since } } : {}) },
  });

  const uniqueShopVisitors = new Set<string>();
  const uniqueProductViewers = new Set<string>();
  const interestedCustomers = new Set<string>();
  const bySource: Record<string, number> = {};
  let totalShopImpressions = 0;
  let totalProductImpressions = 0;
  let favourites = 0;
  let addToCartAttempts = 0;
  let checkoutAttempts = 0;
  let productEnquiryAttempts = 0;

  for (const event of events) {
    bySource[event.source] = (bySource[event.source] || 0) + 1;
    if (isDiscovery(event.eventType)) {
      if (event.eventType === ShopActivityEventType.ShopImpression) totalShopImpressions += 1;
      else totalProductImpressions += 1;
    } else if (isBrowsing(event.eventType)) {
      if (event.customerId) {
        if (event.eventType === ShopActivityEventType.ShopProfileView) uniqueShopVisitors.add(event.customerId);
        if (event.eventType === ShopActivityEventType.ProductView) uniqueProductViewers.add(event.customerId);
      }
    } else if (isInterestEvent(event.eventType)) {
      if (event.customerId) interestedCustomers.add(event.customerId);
      if (event.eventType === ShopActivityEventType.Favourite) favourites += 1;
      if (event.eventType === ShopActivityEventType.ProductEnquiryAttempt) productEnquiryAttempts += 1;
    } else if (isPurchaseIntentEvent(event.eventType)) {
      if (event.eventType === ShopActivityEventType.AddToCartAttempt) addToCartAttempts += 1;
      if (event.eventType === ShopActivityEventType.CheckoutAttempt) checkoutAttempts += 1;
    }
  }

  const requestedCounts = new Map<string, number>();
  for (const interest of activeInterests) {
    if (!interest.productId) continue;
    requestedCounts.set(interest.productId, (requestedCounts.get(interest.productId) || 0) + 1);
  }

  return {
    totalShopImpressions,
    uniqueShopProfileVisitors: uniqueShopVisitors.size,
    totalProductImpressions,
    uniqueProductViewers: uniqueProductViewers.size,
    uniqueInterestedCustomers: interestedCustomers.size,
    favourites,
    addToCartAttempts,
    checkoutAttempts,
    productEnquiryAttempts,
    availabilityRequests: activeInterests.length,
    bySource,
    topRequestedProducts: [...requestedCounts.entries()].map(([productId, count]) => ({ productId, count })),
  };
}
