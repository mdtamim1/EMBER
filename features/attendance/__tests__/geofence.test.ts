import { describe, expect, it } from 'vitest';
import {
  calculateDistanceMeters,
  evaluateShopGeofence,
  type ShopGeofenceConfig,
} from '@/lib/geofence';

const DHAKA_SHOP: ShopGeofenceConfig = {
  geofenceEnabled: true,
  shopLatitude: 23.7465,
  shopLongitude: 90.376,
  shopRadiusMeters: 50,
  shopLocationLabel: 'Oida Oiday Flagship Shop, Dhanmondi',
};

describe('Shop geofence distance and enforcement', () => {
  it('computes accurate Haversine distance in meters', () => {
    expect(calculateDistanceMeters(23.7465, 90.376, 23.7465, 90.376)).toBe(0);
    // ~0.0002 deg latitude is ~22.2m
    const nearby = calculateDistanceMeters(23.7467, 90.376, 23.7465, 90.376);
    expect(nearby).toBeGreaterThan(20);
    expect(nearby).toBeLessThan(25);
  });

  it('allows check-in when inside the pinned shop radius', () => {
    const now = Date.now();
    const res = evaluateShopGeofence(
      DHAKA_SHOP,
      {
        latitude: 23.74665,
        longitude: 90.37608,
        accuracyMeters: 12,
        capturedAtMs: now - 2_000,
      },
      now,
    );

    expect(res.allowed).toBe(true);
    expect(res.enforced).toBe(true);
    expect(res.distanceMeters).toBeLessThan(30);
  });

  it('rejects check-ins outside the shop radius', () => {
    const now = Date.now();
    // ~330m north of shop
    const res = evaluateShopGeofence(
      DHAKA_SHOP,
      {
        latitude: 23.7495,
        longitude: 90.376,
        accuracyMeters: 15,
        capturedAtMs: now - 1_000,
      },
      now,
    );

    expect(res.allowed).toBe(false);
    expect(res.code).toBe('OUTSIDE_GEOFENCE');
    expect(res.distanceMeters).toBeGreaterThan(250);
    expect(res.reason).toContain('Oida Oiday Flagship Shop, Dhanmondi');
  });

  it('rejects missing, stale, or unset shop locations when enabled', () => {
    const now = Date.now();

    expect(evaluateShopGeofence(DHAKA_SHOP, null, now).code).toBe('LOCATION_REQUIRED');

    expect(
      evaluateShopGeofence(
        DHAKA_SHOP,
        {
          latitude: 23.7465,
          longitude: 90.376,
          capturedAtMs: now - 5 * 60_000,
        },
        now,
      ).code,
    ).toBe('STALE_LOCATION');

    expect(
      evaluateShopGeofence(
        {
          ...DHAKA_SHOP,
          shopLatitude: null,
          shopLongitude: null,
        },
        {
          latitude: 23.7465,
          longitude: 90.376,
          capturedAtMs: now,
        },
        now,
      ).code,
    ).toBe('SHOP_LOCATION_UNSET');
  });

  it('allows through cleanly when geofenceEnabled is false', () => {
    const res = evaluateShopGeofence({ ...DHAKA_SHOP, geofenceEnabled: false }, null, Date.now());
    expect(res).toEqual({ allowed: true, enforced: false });
  });

  it('rejects mock GPS locations and coarse low-accuracy readings for tight indoor radiuses', () => {
    const now = Date.now();
    const mockRes = evaluateShopGeofence(
      DHAKA_SHOP,
      {
        latitude: 23.7465,
        longitude: 90.376,
        accuracyMeters: 8,
        capturedAtMs: now - 500,
        isMock: true,
      },
      now,
    );
    expect(mockRes.allowed).toBe(false);
    expect(mockRes.code).toBe('MOCK_LOCATION');

    const coarseRes = evaluateShopGeofence(
      { ...DHAKA_SHOP, shopRadiusMeters: 40 },
      {
        latitude: 23.7465,
        longitude: 90.376,
        accuracyMeters: 220,
        capturedAtMs: now - 500,
      },
      now,
    );
    expect(coarseRes.allowed).toBe(false);
    expect(coarseRes.code).toBe('LOW_ACCURACY');
  });
});
