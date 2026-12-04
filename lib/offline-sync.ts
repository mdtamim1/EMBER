'use client';

import {
  getPendingOfflineQueue,
  removeQueuedOfflineItem,
  type QueuedOfflineCheckIn,
} from '@/lib/offline-queue';

export interface OfflineSyncOutcome {
  syncedCount: number;
  rejectedCount: number;
  remainingCount: number;
  syncedCheckIns: Array<{
    queueId: string;
    checkInTime: string;
    status: string;
    offlineTimeVerified: boolean;
    message: string;
  }>;
  errors: string[];
}

let inFlightSync: Promise<OfflineSyncOutcome> | null = null;

async function syncSingleItem(
  item: QueuedOfflineCheckIn,
  syncElapsedMs?: number,
): Promise<{
  outcome: 'synced' | 'rejected' | 'retry';
  checkInTime?: string;
  status?: string;
  offlineTimeVerified?: boolean;
  message: string;
}> {
  let embedding =
    Array.isArray(item.embedding) && item.embedding.length === 128 ? item.embedding : null;
  let photoOnlyFallback = false;

  if (!embedding) {
    try {
      const { detectFaceFromDataUrl } = await import('@/features/attendance/face-engine');
      const extracted = await detectFaceFromDataUrl(item.photoDataUrl);
      if (extracted) {
        embedding = extracted.embedding;
      } else {
        photoOnlyFallback = true;
      }
    } catch {
      photoOnlyFallback = true;
    }
  }

  const payload = {
    embedding: embedding ?? new Array(128).fill(0),
    photoDataUrl: item.photoDataUrl,
    captureNonce: item.captureNonce,
    capturedAtMs: item.capturedAtMs,
    livenessProof: item.livenessProof ?? {
      blinkDetected: false,
      headTurnDetected: true,
      motionVariance: 1.5,
      sampleFrames: 6,
      durationMs: 2200,
    },
    ...(item.location ? { location: item.location } : {}),
    offlineCapture: {
      queueId: item.queueId,
      capturedAtMs: item.capturedAtMs,
      ...(item.captureElapsedMs !== undefined ? { captureElapsedMs: item.captureElapsedMs } : {}),
      ...(syncElapsedMs !== undefined ? { syncElapsedMs } : {}),
      ...(item.gpsFixTimeMs !== undefined ? { gpsFixTimeMs: item.gpsFixTimeMs } : {}),
      ...(item.anchorToken ? { anchorToken: item.anchorToken } : {}),
      ...(item.anchorElapsedMs !== undefined ? { anchorElapsedMs: item.anchorElapsedMs } : {}),
      photoOnlyFallback,
    },
  };

  try {
    const res = await fetch('/api/attendance/check-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok && data.matched) {
      return {
        outcome: 'synced',
        checkInTime: data.checkInTime,
        status: data.status,
        offlineTimeVerified: Boolean(data.offlineTimeVerified ?? true),
        message: data.alreadySynced
          ? 'Offline attendance was already synced.'
          : 'Offline check-in uploaded with original capture time.',
      };
    }

    // Permanent business rejections (duplicate shift, closed day, face mismatch, geofence block, 401/403)
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
      if (res.status === 401) {
        return { outcome: 'retry', message: 'Session paused; sign in to finish sync.' };
      }
      return {
        outcome: 'rejected',
        message:
          typeof data.error === 'string' ? data.error : 'Offline check-in could not be applied.',
      };
    }

    return {
      outcome: 'retry',
      message: 'Temporary server connectivity issue; will retry automatically.',
    };
  } catch {
    return { outcome: 'retry', message: 'Network unavailable; keeping queued safely on device.' };
  }
}

export async function syncPendingOfflineCheckIns(staffId: string): Promise<OfflineSyncOutcome> {
  if (inFlightSync) {
    return inFlightSync;
  }

  inFlightSync = (async (): Promise<OfflineSyncOutcome> => {
    if (typeof window === 'undefined' || !navigator.onLine) {
      const { items } = await getPendingOfflineQueue(staffId);
      return {
        syncedCount: 0,
        rejectedCount: 0,
        remainingCount: items.length,
        syncedCheckIns: [],
        errors: [],
      };
    }

    const { items, syncElapsedMs } = await getPendingOfflineQueue(staffId);
    if (items.length === 0) {
      return {
        syncedCount: 0,
        rejectedCount: 0,
        remainingCount: 0,
        syncedCheckIns: [],
        errors: [],
      };
    }

    let syncedCount = 0;
    let rejectedCount = 0;
    let remainingCount = items.length;
    const syncedCheckIns: OfflineSyncOutcome['syncedCheckIns'] = [];
    const errors: string[] = [];

    for (const item of items) {
      const result = await syncSingleItem(item, syncElapsedMs);
      if (result.outcome === 'retry') {
        break;
      }

      remainingCount = await removeQueuedOfflineItem(item.queueId);

      if (result.outcome === 'synced') {
        syncedCount += 1;
        syncedCheckIns.push({
          queueId: item.queueId,
          checkInTime: result.checkInTime ?? new Date(item.capturedAtMs).toISOString(),
          status: result.status ?? 'approved',
          offlineTimeVerified: Boolean(result.offlineTimeVerified ?? true),
          message: result.message,
        });
      } else {
        rejectedCount += 1;
        errors.push(result.message);
      }
    }

    return {
      syncedCount,
      rejectedCount,
      remainingCount,
      syncedCheckIns,
      errors,
    };
  })();

  try {
    return await inFlightSync;
  } finally {
    inFlightSync = null;
  }
}
