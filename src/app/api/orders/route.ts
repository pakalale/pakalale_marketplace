import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma, type OrderStatus as DbOrderStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { invalidateCache } from "@/lib/cache";
import { createNotification } from "@/lib/notifications";
import { getShopAvailability } from "@/lib/shopAvailability";
import { recordShopActivityEvent } from "@/lib/shopActivity";
import { getSessionUser } from "@/lib/session";
import { emitOrderStatusChanged, emitPickupLocationUpdated } from "@/lib/orderRealtime";
import { clearPickupProximity, getPickupMetrics, recordPickupLocation } from "@/lib/pickupProximity";
import { cancelDelivery } from "@/lib/delivery";
import { bookOrderCourier } from "@/lib/delivery/booking";
import { DELIVERY_INTEGRATION_ENABLED } from "@/lib/delivery/config";
import {
  DEFAULT_ORIGIN,
  addressHash,
  mockDropoff,
  verifyQuote,
} from "@/lib/delivery/pricing";
import {
  canCancelOrder,
  isOrderStatus,
  type OrderStatus,
} from "@/lib/orderStatus";

// UUID pattern for validation
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Status mapping between DB and API
const STATUS_TO_DB: Record<OrderStatus, DbOrderStatus> = {
  order_placed: "OrderPlaced",
  approved: "Approved",
  en_route: "EnRoute",
  arrived: "Arrived",
  agent_assigned: "AgentAssigned",
  delivery_in_progress: "DeliveryInProgress",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
};
const STATUS_TO_API: Record<DbOrderStatus, OrderStatus> = {
  OrderPlaced: "order_placed",
  Approved: "approved",
  // The redesign adds a "ready for pickup" step (Phase 3). Until the screens
  // know it, read it as the step it replaces so nothing shows an unknown status.
  ReadyForPickup: "approved",
  EnRoute: "en_route",
  Arrived: "arrived",
  AgentAssigned: "agent_assigned",
  DeliveryInProgress: "delivery_in_progress",
  Delivered: "delivered",
  Completed: "completed",
  Cancelled: "cancelled",
};
const DELIVERY_TO_API = { Yango: "yango", Indrive: "indrive", Pickup: "pickup" } as const;
const PAYMENT_TO_API = {
  AirtelMoney: "airtel_money",
  Cash: "cash",
  MtnMomo: "mtn_momo",
  ZamtelKwacha: "zamtel_kwacha",
} as const;
const ESCROW_TO_API = { Held: "held", Released: "released", Refunded: "refunded", Cash: "cash", None: "none" } as const;
const ORDER_INCLUDE = {
  customer: { select: { id: true, firstName: true, lastName: true, email: true } },
  shop: {
    select: {
      id: true,
      name: true,
      ownerId: true,
      profileImageUrl: true,
      locationId: true,
      physicalAddress: true,
      latitude: true,
      longitude: true,
      contactPhone: true,
      location: { select: { slug: true } },
    },
  },
  items: { include: { product: { select: { id: true, name: true, imagesUrl: true } } } },
  delivery: true,
  escrow: true,
} satisfies Prisma.OrderInclude;
type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

// Helper functions
const notSignedIn = () => NextResponse.json({ error: "Please sign in" }, { status: 401 });
const forbidden = () => NextResponse.json({ error: "You cannot access this order" }, { status: 403 });
const transitionError = "That step is not available for this order any more";

function isValidOrderLine(line: unknown): line is { productId: string; quantity: number } {
  if (typeof line !== "object" || line === null || !("productId" in line) || !("quantity" in line)) {
    return false;
  }
  return (
    typeof line.productId === "string" &&
    UUID_PATTERN.test(line.productId) &&
    typeof line.quantity === "number" &&
    Number.isInteger(line.quantity) &&
    line.quantity >= 1
  );
}

function validCoords(value: unknown): value is { lat: number; lng: number; accuracy?: number } {
  if (!value || typeof value !== "object") return false;
  const point = value as { lat?: unknown; lng?: unknown; accuracy?: unknown };
  return (
    typeof point.lat === "number" &&
    typeof point.lng === "number" &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180 &&
    (point.accuracy === undefined || (
      typeof point.accuracy === "number" &&
      Number.isFinite(point.accuracy) &&
      point.accuracy >= 0
    ))
  );
}

function usesUnavailableAirtelDelivery(deliveryMethod: unknown, paymentMethod: unknown) {
  return deliveryMethod === "yango" || paymentMethod === "airtel_money";
}

function trackingUrl(token: string | null) {
  if (!token) return undefined;
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";
  return `${base}/track/${token}`;
}

async function serializeOrder(order: OrderWithRelations, view: "customer" | "owner" | "admin", review?: unknown) {
  // Privacy: customer-facing order details must not expose the shop's
  // registered phone number, physical address or GPS coordinates while
  // the shop is suspended or otherwise not allowed to show contact data.
  let shopContactPhone = order.shop.contactPhone;
  let shopPhysicalAddress = order.shop.physicalAddress;
  let shopCoordinates: { lat: number; lng: number } | undefined =
    order.shop.latitude !== null && order.shop.longitude !== null
      ? { lat: order.shop.latitude, lng: order.shop.longitude }
      : undefined;
  if (view === "customer") {
    const availability = await getShopAvailability(order.shop.id);
    if (!availability || !availability.canViewContact) shopContactPhone = "";
    if (!availability || !availability.canViewLocation) {
      shopPhysicalAddress = null;
      shopCoordinates = undefined;
    }
  }
  const deliveryAgent = {
    name: order.deliveryAgentName,
    phone: order.deliveryAgentPhone,
    vehicle: order.deliveryAgentVehicle,
    plate: order.deliveryAgentPlate,
    location: order.deliveryAgentLat === null || order.deliveryAgentLng === null
      ? undefined
      : { lat: order.deliveryAgentLat, lng: order.deliveryAgentLng, updatedAt: order.deliveryAgentLocationUpdatedAt },
    ...(view === "owner" || view === "admin" ? { trackingToken: order.deliveryAgentTrackingToken, trackingUrl: trackingUrl(order.deliveryAgentTrackingToken) } : {}),
  };

  const delivery = order.delivery ? {
    provider: DELIVERY_TO_API[order.delivery.provider],
    externalId: order.delivery.externalId,
    quoteId: order.delivery.quoteId,
    stage: order.delivery.stage,
    fee: Number(order.delivery.fee),
    distanceKm: order.delivery.distanceKm === null ? undefined : Number(order.delivery.distanceKm),
    etaMinutes: order.delivery.etaMinutes,
    currency: order.delivery.currency,
    trackingUrl: order.delivery.trackingUrl,
    pickup: order.delivery.pickupLat === null || order.delivery.pickupLng === null ? undefined : { lat: Number(order.delivery.pickupLat), lng: Number(order.delivery.pickupLng) },
    dropoff: order.delivery.dropoffLat === null || order.delivery.dropoffLng === null ? undefined : { lat: Number(order.delivery.dropoffLat), lng: Number(order.delivery.dropoffLng) },
    bookedAt: order.delivery.bookedAt,
    dispatchedAt: order.delivery.dispatchedAt,
    deliveredAt: order.delivery.deliveredAt,
    cancelledAt: order.cancelledAt || order.delivery.cancelledAt,
    lastSyncedAt: order.delivery.lastSyncedAt,
    mock: order.delivery.isMock,
    error: order.delivery.errorMessage,
  } : undefined;
  const customerPickupLocation = order.customerLocationLat === null || order.customerLocationLng === null
    ? null
    : { lat: order.customerLocationLat, lng: order.customerLocationLng };
  const pickupMetrics = getPickupMetrics(
    order.id,
    order.shop.latitude === null || order.shop.longitude === null
      ? null
      : { lat: order.shop.latitude, lng: order.shop.longitude },
    customerPickupLocation
  );
  return {
    id: order.id,
    status: STATUS_TO_API[order.status],
    subtotal: Number(order.subtotal),
    deliveryMethod: DELIVERY_TO_API[order.deliveryMethod],
    deliveryFee: Number(order.deliveryFee),
    total: Number(order.total),
    paymentMethod: PAYMENT_TO_API[order.paymentMethod],
    paymentStatus: order.paymentStatus?.toLowerCase(),
    commissionAmount: order.commissionAmount === null ? undefined : Number(order.commissionAmount),
    commissionRate: order.commissionRate === null ? undefined : Number(order.commissionRate),
    locationSlug: order.locationSlug,
    customerPhone: order.customerPhone,
    deliveryAddress: order.deliveryAddress,
    notes: order.notes,
    adminNotes: order.adminNotes,
    cancellationReason: order.cancellationReason,
    cancelledAt: order.cancelledAt || order.delivery?.cancelledAt || undefined,
    saleRecordedAt: order.saleRecordedAt,
    reservationExpiresAt: order.reservationExpiresAt,
    customerLocation: order.customerLocationLat === null || order.customerLocationLng === null
      ? undefined
      : { lat: order.customerLocationLat, lng: order.customerLocationLng, updatedAt: order.customerLocationUpdatedAt },
    customerDistanceKm: pickupMetrics.distanceKm ?? undefined,
    customerSpeedKmh: pickupMetrics.customerSpeedKmh,
    customerEtaMinutes: pickupMetrics.etaMinutes,
    customerId: { id: order.customer.id, firstName: order.customer.firstName, lastName: order.customer.lastName, email: order.customer.email },
    shopId: {
      id: order.shop.id,
      name: order.shop.name,
      ownerId: order.shop.ownerId,
      profileImage: order.shop.profileImageUrl,
      locationId: order.shop.location?.slug || order.shop.locationId,
      physicalAddress: shopPhysicalAddress,
      coordinates: shopCoordinates,
      contact: { phone: shopContactPhone },
    },
    items: order.items.map((item) => ({
      productId: { id: item.product.id, name: item.product.name, images: item.product.imagesUrl },
      quantity: item.quantity,
      price: Number(item.unitPrice),
      unitPrice: Number(item.unitPrice),
      productName: item.productName,
    })),
    deliveryAgent,
    delivery,
    escrow: order.escrow ? {
      status: ESCROW_TO_API[order.escrow.status],
      amount: Number(order.escrow.amount),
      goodsAmount: Number(order.escrow.goodsAmount),
      deliveryFee: Number(order.escrow.deliveryFee),
      shopPayout: order.escrow.shopPayout === null ? undefined : Number(order.escrow.shopPayout),
      courierPayout: order.escrow.courierPayout === null ? undefined : Number(order.escrow.courierPayout),
      reference: order.escrow.reference,
      heldAt: order.escrow.heldAt,
      releasedAt: order.escrow.releasedAt,
      refundedAt: order.escrow.refundedAt,
    } : undefined,
    review,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

// Find shop by identifier (UUID or ownerId)
async function findShop(identifier: string) {
  if (!UUID_PATTERN.test(identifier)) return null;
  const byId = await prisma.shop.findUnique({ where: { id: identifier }, select: { id: true, ownerId: true } });
  return byId || prisma.shop.findFirst({ where: { ownerId: identifier }, select: { id: true, ownerId: true } });
}

// GET - Fetch orders
export async function GET(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return notSignedIn();
    const { searchParams } = new URL(request.url);
    const singleId = searchParams.get("id");
    if (singleId && !UUID_PATTERN.test(singleId)) return NextResponse.json({ error: "Invalid order" }, { status: 400 });

    const where: Prisma.OrderWhereInput = {};
    const customerParam = searchParams.get("customerId");
    const shopParam = searchParams.get("shopId");
    let ownsShop = false;
    if (customerParam && !UUID_PATTERN.test(customerParam)) return NextResponse.json({ error: "Invalid customer" }, { status: 400 });
    if (customerParam) where.customerId = customerParam;
    if (shopParam) {
      const shop = await findShop(shopParam);
      if (!shop) return NextResponse.json({ error: "Invalid shop" }, { status: 400 });
      ownsShop = shop.ownerId === session.id;
      where.shopId = shop.id;
    }
    if (session.role !== "admin" && !ownsShop && !singleId) {
      if (shopParam && customerParam !== session.id) return forbidden();
      if (customerParam && customerParam !== session.id) return forbidden();
      where.customerId = session.id;
    }
    if (searchParams.get("countOnly") === "true" && !singleId) {
      const count = await prisma.order.count({
        where: {
          ...where,
          status: { notIn: ["Completed", "Cancelled"] },
        },
      });
      return NextResponse.json({ count });
    }
    const statusParam = searchParams.get("status");
    if (statusParam && statusParam !== "all" && isOrderStatus(statusParam)) where.status = STATUS_TO_DB[statusParam];
    if (singleId) where.id = singleId;

    const sortParam = searchParams.get("sort") || "createdAt";
    const sortField = (["createdAt", "updatedAt", "total", "status"] as const).includes(sortParam as "createdAt" | "updatedAt" | "total" | "status")
      ? sortParam as "createdAt" | "updatedAt" | "total" | "status"
      : "createdAt";
    const direction = searchParams.get("order") === "asc" ? "asc" : "desc";
    const orders = await prisma.order.findMany({
      where,
      orderBy: { [sortField]: direction },
      take: singleId ? 1 : 200,
      include: ORDER_INCLUDE,
    });
    if (singleId && !orders.length) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (singleId && orders.length) {
      const order = orders[0];
      if (session.role !== "admin" && order.customerId !== session.id && order.shop.ownerId !== session.id) return forbidden();
    }
    // Both sides of the order see the review: the customer who wrote it and the
    // shop that received it.
    const reviews = orders.length
      ? await prisma.review.findMany({ where: { orderId: { in: orders.map((order) => order.id) } }, select: { id: true, orderId: true, rating: true, comment: true, createdAt: true } })
      : [];
    const reviewsByOrder = new Map(reviews.map((review) => [review.orderId, { id: review.id, rating: review.rating, comment: review.comment || "", createdAt: review.createdAt }]));

    return NextResponse.json({
      orders: await Promise.all(orders.map((order) => serializeOrder(
        order,
        session.role === "admin" ? "admin" : order.shop.ownerId === session.id ? "owner" : "customer",
        reviewsByOrder.get(order.id) ?? null,
      ))),
    });
  } catch (error) {
    console.error("Orders GET error:", error);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}

// POST - Create order
export async function POST(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return notSignedIn();
    if (session.role !== "customer") return forbidden();
    const body = await request.json();
    const deliveryMethod = body.deliveryMethod as "yango" | "pickup";
    const paymentMethod = body.paymentMethod;
    const subtotalInput = Number(body.subtotal ?? body.total);
    const deliveryAddress = typeof body.deliveryAddress === "string" ? body.deliveryAddress.trim().slice(0, 500) : "";
    const inputLines: unknown[] = Array.isArray(body.items) ? body.items : [];
    if (usesUnavailableAirtelDelivery(deliveryMethod, paymentMethod) || !DELIVERY_INTEGRATION_ENABLED && deliveryMethod !== "pickup") {
      return NextResponse.json(
        { error: "Yango delivery is unavailable until payment verification is configured", code: "PAYMENT_NOT_CONFIGURED" },
        { status: 409 }
      );
    }
    const validInputLines = inputLines.filter(isValidOrderLine);
    if (
      typeof body.shopId !== "string" || !UUID_PATTERN.test(body.shopId) || !inputLines.length || validInputLines.length !== inputLines.length
      || !["yango", "pickup"].includes(deliveryMethod) || !["airtel_money", "cash"].includes(paymentMethod)
      || (deliveryMethod === "pickup" ? paymentMethod !== "cash" : paymentMethod !== "airtel_money")
      || !Number.isFinite(subtotalInput) || !body.customerPhone || typeof body.customerPhone !== "string" || !body.customerPhone.trim() 
      || (deliveryMethod === "yango" && !deliveryAddress)
    ) return NextResponse.json({ error: "Invalid order details" }, { status: 400 });

    const quantities = new Map<string, number>();
    for (const line of validInputLines) {
      quantities.set(line.productId, (quantities.get(line.productId) || 0) + line.quantity);
    }
    const shop = await prisma.shop.findUnique({
      where: { id: body.shopId },
      include: { location: { select: { slug: true } } },
    });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    const productIds = [...quantities.keys()];
    const products = await prisma.product.findMany({
      where: { id: { in: productIds }, shopId: shop.id },
      select: { id: true, name: true, price: true, stock: true, isAvailable: true },
    });
    const byId = new Map(products.map((product) => [product.id, product]));

    // Server-side enforcement: a shop whose subscription has expired (or is
    // in its notice period) cannot accept new orders.
    const shopAvailability = await getShopAvailability(shop.id);
    if (!shopAvailability || !shopAvailability.trading) {
      for (const productId of productIds) {
        void recordShopActivityEvent({ eventType: "checkout_attempt", productId, customerId: session.id, source: "direct_link" });
      }
      return NextResponse.json(
        { error: "This shop is temporarily unavailable. Orders cannot be created for a shop whose subscription has expired.", code: "SHOP_UNAVAILABLE" },
        { status: 409 }
      );
    }

    let quote: ReturnType<typeof verifyQuote> = null;
    if (deliveryMethod === "yango") {
      quote = verifyQuote(body.deliveryQuoteId);
      if (!quote || quote.shopId !== shop.id || quote.provider !== "yango" || quote.addr !== addressHash(deliveryAddress)) {
        return NextResponse.json({ error: "The delivery price has expired. Refresh it and try again.", code: "DELIVERY_QUOTE_EXPIRED" }, { status: 409 });
      }
    }

    const promotionPosts = await prisma.feedPost.findMany({
      where: { relatedShopId: shop.id, relatedProductId: { in: productIds }, isPromotion: true },
      orderBy: { createdAt: "desc" },
      select: { relatedProductId: true, productSnapshot: true },
    });
    const promotionPrices = new Map<string, number>();
    for (const post of promotionPosts) {
      const snapshot = post.productSnapshot;
      if (!post.relatedProductId || promotionPrices.has(post.relatedProductId) || !snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) continue;
      const price = Number((snapshot as Record<string, unknown>).price);
      const originalPrice = Number((snapshot as Record<string, unknown>).originalPrice);
      if (price > 0 && originalPrice > price) promotionPrices.set(post.relatedProductId, price);
    }
    const lineItems: Array<{ productId: string; productName: string; quantity: number; unitPrice: number }> = [];
    const problems: string[] = [];
    let serverSubtotalCents = 0;
    for (const [productId, quantity] of quantities) {
      const product = byId.get(productId);
      if (!product || !product.isAvailable) {
        problems.push(`${product?.name || "A product"} is no longer available`);
        continue;
      }
      if (product.stock < quantity) {
        problems.push(`Only ${product.stock} of ${product.name} left`);
        continue;
      }
      const currentPrice = Number(product.price);
      const promotionPrice = promotionPrices.get(productId);
      const unitPrice = promotionPrice && promotionPrice < currentPrice ? promotionPrice : currentPrice;
      lineItems.push({ productId, productName: product.name, quantity, unitPrice });
      serverSubtotalCents += Math.round(unitPrice * 100) * quantity;
    }
    const current = products.map((product) => ({
      productId: product.id,
      price: promotionPrices.get(product.id) && promotionPrices.get(product.id)! < Number(product.price) ? promotionPrices.get(product.id) : Number(product.price),
      stock: product.stock,
      isAvailable: product.isAvailable,
    }));
    if (problems.length) return NextResponse.json({ error: problems.join(". "), current }, { status: 409 });
    if (serverSubtotalCents !== Math.round(subtotalInput * 100)) {
      return NextResponse.json({ error: "Prices have changed. Please review your order and try again.", current }, { status: 409 });
    }

    const subtotal = serverSubtotalCents / 100;
    const deliveryFee = quote?.fee ?? 0;
    const total = subtotal + deliveryFee;
    const pickup = shop.latitude !== null && shop.longitude !== null ? { lat: shop.latitude, lng: shop.longitude } : DEFAULT_ORIGIN;
    const dropoff = quote ? mockDropoff(pickup, quote.distanceKm, deliveryAddress) : undefined;
    const escrowReference = `esc_${crypto.randomUUID().replace(/-/g, "").slice(-10)}`;
    const config = await prisma.platformConfig.findUnique({ where: { key: "default" }, select: { commissionRate: true } });
    const commissionRate = config ? Number(config.commissionRate) : 0;
    const commissionAmount = Math.round(subtotal * commissionRate * 100) / 100;

    const order = await prisma.$transaction(async (tx) => {
      for (const item of lineItems) {
        const product = byId.get(item.productId)!;
        const changed = await tx.product.updateMany({
          where: { id: item.productId, shopId: shop.id, isAvailable: true, stock: { gte: item.quantity } },
          data: {
            stock: { decrement: item.quantity },
            ...(product.stock === item.quantity ? { isAvailable: false } : {}),
          },
        });
        if (changed.count !== 1) throw new Error("checkout_inventory_conflict");
      }
      return tx.order.create({
        data: {
          customerId: session.id,
          shopId: shop.id,
          status: "OrderPlaced",
          deliveryMethod: deliveryMethod === "pickup" ? "Pickup" : "Yango",
          subtotal,
          deliveryFee,
          total,
          paymentMethod: paymentMethod === "cash" ? "Cash" : "AirtelMoney",
          commissionRate,
          commissionAmount,
          locationId: shop.locationId,
          locationSlug: shop.location?.slug,
          customerPhone: body.customerPhone.trim().slice(0, 40),
          deliveryAddress: deliveryAddress || null,
          notes: typeof body.notes === "string" ? body.notes.slice(0, 1000) : null,
          items: { create: lineItems },
          ...(quote ? {
            delivery: { create: {
              provider: "Yango",
              quoteId: body.deliveryQuoteId,
              stage: "quoted",
              fee: quote.fee,
              distanceKm: quote.distanceKm,
              etaMinutes: quote.etaMinutes,
              currency: "ZMW",
              pickupLat: pickup.lat,
              pickupLng: pickup.lng,
              dropoffLat: dropoff?.lat,
              dropoffLng: dropoff?.lng,
              isMock: !process.env.YANGO_DELIVERY_TOKEN,
            } },
          } : {}),
          escrow: { create: {
            status: deliveryMethod === "pickup" ? "Cash" : "Held",
            amount: total,
            goodsAmount: subtotal,
            deliveryFee,
            reference: escrowReference,
            ...(deliveryMethod === "pickup" ? {} : { heldAt: new Date() }),
          } },
        },
        include: ORDER_INCLUDE,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    const orderRef = `#${order.id.slice(-6).toUpperCase()}`;
    emitOrderStatusChanged({
      orderId: order.id,
      customerId: session.id,
      shopOwnerId: shop.ownerId,
      status: "order_placed",
      deliveryMethod: deliveryMethod === "pickup" ? "pickup" : "yango",
      actorId: session.id,
    });
    const customer = await prisma.user.findUnique({ where: { id: session.id }, select: { firstName: true, lastName: true } });
    const customerName = [customer?.firstName, customer?.lastName].filter(Boolean).join(" ") || "Customer";
    const orderKind = deliveryMethod === "pickup" ? "pickup" : "delivery";
    const paymentNote = deliveryMethod === "pickup" ? "Payment is cash on collection." : `K${total.toLocaleString()} will be released when you confirm receipt.`;
    await Promise.all([
      createNotification({
        userId: shop.ownerId,
        type: "order",
        title: `New order ${orderRef}`,
        message: `${customerName} (${body.customerPhone.trim()}) placed a ${orderKind} order worth K${total.toLocaleString()}. ${paymentNote} Confirm it to ${deliveryMethod === "pickup" ? "prepare it for collection" : "book a Yango courier"}.`,
        // No phone number on the lock screen.
        pushMessage: `${customerName} placed a ${orderKind} order worth K${total.toLocaleString()}. Tap to confirm it.`,
        actionUrl: "/shop/orders",
        relatedId: order.id,
      }),
      createNotification({
        userId: session.id,
        type: "order",
        title: `Order placed ${orderRef}`,
        message: `${shop.name} has received your ${orderKind} order worth K${total.toLocaleString()}. ${deliveryMethod === "pickup" ? "Pay cash when you collect it." : "Your payment will be released when you confirm delivery."} You will be notified when the shop confirms.`,
        actionUrl: "/customer/orders",
        relatedId: order.id,
      }),
    ]).catch((error) => console.error("Order placed notifications failed:", error));

    invalidateCache("analytics:");
    return NextResponse.json({ order: await serializeOrder(order, "customer") }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === "checkout_inventory_conflict") {
      return NextResponse.json({ error: "Stock changed during checkout. Refresh your cart and try again." }, { status: 409 });
    }
    console.error("Orders POST error:", error);
    return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
  }
}

// Transition input type
interface TransitionInput {
  id?: unknown;
  status?: unknown;
  cancellationReason?: unknown;
  deliveryAgent?: { name?: unknown; phone?: unknown };
  customerLocation?: unknown;
  stopSharingPickupLocation?: boolean;
}

// PUT - Update order status/transition
export async function PUT(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) return notSignedIn();
    const body = await request.json() as TransitionInput;
    if (typeof body.id !== "string" || !UUID_PATTERN.test(body.id)) return NextResponse.json({ error: "Order ID is required" }, { status: 400 });
    const existing = await prisma.order.findUnique({ where: { id: body.id }, include: ORDER_INCLUDE });
    if (!existing) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    const isShopOwner = existing.shop.ownerId === session.id;
    const isCustomer = existing.customerId === session.id;
    const current = STATUS_TO_API[existing.status];
    const isAdmin = session.role === "admin";
    const updateData: Prisma.OrderUncheckedUpdateInput = {};
    let pickupLocationUpdate: { lat: number; lng: number; accuracyMeters: number } | null = null;
    if (body.stopSharingPickupLocation) {
      if (!isCustomer) return forbidden();
      if (existing.deliveryMethod !== "Pickup" || !["Approved", "EnRoute", "Arrived"].includes(existing.status)) {
        return NextResponse.json({ error: "Pickup location sharing is not active for this order" }, { status: 409 });
      }
      updateData.customerLocationLat = null;
      updateData.customerLocationLng = null;
      updateData.customerLocationUpdatedAt = null;
    } else if (body.customerLocation !== undefined) {
      if (!isCustomer && !isAdmin) return forbidden();
      if (existing.deliveryMethod !== "Pickup") return NextResponse.json({ error: "Location sharing is only used for pickup orders" }, { status: 400 });
      if (!["Approved", "EnRoute", "Arrived"].includes(existing.status)) return NextResponse.json({ error: "Location sharing is only available while pickup is being arranged" }, { status: 409 });
      if (!validCoords(body.customerLocation)) return NextResponse.json({ error: "A valid location is required" }, { status: 400 });
      if (existing.customerLocationUpdatedAt && Date.now() - existing.customerLocationUpdatedAt.getTime() < 5_000) {
        return NextResponse.json({ error: "Please wait before sharing another location update" }, { status: 429 });
      }
      const location = body.customerLocation as { lat: number; lng: number; accuracy?: number };
      updateData.customerLocationLat = location.lat;
      updateData.customerLocationLng = location.lng;
      updateData.customerLocationUpdatedAt = new Date();
      pickupLocationUpdate = {
        lat: location.lat,
        lng: location.lng,
        accuracyMeters: location.accuracy ?? Number.POSITIVE_INFINITY,
      };
    }
    if (body.deliveryAgent && (isShopOwner || isAdmin)) {
      if (body.deliveryAgent.name !== undefined) updateData.deliveryAgentName = String(body.deliveryAgent.name).slice(0, 80);
      if (body.deliveryAgent.phone !== undefined) updateData.deliveryAgentPhone = String(body.deliveryAgent.phone).slice(0, 40);
    }

    let next: OrderStatus | null = null;
    if (body.status !== undefined) {
      if (!isOrderStatus(body.status)) return NextResponse.json({ error: "Invalid order status" }, { status: 400 });
      next = body.status;
      if (!DELIVERY_INTEGRATION_ENABLED && existing.deliveryMethod !== "Pickup" && next !== "cancelled") {
        return NextResponse.json(
          { error: "Delivery order actions are unavailable until the delivery integration is configured", code: "DELIVERY_NOT_CONFIGURED" },
          { status: 409 }
        );
      }
      if (next === "cancelled") {
        if (!isAdmin && !isShopOwner && !isCustomer) return forbidden();
        if (!canCancelOrder(current)) return NextResponse.json({ error: transitionError }, { status: 409 });
        // Keep the reason on the order, not just in the notification, so both
        // sides can still read why it was cancelled later on.
        if (typeof body.cancellationReason === "string" && body.cancellationReason.trim()) {
          updateData.cancellationReason = body.cancellationReason.trim().slice(0, 500);
        }
      } else if (next === "completed") {
        if (!isAdmin && !isCustomer) return forbidden();
        if (current !== "delivered") return NextResponse.json({ error: transitionError }, { status: 409 });
        if (existing.paymentMethod === "AirtelMoney" && existing.paymentStatus !== "Paid") {
          return NextResponse.json(
            { error: "Payment has not been verified; escrow cannot be released", code: "PAYMENT_NOT_VERIFIED" },
            { status: 409 }
          );
        }
      } else if (next === "en_route" || next === "arrived") {
        // These two steps belong to the customer: starting off, then arriving.
        if (!isAdmin && !isCustomer) return forbidden();
        if (existing.deliveryMethod !== "Pickup") return NextResponse.json({ error: transitionError }, { status: 409 });
        const allowed: Record<string, OrderStatus> = {
          approved: "en_route",
          en_route: "arrived",
        };
        if (allowed[current] !== next) return NextResponse.json({ error: transitionError }, { status: 409 });
      } else {
        if (!isAdmin && !isShopOwner) return forbidden();
        const allowed: Record<string, OrderStatus | undefined> = {
          order_placed: "approved",
          approved: existing.deliveryMethod === "Pickup" ? undefined : "delivery_in_progress",
          // Pickup: the goods only change hands once the customer has arrived.
          arrived: existing.deliveryMethod === "Pickup" ? "delivered" : undefined,
          agent_assigned: "delivery_in_progress",
          delivery_in_progress: "delivered",
        };
        if (allowed[current] !== next) return NextResponse.json({ error: transitionError }, { status: 409 });
      }
      updateData.status = STATUS_TO_DB[next];
      if (existing.deliveryMethod === "Pickup" && ["delivered", "completed", "cancelled"].includes(next)) {
        updateData.customerLocationLat = null;
        updateData.customerLocationLng = null;
        updateData.customerLocationUpdatedAt = null;
      }
      if (next === "delivery_in_progress" && existing.deliveryMethod !== "Pickup" && !existing.deliveryAgentTrackingToken) {
        updateData.deliveryAgentTrackingToken = crypto.randomBytes(16).toString("hex");
      }
    }
    if (!Object.keys(updateData).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

    let settlement: { changed: boolean; status: string; amount: number; goodsAmount: number; deliveryFee: number; shopPayout: number; courierPayout: number; cash: boolean } | undefined;
    let refunded = false;
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const changed = await tx.order.updateMany({
        where: { id: existing.id, status: existing.status },
        data: next === "cancelled" ? { ...updateData, cancelledAt: now } : updateData,
      });
      if (changed.count !== 1) throw new Error("order_transition_conflict");
      if (next === "delivery_in_progress" && existing.delivery) {
        await tx.orderDelivery.update({ where: { orderId: existing.id }, data: { dispatchedAt: now, stage: "picked_up" } });
      }
      if (next === "delivered" && existing.delivery) {
        await tx.orderDelivery.update({ where: { orderId: existing.id }, data: { deliveredAt: now, stage: "delivered" } });
      }
      if (next === "cancelled") {
        if (existing.delivery) await tx.orderDelivery.update({ where: { orderId: existing.id }, data: { cancelledAt: now, stage: "cancelled" } });
        const refund = await tx.orderEscrow.updateMany({ where: { orderId: existing.id, status: "Held" }, data: { status: "Refunded", refundedAt: now } });
        refunded = refund.count === 1;
        const restock = await tx.order.updateMany({ where: { id: existing.id, inventoryRestockedAt: null }, data: { inventoryRestockedAt: now } });
        if (restock.count === 1) {
          for (const item of existing.items) await tx.product.update({ where: { id: item.productId }, data: { stock: { increment: item.quantity }, isAvailable: true } });
        }
      }
      if (next === "completed") {
        if (existing.escrow?.status === "Held") {
          const goodsAmount = Number(existing.escrow.goodsAmount);
          const deliveryAmount = Number(existing.escrow.deliveryFee);
          const released = await tx.orderEscrow.updateMany({
            where: { orderId: existing.id, status: "Held" },
            data: { status: "Released", shopPayout: goodsAmount, courierPayout: deliveryAmount, releasedAt: now },
          });
          settlement = { changed: released.count === 1, status: "released", amount: Number(existing.escrow.amount), goodsAmount, deliveryFee: deliveryAmount, shopPayout: goodsAmount, courierPayout: deliveryAmount, cash: false };
        } else if (existing.escrow?.status === "Cash") {
          const cashRelease = await tx.orderEscrow.updateMany({ where: { orderId: existing.id, status: "Cash", releasedAt: null }, data: { releasedAt: now } });
          settlement = { changed: cashRelease.count === 1, status: "cash", amount: Number(existing.escrow.amount), goodsAmount: Number(existing.escrow.goodsAmount), deliveryFee: 0, shopPayout: Number(existing.escrow.goodsAmount), courierPayout: 0, cash: true };
        }
      }
      // Cash on handover: the sale belongs to the shop the moment the goods
      // change hands. Airtel Money goes through escrow, so revenue, sold counts
      // and shop totals wait until the customer confirms receipt (`completed`),
      // which is also when the money is released to the shop. `saleRecordedAt`
      // keeps it to once.
      const saleRealized =
        next === "completed" || (next === "delivered" && existing.paymentMethod !== "AirtelMoney");
      if (saleRealized) {
        const sale = await tx.order.updateMany({ where: { id: existing.id, saleRecordedAt: null }, data: { saleRecordedAt: now } });
        if (sale.count === 1) {
          for (const item of existing.items) await tx.product.update({ where: { id: item.productId }, data: { soldCount: { increment: item.quantity }, lastSoldAt: now } });
          await tx.shop.update({ where: { id: existing.shopId }, data: { totalSales: { increment: 1 }, totalRevenue: { increment: existing.total } } });
        }
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (
      existing.deliveryMethod === "Pickup" &&
      (next === "delivered" || next === "completed" || next === "cancelled")
    ) {
      clearPickupProximity(existing.id);
    }

    if (pickupLocationUpdate || body.stopSharingPickupLocation) {
      const locationUpdate = pickupLocationUpdate;
      const sharing = locationUpdate !== null;
      if (locationUpdate) {
        recordPickupLocation(existing.id, locationUpdate);
      } else {
        clearPickupProximity(existing.id);
      }
      const customerLocation = locationUpdate || (body.stopSharingPickupLocation
        ? null
        : existing.customerLocationLat === null || existing.customerLocationLng === null
          ? null
          : { lat: existing.customerLocationLat, lng: existing.customerLocationLng });
      const metrics = getPickupMetrics(
        existing.id,
        existing.shop.latitude === null || existing.shop.longitude === null
          ? null
          : { lat: existing.shop.latitude, lng: existing.shop.longitude },
        customerLocation
      );
      emitPickupLocationUpdated({
        orderId: existing.id,
        customerId: existing.customerId,
        shopOwnerId: existing.shop.ownerId,
        updatedAt: new Date().toISOString(),
        sharing,
        distanceKm: metrics.distanceKm ?? undefined,
        speedKmh: metrics.customerSpeedKmh,
        etaMinutes: metrics.etaMinutes,
      });
    }

    let courier: { name: string; phone: string; etaMinutes: number; mock: boolean } | undefined;
    let bookingError: string | undefined;
    let deliveryCancelled = false;
    if (DELIVERY_INTEGRATION_ENABLED && next === "approved" && existing.deliveryMethod === "Yango" && existing.delivery) {
      try {
        const booked = await bookOrderCourier({
          id: existing.id,
          provider: "yango",
          shopName: existing.shop.name,
          shopPhone: existing.shop.contactPhone,
          customerName: `${existing.customer.firstName} ${existing.customer.lastName}`.trim() || "Customer",
          customerPhone: existing.customerPhone || "",
          deliveryAddress: existing.deliveryAddress || undefined,
          note: existing.notes || undefined,
          pickup: existing.delivery.pickupLat === null || existing.delivery.pickupLng === null ? undefined : { lat: Number(existing.delivery.pickupLat), lng: Number(existing.delivery.pickupLng) },
          dropoff: existing.delivery.dropoffLat === null || existing.delivery.dropoffLng === null ? undefined : { lat: Number(existing.delivery.dropoffLat), lng: Number(existing.delivery.dropoffLng) },
          distanceKm: existing.delivery.distanceKm === null ? undefined : Number(existing.delivery.distanceKm),
          trackingToken: existing.deliveryAgentTrackingToken || undefined,
        });
        const booking = booked.booking;
        await prisma.$transaction(async (tx) => {
          const moved = await tx.order.updateMany({ where: { id: existing.id, status: "Approved" }, data: { status: "AgentAssigned", deliveryAgentTrackingToken: booked.trackingToken, deliveryAgentName: booking.agent.name, deliveryAgentPhone: booking.agent.phone, deliveryAgentVehicle: booking.agent.vehicle, deliveryAgentPlate: booking.agent.plate } });
          if (moved.count) await tx.orderDelivery.update({ where: { orderId: existing.id }, data: { provider: "Yango", externalId: booking.externalId, stage: booking.stage, trackingUrl: booking.trackingUrl, etaMinutes: booking.etaMinutes, bookedAt: new Date(), isMock: booking.mock, pickupLat: booking.pickup.lat, pickupLng: booking.pickup.lng, dropoffLat: booking.dropoff.lat, dropoffLng: booking.dropoff.lng } });
        });
        courier = { name: booking.agent.name, phone: booking.agent.phone, etaMinutes: booking.etaMinutes, mock: booking.mock };
      } catch (cause) {
        bookingError = cause instanceof Error ? cause.message : "The Yango courier could not be booked";
        await prisma.orderDelivery.update({ where: { orderId: existing.id }, data: { stage: "failed", errorMessage: bookingError.slice(0, 300) } });
      }
    }
    if (DELIVERY_INTEGRATION_ENABLED && next === "cancelled" && existing.delivery?.externalId) {
      await cancelDelivery("yango", existing.delivery.externalId).then(() => { deliveryCancelled = true; }).catch((error) => console.error("Courier cancellation failed:", error));
    }

    if (next) {
      emitOrderStatusChanged({
        orderId: existing.id,
        customerId: existing.customerId,
        shopOwnerId: existing.shop.ownerId,
        status: next,
        previousStatus: current,
        deliveryMethod: existing.deliveryMethod === "Pickup" ? "pickup" : "yango",
        actorId: session.id,
        ...(next === "cancelled" && typeof body.cancellationReason === "string"
          ? { cancellationReason: String(body.cancellationReason).trim().slice(0, 500) }
          : {}),
      });
      invalidateCache("analytics:");
      const orderRef = `#${existing.id.slice(-6).toUpperCase()}`;
      const customerId = existing.customerId.toString();
      const shopOwnerId = existing.shop.ownerId?.toString();
      const shopName = existing.shop.name || "The shop";
      const cancellationActor = session.role === "admin" ? "An administrator" : isShopOwner ? shopName : "The customer";

      type Notice = Parameters<typeof createNotification>[0];
      const notices: Notice[] = [];

      if (next === "cancelled") {
        const cancellationReason = String(body.cancellationReason ?? "").trim().slice(0, 500) || "No reason given";
        const byShop = isShopOwner || session.role === "admin";
        if (byShop && customerId) {
          notices.push({
            userId: customerId,
            type: "order",
            title: `Order cancelled ${orderRef}`,
            message: `${cancellationActor} cancelled this order. Reason: ${cancellationReason}.${refunded ? " Your escrow payment has been refunded." : ""} You can place it again from the shop.`,
            actionUrl: "/customer/orders",
            relatedId: existing.id,
          });
        }
        if (!byShop && shopOwnerId) {
          notices.push({
            userId: shopOwnerId,
            type: "order",
            title: `Order cancelled ${orderRef}`,
            message: `The customer cancelled this order. Reason: ${cancellationReason}.${deliveryCancelled ? " The courier booking was cancelled." : ""}${refunded ? " The escrow payment was refunded." : ""}`,
            actionUrl: "/shop/orders",
            relatedId: existing.id,
          });
        }
      } else if (next === "approved") {
        const pickup = existing.deliveryMethod === "Pickup";
        notices.push({
          userId: existing.customerId,
          type: "order",
          title: pickup ? `Ready for pickup ${orderRef}` : `Order confirmed ${orderRef}`,
          message: pickup
            ? `${shopName} confirmed your order and the stock is set aside. Open the order to see how far the shop is, then follow the pin on Google Maps -- your trip starts automatically so the shop knows when you are on the way.`
            : courier
              ? `${shopName} confirmed your order. ${courier.name} is riding to the shop now -- follow the courier live on your order.`
              : `${shopName} confirmed your order. A Yango courier is being arranged; you will be able to track it from the order.`,
          // The full pickup text is too long for a phone notification.
          pushMessage: pickup ? `${shopName} has set your order aside. Tap for directions to the shop.` : undefined,
          actionUrl: "/customer/orders",
          relatedId: existing.id,
        });
      } else if (next === "en_route" && shopOwnerId) {
        notices.push({
          userId: shopOwnerId,
          type: "order",
          title: `Customer started off ${orderRef}`,
          message: `The customer opened directions to ${shopName} and is on the way to collect this order.`,
          actionUrl: "/shop/orders",
          relatedId: existing.id,
        });
      } else if (next === "arrived" && shopOwnerId) {
        notices.push({
          userId: shopOwnerId,
          type: "order",
          title: `Customer arrived ${orderRef}`,
          message: `The customer says they have arrived at ${shopName}. You can hand over the goods and close the pickup.`,
          actionUrl: "/shop/orders",
          relatedId: existing.id,
        });
      } else if (next === "delivery_in_progress" && existing.customerId) {
        notices.push({
          userId: existing.customerId,
          type: "order",
          title: `Order dispatched ${orderRef}`,
          message: `${existing.shop.name} handed your parcel to the courier. ${existing.delivery?.trackingUrl ? "Follow the trip in the Yango app or " : ""}open the order to watch it move.`,
          actionUrl: "/customer/orders",
          relatedId: existing.id,
        });
      } else if (next === "delivered") {
        const pickup = existing.deliveryMethod === "Pickup";
        if (existing.customerId) {
          notices.push({
            userId: existing.customerId,
            type: "order",
            title: pickup ? `Order handed over ${orderRef}` : `Order delivered ${orderRef}`,
            message: pickup
              ? `${existing.shop.name} handed over your order. Confirm you collected it to close the sale.`
              : `Your order from ${existing.shop.name} arrived. Confirm you received the parcel to release the payment.`,
            actionUrl: "/customer/orders",
            relatedId: existing.id,
          });
        }
        if (existing.shop.ownerId) {
          notices.push({
            userId: existing.shop.ownerId,
            type: "order",
            title: pickup ? `Goods handed over ${orderRef}` : `Order delivered ${orderRef}`,
            message: pickup
              ? "You marked the goods as handed over and the cash sale is recorded. The customer can still confirm collection and leave a review."
              : "The courier completed this trip. Waiting for the customer to confirm receipt.",
            // For pickups the shop did this itself a moment ago.
            pushMessage: pickup ? false : undefined,
            actionUrl: "/shop/orders",
            relatedId: existing.id,
          });
        }
      } else if (next === "completed" && existing.shop.ownerId) {
        const payoutNote = settlement
          ? settlement.cash
            ? `Cash of K${settlement.amount.toLocaleString()} marked collected.`
            : settlement.status === "released"
              ? `K${settlement.shopPayout.toLocaleString()} released to you${settlement.courierPayout ? ` and K${settlement.courierPayout.toLocaleString()} paid to the courier` : ""}.`
              : "Payment already settled."
          : "";
        notices.push({
          userId: existing.shop.ownerId,
          type: "order",
          title: `Order completed ${orderRef}`,
          message: `The customer confirmed receipt. Sale of K${Number(existing.total).toLocaleString()} recorded, stock updated. ${payoutNote}`.trim(),
          actionUrl: "/shop/orders",
          relatedId: existing.id,
        });
      }

      if (notices.length > 0) {
        await Promise.all(notices.map((notice) => createNotification(notice))).catch((error) =>
          console.error("Order update notifications failed:", error)
        );
      }
    }

    if (next) {
      emitOrderStatusChanged({
        orderId: existing.id,
        customerId: existing.customerId,
        shopOwnerId: existing.shop.ownerId ?? undefined,
        status: next,
        previousStatus: current,
        deliveryMethod: existing.deliveryMethod === "Pickup" ? "pickup" : "yango",
        actorId: session.id,
        cancellationReason: next === "cancelled" ? String(body.cancellationReason || "").slice(0, 500) : undefined,
      });
    }

    return NextResponse.json({
      order: await serializeOrder(existing, session.role === "admin" ? "admin" : isShopOwner ? "owner" : "customer"),
      courier,
      bookingError,
      refunded,
      deliveryCancelled,
      settlement,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "order_transition_conflict") {
      return NextResponse.json({ error: transitionError }, { status: 409 });
    }
    console.error("Orders PUT error:", error);
    return NextResponse.json({ error: "Failed to update order" }, { status: 500 });
  }
}