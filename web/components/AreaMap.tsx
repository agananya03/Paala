"use client";

import { CircleMarker, MapContainer, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import type { Point } from "../lib/area";

function Picker({ pick }: { pick: (p: Point) => void }) {
  useMapEvents({ click: e => pick({ lat: e.latlng.lat, lon: e.latlng.lng }) });
  return null;
}

export default function AreaMap({ center, points, pick, cutoff }: {
  center: Point;
  points: (Point & { low: number | null })[];
  pick: (p: Point) => void;
  cutoff: number;
}) {
  return (
    <MapContainer center={[center.lat, center.lon]} zoom={10} className="relative z-0 h-96 rounded-2xl" scrollWheelZoom={false}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Picker pick={pick} />
      {points.map(({ lat, lon, low }, index) => (
        <CircleMarker key={`${lat},${lon}`} center={[lat, lon]} radius={index === 4 ? 13 : 8}
          pathOptions={{ weight: index === 4 ? 5 : 2, color: "#172554", fillOpacity: 1, fillColor: low === null ? "#aaa" : low <= cutoff ? "#f97316" : "#7dd3fc" }}>
          <Tooltip permanent direction="top">{low === null ? "—" : low + " °C"}</Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
