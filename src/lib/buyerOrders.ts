import type { Prisma } from "@prisma/client";
import { closesOn, variantText, type CollectDay } from "@/lib/checkout";
import { shopStatus } from "@/lib/openingHours";
import { CAN_CHANGE_DAY, HOURS_SELECT, dayKey, hoursOf, otherDays } from "@/lib/pickupDay";
import { prisma } from "@/lib/prisma";
import { mainCategory } from "@/lib/shopCategory";
import { getShopsAvailability } from "@/lib/shopAvailability";

/**
 * A buyer's orders as My orders and the order page show them (Phase 3b): the
 * design's status, what happened when, the pickup code at the shop, the
 * shop with what the buyer may see of it, the review and any open report.
 */

const PAYMENT = { Cash: "cash", AirtelMoney: "airtel_money", MtnMomo: "mtn_momo", ZamtelKwacha: "zamtel_kwacha", MobileMoney: "mobile_money" } as const;
type PaymentKey = (typeof PAYMENT)[keyof typeof PAYMENT];

const STATUS = {
  OrderPlaced: "order_placed",
  Approved: "approved",
  ReadyForPickup: "ready_for_pickup",
  EnRoute: "en_route",
  Arrived: "arrived",
  AgentAssigned: "agent_assigned",
  DeliveryInProgress: "delivery_in_progress",
  Delivered: "delivered",
  Completed: "completed",
  Cancelled: "cancelled",
} as const;

export interface BuyerOrderItem {
  productId: string;
  variantId: string | null;
  slug: string | null;
  name: string;
  photo: string | null;
  /** "Brown · Size 40". */
  variantText: string | null;
  quantity: number;
  unitPrice: number;
}

export interface BuyerOrder {
  id: string;
  /** The database step in the API's words ("ready_for_pickup"); the page maps it with toDesignStatus. */
  status: (typeof STATUS)[keyof typeof STATUS];
  method: "pickup" | "delivery";
  createdAt: string;
  confirmBy: string | null;
  confirmedAt: string | null;
  readyAt: string | null;
  collectedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: "buyer" | "shop" | "system" | "admin" | null;
  cancellationReason: string | null;
  /** YYYY-MM-DD. */
  collectBy: string | null;
  /** When the shop closes that day ("17:30"), if it says. */
  collectCloses: string | null;
  /** Other days the buyer can move the pickup to; empty once it can't change. */
  otherDays: CollectDay[];
  /** Who collects, as typed at checkout. */
  buyerName: string;
  /** Only known on the buyer's phone, once they're at the shop (pickupCodeCache). */
  pickupCode: string | null;
  payment: PaymentKey;
  /** How it was paid at the counter, once collected. */
  paidWith: PaymentKey | null;
  total: number;
  note: string | null;
  items: BuyerOrderItem[];
  shop: {
    id: string;
    ownerId: string;
    name: string;
    logo: string | null;
    verified: boolean;
    marketName: string | null;
    category: string | null;
    address: string | null;
    phone: string | null;
    location: { lat: number; lng: number } | null;
    /** "Open until 17:30". */
    hours: string | null;
  };
  /** The shop's stars, and the ones each item got (the buyer may skip items). */
  review: { rating: number; comment: string; tags: string[]; items: { productId: string; rating: number }[] } | null;
  /** The buyer's open report about this order, if any. */
  report: { id: string; createdAt: string } | null;
}

const SELECT = {
  id: true,
  status: true,
  deliveryMethod: true,
  createdAt: true,
  confirmBy: true,
  confirmedAt: true,
  readyAt: true,
  collectedAt: true,
  cancelledAt: true,
  cancelledBy: true,
  cancellationReason: true,
  collectBy: true,
  paymentMethod: true,
  collectedPaymentMethod: true,
  total: true,
  notes: true,
  customerName: true,
  customer: { select: { firstName: true, lastName: true } },
  updatedAt: true,
  items: {
    select: {
      productId: true,
      variantId: true,
      productName: true,
      quantity: true,
      unitPrice: true,
      variantLabel: true,
      variant: { select: { options: true, label: true } },
      product: { select: { slug: true, imagesUrl: true } },
    },
  },
  shop: {
    select: {
      id: true,
      ownerId: true,
      name: true,
      status: true,
      profileImageUrl: true,
      physicalAddress: true,
      contactPhone: true,
      latitude: true,
      longitude: true,
      ...HOURS_SELECT,
      specialties: true,
      location: { select: { name: true } },
    },
  },
  reviews: { select: { rating: true, comment: true, tags: true, items: { select: { productId: true, rating: true } } }, take: 1 },
  reports: { where: { status: "Open" }, select: { id: true, createdAt: true, reporterId: true }, orderBy: { createdAt: "desc" } },
} satisfies Prisma.OrderSelect;

function iso(d: Date | null) {
  return d ? d.toISOString() : null;
}

export async function loadBuyerOrders(customerId: string, filter: { ids?: string[] } = {}): Promise<BuyerOrder[]> {
  const rows = await prisma.order.findMany({
    where: { customerId, ...(filter.ids ? { id: { in: filter.ids } } : {}) },
    select: SELECT,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const availability = await getShopsAvailability(rows.map((r) => r.shop.id));
  return rows.map((o): BuyerOrder => {
    const a = availability.get(o.shop.id);
    const hours = hoursOf(o.shop);
    const collectBy = o.collectBy ? dayKey(o.collectBy) : null;
    const canChangeDay = o.deliveryMethod === "Pickup" && (CAN_CHANGE_DAY as readonly string[]).includes(o.status);
    const report = o.reports.find((r) => r.reporterId === customerId);
    return {
      id: o.id,
      status: STATUS[o.status],
      method: o.deliveryMethod === "Pickup" ? "pickup" : "delivery",
      createdAt: o.createdAt.toISOString(),
      confirmBy: iso(o.confirmBy),
      confirmedAt: iso(o.confirmedAt),
      readyAt: iso(o.readyAt),
      // Older orders were closed by the buyer confirming; the last update is when.
      collectedAt: iso(o.collectedAt ?? (o.status === "Completed" || (o.status === "Delivered" && o.deliveryMethod === "Pickup") ? o.updatedAt : null)),
      cancelledAt: iso(o.cancelledAt),
      cancelledBy: o.cancelledBy ? (o.cancelledBy.toLowerCase() as BuyerOrder["cancelledBy"]) : null,
      cancellationReason: o.cancellationReason,
      collectBy,
      collectCloses: collectBy ? closesOn(hours, collectBy) : null,
      otherDays: canChangeDay ? otherDays(hours, collectBy) : [],
      buyerName: o.customerName?.trim() || `${o.customer.firstName} ${o.customer.lastName}`.trim(),
        // Stored hashed; the buyer gets it once, when they tap "I'm at the shop".
        pickupCode: null,
      payment: PAYMENT[o.paymentMethod],
      paidWith: o.collectedPaymentMethod ? PAYMENT[o.collectedPaymentMethod] : null,
      total: Number(o.total),
      note: o.notes,
      items: o.items.map((i) => {
        const options = Array.isArray(i.variant?.options) ? (i.variant.options as { name: string; value: string }[]) : [];
        return {
          productId: i.productId,
          variantId: i.variantId,
          slug: i.product.slug,
          name: i.productName,
          photo: i.product.imagesUrl[0] ?? null,
          variantText: i.variantLabel ? variantText(options, i.variantLabel) : null,
          quantity: i.quantity,
          unitPrice: Number(i.unitPrice),
        };
      }),
      shop: {
        id: o.shop.id,
        ownerId: o.shop.ownerId,
        name: o.shop.name,
        logo: o.shop.profileImageUrl || null,
        verified: o.shop.status === "Verified",
        marketName: o.shop.location?.name ?? null,
        category: mainCategory(o.shop.specialties),
        // The same rules as the storefront: hidden while the shop may not show them.
        address: a?.canViewLocation ? o.shop.physicalAddress || null : null,
        phone: a?.canViewContact ? o.shop.contactPhone || null : null,
        location: a?.canViewLocation && o.shop.latitude !== null && o.shop.longitude !== null ? { lat: o.shop.latitude, lng: o.shop.longitude } : null,
        hours: a?.trading ? (shopStatus(hours.week, hours.specials)?.label ?? null) : null,
      },
      review: o.reviews[0] ? { rating: o.reviews[0].rating, comment: o.reviews[0].comment ?? "", tags: o.reviews[0].tags, items: o.reviews[0].items } : null,
      report: report ? { id: report.id, createdAt: report.createdAt.toISOString() } : null,
    };
  });
}
