import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createNotification } from "@/lib/notifications";
import { getSessionUser } from "@/lib/session";
import { DELIVERY_INTEGRATION_ENABLED } from "@/lib/delivery/config";
import { getDeliverySnapshot } from "@/lib/delivery";
import { emitDeliveryArrived, emitOrderStatusChanged } from "@/lib/orderRealtime";
import { routeFor } from "@/lib/delivery/booking";
import type { DeliverySnapshotInput } from "@/lib/delivery/types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STATUS_TO_API = {
  OrderPlaced: "order_placed", Approved: "approved", ReadyForPickup: "approved", EnRoute: "en_route", Arrived: "arrived",
  AgentAssigned: "agent_assigned",
  DeliveryInProgress: "delivery_in_progress", Delivered: "delivered", Completed: "completed", Cancelled: "cancelled",
} as const;

const PROVIDER_STATUSES: DeliverySnapshotInput["status"][] = [
  "approved",
  "agent_assigned",
  "delivery_in_progress",
  "delivered",
  "completed",
  "cancelled",
];

/**
 * The customer's and shop's window into a delivery.
 *
 * Every poll asks the provider for the latest stage and courier position. With
 * no Yango token configured the provider mock advances the courier along the
 * route, which keeps both screens moving while the integration is pending. When
 * the provider reports the trip complete the order moves to `delivered`; the
 * customer still has to confirm receipt before escrow is released.
 */
export async function GET(request: NextRequest) {
  if (!DELIVERY_INTEGRATION_ENABLED) {
    return NextResponse.json(
      { error: "Delivery tracking is unavailable until the delivery integration is configured", code: "DELIVERY_NOT_CONFIGURED" },
      { status: 503 }
    );
  }

  try {
    const session = await getSessionUser(request);
    if (!session) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

    const orderId = new URL(request.url).searchParams.get("orderId");
    if (!orderId || !UUID_PATTERN.test(orderId)) {
      return NextResponse.json({ error: "Invalid order" }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        shop: { select: { id: true, name: true, ownerId: true, latitude: true, longitude: true } },
        delivery: true,
      },
    });
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

    const isCustomer = order.customerId.toString() === session.id;
    const isShopOwner = order.shop.ownerId === session.id;
    if (session.role !== "admin" && !isCustomer && !isShopOwner) {
      return NextResponse.json({ error: "You cannot track this delivery" }, { status: 403 });
    }
    if (order.deliveryMethod === "Pickup") {
      return NextResponse.json({ error: "Pickup orders have no courier" }, { status: 400 });
    }

    const status = STATUS_TO_API[order.status];
    const providerStatus: DeliverySnapshotInput["status"] = PROVIDER_STATUSES.includes(
      status as DeliverySnapshotInput["status"]
    )
      ? (status as DeliverySnapshotInput["status"])
      : "approved";

    const { pickup, dropoff } = routeFor({
      id: order.id,
      provider: order.deliveryMethod === "Indrive" ? "indrive" : "yango",
      shopName: order.shop.name || "Shop",
      customerName: "Customer",
      customerPhone: order.deliveryAddress || "",
      pickup: order.delivery?.pickupLat === null || order.delivery?.pickupLng === null || !order.delivery ? undefined : { lat: Number(order.delivery.pickupLat), lng: Number(order.delivery.pickupLng) },
      dropoff: order.delivery?.dropoffLat === null || order.delivery?.dropoffLng === null || !order.delivery ? undefined : { lat: Number(order.delivery.dropoffLat), lng: Number(order.delivery.dropoffLng) },
      distanceKm: order.delivery?.distanceKm === null || !order.delivery ? undefined : Number(order.delivery.distanceKm),
    });

    const snapshot = await getDeliverySnapshot({
      orderId: order.id,
      status: providerStatus,
      externalId: order.delivery?.externalId || undefined,
      bookedAt: order.delivery?.bookedAt || undefined,
      dispatchedAt: order.delivery?.dispatchedAt || undefined,
      pickup,
      dropoff,
    });

    const deliveryData = {
      stage: snapshot.stage,
      lastSyncedAt: new Date(),
      ...(typeof snapshot.etaMinutes === "number" ? { etaMinutes: snapshot.etaMinutes } : {}),
      ...(snapshot.trackingUrl ? { trackingUrl: snapshot.trackingUrl } : {}),
    };

    let nextStatus = status;
    let deliveryArrived = false;
    if (snapshot.stage === "delivered" && status === "delivery_in_progress") {
      const delivered = await prisma.$transaction(async (tx) => {
        const claimed = await tx.order.updateMany({ where: { id: order.id, status: "DeliveryInProgress" }, data: { status: "Delivered" } });
        if (claimed.count !== 1) return false;
        if (order.delivery) await tx.orderDelivery.update({ where: { orderId: order.id }, data: { ...deliveryData, deliveredAt: new Date() } });
        return true;
      });
      if (delivered) {
        nextStatus = "delivered";
        emitOrderStatusChanged({
        orderId: order.id,
        customerId: order.customerId,
        shopOwnerId: order.shop.ownerId,
        status: nextStatus,
        previousStatus: status,
        deliveryMethod: order.deliveryMethod.toLowerCase(),
      });
        const orderRef = `#${order.id.slice(-6).toUpperCase()}`;
        await Promise.all([
          createNotification({
            userId: order.customerId,
            type: "order",
            title: `Order delivered ${orderRef}`,
            message: `${order.shop.name || "The shop"} handed your parcel to the courier and the trip is complete. Confirm you received it to close the order.`,
            actionUrl: "/customer/orders",
            relatedId: order.id,
          }),
          order.shop.ownerId
            ? createNotification({
                userId: order.shop.ownerId,
                type: "order",
                title: `Order delivered ${orderRef}`,
                message: "The courier completed this trip. Waiting for the customer to confirm receipt.",
                actionUrl: "/shop/orders",
                relatedId: order.id,
              })
            : Promise.resolve(null),
        ]).catch((error) => console.error("Delivered notifications failed:", error));
      }
    } else {
      await prisma.$transaction(async (tx) => {
        if (order.delivery) {
          const changedStage = await tx.orderDelivery.updateMany({
            where: { orderId: order.id, stage: { not: snapshot.stage } },
            data: deliveryData,
          });
          deliveryArrived = snapshot.stage === "delivery_arrived" && changedStage.count > 0;
          if (changedStage.count === 0) {
            await tx.orderDelivery.update({ where: { orderId: order.id }, data: deliveryData });
          }
        }
        if (snapshot.location) await tx.order.update({ where: { id: order.id }, data: { deliveryAgentLat: snapshot.location.lat, deliveryAgentLng: snapshot.location.lng, deliveryAgentLocationUpdatedAt: new Date(snapshot.location.updatedAt) } });
      });
    }

    if (deliveryArrived) {
      emitDeliveryArrived({
        orderId: order.id,
        customerId: order.customerId,
        shopOwnerId: order.shop.ownerId,
        shopName: order.shop.name || "the shop",
      });
    }

    return NextResponse.json({
      tracking: {
        orderId: order.id,
        shopName: order.shop.name || "Shop",
        status: nextStatus,
        provider: order.delivery?.provider.toLowerCase() || "yango",
        stage: snapshot.stage,
        mock: snapshot.mock,
        etaMinutes: snapshot.etaMinutes ?? order.delivery?.etaMinutes,
        speedKmh: snapshot.speedKmh,
        directionDegrees: snapshot.directionDegrees,
        trackingUrl: snapshot.trackingUrl || order.delivery?.trackingUrl,
        location: snapshot.location || (order.deliveryAgentLat === null || order.deliveryAgentLng === null ? undefined : { lat: order.deliveryAgentLat, lng: order.deliveryAgentLng, updatedAt: order.deliveryAgentLocationUpdatedAt }),
        agent: {
          name: order.deliveryAgentName,
          phone: order.deliveryAgentPhone,
          vehicle: order.deliveryAgentVehicle,
          plate: order.deliveryAgentPlate,
        },
        pickup,
        dropoff,
        bookedAt: order.delivery?.bookedAt,
        dispatchedAt: order.delivery?.dispatchedAt,
      },
    });
  } catch (error) {
    console.error("Delivery tracking error:", error);
    return NextResponse.json({ error: "Could not refresh the courier position" }, { status: 500 });
  }
}
