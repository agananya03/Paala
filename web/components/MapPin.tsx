"use client";

import { CircleMarker, MapContainer, TileLayer, useMapEvents } from "react-leaflet";

interface MapPinProps {
  selected?: boolean;
  lat: number;
  lon: number;
  onPick: (lat: number, lon: number) => void;
}

function ClickHandler({ onPick }: { onPick: (lat: number, lon: number) => void }) {
  useMapEvents({
    click(event) {
      onPick(Number(event.latlng.lat.toFixed(4)), Number(event.latlng.lng.toFixed(4)));
    },
  });
  return null;
}

export default function MapPin({ lat, lon, onPick, selected = true }: MapPinProps) {
  return (
    <div className="h-60 w-full overflow-hidden rounded-xl border border-stone-300">
      <MapContainer center={[lat, lon]} zoom={10} scrollWheelZoom={false} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ClickHandler onPick={onPick} />
        {selected && <CircleMarker center={[lat, lon]} radius={8} pathOptions={{ color: "#065f46", fillColor: "#10b981", fillOpacity: 0.8 }} />}
      </MapContainer>
    </div>
  );
}
