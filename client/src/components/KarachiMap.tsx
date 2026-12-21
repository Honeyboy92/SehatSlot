import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// Vite serves these as hashed URLs - Leaflet's default icon paths don't resolve without this.
const icon = L.icon({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow, iconSize: [25, 41], iconAnchor: [12, 41], popupAnchor: [1, -34], shadowSize: [41, 41] });

const KARACHI_CENTER: [number, number] = [24.8607, 67.0011];

export interface MapPin {
  id: number;
  name: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
}

/** Free OpenStreetMap-based map of Karachi, pinning any hospitals that have coordinates set by the founder. */
export function KarachiMap({ hospitals, height = 340 }: { hospitals: MapPin[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { scrollWheelZoom: false }).setView(KARACHI_CENTER, 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pinned = hospitals.filter((h): h is MapPin & { latitude: number; longitude: number } => h.latitude != null && h.longitude != null);
    const markers = pinned.map((h) => {
      const m = L.marker([h.latitude, h.longitude], { icon }).addTo(map);
      const div = document.createElement('div');
      div.innerHTML = `<b>${h.name.replace(/</g, '&lt;')}</b><br/>${h.location.replace(/</g, '&lt;')}`;
      m.bindPopup(div);
      return m;
    });
    if (pinned.length > 0) map.fitBounds(L.latLngBounds(pinned.map((h) => [h.latitude, h.longitude])), { padding: [30, 30], maxZoom: 14 });
    else map.setView(KARACHI_CENTER, 11);
    const t = setTimeout(() => map.invalidateSize(), 150);
    return () => { clearTimeout(t); markers.forEach((m) => map.removeLayer(m)); };
  }, [hospitals]);

  const pinnedCount = hospitals.filter((h) => h.latitude != null && h.longitude != null).length;

  return (
    <div className="card overflow-hidden">
      <div ref={ref} style={{ height }} className="w-full" />
      <div className="flex items-center justify-between border-t border-gray-100 px-4 py-2 text-xs text-ink-500">
        <span>Map data &copy; OpenStreetMap contributors</span>
        {hospitals.length > 0 && pinnedCount < hospitals.length && (
          <span>{pinnedCount} of {hospitals.length} hospital{hospitals.length === 1 ? '' : 's'} pinned - the rest have no exact location yet.</span>
        )}
      </div>
    </div>
  );
}

export function HospitalMapLink({ h }: { h: MapPin }) {
  if (h.latitude == null || h.longitude == null) return null;
  return (
    <a
      className="text-xs font-semibold text-sehat-700 hover:underline"
      href={`https://www.openstreetmap.org/?mlat=${h.latitude}&mlon=${h.longitude}#map=16/${h.latitude}/${h.longitude}`}
      target="_blank" rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
    >
      View on map
    </a>
  );
}
