"use client";

import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";

interface Point {
  lat: number;
  lng: number;
}

interface PickupMapProps {
  shopName: string;
  customerLabel: string;
  shop?: Point;
  customer?: Point;
}

function FitPickup({ shop, customer }: Pick<PickupMapProps, "shop" | "customer">) {
  const map = useMap();
  const shopLat = shop?.lat;
  const shopLng = shop?.lng;
  const customerLat = customer?.lat;
  const customerLng = customer?.lng;

  useEffect(() => {
    if (shopLat !== undefined && shopLng !== undefined && customerLat !== undefined && customerLng !== undefined) {
      map.fitBounds(
        [[shopLat, shopLng], [customerLat, customerLng]],
        { padding: [42, 42], maxZoom: 15 }
      );
    } else {
      const point = shopLat !== undefined && shopLng !== undefined
        ? { lat: shopLat, lng: shopLng }
        : customerLat !== undefined && customerLng !== undefined
          ? { lat: customerLat, lng: customerLng }
          : null;
      if (point) map.setView([point.lat, point.lng], 14);
    }
  }, [customerLat, customerLng, map, shopLat, shopLng]);

  return null;
}

export default function PickupMap({
  shopName,
  customerLabel,
  shop,
  customer,
}: PickupMapProps) {
  if (!shop && !customer) return null;
  const center = shop || customer!;

  return (
    <div className="h-64 w-full sm:h-72">
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={13}
        scrollWheelZoom={false}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitPickup shop={shop} customer={customer} />
        {shop && (
          <CircleMarker
            center={[shop.lat, shop.lng]}
            radius={11}
            pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#002583", fillOpacity: 1 }}
          >
            <Tooltip permanent direction="top" offset={[0, -9]} className="live-tracking-tooltip">
              {shopName} · Shop pin
            </Tooltip>
          </CircleMarker>
        )}
        {customer && (
          <CircleMarker
            center={[customer.lat, customer.lng]}
            radius={11}
            pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#059669", fillOpacity: 1 }}
          >
            <Tooltip permanent direction="top" offset={[0, -9]} className="live-tracking-tooltip">
              {customerLabel} · Live share
            </Tooltip>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}