'use client';

import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import type { DeviceCheckInLocation } from '@/lib/geofence';

interface MockLocationCheckResult {
  checked: boolean;
  isMock: boolean;
  provider?: string;
}

const EmberLocationSecurity = registerPlugin<{
  checkMockLocation(): Promise<MockLocationCheckResult>;
}>('EmberLocationSecurity');

export interface LocationErrorInfo {
  title: string;
  message: string;
  tips: string[];
}

const LOCATION_CACHE_TTL_MS = 25_000;
let cachedDevicePosition: DeviceCheckInLocation | null = null;

async function assertNativeLocationNotMocked(): Promise<void> {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('EmberLocationSecurity')) {
    return;
  }
  let isMockDetected = false;
  try {
    const mockCheck = await EmberLocationSecurity.checkMockLocation();
    isMockDetected = Boolean(mockCheck?.isMock);
  } catch {
    // Ignore bridge unavailability on older cached shells
  }
  if (isMockDetected) {
    throw new Error(
      'MOCK_LOCATION_DETECTED: Fake GPS / Mock Location apps cannot be used for shop attendance.',
    );
  }
}

function getBrowserPositionOnce(
  enableHighAccuracy: boolean,
  timeout: number,
  maximumAge: number,
): Promise<DeviceCheckInLocation> {
  return new Promise<DeviceCheckInLocation>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
          capturedAtMs: Date.now(),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('PERMISSION_DENIED: Location permission denied.'));
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          reject(new Error('POSITION_UNAVAILABLE: Turn on device Location / GPS.'));
        } else {
          reject(new Error('TIMEOUT: Could not lock onto GPS signal in time.'));
        }
      },
      {
        enableHighAccuracy,
        timeout,
        maximumAge,
      },
    );
  });
}

export async function getCurrentDevicePosition(): Promise<DeviceCheckInLocation> {
  if (typeof window === 'undefined') {
    throw new Error('Location services require an active device.');
  }

  if (
    cachedDevicePosition &&
    cachedDevicePosition.capturedAtMs !== undefined &&
    Date.now() - cachedDevicePosition.capturedAtMs <= LOCATION_CACHE_TTL_MS
  ) {
    await assertNativeLocationNotMocked();
    return {
      ...cachedDevicePosition,
      capturedAtMs: Date.now(),
    };
  }

  if (Capacitor.isNativePlatform()) {
    let status = await Geolocation.checkPermissions();

    const hasFine = status.location === 'granted';
    const hasCoarse = status.coarseLocation === 'granted';

    if (!hasFine && !hasCoarse) {
      if (status.location === 'denied' && status.coarseLocation === 'denied') {
        throw new Error('PERMISSION_DENIED: Location permission was denied.');
      }
      status = await Geolocation.requestPermissions();
      if (status.location !== 'granted' && status.coarseLocation !== 'granted') {
        throw new Error('PERMISSION_DENIED: Location permission was denied.');
      }
    }

    // Try fast fine GPS first when granted; fall back indoors to fused network location on timeout.
    const useHighAccuracy = status.location === 'granted';
    let pos;
    try {
      pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: useHighAccuracy,
        timeout: 6500,
        maximumAge: 25000,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (!useHighAccuracy || /PERMISSION_DENIED|denied/i.test(msg)) {
        throw err;
      }
      pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: false,
        timeout: 6500,
        maximumAge: 60000,
      });
    }

    await assertNativeLocationNotMocked();

    const resolved: DeviceCheckInLocation = {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined,
      capturedAtMs: Date.now(),
      isMock: false,
    };
    cachedDevicePosition = resolved;
    return resolved;
  }

  if (!('geolocation' in navigator)) {
    throw new Error('UNSUPPORTED: GPS geolocation is unavailable on this device.');
  }

  let resolved: DeviceCheckInLocation;
  try {
    resolved = await getBrowserPositionOnce(true, 6500, 25000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/PERMISSION_DENIED/i.test(msg)) {
      throw err;
    }
    resolved = await getBrowserPositionOnce(false, 6500, 60000);
  }

  cachedDevicePosition = resolved;
  return resolved;
}

export function mapLocationError(err: unknown): LocationErrorInfo {
  const msg = err instanceof Error ? err.message : String(err ?? '');

  if (/MOCK_LOCATION/i.test(msg)) {
    return {
      title: 'Fake GPS / Mock Location Blocked',
      message: 'Oida Oiday detected an active Fake GPS or Mock Location provider on this device.',
      tips: [
        'Turn off any Fake GPS or location spoofing apps on your phone.',
        'Open Android Settings -> Developer Options -> Select mock location app -> None, then tap Re-check Location inside the shop.',
      ],
    };
  }

  if (/PERMISSION_DENIED|denied/i.test(msg)) {
    return {
      title: 'Location Permission Required',
      message:
        'Oida Oiday needs one-time location access to verify you are inside the shop before check-in.',
      tips: [
        'Allow Location ("While using the app") once — Oida Oiday will not keep asking again.',
        'If blocked earlier, enable Location in Android Settings -> Apps -> Oida Oiday -> Permissions.',
      ],
    };
  }

  if (/POSITION_UNAVAILABLE|location services|disabled|not enabled/i.test(msg)) {
    return {
      title: 'Turn On Device GPS',
      message: 'Your phone Location / GPS is turned off right now.',
      tips: [
        'Swipe down Quick Settings on your phone and turn ON Location (GPS).',
        'Once Location is active, tap Re-check Location below.',
      ],
    };
  }

  return {
    title: 'Unable to Confirm Shop Location',
    message: 'Could not lock a clean GPS signal inside the shop yet.',
    tips: [
      'Ensure Wi-Fi & GPS are turned ON for accurate indoor positioning.',
      'Step slightly closer to the shop entrance or window and tap Re-check Location.',
    ],
  };
}
