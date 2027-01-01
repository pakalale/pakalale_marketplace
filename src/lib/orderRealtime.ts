import { normalizeOrderStatus, orderStatusLabel } from "@/lib/orderStatus";
import { broadcastToUsers } from "@/lib/realtime/server";
import { afterReply } from "@/lib/afterReply";
import { postOrderLine } from "@/lib/chatThreads";

interface OrderStatusUpdate {
  orderId: string;
  customerId: string;
  shopOwnerId?: string;
  status: string;
  previousStatus?: string;
  deliveryMethod?: string;
  actorId?: string;
  cancellationReason?: string;
}

interface PickupLocationUpdate {
  orderId: string;
  customerId: string;
  shopOwnerId?: string;
  updatedAt: string;
  sharing: boolean;
  distanceKm?: number;
  speedKmh?: number | null;
  etaMinutes?: number | null;
}

function recipientsFor(customerId: string, shopOwnerId?: string) {
  return [customerId, shopOwnerId].filter((userId): userId is string => Boolean(userId));
}

export function emitOrderStatusChanged(update: OrderStatusUpdate) {
  const status = normalizeOrderStatus(update.status);
  const previousStatus = update.previousStatus
    ? normalizeOrderStatus(update.previousStatus)
    : undefined;
  if (previousStatus === status) return;

  const orderRef = `#${update.orderId.slice(-6).toUpperCase()}`;
  const label = orderStatusLabel(status, update.deliveryMethod);
  const message = update.cancellationReason
    ? `Order ${orderRef} is now ${label.toLowerCase()}. Reason: ${update.cancellationReason}`
    : `Order ${orderRef} is now ${label.toLowerCase()}.`;
  const payload = {
    orderId: update.orderId,
    orderRef,
    status,
    previousStatus,
    title: `Order ${orderRef}: ${label}`,
    message,
    actorId: update.actorId,
  };

  afterReply(() => broadcastToUsers(recipientsFor(update.customerId, update.shopOwnerId), "order_status_changed", payload));
  // Every step change passes through here (checkout, the orders route, expiry),
  // so this is the one place that also writes the step into the buyer's chat.
  afterReply(() => postOrderLine({ orderId: update.orderId, customerId: update.customerId, shopOwnerId: update.shopOwnerId, status, actorId: update.actorId }));
}

export function emitDeliveryArrived(update: {
  orderId: string;
  customerId: string;
  shopOwnerId?: string;
  shopName: string;
}) {
  const orderRef = `#${update.orderId.slice(-6).toUpperCase()}`;
  afterReply(() => broadcastToUsers(recipientsFor(update.customerId, update.shopOwnerId), "delivery_stage_changed", {
    orderId: update.orderId,
    deliveryStage: "delivery_arrived",
    status: "delivery_in_progress",
    title: `Courier arrived ${orderRef}`,
    message: `The courier has arrived at your address from ${update.shopName}. Handover is pending; the customer will confirm receipt after delivery is complete.`,
  }));
}

export function emitCourierLocationUpdated(update: {
  orderId: string;
  customerId: string;
  shopOwnerId?: string;
  lat: number;
  lng: number;
  updatedAt: string;
}) {
  afterReply(() => broadcastToUsers(recipientsFor(update.customerId, update.shopOwnerId), "courier_location_updated", {
    orderId: update.orderId,
    location: { lat: update.lat, lng: update.lng, updatedAt: update.updatedAt },
  }));
}

export function emitPickupLocationUpdated(update: PickupLocationUpdate) {
  afterReply(() => broadcastToUsers(recipientsFor(update.customerId, update.shopOwnerId), "pickup_location_updated", {
    orderId: update.orderId,
    updatedAt: update.updatedAt,
    sharing: update.sharing,
    distanceKm: update.distanceKm,
    speedKmh: update.speedKmh,
    etaMinutes: update.etaMinutes,
  }));
}
