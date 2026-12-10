import { prisma } from "@/lib/prisma";
import { normalizeOrderStatus, orderStatusLabel } from "@/lib/orderStatus";

export type NormalizedTxStatus = "successful" | "pending" | "failed" | "refunded";
export type PendingTransactionParty = "shop" | "customer" | "courier";

export interface PendingTransactionStage {
  stage: string;
  party: PendingTransactionParty;
  reason: string;
}

export function getPendingTransactionStage(order: {
  status?: string;
  paymentStatus?: string | null;
  deliveryMethod?: string;
  delivery?: { error?: string; errorMessage?: string | null; stage?: string } | null;
}): PendingTransactionStage {
  if (normalizedValue(order.paymentStatus) === "pending") {
    return {
      stage: "Payment confirmation pending",
      party: "customer",
      reason: "Payment confirmation has not been received.",
    };
  }

  const normalizedStatus = normalizeOrderStatus(order.status);
  const statusLabel = orderStatusLabel(normalizedStatus, order.deliveryMethod);
  switch (normalizedStatus) {
    case "order_placed":
      return {
        stage: statusLabel,
        party: "shop",
        reason: "The shop has not confirmed this order yet.",
      };
    case "approved":
      if (normalizedValue(order.deliveryMethod) === "pickup") {
        return {
          stage: statusLabel,
          party: "customer",
          reason: "The customer has not collected the order yet.",
        };
      }
      if (order.delivery?.error || order.delivery?.errorMessage || order.delivery?.stage === "failed") {
        return {
          stage: statusLabel,
          party: "shop",
          reason: order.delivery.error || order.delivery.errorMessage || "Courier booking failed. The shop needs to retry or arrange delivery.",
        };
      }
      return {
        stage: statusLabel,
        party: "courier",
        reason: "A courier has not been assigned yet.",
      };
    case "en_route":
      return {
        stage: "Customer started off",
        party: "customer",
        reason: "The customer is travelling to the shop to collect the order.",
      };
    case "arrived":
      return {
        stage: "Customer at the shop; handover pending",
        party: "shop",
        reason: "The shop has not marked the goods as handed over yet.",
      };
    case "agent_assigned":
      return {
        stage: statusLabel,
        party: "courier",
        reason: "The courier has not picked up the order yet.",
      };
    case "delivery_in_progress":
      return {
        stage: statusLabel,
        party: "courier",
        reason: "The courier is still delivering the order.",
      };
    case "delivered":
      return {
        stage: statusLabel,
        party: "customer",
        reason: "The customer has not confirmed receipt yet.",
      };
    default:
      return {
        stage: statusLabel,
        party: "customer",
        reason: "The payment or order status has not been confirmed.",
      };
  }
}

function normalizedValue(value: string | null | undefined) {
  return value?.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
}

type NumericValue = number | { toString(): string } | null | undefined;

function numericValue(value: NumericValue) {
  return value == null ? undefined : Number(value);
}

export async function getPlatformRates() {
  const cfg = await prisma.platformConfig.findUnique({ where: { key: "default" } });
  return {
    commissionRate: cfg ? Number(cfg.commissionRate) : 0,
    serviceFeeFlat: cfg ? Number(cfg.serviceFeeFlat) : 0,
    defaultLaunchLocationSlug: cfg?.defaultLaunchLocationSlug ?? "cbd",
  };
}

/**
 * Classifies an Order document into a financial transaction status, using
 * explicit `paymentStatus`, `escrow.status`, and `status` consistently across
 * Dashboard, Transactions, and Revenue.
 */
export function classifyOrderTransaction(order: {
  status?: string;
  paymentStatus?: string | null;
  paymentMethod?: string;
  total?: NumericValue;
  subtotal?: NumericValue;
  deliveryFee?: NumericValue;
  commissionAmount?: NumericValue;
  commissionRate?: NumericValue;
  escrow?: {
    status?: string;
    amount?: NumericValue;
    goodsAmount?: NumericValue;
    deliveryFee?: NumericValue;
    shopPayout?: NumericValue;
    courierPayout?: NumericValue;
    reference?: string | null;
    heldAt?: Date | null;
    releasedAt?: Date | null;
    refundedAt?: Date | null;
  } | null;
}, defaultCommissionRate: number) {
  const orderStatus = normalizedValue(order.status);
  const paymentStatus = normalizedValue(order.paymentStatus);
  const escrowStatus = normalizedValue(order.escrow?.status);
  const subtotal = numericValue(order.subtotal);
  const orderDeliveryFee = numericValue(order.deliveryFee);
  const goodsAmount = numericValue(order.escrow?.goodsAmount) ?? subtotal ?? Math.max(0, (numericValue(order.total) || 0) - (orderDeliveryFee || 0));
  const deliveryFee = numericValue(order.escrow?.deliveryFee) ?? orderDeliveryFee ?? 0;
  const totalAmount = numericValue(order.total) || numericValue(order.escrow?.amount) || goodsAmount + deliveryFee;

  let txStatus: NormalizedTxStatus = "pending";
  if (paymentStatus === "refunded" || escrowStatus === "refunded") {
    txStatus = "refunded";
  } else if (paymentStatus === "failed") {
    txStatus = "failed";
  } else if (orderStatus === "cancelled") {
    txStatus = escrowStatus === "refunded" ? "refunded" : "failed";
  } else if (
    paymentStatus === "paid" ||
    escrowStatus === "released" ||
    orderStatus === "completed" ||
    orderStatus === "delivered"
  ) {
    txStatus = "successful";
  } else {
    txStatus = "pending";
  }

  const rate = numericValue(order.commissionRate) ?? defaultCommissionRate;
  const commission =
    numericValue(order.commissionAmount) ?? Math.round(goodsAmount * rate * 100) / 100;
  const shopPayout =
    numericValue(order.escrow?.shopPayout) ?? Math.max(0, Math.round((goodsAmount - commission) * 100) / 100);

  return {
    txStatus,
    totalAmount,
    goodsAmount,
    deliveryFee,
    commission,
    commissionRate: rate,
    shopPayout,
    paymentMethod: normalizedValue(order.paymentMethod) || "cash",
  };
}
