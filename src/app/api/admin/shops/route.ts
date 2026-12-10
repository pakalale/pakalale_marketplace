import { NextRequest, NextResponse } from "next/server";
import { Prisma, ShopStatus, ShopVerificationAction } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logAdminAction, requireAdmin } from "@/lib/adminAuth";
import { csvNextResponse } from "@/lib/csvExport";
import { createNotification } from "@/lib/notifications";
import { invalidateCache } from "@/lib/cache";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUS_MAP: Record<string, ShopStatus> = { pending: ShopStatus.Pending, verified: ShopStatus.Verified, rejected: ShopStatus.Rejected, suspended: ShopStatus.Suspended };
const HISTORY_ACTION: Record<string, ShopVerificationAction> = {
  verify: ShopVerificationAction.Verified,
  reject: ShopVerificationAction.Rejected,
  requestInfo: ShopVerificationAction.InfoRequested,
  suspend: ShopVerificationAction.Suspended,
  reinstate: ShopVerificationAction.Reinstated,
};

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "shops:read");
    if (auth.response) return auth.response;
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const search = (searchParams.get("search") || "").trim();
    const format = searchParams.get("format");
    const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
    const requestedLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const page = Number.isFinite(requestedPage) ? Math.max(1, requestedPage) : 1;
    const limit = Number.isFinite(requestedLimit) ? Math.min(100, Math.max(1, requestedLimit)) : 20;
    const status = statusParam && statusParam !== "all" ? STATUS_MAP[statusParam] : undefined;
    const where: Prisma.ShopWhereInput = {
      ...(status ? { status } : {}),
      ...(search ? { OR: [
        { name: { contains: search, mode: "insensitive" } },
        { location: { is: { slug: { contains: search, mode: "insensitive" } } } },
        { contactEmail: { contains: search, mode: "insensitive" } },
        { contactPhone: { contains: search, mode: "insensitive" } },
        { owner: { is: { OR: [
          { firstName: { contains: search, mode: "insensitive" } },
          { lastName: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
        ] } } },
      ] } : {}),
    };
    const [totalAll, verifiedCount, pendingCount, rejectedCount, suspendedCount, total, shops] = await Promise.all([
      prisma.shop.count(),
      prisma.shop.count({ where: { status: "Verified" } }),
      prisma.shop.count({ where: { status: "Pending" } }),
      prisma.shop.count({ where: { status: "Rejected" } }),
      prisma.shop.count({ where: { status: "Suspended" } }),
      prisma.shop.count({ where }),
      prisma.shop.findMany({
        where,
        orderBy: { createdAt: "desc" },
        ...(format === "csv" ? {} : { skip: (page - 1) * limit, take: limit }),
        include: {
          owner: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
          location: { select: { slug: true } },
          verificationHistory: { orderBy: { createdAt: "desc" } },
          _count: { select: { products: true } },
        },
      }),
    ]);
    const mapped = shops.map((shop) => ({
      id: shop.id,
      name: shop.name,
      description: shop.description,
      ownerId: shop.ownerId,
      ownerName: `${shop.owner.firstName} ${shop.owner.lastName}`.trim() || "Unknown",
      ownerEmail: shop.owner.email || shop.contactEmail,
      ownerPhone: shop.owner.phone || shop.contactPhone,
      contact: { phone: shop.contactPhone, email: shop.contactEmail, whatsapp: shop.contactWhatsapp || undefined },
      locationId: shop.location?.slug || shop.locationId || "",
      physicalAddress: shop.physicalAddress || "",
      businessRegistrationNumber: shop.businessRegistrationNumber || "",
      status: shop.status.toLowerCase(),
      profileImage: shop.profileImageUrl || "",
      coverImage: shop.coverImageUrl || "",
      specialties: shop.specialties,
      rating: shop.rating === null ? 0 : Number(shop.rating),
      totalReviews: shop.totalReviews,
      totalSales: shop.totalSales,
      totalRevenue: Number(shop.totalRevenue),
      productCount: shop._count.products,
      verificationDocuments: shop.verificationDocuments,
      verificationNotes: shop.verificationNotes,
      infoRequestMessage: shop.infoRequestMessage,
      infoRequestedAt: shop.infoRequestedAt,
      rejectedReason: shop.rejectedReason,
      suspendedReason: shop.suspendedReason,
      suspendedAt: shop.suspendedAt,
      verifiedAt: shop.verifiedAt,
      verificationHistory: shop.verificationHistory.map((entry) => ({ action: entry.action.toLowerCase(), note: entry.note, adminId: entry.adminId, adminName: entry.adminName, timestamp: entry.createdAt })),
      createdAt: shop.createdAt,
      updatedAt: shop.updatedAt,
    }));
    if (format === "csv") {
      return csvNextResponse(
        `pakalale-shops-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Shop ID", "Name", "Owner", "Owner Email", "Phone", "Location", "Physical Address", "Reg Number", "Status", "Products", "Sales", "Revenue (ZMW)", "Submitted At"],
        mapped.map((shop) => [shop.id, shop.name, shop.ownerName, shop.ownerEmail, shop.ownerPhone, shop.locationId, shop.physicalAddress, shop.businessRegistrationNumber, shop.status, shop.productCount, shop.totalSales, shop.totalRevenue, new Date(shop.createdAt).toISOString()]),
      );
    }
    return NextResponse.json({
      summary: { totalShops: totalAll, verifiedShops: verifiedCount, pendingShops: pendingCount, rejectedShops: rejectedCount, suspendedShops: suspendedCount },
      shops: mapped,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    console.error("Admin shops GET error:", error);
    return NextResponse.json({ error: "Failed to fetch shops" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdmin(request, "shops:write");
    if (auth.response) return auth.response;
    const body = await request.json();
    const { shopId, action, reason, notes } = body;
    if (typeof shopId !== "string" || !UUID_PATTERN.test(shopId) || typeof action !== "string") {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    const shop = await prisma.shop.findUnique({ where: { id: shopId }, select: { id: true, ownerId: true, name: true, status: true, verifiedAt: true, updatedAt: true, verificationDocuments: true } });
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    const now = new Date();
    const REQUIRED_VERIFICATION_DOCS = ["businessLicense", "taxCertificate", "nationalId"];
    if (action === "verify") {
      const docs = shop.verificationDocuments as unknown as Record<string, unknown> | null;
      const missingDocs = REQUIRED_VERIFICATION_DOCS.filter((key) => {
        const value = docs?.[key];
        return !(typeof value === "string" && value.trim().length > 0);
      });
      if (missingDocs.length > 0) {
        return NextResponse.json({ error: `Missing required verification documents: ${missingDocs.join(", ")}` }, { status: 400 });
      }
    }
    let status: ShopStatus | undefined;
    let notification: { title: string; message: string } | undefined;
    let historyNote: string | undefined;
    let actionName = "";
    let updateData: Prisma.ShopUncheckedUpdateInput = {};
    if (action === "verify") {
      status = ShopStatus.Verified;
      updateData = { status, verifiedAt: now, rejectedReason: null, suspendedReason: null, suspendedAt: null, ...(notes ? { verificationNotes: notes } : {}) };
      historyNote = typeof notes === "string" ? notes : undefined;
      actionName = "shop.verify";
      notification = { title: "Shop Verified", message: `Congratulations! ${shop.name} has been verified and is now live on Pakalale Marketplace.` };
    } else if (action === "reject") {
      const rejectReason = typeof reason === "string" && reason ? reason : "Documents did not meet requirements";
      status = ShopStatus.Rejected;
      updateData = { status, rejectedReason: rejectReason, ...(notes ? { verificationNotes: notes } : {}) };
      historyNote = rejectReason;
      actionName = "shop.reject";
      notification = { title: "Shop Verification Update", message: `Your verification application for ${shop.name} was rejected: ${rejectReason}` };
    } else if (action === "requestInfo") {
      const message = typeof reason === "string" && reason ? reason : typeof notes === "string" && notes ? notes : "Please upload clearer business registration and ID documents.";
      updateData = { infoRequestMessage: message, infoRequestedAt: now, verificationNotes: message };
      historyNote = message;
      actionName = "shop.request_info";
      notification = { title: "Additional Verification Info Requested", message: `Admin requested more information for ${shop.name}: ${message}` };
    } else if (action === "suspend") {
      const suspendReason = typeof reason === "string" && reason ? reason : "Suspended by platform administration";
      status = ShopStatus.Suspended;
      updateData = { status, suspendedAt: now, suspendedReason: suspendReason };
      historyNote = suspendReason;
      actionName = "shop.suspend";
      notification = { title: "Shop Suspended", message: `${shop.name} has been suspended: ${suspendReason}` };
    } else if (action === "reinstate") {
      status = ShopStatus.Verified;
      updateData = { status, suspendedAt: null, suspendedReason: null, verifiedAt: shop.verifiedAt || now };
      historyNote = typeof notes === "string" && notes ? notes : "Shop reinstated by administrator";
      actionName = "shop.reinstate";
      notification = { title: "Shop Reinstated", message: `${shop.name} has been reinstated and is active on Pakalale Marketplace.` };
    } else if (action === "updateDocuments") {
      updateData = {
        ...(body.documents === undefined ? {} : { verificationDocuments: JSON.parse(JSON.stringify(body.documents)) as Prisma.InputJsonValue }),
        ...(typeof notes === "string" ? { verificationNotes: notes } : {}),
      };
      actionName = "shop.documents.update";
    } else {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.shop.update({ where: { id: shop.id }, data: updateData });
      if (action !== "updateDocuments") {
        await tx.shopVerificationHistory.create({
          data: { shopId: shop.id, action: HISTORY_ACTION[action], note: historyNote, adminId: auth.admin.id, adminName: `${auth.admin.firstName} ${auth.admin.lastName}`.trim() || auth.admin.email },
        });
      }
    });
    invalidateCache("shops:");
    invalidateCache(`shop:${shop.id}`);
    if (notification) {
      await createNotification({ userId: shop.ownerId, type: "shop", title: notification.title, message: notification.message, actionUrl: "/shop/settings", relatedId: shop.id });
    }
    await logAdminAction({ admin: auth.admin, action: actionName, targetType: "shop", targetId: shop.id, targetLabel: shop.name, details: { reason, notes } });
    return NextResponse.json({ success: true, status: status?.toLowerCase(), updatedAt: now.getTime() });
  } catch (error) {
    console.error("Admin shops PUT error:", error);
    return NextResponse.json({ error: "Failed to update shop" }, { status: 500 });
  }
}
