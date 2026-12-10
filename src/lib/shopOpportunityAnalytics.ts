import { prisma } from "@/lib/prisma";
import {
  ShopActivityEventType,
  ShopInterestStatus,
  ShopStatus,
  SubscriptionPaymentStatus,
  SubscriptionStatus,
} from "@prisma/client";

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
  activeShops: number;
  noticePeriodShops: number;
  subscriptionSuspendedShops: number;
  renewedShops: number;
  totalShopImpressions: number;
  uniqueShopProfileVisitors: number;
  missedProfileVisits: number;
  totalProductImpressions: number;
  uniqueProductViewers: number;
  productViewsFromSuspendedShops: number;
  uniqueInterestedCustomers: number;
  favourites: number;
  addToCartAttempts: number;
  checkoutAttempts: number;
  productEnquiryAttempts: number;
  availabilityRequests: number;
  bySource: Record<string, number>;
  topRequestedProducts: {
    productId: string;
    productName: string;
    shopName: string;
    image: string;
    count: number;
  }[];
  highestInterestSuspendedShops: {
    shopId: string;
    shopName: string;
    profileImage: string;
    missedProfileVisits: number;
    productViews: number;
    uniqueInterestedCustomers: number;
    availabilityRequests: number;
    favourites: number;
    addToCartAttempts: number;
    checkoutAttempts: number;
    productEnquiryAttempts: number;
  }[];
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
  const now = new Date();
  const [events, shops, paidPayments] = await Promise.all([
    prisma.shopActivityEvent.findMany({
      select: { shopId: true, eventType: true, source: true, customerId: true, productId: true, createdAt: true },
      where: eventTimeFilter(range),
    }),
    prisma.shop.findMany({
      select: {
        id: true,
        name: true,
        profileImageUrl: true,
        status: true,
        suspendedAt: true,
        suspendedReason: true,
        subscriptions: {
          select: {
            status: true,
            suspendedAt: true,
            expiresAt: true,
            nextPaymentAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    }),
    prisma.subscriptionPayment.findMany({
      where: {
        status: SubscriptionPaymentStatus.Paid,
        paidAt: {
          not: null,
          ...(range?.since ? { gte: range.since } : {}),
          ...(range?.until ? { lte: range.until } : {}),
        },
      },
      select: { subscription: { select: { shopId: true } } },
    }),
  ]);

  let activeShops = 0;
  let noticePeriodShops = 0;
  let subscriptionSuspendedShops = 0;
  const suspendedSinceByShop = new Map<string, Date>();
  for (const shop of shops) {
    const subscription = shop.subscriptions[0];
    const independentlySuspended =
      shop.status === ShopStatus.Suspended || shop.status === ShopStatus.Rejected ||
      Boolean(shop.suspendedAt || shop.suspendedReason);

    if (!subscription) {
      if (!independentlySuspended && shop.status === ShopStatus.Verified) activeShops += 1;
      continue;
    }

    if (subscription.status === SubscriptionStatus.NoticePeriod) {
      const noticeEndsAt = subscription.expiresAt ?? subscription.nextPaymentAt;
      if (noticeEndsAt && noticeEndsAt > now) {
        noticePeriodShops += 1;
      } else {
        subscriptionSuspendedShops += 1;
        suspendedSinceByShop.set(shop.id, noticeEndsAt ?? subscription.createdAt);
      }
    } else if (subscription.status === SubscriptionStatus.Suspended) {
      subscriptionSuspendedShops += 1;
      suspendedSinceByShop.set(
        shop.id,
        subscription.suspendedAt ?? subscription.updatedAt ?? subscription.createdAt
      );
    } else if (subscription.status === SubscriptionStatus.PaymentPending) {
      noticePeriodShops += 1;
    } else if (
      !independentlySuspended &&
      shop.status === ShopStatus.Verified &&
      (subscription.status === SubscriptionStatus.Free || subscription.status === SubscriptionStatus.Active)
    ) {
      activeShops += 1;
    }
  }
  const renewedShops = new Set(paidPayments.map((payment) => payment.subscription.shopId)).size;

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
  let availabilityRequests = 0;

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
      if (event.customerId) interestedCustomers.add(event.customerId);
      if (event.eventType === ShopActivityEventType.AddToCartAttempt) addToCartAttempts += 1;
      if (event.eventType === ShopActivityEventType.CheckoutAttempt) checkoutAttempts += 1;
    } else if (event.eventType === ShopActivityEventType.AvailabilityRequest) {
      availabilityRequests += 1;
      if (event.customerId) interestedCustomers.add(event.customerId);
    }
  }

  const requestedCounts = new Map<string, number>();
  for (const event of events) {
    if (event.eventType !== ShopActivityEventType.AvailabilityRequest || !event.productId) continue;
    requestedCounts.set(event.productId, (requestedCounts.get(event.productId) || 0) + 1);
  }
  const requestedProductIds = [...requestedCounts.entries()]
    .sort(([productA, countA], [productB, countB]) => countB - countA || productA.localeCompare(productB))
    .slice(0, 10)
    .map(([productId]) => productId);
  const requestedProducts = requestedProductIds.length
    ? await prisma.product.findMany({
        where: { id: { in: requestedProductIds } },
        select: {
          id: true,
          name: true,
          imagesUrl: true,
          shop: { select: { name: true } },
        },
      })
    : [];
  const productsById = new Map(requestedProducts.map((product) => [product.id, product]));
  const topRequestedProducts = requestedProductIds.flatMap((productId) => {
    const product = productsById.get(productId);
    if (!product) return [];
    return [{
      productId,
      productName: product.name,
      shopName: product.shop.name,
      image: product.imagesUrl[0] || "",
      count: requestedCounts.get(productId) || 0,
    }];
  });

  const suspendedShopStats = new Map<string, {
    customers: Set<string>;
    missedProfileVisits: number;
    productViews: number;
    availabilityRequests: number;
    favourites: number;
    addToCartAttempts: number;
    checkoutAttempts: number;
    productEnquiryAttempts: number;
  }>();
  const getSuspendedShopStats = (shopId: string) => {
    let stats = suspendedShopStats.get(shopId);
    if (!stats) {
      stats = {
        customers: new Set<string>(),
        missedProfileVisits: 0,
        productViews: 0,
        availabilityRequests: 0,
        favourites: 0,
        addToCartAttempts: 0,
        checkoutAttempts: 0,
        productEnquiryAttempts: 0,
      };
      suspendedShopStats.set(shopId, stats);
    }
    return stats;
  };
  let missedProfileVisits = 0;
  let productViewsFromSuspendedShops = 0;
  for (const event of events) {
    const suspendedSince = suspendedSinceByShop.get(event.shopId);
    if (!suspendedSince || event.createdAt < suspendedSince) continue;
    const stats = getSuspendedShopStats(event.shopId);
    if (event.eventType === ShopActivityEventType.ShopProfileView) {
      stats.missedProfileVisits += 1;
      missedProfileVisits += 1;
    } else if (event.eventType === ShopActivityEventType.ProductView) {
      stats.productViews += 1;
      productViewsFromSuspendedShops += 1;
    } else if (event.eventType === ShopActivityEventType.AvailabilityRequest) {
      stats.availabilityRequests += 1;
      if (event.customerId) stats.customers.add(event.customerId);
    } else if (event.eventType === ShopActivityEventType.Favourite && event.customerId) {
      stats.customers.add(event.customerId);
      stats.favourites += 1;
    } else if (event.eventType === ShopActivityEventType.AddToCartAttempt && event.customerId) {
      stats.customers.add(event.customerId);
      stats.addToCartAttempts += 1;
    } else if (event.eventType === ShopActivityEventType.CheckoutAttempt && event.customerId) {
      stats.customers.add(event.customerId);
      stats.checkoutAttempts += 1;
    } else if (event.eventType === ShopActivityEventType.ProductEnquiryAttempt && event.customerId) {
      stats.customers.add(event.customerId);
      stats.productEnquiryAttempts += 1;
    }
  }
  const shopsById = new Map(shops.map((shop) => [shop.id, shop]));
  const highestInterestSuspendedShops = [...suspendedShopStats.entries()]
    .map(([shopId, stats]) => {
      const shop = shopsById.get(shopId);
      return {
        shopId,
        shopName: shop?.name || "Shop",
        profileImage: shop?.profileImageUrl || "",
        missedProfileVisits: stats.missedProfileVisits,
        productViews: stats.productViews,
        uniqueInterestedCustomers: stats.customers.size,
        availabilityRequests: stats.availabilityRequests,
        favourites: stats.favourites,
        addToCartAttempts: stats.addToCartAttempts,
        checkoutAttempts: stats.checkoutAttempts,
        productEnquiryAttempts: stats.productEnquiryAttempts,
      };
    })
    .filter((shop) => shop.uniqueInterestedCustomers > 0)
    .sort((a, b) =>
      b.uniqueInterestedCustomers - a.uniqueInterestedCustomers ||
      b.availabilityRequests - a.availabilityRequests ||
      b.favourites - a.favourites ||
      b.addToCartAttempts - a.addToCartAttempts ||
      b.checkoutAttempts - a.checkoutAttempts ||
      b.productEnquiryAttempts - a.productEnquiryAttempts
    )
    .slice(0, 10);

  return {
    activeShops,
    noticePeriodShops,
    subscriptionSuspendedShops,
    renewedShops,
    totalShopImpressions,
    uniqueShopProfileVisitors: uniqueShopVisitors.size,
    missedProfileVisits,
    totalProductImpressions,
    uniqueProductViewers: uniqueProductViewers.size,
    productViewsFromSuspendedShops,
    uniqueInterestedCustomers: interestedCustomers.size,
    favourites,
    addToCartAttempts,
    checkoutAttempts,
    productEnquiryAttempts,
    availabilityRequests,
    bySource,
    topRequestedProducts,
    highestInterestSuspendedShops,
  };
}

export async function getSuspendedOpportunityEvents(range?: OpportunityTimeRange) {
  const now = new Date();
  const shops = await prisma.shop.findMany({
    where: {
      subscriptions: {
        some: {
          OR: [
            { status: SubscriptionStatus.Suspended },
            {
              status: SubscriptionStatus.NoticePeriod,
              OR: [
                { expiresAt: { lte: now } },
                { expiresAt: null, nextPaymentAt: { lte: now } },
                { expiresAt: null, nextPaymentAt: null },
              ],
            },
          ],
        },
      },
    },
    select: {
      id: true,
      subscriptions: {
        select: {
          status: true,
          suspendedAt: true,
          expiresAt: true,
          nextPaymentAt: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });
  const suspendedSinceByShop = new Map(
    shops.flatMap((shop) => {
      const subscription = shop.subscriptions[0];
      if (!subscription) return [];
      const suspendedAt = subscription.status === SubscriptionStatus.NoticePeriod
        ? subscription.expiresAt ?? subscription.nextPaymentAt ?? subscription.createdAt
        : subscription.suspendedAt ?? subscription.updatedAt ?? subscription.createdAt;
      return [[shop.id, suspendedAt] as const];
    })
  );
  if (!suspendedSinceByShop.size) return { events: [], total: 0 };

  const filters = [...suspendedSinceByShop.entries()].map(([shopId, suspendedAt]) => ({
    shopId,
    createdAt: {
      gte: range?.since && range.since > suspendedAt ? range.since : suspendedAt,
      ...(range?.until ? { lte: range.until } : {}),
    },
  }));
  const where = { OR: filters };
  const [total, events] = await Promise.all([
    prisma.shopActivityEvent.count({ where }),
    prisma.shopActivityEvent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        shopId: true,
        productId: true,
        eventType: true,
        source: true,
        createdAt: true,
        shop: { select: { name: true } },
        product: { select: { name: true } },
      },
    }),
  ]);
  return {
    events: events.map((event) => ({
      id: event.id,
      shopName: event.shop.name,
      productName: event.product?.name || "",
      eventType: event.eventType,
      source: event.source,
      createdAt: event.createdAt,
    })),
    total,
  };
}
