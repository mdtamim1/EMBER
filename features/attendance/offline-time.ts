export type OfflineTimeSource =
  'monotonic_sync' | 'anchor_monotonic' | 'gps_time' | 'client_wall' | 'suspect_mismatch';

export interface OfflineTimeResolutionInput {
  serverSyncNowMs: number;
  capturedAtMs?: number;
  captureElapsedMs?: number;
  syncElapsedMs?: number;
  gpsFixTimeMs?: number;
  verifiedAnchorServerMs?: number;
  anchorElapsedMs?: number;
}

export type OfflineTimeResolutionResult =
  | {
      ok: true;
      effectiveCheckInMs: number;
      source: OfflineTimeSource;
      verified: boolean;
      tamperSuspected: boolean;
      reason?: string;
    }
  | {
      ok: false;
      reason: string;
    };

const MAX_OFFLINE_AGE_MS = 24 * 60 * 60_000;
const MAX_FUTURE_SKEW_MS = 60_000;
const MAX_WALL_DRIFT_MS = 120_000;

function isWithinOfflineWindow(candidateMs: number, serverSyncNowMs: number): boolean {
  return (
    Number.isFinite(candidateMs) &&
    candidateMs <= serverSyncNowMs + MAX_FUTURE_SKEW_MS &&
    serverSyncNowMs - candidateMs <= MAX_OFFLINE_AGE_MS
  );
}

/**
 * Resolves the authoritative check-in timestamp for an offline-queued capture.
 * Prefers tamper-proof Android monotonic uptime deltas anchored to live server UTC
 * or pre-offline server anchors, then hardware GPS satellite time, flagging clock tampering.
 */
export function resolveOfflineCaptureTime(
  input: OfflineTimeResolutionInput,
): OfflineTimeResolutionResult {
  const {
    serverSyncNowMs,
    capturedAtMs,
    captureElapsedMs,
    syncElapsedMs,
    gpsFixTimeMs,
    verifiedAnchorServerMs,
    anchorElapsedMs,
  } = input;

  // 1. Best signal: unbroken Android hardware uptime delta backward from live serverSyncNowMs
  if (
    syncElapsedMs !== undefined &&
    captureElapsedMs !== undefined &&
    Number.isFinite(syncElapsedMs) &&
    Number.isFinite(captureElapsedMs) &&
    syncElapsedMs >= captureElapsedMs
  ) {
    const deltaMs = syncElapsedMs - captureElapsedMs;
    if (deltaMs <= MAX_OFFLINE_AGE_MS) {
      const trustedMs = Math.min(serverSyncNowMs, serverSyncNowMs - deltaMs);
      const wallDrift =
        capturedAtMs !== undefined && Number.isFinite(capturedAtMs)
          ? Math.abs(capturedAtMs - trustedMs)
          : 0;
      const tamperSuspected = wallDrift > MAX_WALL_DRIFT_MS;
      return {
        ok: true,
        effectiveCheckInMs: trustedMs,
        source: tamperSuspected ? 'suspect_mismatch' : 'monotonic_sync',
        verified: !tamperSuspected,
        tamperSuspected,
        ...(tamperSuspected
          ? {
              reason: `Phone clock differed by ${Math.round(wallDrift / 60_000)}m from Android hardware uptime.`,
            }
          : {}),
      };
    }
  }

  // 2. Second signal: pre-offline HMAC-verified server timestamp + monotonic uptime delta
  if (
    verifiedAnchorServerMs !== undefined &&
    anchorElapsedMs !== undefined &&
    captureElapsedMs !== undefined &&
    Number.isFinite(verifiedAnchorServerMs) &&
    Number.isFinite(anchorElapsedMs) &&
    Number.isFinite(captureElapsedMs) &&
    captureElapsedMs >= anchorElapsedMs
  ) {
    const deltaFromAnchor = captureElapsedMs - anchorElapsedMs;
    const candidateMs = verifiedAnchorServerMs + deltaFromAnchor;
    if (isWithinOfflineWindow(candidateMs, serverSyncNowMs)) {
      const trustedMs = Math.min(serverSyncNowMs, candidateMs);
      const wallDrift =
        capturedAtMs !== undefined && Number.isFinite(capturedAtMs)
          ? Math.abs(capturedAtMs - trustedMs)
          : 0;
      const tamperSuspected = wallDrift > MAX_WALL_DRIFT_MS;
      return {
        ok: true,
        effectiveCheckInMs: trustedMs,
        source: tamperSuspected ? 'suspect_mismatch' : 'anchor_monotonic',
        verified: !tamperSuspected,
        tamperSuspected,
        ...(tamperSuspected
          ? {
              reason: `Phone clock differed by ${Math.round(wallDrift / 60_000)}m from signed server anchor.`,
            }
          : {}),
      };
    }
  }

  // 3. Third signal: hardware GPS satellite UTC timestamp from Android Location.getTime()
  if (
    gpsFixTimeMs !== undefined &&
    isWithinOfflineWindow(gpsFixTimeMs, serverSyncNowMs) &&
    gpsFixTimeMs > 1_577_836_800_000 // after 2020-01-01
  ) {
    const trustedMs = Math.min(serverSyncNowMs, gpsFixTimeMs);
    const wallDrift =
      capturedAtMs !== undefined && Number.isFinite(capturedAtMs)
        ? Math.abs(capturedAtMs - trustedMs)
        : 0;
    const tamperSuspected = wallDrift > MAX_WALL_DRIFT_MS;
    return {
      ok: true,
      effectiveCheckInMs: trustedMs,
      source: tamperSuspected ? 'suspect_mismatch' : 'gps_time',
      verified: !tamperSuspected,
      tamperSuspected,
      ...(tamperSuspected
        ? {
            reason: `Phone clock differed by ${Math.round(wallDrift / 60_000)}m from GPS satellite clock.`,
          }
        : {}),
    };
  }

  // 4. Web/fallback wall clock without hardware attestation -> accept conservatively for Admin review
  if (capturedAtMs !== undefined && isWithinOfflineWindow(capturedAtMs, serverSyncNowMs)) {
    return {
      ok: true,
      effectiveCheckInMs: Math.min(serverSyncNowMs, capturedAtMs),
      source: 'client_wall',
      verified: false,
      tamperSuspected: false,
      reason: 'Captured offline without hardware clock verification; pending Admin review.',
    };
  }

  return {
    ok: false,
    reason:
      'Offline check-in timestamp expired (>24h) or was invalid. Perform a fresh check-in inside the shop.',
  };
}
