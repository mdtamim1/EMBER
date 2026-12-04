'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface ShopGeofenceMapCanvasProps {
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  onSelectLocation: (lat: number, lng: number) => void;
}

const DEFAULT_DHAKA_CENTER: [number, number] = [23.7465, 90.376];

function createEmberPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ember-map-pin-wrapper',
    html: `
      <div style="
        width: 28px;
        height: 28px;
        border-radius: 9999px;
        background: radial-gradient(circle at 35% 30%, #FFE099, #FF6A1A 60%, #E5231B);
        border: 3px solid #0A0706;
        box-shadow: 0 0 18px rgba(255, 106, 26, 0.85), 0 4px 10px rgba(0, 0, 0, 0.55);
      "></div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

export function ShopGeofenceMapCanvas({
  latitude,
  longitude,
  radiusMeters,
  onSelectLocation,
}: ShopGeofenceMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const onSelectRef = useRef(onSelectLocation);

  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      latitude !== null && longitude !== null ? [latitude, longitude] : DEFAULT_DHAKA_CENTER;
    const initialZoom = latitude !== null && longitude !== null ? 18 : 13;

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 20,
    }).addTo(map);

    map.on('click', (event: L.LeafletMouseEvent) => {
      onSelectRef.current(Number(event.latlng.lat.toFixed(7)), Number(event.latlng.lng.toFixed(7)));
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
    // Initialize map once; coordinate updates synchronize below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (latitude === null || longitude === null) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      if (circleRef.current) {
        circleRef.current.remove();
        circleRef.current = null;
      }
      return;
    }

    const latLng: [number, number] = [latitude, longitude];

    if (!markerRef.current) {
      const marker = L.marker(latLng, {
        draggable: true,
        icon: createEmberPinIcon(),
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onSelectRef.current(Number(pos.lat.toFixed(7)), Number(pos.lng.toFixed(7)));
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(latLng);
    }

    if (!circleRef.current) {
      circleRef.current = L.circle(latLng, {
        radius: radiusMeters,
        color: '#FF6A1A',
        weight: 2,
        fillColor: '#FF6A1A',
        fillOpacity: 0.2,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng(latLng);
      circleRef.current.setRadius(radiusMeters);
    }

    map.setView(latLng, Math.max(map.getZoom(), 17), { animate: true });
  }, [latitude, longitude, radiusMeters]);

  return (
    <div
      ref={containerRef}
      className="h-72 w-full overflow-hidden rounded-2xl border border-[#FF6A1A]/30 bg-[#120D0B] sm:h-80"
    />
  );
}
