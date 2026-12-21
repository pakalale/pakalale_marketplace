"use client";

import { useEffect, useRef } from "react";
import { MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { Map as LeafletMap } from "leaflet";

export interface Pin {
  lat: number;
  lng: number;
}

interface PinPickerProps {
  /** Where the map opens: the saved pin, else the market. */
  center: Pin;
  /** Bumped from outside (a new market, "use my location") to move the map there. */
  flyTo?: { at: Pin; key: number } | null;
  onMove: (pin: Pin) => void;
  label?: string;
}

/** Only a move the person made counts; opening the map isn't placing a pin. */
function Follow({ onMove }: { onMove: (pin: Pin) => void }) {
  const touched = useRef(false);
  useMapEvents({
    dragstart: () => {
      touched.current = true;
    },
    zoomstart: () => {
      touched.current = true;
    },
    moveend: (e) => {
      if (!touched.current) return;
      const c = (e.target as LeafletMap).getCenter();
      onMove({ lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)) });
    },
  });
  return null;
}

function Fly({ flyTo, onMove }: { flyTo: PinPickerProps["flyTo"]; onMove: (pin: Pin) => void }) {
  const map = useMap();
  const lastKey = useRef<number | null>(null);
  useEffect(() => {
    if (!flyTo || flyTo.key === lastKey.current) return;
    lastKey.current = flyTo.key;
    map.setView([flyTo.at.lat, flyTo.at.lng], Math.max(map.getZoom(), 17));
    onMove(flyTo.at);
  }, [flyTo, map, onMove]);
  return null;
}

/**
 * The pin stays in the middle and the map moves under it: easier with a thumb
 * than dragging a small marker.
 */
export default function PinPicker({ center, flyTo, onMove, label }: PinPickerProps) {
  return (
    <div className="relative h-full w-full">
      <MapContainer center={[center.lat, center.lng]} zoom={16} className="h-full w-full" zoomControl={false} attributionControl>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Follow onMove={onMove} />
        <Fly flyTo={flyTo} onMove={onMove} />
      </MapContainer>
      <div className="pointer-events-none absolute left-1/2 top-1/2 z-[500] flex -translate-x-1/2 -translate-y-full flex-col items-center">
        {label && <span className="mb-1 max-w-[220px] truncate rounded-[var(--radius-sm)] bg-inverse px-2 py-1 text-caption font-semibold text-on-inverse">{label}</span>}
        <svg viewBox="0 0 24 32" className="h-8 w-6 drop-shadow" aria-hidden>
          <path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 32 12 32s12-11.5 12-20.3C24 5.2 18.6 0 12 0z" fill="#d93025" />
          <circle cx="12" cy="11.5" r="4.5" fill="#fff" />
        </svg>
      </div>
    </div>
  );
}
