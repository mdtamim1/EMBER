import { describe, expect, it } from 'vitest';
import { resolveOfflineCaptureTime } from '@/features/attendance/offline-time';

describe('Offline capture time resolution & anti-tamper guards', () => {
  const syncNowMs = Date.parse('2026-12-04T06:00:00.000Z'); // 12:00 BDT

  it('uses tamper-proof monotonic uptime delta backward from live server time', () => {
    // Staff captured 45 minutes ago while offline; phone clock was set accurately
    const capturedAtMs = syncNowMs - 45 * 60_000;
    const captureElapsedMs = 1_000_000;
    const syncElapsedMs = captureElapsedMs + 45 * 60_000;

    const res = resolveOfflineCaptureTime({
      serverSyncNowMs: syncNowMs,
      capturedAtMs,
      captureElapsedMs,
      syncElapsedMs,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.source).toBe('monotonic_sync');
      expect(res.verified).toBe(true);
      expect(res.tamperSuspected).toBe(false);
      expect(res.effectiveCheckInMs).toBe(syncNowMs - 45 * 60_000);
    }
  });

  it('defeats manual phone clock manipulation using monotonic uptime and flags suspect_mismatch', () => {
    // True capture was 15 min ago, but cheater rolled Settings clock back 3 hours
    const trueCaptureMs = syncNowMs - 15 * 60_000;
    const fakeWallClockMs = syncNowMs - 3 * 60 * 60_000;
    const captureElapsedMs = 5_000_000;
    const syncElapsedMs = captureElapsedMs + 15 * 60_000;

    const res = resolveOfflineCaptureTime({
      serverSyncNowMs: syncNowMs,
      capturedAtMs: fakeWallClockMs,
      captureElapsedMs,
      syncElapsedMs,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.effectiveCheckInMs).toBe(trueCaptureMs);
      expect(res.source).toBe('suspect_mismatch');
      expect(res.tamperSuspected).toBe(true);
      expect(res.verified).toBe(false);
    }
  });

  it('falls back to signed anchor uptime delta after phone reboot, or GPS time, cleanly', () => {
    const anchorServerMs = syncNowMs - 4 * 60 * 60_000;
    const anchorElapsedMs = 100_000;
    const captureElapsedMs = anchorElapsedMs + 2 * 60 * 60_000; // captured 2h after anchor

    const anchorRes = resolveOfflineCaptureTime({
      serverSyncNowMs: syncNowMs,
      capturedAtMs: anchorServerMs + 2 * 60 * 60_000,
      captureElapsedMs,
      // simulate reboot before sync so syncElapsedMs < captureElapsedMs
      syncElapsedMs: 25_000,
      verifiedAnchorServerMs: anchorServerMs,
      anchorElapsedMs,
    });

    expect(anchorRes.ok).toBe(true);
    if (anchorRes.ok) {
      expect(anchorRes.source).toBe('anchor_monotonic');
      expect(anchorRes.verified).toBe(true);
      expect(anchorRes.effectiveCheckInMs).toBe(syncNowMs - 2 * 60 * 60_000);
    }

    const gpsTimeMs = syncNowMs - 35 * 60_000;
    const gpsRes = resolveOfflineCaptureTime({
      serverSyncNowMs: syncNowMs,
      capturedAtMs: gpsTimeMs,
      gpsFixTimeMs: gpsTimeMs,
    });

    expect(gpsRes.ok).toBe(true);
    if (gpsRes.ok) {
      expect(gpsRes.source).toBe('gps_time');
      expect(gpsRes.verified).toBe(true);
      expect(gpsRes.effectiveCheckInMs).toBe(gpsTimeMs);
    }
  });

  it('rejects expired offline captures older than 24 hours', () => {
    const staleMs = syncNowMs - 30 * 60 * 60_000;
    const res = resolveOfflineCaptureTime({
      serverSyncNowMs: syncNowMs,
      capturedAtMs: staleMs,
    });

    expect(res.ok).toBe(false);
  });
});
