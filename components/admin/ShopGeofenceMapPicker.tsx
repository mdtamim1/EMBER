'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { LocateFixed, MapPin, Search, ShieldCheck, ShieldOff } from 'lucide-react';
import { Badge, GlowButton, Input, useToast } from '@/components/ui';
import { getCurrentDevicePosition, mapLocationError } from '@/lib/geolocation';

const ShopGeofenceMapCanvas = dynamic(
  () => import('./ShopGeofenceMapCanvas').then((mod) => mod.ShopGeofenceMapCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-72 w-full items-center justify-center rounded-2xl border border-white/10 bg-[#120D0B] text-xs text-[#9B8A82] sm:h-80">
        Loading interactive shop map...
      </div>
    ),
  },
);

interface NominatimHit {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

interface ShopGeofenceMapPickerProps {
  enabled: boolean;
  latitude: number | null;
  longitude: number | null;
  radiusMeters: number;
  locationLabel: string;
  onChange: (next: {
    enabled: boolean;
    latitude: number | null;
    longitude: number | null;
    radiusMeters: number;
    locationLabel: string;
  }) => void;
}

const RADIUS_PRESETS = [20, 30, 50, 75, 100] as const;

export function ShopGeofenceMapPicker({
  enabled,
  latitude,
  longitude,
  radiusMeters,
  locationLabel,
  onChange,
}: ShopGeofenceMapPickerProps) {
  const { pushToast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<NominatimHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);

  const hasPin = latitude !== null && longitude !== null;

  const handleUseCurrentGps = async () => {
    setLocating(true);
    try {
      const pos = await getCurrentDevicePosition();
      onChange({
        enabled: true,
        latitude: Number(pos.latitude.toFixed(7)),
        longitude: Number(pos.longitude.toFixed(7)),
        radiusMeters,
        locationLabel: locationLabel.trim() || 'Shop Location (GPS)',
      });
      pushToast({
        title: 'Current shop location pinned',
        description: `GPS locked (\u00b1${Math.round(pos.accuracyMeters ?? 15)}m). Click Save All Shop Settings to apply.`,
        variant: 'success',
      });
    } catch (err) {
      const mapped = mapLocationError(err);
      pushToast({
        title: mapped.title,
        description: mapped.message,
        variant: 'error',
      });
    } finally {
      setLocating(false);
    }
  };

  const handlePlaceSearch = async () => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } },
      );
      if (!res.ok) throw new Error('Map search unavailable.');
      const data = (await res.json()) as NominatimHit[];
      setSearchResults(data);
      if (data.length === 0) {
        pushToast({
          title: 'No matching area found',
          description: 'Try a nearby landmark, road, or click directly on the map.',
          variant: 'warning',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Location search failed',
        description: err instanceof Error ? err.message : 'Unable to search map right now.',
        variant: 'error',
      });
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#FF6A1A]/25 bg-[#0A0706]/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-[#FF6A1A]" />
          <div>
            <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
              Shop Map Geofence (Check-In Boundary)
            </h3>
            <p className="text-[11px] text-[#9B8A82]">
              Staff can only scan &amp; submit face attendance when physically inside this pinned
              circle.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (!enabled && !hasPin) {
              pushToast({
                title: 'Pin your shop on the map first',
                description: 'Click on the map or tap Use My Current Shop GPS below.',
                variant: 'warning',
              });
              return;
            }
            onChange({
              enabled: !enabled,
              latitude,
              longitude,
              radiusMeters,
              locationLabel,
            });
          }}
          className="cursor-pointer rounded-full transition"
        >
          {enabled ? (
            <Badge variant="approved" icon={<ShieldCheck className="h-3 w-3" />}>
              Strict Location Lock: ON
            </Badge>
          ) : (
            <Badge variant="waiting" icon={<ShieldOff className="h-3 w-3" />}>
              Location Lock: OFF
            </Badge>
          )}
        </button>
      </div>

      {/* Quick Search + GPS Pin Controls */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex flex-1 gap-2">
          <Input
            placeholder="Search shop road / market / area (e.g. Dhanmondi 27)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handlePlaceSearch();
              }
            }}
            leftIcon={<Search className="h-4 w-4" />}
          />
          <GlowButton
            type="button"
            variant="secondary"
            size="sm"
            loading={searching}
            onClick={handlePlaceSearch}
          >
            Find
          </GlowButton>
        </div>

        <GlowButton
          type="button"
          variant="primary"
          size="sm"
          loading={locating}
          leftIcon={<LocateFixed className="h-4 w-4" />}
          onClick={handleUseCurrentGps}
        >
          Pin My Current Shop GPS
        </GlowButton>
      </div>

      {searchResults.length > 0 && (
        <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-[#140F0D] p-2">
          {searchResults.map((hit) => (
            <button
              key={hit.place_id}
              type="button"
              onClick={() => {
                const lat = Number(Number(hit.lat).toFixed(7));
                const lng = Number(Number(hit.lon).toFixed(7));
                onChange({
                  enabled: true,
                  latitude: lat,
                  longitude: lng,
                  radiusMeters,
                  locationLabel: hit.display_name.split(',').slice(0, 2).join(', ').trim(),
                });
                setSearchResults([]);
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-[#D7C7BF] transition hover:bg-[#FF6A1A]/15 hover:text-[#FFF7F2]"
            >
              <span className="truncate">{hit.display_name}</span>
              <span className="ml-2 shrink-0 text-[10px] font-semibold text-[#FFB347]">Pin</span>
            </button>
          ))}
        </div>
      )}

      {/* Interactive Leaflet Map */}
      <ShopGeofenceMapCanvas
        latitude={latitude}
        longitude={longitude}
        radiusMeters={radiusMeters}
        onSelectLocation={(lat, lng) =>
          onChange({
            enabled: true,
            latitude: lat,
            longitude: lng,
            radiusMeters,
            locationLabel,
          })
        }
      />

      <p className="text-[11px] text-[#9B8A82]">
        Tip: Tap anywhere on the map or drag the glowing orange pin directly onto your shop
        building.
      </p>

      {/* Shop Label & Coordinates */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          label="Shop Location Label"
          placeholder="e.g. Oida Oiday Flagship Shop"
          value={locationLabel}
          onChange={(e) =>
            onChange({
              enabled,
              latitude,
              longitude,
              radiusMeters,
              locationLabel: e.target.value,
            })
          }
        />
        <Input
          label="Latitude"
          type="number"
          step="0.000001"
          placeholder="23.746500"
          value={latitude ?? ''}
          onChange={(e) => {
            const val = e.target.value === '' ? null : Number(e.target.value);
            onChange({
              enabled: val !== null ? true : enabled,
              latitude: val,
              longitude,
              radiusMeters,
              locationLabel,
            });
          }}
        />
        <Input
          label="Longitude"
          type="number"
          step="0.000001"
          placeholder="90.376000"
          value={longitude ?? ''}
          onChange={(e) => {
            const val = e.target.value === '' ? null : Number(e.target.value);
            onChange({
              enabled: val !== null ? true : enabled,
              latitude,
              longitude: val,
              radiusMeters,
              locationLabel,
            });
          }}
        />
      </div>

      {/* Radius Selector */}
      <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#140F0D]/80 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#D7C7BF]">Allowed Check-In Radius</span>
          <span className="font-mono text-sm font-bold text-[#FFB347]">{radiusMeters} meters</span>
        </div>
        <input
          type="range"
          min={15}
          max={300}
          step={5}
          value={radiusMeters}
          onChange={(e) =>
            onChange({
              enabled,
              latitude,
              longitude,
              radiusMeters: Number(e.target.value),
              locationLabel,
            })
          }
          className="w-full accent-[#FF6A1A]"
        />
        <div className="flex flex-wrap gap-1.5">
          {RADIUS_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() =>
                onChange({
                  enabled,
                  latitude,
                  longitude,
                  radiusMeters: preset,
                  locationLabel,
                })
              }
              className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                radiusMeters === preset
                  ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-[#FFF7F2]'
                  : 'border-white/10 bg-white/[0.03] text-[#9B8A82] hover:text-[#FFF7F2]'
              }`}
            >
              {preset}m
              {preset === 30 ? ' (Strict Indoor)' : preset === 50 ? ' (Standard Shop)' : ''}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
