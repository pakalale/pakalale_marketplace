"use client";

import { useEffect } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap } from "react-leaflet";

export interface MapPoint {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  /** "3 shops" under the name. */
  note?: string;
}

function Fit({ points }: { points: MapPoint[] }) {
  const map = useMap();
  const key = points.map((p) => `${p.lat},${p.lng}`).join("|");
  useEffect(() => {
    if (points.length === 1) map.setView([points[0].lat, points[0].lng], 15);
    else if (points.length > 1) map.fitBounds(points.map((p) => [p.lat, p.lng] as [number, number]), { padding: [40, 40], maxZoom: 15 });
    // The key stands in for the points array, which is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

/**
 * Markets on a map (the same tiles as the pickup map). Tapping
 * a market opens it; a single market just shows where it is.
 */
export default function MarketsMap({ points, onOpen, className }: { points: MapPoint[]; onOpen?: (slug: string) => void; className?: string }) {
  const centre = points[0] ?? { lat: -15.4167, lng: 28.2833 };
  return (
    <MapContainer center={[centre.lat, centre.lng]} zoom={13} scrollWheelZoom={false} className={className} style={{ height: "100%", width: "100%" }}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png" />
      <Fit points={points} />
      {points.map((p) => (
        <CircleMarker
          key={p.slug}
          center={[p.lat, p.lng]}
          radius={9}
          pathOptions={{ color: "#002583", fillColor: "#ffb800", fillOpacity: 1, weight: 2 }}
          eventHandlers={onOpen ? { click: () => onOpen(p.slug) } : undefined}
        >
          <Tooltip direction="top" offset={[0, -8]} permanent={points.length <= 8}>
            <strong>{p.name}</strong>
            {p.note ? ` · ${p.note}` : ""}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
