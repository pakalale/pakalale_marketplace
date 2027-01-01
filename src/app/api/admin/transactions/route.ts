import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { classifyOrderTransaction, getPendingTransactionStage, getPlatformRates } from "@/lib/adminTransactions";
import { csvNextResponse } from "@/lib/csvExport";
import { emitOrderStatusChanged } from "@/lib/orderRealtime";
import { restockOrder } from "@/lib/orderFlow";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Build the proof an admin reviews before approving a settlement. */
function buildSettlementProof(order: {
  status: string;
  deliveryMethod: string;
  delivery?: { stage?: string; deliveredAt?: Date | null; trackingUrl?: string | null; externalId?: string | null } | null;
  pickupCode?: string | null;
  pickupCodeAttempts?: number;
  collectedAt?: Date | null;
  handedOverById?: string | null;
  customer: { firstName: string; lastName: string; email: string; phone?: string | null };
  shop: { name: string; ownerId?: string | null; contactPhone?: string | null },
}) {
  const isPickup = order.deliveryMethod.toLowerCase() === "pickup";
  const isDelivered = isPickup ? order.collectedAt != null : order.delivery?.stage === "delivered";

  return {
    orderStatus: order.status,
    deliveryMethod: order.deliveryMethod,
    customer: {
      name: `${order.customer.firstName} ${order.customer.lastName}`.trim(),
      email: order.customer.email,
      phone: order.customer.phone || "",
    },
    shop: {
      name: order.shop.name,
      ownerId: order.shop.ownerId,
    },
    proof: {
      collected: isDelivered,
      collectedAt: isDelivered ? (order.collectedAt || order.delivery?.deliveredAt)?.toISOString() || null : null,
      ...(isPickup && order.pickupCode ? {
        codeExists: true,
        codeAttempts: order.pickupCodeAttempts ?? 0,
        codeVerified: Boolean(order.collectedAt && order.handedOverById && order.pickupCode),
        handedOverBy: order.handedOverById ? (order.handedOverById === order.shop.ownerId ? "shop owner" : "admin") : null,
      } : {}),
      ...(order.delivery ? {
        deliveryStage: order.delivery.stage,
        deliveredAt: order.delivery.deliveredAt?.toISOString() || null,
        trackingUrl: order.delivery.trackingUrl,
        externalId: order.delivery.externalId,
      } : {}),
    },
    escrow: {
      status: order.status,
    },
  };
}

function hasSettlementProof(order: {
  deliveryMethod: string;
  pickupCode?: string | null;
  collectedAt?: Date | null;
  handedOverById?: string | null;
  delivery?: { stage?: string; deliveredAt?: Date | null } | null;
}) {
  if (order.deliveryMethod.toLowerCase() === "pickup") {
    return Boolean(order.pickupCode && order.collectedAt && order.handedOverById);
  }
  return order.delivery?.stage === "delivered" && order.delivery.deliveredAt != null;
}

const STATUS_TO_API = {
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
} as const;
export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "transactions:read");
    if (auth.response) return auth.response;
    const { searchParams } = new URL(request.url);
    const search = (searchParams.get("search") || "").trim().toLowerCase();
    const statusFilter = searchParams.get("status") || "all";
    const paymentFilter = searchParams.get("paymentMethod") || "all";
    const dateFrom = searchParams.get("dateFrom");
    const dateTo = searchParams.get("dateTo");
    const format = searchParams.get("format");
    const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 20;
    const rates = await getPlatformRates();
    const createdAt: Prisma.DateTimeFilter = {};
    if (dateFrom && !Number.isNaN(new Date(dateFrom).getTime())) createdAt.gte = new Date(dateFrom);
    if (dateTo && !Number.isNaN(new Date(dateTo).getTime())) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      createdAt.lte = end;
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 6);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const periodStart = weekStart < monthStart ? weekStart : monthStart;

    const [orders, periodOrders] = await Promise.all([
      prisma.order.findMany({
        where: Object.keys(createdAt).length
          ? {
              OR: [
                { status: "Cancelled", cancelledAt: createdAt },
                { status: "Cancelled", cancelledAt: null, createdAt },
                { status: { not: "Cancelled" }, createdAt },
              ],
            }
          : {},
        orderBy: { createdAt: "desc" },
        include: {
          customer: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          shop: { select: { id: true, name: true, locationId: true, location: { select: { slug: true } } } },
          items: { include: { product: { select: { name: true, category: true } } } },
          escrow: true,
          delivery: true,
        },
      }),
      prisma.order.findMany({
        where: {
          OR: [
            { status: "Cancelled", cancelledAt: { gte: periodStart, lte: now } },
            { status: "Cancelled", cancelledAt: null, createdAt: { gte: periodStart, lte: now } },
            { status: { not: "Cancelled" }, createdAt: { gte: periodStart, lte: now } },
          ],
        },
        select: { status: true, createdAt: true, cancelledAt: true, total: true },
      }),
    ]);
    const periodTotals = {
      today: { count: 0, amount: 0 },
      last7Days: { count: 0, amount: 0 },
      thisMonth: { count: 0, amount: 0 },
    };
    for (const order of periodOrders) {
      const amount = Number(order.total);
      const transactionAt = order.status === "Cancelled" ? order.cancelledAt || order.createdAt : order.createdAt;
      if (transactionAt >= todayStart) {
        periodTotals.today.count += 1;
        periodTotals.today.amount += amount;
      }
      if (transactionAt >= weekStart) {
        periodTotals.last7Days.count += 1;
        periodTotals.last7Days.amount += amount;
      }
      if (transactionAt >= monthStart) {
        periodTotals.thisMonth.count += 1;
        periodTotals.thisMonth.amount += amount;
      }
    }
    for (const totals of Object.values(periodTotals)) {
      totals.amount = Math.round(totals.amount * 100) / 100;
    }

    let totalValue = 0;
    let successfulCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let refundedCount = 0;
    const enriched = orders.map((order) => {
      const c = classifyOrderTransaction(order, rates.commissionRate);
      if (c.txStatus === "successful") {
        successfulCount += 1;
        totalValue += c.totalAmount;
      } else if (c.txStatus === "pending") {
        pendingCount += 1;
        totalValue += c.totalAmount;
      } else if (c.txStatus === "failed") {
        failedCount += 1;
      } else if (c.txStatus === "refunded") {
        refundedCount += 1;
      }

      const items = (order.items || []).map((item) => {
        return {
          productId: item.productId,
          productName: item.product.name,
          category: item.product.category,
          quantity: item.quantity,
          price: Number(item.unitPrice),
        };
      });

      const idStr = order.id;
      const reference = order.escrow?.reference || `TXN-${idStr.slice(-8).toUpperCase()}`;
      const pendingStage = c.txStatus === "pending" ? getPendingTransactionStage(order) : null;
      const pendingPartyName = pendingStage
        ? pendingStage.party === "shop"
          ? order.shop.name || "Name unavailable"
          : pendingStage.party === "customer"
            ? `${order.customer.firstName} ${order.customer.lastName}`.trim() || "Name unavailable"
            : order.deliveryAgentName || "Name unavailable"
        : undefined;
      const failureParty = c.txStatus !== "failed"
        ? undefined
        : order.paymentStatus === "Failed" ? "payment" : "unknown";
      const failurePartyName = failureParty === "payment" ? "Payment provider" : undefined;
      const failureReason = c.txStatus !== "failed"
        ? undefined
        : order.cancellationReason ||
          order.adminNotes ||
          (order.paymentStatus === "Failed"
            ? "Payment was marked failed, but no provider failure detail was recorded."
            : "This order was cancelled before a reason was recorded.");
      const transactionAt = order.status === "Cancelled" ? order.cancelledAt || order.createdAt : order.createdAt;
      const settlementProof = c.txStatus === "successful" ? buildSettlementProof(order) : null;

      return {
        id: order.id,
        reference,
        buyerId: order.customerId,
        buyerName: `${order.customer.firstName} ${order.customer.lastName}`.trim() || "Customer",
        buyerEmail: order.customer.email,
        buyerPhone: order.customerPhone || order.customer.phone || "",
        shopId: order.shopId,
        shopName: order.shop.name || "Shop",
        shopLocation: order.shop.location?.slug || order.shop.locationId || "",
        items,
        itemSummary: items.map((i) => `${i.productName} x${i.quantity}`).join(", "),
        subtotal: c.goodsAmount,
        deliveryFee: c.deliveryFee,
        amount: c.totalAmount,
        commission: c.commission,
        shopPayout: c.shopPayout,
        paymentMethod: c.paymentMethod,
        status: c.txStatus,
        pendingStage: pendingStage?.stage,
        pendingParty: pendingStage?.party,
        pendingPartyName,
        pendingReason: pendingStage?.reason,
        failureParty,
        failurePartyName,
        failureReason,
        cancellationReason: order.cancellationReason || "",
        cancelledAt: order.cancelledAt,
        orderStatus: STATUS_TO_API[order.status],
        escrowStatus: order.escrow?.status.toLowerCase() || "none",
        heldAt: order.escrow?.heldAt,
        releasedAt: order.escrow?.releasedAt,
        refundedAt: order.escrow?.refundedAt,
        deliveryMethod: order.deliveryMethod.toLowerCase(),
        deliveryAddress: order.deliveryAddress || "",
        adminNotes: order.adminNotes || "",
        createdAt: order.createdAt,
        transactionAt,
        settlementProof,
        updatedAt: order.updatedAt,
      };
    });
    const filtered = enriched.filter((transaction) => {
      if (statusFilter !== "all" && transaction.status !== statusFilter) return false;
      if (paymentFilter !== "all" && transaction.paymentMethod !== paymentFilter) return false;
      if (search && !`${transaction.id} ${transaction.reference} ${transaction.buyerName} ${transaction.buyerEmail} ${transaction.shopName} ${transaction.itemSummary}`.toLowerCase().includes(search)) return false;
      return true;
    }).sort((a, b) => new Date(b.transactionAt).getTime() - new Date(a.transactionAt).getTime());
    if (format === "csv") {
      return csvNextResponse(
        `pakalale-transactions-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          "Reference",
          "Order ID",
          "Buyer",
          "Buyer Email",
          "Shop",
          "Items",
          "Amount (ZMW)",
          "Commission (ZMW)",
          "Payment Method",
          "Tx Status",
          "Pending Stage",
          "Responsible Side",
          "Pending Reason",
          "Failure Side",
          "Failure Reason",
          "Cancellation Reason",
          "Cancelled At",
          "Order Status",
          "Escrow Status",
          "Created At",
          "Transaction Date",
        ],
        filtered.map((tx) => [
          tx.reference,
          tx.id,
          tx.buyerName,
          tx.buyerEmail,
          tx.shopName,
          tx.itemSummary,
          tx.amount,
          tx.commission,
          tx.paymentMethod,
          tx.status,
          tx.pendingStage || "",
          tx.pendingParty
            ? `${tx.pendingParty}: ${tx.pendingPartyName || ""}`
            : "",
          tx.pendingReason || "",
          tx.failureParty || "",
          tx.failureReason || "",
          tx.cancellationReason,
          tx.cancelledAt ? new Date(tx.cancelledAt).toISOString() : "",
          tx.orderStatus,
          tx.escrowStatus,
          new Date(tx.createdAt).toISOString(),
          new Date(tx.transactionAt).toISOString(),
        ])
      );
    }
    return NextResponse.json({
      summary: {
        totalValue: Math.round(totalValue * 100) / 100,
        totalCount: orders.length,
        successfulCount,
        pendingCount,
        failedCount,
        refundedCount,
        periods: periodTotals,
      },
      transactions: filtered.slice((page - 1) * limit, page * limit),
      total: filtered.length,
      page,
      totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
    });
  } catch (error) {
    console.error("Admin transactions GET error:", error);
    return NextResponse.json({ error: "Failed to fetch transactions" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "transactions:write");
    if (auth.response) return auth.response;
    const body = await request.json();
    const { orderId, action, note } = body;
    if (typeof orderId !== "string" || !UUID_PATTERN.test(orderId) || typeof action !== "string") {
      return NextResponse.json({ error: "orderId and action are required" }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        escrow: true,
        items: true,
        shop: { select: { ownerId: true, name: true, contactPhone: true } },
        customer: { select: { firstName: true, lastName: true, email: true, phone: true } },
        delivery: true,
      },
    });
    if (!order) return NextResponse.json({ error: "Transaction not found" }, { status: 404 });

    if (action === "refund") {
      const cancelledAt = order.cancelledAt || new Date();
      const paymentReceived = order.paymentStatus === "Paid" || order.escrow?.status === "Held" || order.escrow?.status === "Released" || order.collectedAt !== null;
      const goodsHandedOver = order.collectedAt !== null || ["DeliveryInProgress", "Delivered", "Completed"].includes(order.status);
      const cancellationReason = typeof note === "string" && note.trim()
        ? note.trim().slice(0, 500)
        : order.cancellationReason || "Refunded by an administrator";
      const changed = await prisma.$transaction(async (tx) => {
        const moved = await tx.order.updateMany({
          where: { id: order.id, status: order.status },
          data: {
            ...(paymentReceived ? { paymentStatus: "Refunded" } : {}),
            status: "Cancelled",
            cancelledAt,
            cancellationReason,
            ...(typeof note === "string" ? { adminNotes: note } : {}),
          },
        });
        if (moved.count !== 1) return false;
        if (paymentReceived) {
          if (order.escrow) {
            await tx.orderEscrow.updateMany({
              where: { orderId, status: { in: ["Held", "Released", "Cash"] } },
              data: { status: "Refunded", refundedAt: cancelledAt },
            });
          } else {
            await tx.orderEscrow.create({ data: { orderId, status: "Refunded", amount: order.total, goodsAmount: order.subtotal, deliveryFee: order.deliveryFee, refundedAt: cancelledAt } });
          }
        }
        if (!goodsHandedOver) await restockOrder(tx, order, cancelledAt);
        return true;
      });
      if (!changed) return NextResponse.json({ error: "This order changed just now. Look again." }, { status: 409 });

      emitOrderStatusChanged({
        orderId: order.id,
        customerId: order.customerId,
        shopOwnerId: order.shop.ownerId,
        status: "cancelled",
        previousStatus: STATUS_TO_API[order.status],
        deliveryMethod: order.deliveryMethod.toLowerCase(),
      });

      await logAdminAction({ admin: auth.admin, action: "order.refund", targetType: "order", targetId: order.id, targetLabel: order.escrow?.reference || order.id, details: { note, amount: Number(order.total) } });
      return NextResponse.json({ success: true });
    }

    if (action === "release_escrow") {
      // Legacy action. An order must be fully completed (customer or shop
      // confirmed) before escrow can be released — a delivery agent or admin
      // marking "delivered" is not enough, because payment must be verified
      // and the handover must have happened.
      if (!["Completed"].includes(order.status)) {
        return NextResponse.json({ error: "An order must be completed before escrow can be released", status: 409 });
      }
      if (!hasSettlementProof(order)) {
        return NextResponse.json({ error: "Fulfillment proof is required before settlement", code: "SETTLEMENT_PROOF_REQUIRED" }, { status: 409 });
      }
      if (order.paymentMethod === "AirtelMoney" && order.paymentStatus !== "Paid") {
        return NextResponse.json(
          { error: "Payment has not been verified; escrow cannot be released", code: "PAYMENT_NOT_VERIFIED" },
          { status: 409 }
        );
      }
      if (order.escrow?.status !== "Held" && order.escrow?.status !== "Cash") {
        return NextResponse.json({ error: "This transaction has no releasable escrow" }, { status: 409 });
      }
      if (order.escrow.status === "Cash" && !(typeof note === "string" && note.trim())) {
        return NextResponse.json({ error: "A note confirming cash collection is required" }, { status: 400 });
      }

      await prisma.$transaction(async (tx) => {
        if (order.escrow?.status === "Held") {
          await tx.orderEscrow.updateMany({ where: { orderId, status: "Held" }, data: { status: "Released", shopPayout: order.escrow.goodsAmount, courierPayout: order.escrow.deliveryFee, releasedAt: new Date() } });
        } else if (order.escrow?.status === "Cash") {
          await tx.orderEscrow.updateMany({ where: { orderId, status: "Cash", releasedAt: null }, data: { releasedAt: new Date() } });
        }
        await tx.order.update({ where: { id: order.id }, data: { paymentStatus: "Paid", ...(typeof note === "string" ? { adminNotes: note } : {}) } });
      });

      emitOrderStatusChanged({
        orderId: order.id,
        customerId: order.customerId,
        shopOwnerId: order.shop.ownerId,
        status: STATUS_TO_API[order.status],
        previousStatus: STATUS_TO_API[order.status],
        deliveryMethod: order.deliveryMethod.toLowerCase(),
      });

      await logAdminAction({ admin: auth.admin, action: "order.release_escrow", targetType: "order", targetId: order.id, targetLabel: order.escrow?.reference || order.id, details: { note, amount: Number(order.total) } });
      return NextResponse.json({ success: true });
    }

    if (action === "approve_settlement") {
      // Admin reviews the proof and approves the settlement. Money is released
      // to the shop and, where relevant, the delivery partner.
      if (!["Completed"].includes(order.status)) {
        return NextResponse.json({ error: "Only completed orders can be settled", status: 409 });
      }
      if (!hasSettlementProof(order)) {
        return NextResponse.json({ error: "Fulfillment proof is required before settlement", code: "SETTLEMENT_PROOF_REQUIRED" }, { status: 409 });
      }
      if (order.escrow?.status !== "Held" && order.escrow?.status !== "Cash") {
        return NextResponse.json({ error: "This order has no escrow to settle", status: 409 });
      }
      if (order.escrow.status === "Cash" && !(typeof note === "string" && note.trim())) {
        return NextResponse.json({ error: "A settlement note is required for cash orders", status: 400 });
      }

      const proof = buildSettlementProof(order);

      await prisma.$transaction(async (tx) => {
        if (order.escrow?.status === "Held") {
          await tx.orderEscrow.updateMany({
            where: { orderId, status: "Held" },
            data: { status: "Released", shopPayout: order.escrow.goodsAmount, courierPayout: order.escrow.deliveryFee, releasedAt: new Date() },
          });
        } else if (order.escrow?.status === "Cash") {
          await tx.orderEscrow.updateMany({ where: { orderId, status: "Cash", releasedAt: null }, data: { releasedAt: new Date() } });
        }
        await tx.order.update({
          where: { id: order.id },
          data: { paymentStatus: "Paid", ...(typeof note === "string" ? { adminNotes: note } : {}) },
        });
      });

      await logAdminAction({
        admin: auth.admin,
        action: "order.approve_settlement",
        targetType: "order",
        targetId: order.id,
        targetLabel: order.escrow?.reference || order.id,
        details: { note, amount: Number(order.total), proof },
      });
      return NextResponse.json({ success: true, proof });
    }

    if (action === "add_note") {
      const adminNotes = typeof note === "string" ? note : "";
      await prisma.order.update({ where: { id: order.id }, data: { adminNotes } });
      await logAdminAction({ admin: auth.admin, action: "order.add_note", targetType: "order", targetId: order.id, targetLabel: order.escrow?.reference || order.id, details: { note: adminNotes } });
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Admin transactions PUT error:", error);
    return NextResponse.json({ error: "Failed to update transaction" }, { status: 500 });
  }
}