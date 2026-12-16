import { hasSentDocuments } from "@/lib/shopVerification";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/adminAuth";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "notifications:read");
    if (auth.response) return auth.response;

    const pendingShopWhere = { status: "Pending" as const, infoRequestedAt: null };
    const infoRequestedWhere = { status: "Pending" as const, infoRequestedAt: { not: null } };
    const failedOrderWhere = { paymentStatus: "Failed" as const };
    const heldOrderWhere = {
      escrow: { is: { status: "Held" as const } },
      OR: [{ paymentStatus: null }, { paymentStatus: { not: "Failed" as const } }],
    };
    const suspendedUserWhere = { status: "Suspended" as const };
    const [
      pendingShopCount,
      infoRequestedCount,
      failedOrderCount,
      heldOrderCount,
      suspendedUserCount,
      pendingShops,
      infoRequestedShops,
      recentFailedOrders,
      recentHeldOrders,
      recentSuspendedUsers,
    ] = await Promise.all([
      prisma.shop.count({ where: pendingShopWhere }),
      prisma.shop.count({ where: infoRequestedWhere }),
      prisma.order.count({ where: failedOrderWhere }),
      prisma.order.count({ where: heldOrderWhere }),
      prisma.user.count({ where: suspendedUserWhere }),
      prisma.shop.findMany({
        where: pendingShopWhere,
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, name: true, locationId: true, createdAt: true, verificationDocuments: true },
      }),
      prisma.shop.findMany({
        where: infoRequestedWhere,
        orderBy: { infoRequestedAt: "desc" },
        take: 50,
        select: { id: true, name: true, locationId: true, infoRequestedAt: true },
      }),
      prisma.order.findMany({
        where: { OR: [failedOrderWhere, { status: "Cancelled" }] },
        orderBy: { updatedAt: "desc" },
        take: 50,
        include: { escrow: { select: { reference: true } } },
      }),
      prisma.order.findMany({
        where: heldOrderWhere,
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { escrow: { select: { reference: true } } },
      }),
      prisma.user.findMany({
        where: suspendedUserWhere,
        orderBy: { suspendedAt: "desc" },
        take: 50,
        select: { id: true, firstName: true, lastName: true, email: true, suspendedAt: true },
      }),
    ]);

    const alerts: Array<{
      id: string;
      kind:
        | "shop_verification"
        | "new_shop"
        | "shop_info_requested"
        | "failed_tx"
        | "held_tx"
        | "suspended_user";
      title: string;
      message: string;
      href: string;
      severity: "warning" | "error" | "info";
      timestamp: Date;
    }> = [];

    for (const s of pendingShops) {
      const hasDocs = hasSentDocuments(s.verificationDocuments);
      alerts.push({
        id: `shop-${s.id}`,
        kind: hasDocs ? "shop_verification" : "new_shop",
        title: hasDocs ? "Shop Verification Request" : "New Shop Registered",
        message: `${s.name} (${s.locationId || "No location"}) ${hasDocs ? "submitted verification documents" : "is awaiting documents"}`,
        href: "/admin/shops?status=pending",
        severity: hasDocs ? "warning" : "info",
        timestamp: s.createdAt,
      });
    }

    for (const s of infoRequestedShops) {
      alerts.push({
        id: `shop-info-${s.id}`,
        kind: "shop_info_requested",
        title: "Awaiting Shop Response",
        message: `${s.name} (${s.locationId || "No location"}) has been asked to provide more information`,
        href: "/admin/shops?status=pending",
        severity: "info",
        timestamp: s.infoRequestedAt || new Date(),
      });
    }

    for (const o of recentFailedOrders) {
      alerts.push({
        id: `tx-fail-${o.id}`,
        kind: "failed_tx",
        title: o.paymentStatus === "Failed" ? "Failed Transaction" : "Cancelled Order",
        message: `Order ${o.escrow?.reference || o.id.slice(-6).toUpperCase()} (K${Number(o.total)}) needs review`,
        href: "/admin/transactions",
        severity: "error",
        timestamp: o.updatedAt,
      });
    }

    for (const o of recentHeldOrders) {
      alerts.push({
        id: `tx-held-${o.id}`,
        kind: "held_tx",
        title: "Escrow Held",
        message: `K${Number(o.total)} held in escrow awaiting delivery confirmation`,
        href: "/admin/transactions",
        severity: "info",
        timestamp: o.createdAt,
      });
    }

    for (const u of recentSuspendedUsers) {
      alerts.push({
        id: `user-susp-${u.id}`,
        kind: "suspended_user",
        title: "Suspended Account",
        message: `${u.firstName} ${u.lastName} (${u.email}) is suspended`,
        href: "/admin/users",
        severity: "warning",
        timestamp: u.suspendedAt || new Date(),
      });
    }

    alerts.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return NextResponse.json({
      count:
        pendingShopCount +
        infoRequestedCount +
        failedOrderCount +
        heldOrderCount +
        suspendedUserCount,
      pendingVerifications: pendingShopCount,
      infoRequestedCount,
      failedTransactions: failedOrderCount,
      heldTransactions: heldOrderCount,
      suspendedUsers: suspendedUserCount,
      alerts,
    });
  } catch (error) {
    console.error("Admin notifications error:", error);
    return NextResponse.json({ error: "Failed to load notifications" }, { status: 500 });
  }
}
