export interface ShopGeofenceConfig {
  geofenceEnabled: boolean;
  shopLatitude: number | null;
  shopLongitude: number | null;
  shopRadiusMeters: number;
  shopLocationLabel: string;
}

export interface DeviceCheckInLocation {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  capturedAtMs?: number;
  isMock?: boolean;
}

export type GeofenceRejectionCode =
  | 'SHOP_LOCATION_UNSET'
  | 'LOCATION_REQUIRED'
  | 'MOCK_LOCATION'
  | 'STALE_LOCATION'
  | 'LOW_ACCURACY'
  | 'OUTSIDE_GEOFENCE';

export interface GeofenceEvaluationResult {
  allowed: boolean;
  enforced: boolean;
  distanceMeters?: number;
  maxRadiusMeters?: number;
  code?: GeofenceRejectionCode;
  reason?: string;
}

const EARTH_RADIUS_METERS = 6_371_000;
const MAX_GPS_AGE_MS = 3 * 60_000;
const MAX_CLOCK_SKEW_MS = 60_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Calculates great-circle Haversine distance in meters between two WGS84 points. */
export function calculateDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_METERS * c).toFixed(2));
}

export function isValidLatitudeLongitude(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Authoritatively verifies whether a check-in GPS reading falls inside the
 * Admin-configured shop geofence boundary.
 */
export function evaluateShopGeofence(
  config: ShopGeofenceConfig,
  location: DeviceCheckInLocation | null | undefined,
  serverNowMs: number,
): GeofenceEvaluationResult {
  if (!config.geofenceEnabled) {
    return { allowed: true, enforced: false };
  }

  if (
    config.shopLatitude === null ||
    config.shopLongitude === null ||
    !isValidLatitudeLongitude(config.shopLatitude, config.shopLongitude)
  ) {
    return {
      allowed: false,
      enforced: true,
      code: 'SHOP_LOCATION_UNSET',
      reason:
        'Shop location is not pinned on the Admin Map yet. Ask the Shop Owner to set the shop location in Admin Settings first.',
    };
  }

  if (!location || !isValidLatitudeLongitude(location.latitude, location.longitude)) {
    return {
      allowed: false,
      enforced: true,
      code: 'LOCATION_REQUIRED',
      reason:
        'Live GPS location is required for face check-in. Enable device Location/GPS and try again.',
    };
  }

  if (location.isMock === true) {
    return {
      allowed: false,
      enforced: true,
      code: 'MOCK_LOCATION',
      reason:
        'Fake GPS / Mock Location detected on this phone. Turn off Mock Location apps and use real GPS inside the shop.',
    };
  }

  if (location.capturedAtMs !== undefined) {
    if (
      serverNowMs - location.capturedAtMs > MAX_GPS_AGE_MS ||
      location.capturedAtMs - serverNowMs > MAX_CLOCK_SKEW_MS
    ) {
      return {
        allowed: false,
        enforced: true,
        code: 'STALE_LOCATION',
        reason: 'GPS reading expired or stale. Refresh your live location inside the shop.',
      };
    }
  }

  const maxAllowedAccuracy =
    config.shopRadiusMeters <= 60 ? 150 : Math.max(config.shopRadiusMeters * 4, 250);
  if (
    location.accuracyMeters !== undefined &&
    Number.isFinite(location.accuracyMeters) &&
    location.accuracyMeters > maxAllowedAccuracy
  ) {
    return {
      allowed: false,
      enforced: true,
      code: 'LOW_ACCURACY',
      reason: `GPS signal accuracy is too weak (\u00b1${Math.round(location.accuracyMeters)}m). Turn on High Accuracy GPS inside/near the shop and retry.`,
    };
  }

  const distanceMeters = calculateDistanceMeters(
    location.latitude,
    location.longitude,
    config.shopLatitude,
    config.shopLongitude,
  );

  if (distanceMeters > config.shopRadiusMeters) {
    const placeName = config.shopLocationLabel.trim() || 'the selected shop location';
    return {
      allowed: false,
      enforced: true,
      distanceMeters,
      maxRadiusMeters: config.shopRadiusMeters,
      code: 'OUTSIDE_GEOFENCE',
      reason: `You are ${Math.round(distanceMeters)}m away from ${placeName}. Attendance is only allowed within ${config.shopRadiusMeters}m inside the shop.`,
    };
  }

  return {
    allowed: true,
    enforced: true,
    distanceMeters,
    maxRadiusMeters: config.shopRadiusMeters,
  };
}
