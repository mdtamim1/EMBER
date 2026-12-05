import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  compareProbeAgainstEnrollment,
  EMBEDDING_DIMENSION,
} from '@/features/attendance/biometrics';
import {
  resolveOfflineCaptureTime,
  type OfflineTimeSource,
} from '@/features/attendance/offline-time';
import { hasSupabaseServiceKey } from '@/lib/env';
import { evaluateShopGeofence } from '@/lib/geofence';
import { createAdminClient } from '@/lib/supabase/admin';
import { resolveCheckInTargetSlot } from '@/lib/shift-windows';
import { loadShopBiometricSettings, uploadPrivateFaceCapture } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { deserializeEnrollmentFromStorage } from '@/server/biometrics';
import { dispatchNotificationWithPush } from '@/server/notifications';
import { verifyOfflineTimeAnchor } from '@/server/offline-time';
import { verifyBiometricCaptureFreshness } from '@/server/security';
import { applyVerifiedCheckInShiftState, runAutoCloseExpiredShifts } from '@/server/shifts';
import { getCurrentShift, getDhakaMinutesOfDay, isShopOpen, toDhakaDateKey } from '@/server/time';
import type { ShiftCode } from '@/types';

const checkInSchema = z.object({
  embedding: z.array(z.number().finite()).length(EMBEDDING_DIMENSION),
  photoDataUrl: z.string().min(64),
  captureNonce: z.string().uuid().optional(),
  capturedAtMs: z.number().finite().optional(),
  livenessProof: z.object({
    blinkDetected: z.boolean(),
    headTurnDetected: z.boolean(),
    microMotionDetected: z.boolean().optional(),
    motionVariance: z.number().min(0),
    sampleFrames: z.number().int().min(1),
    durationMs: z.number().min(0),
  }),
  location: z
    .object({
      latitude: z.number().finite(),
      longitude: z.number().finite(),
      accuracyMeters: z.number().finite().min(0).optional(),
      capturedAtMs: z.number().finite().optional(),
      isMock: z.boolean().optional(),
    })
    .optional(),
  offlineCapture: z
    .object({
      queueId: z.string().min(8).max(120),
      capturedAtMs: z.number().finite(),
      captureElapsedMs: z.number().finite().optional(),
      syncElapsedMs: z.number().finite().optional(),
      gpsFixTimeMs: z.number().finite().optional(),
      anchorToken: z.string().max(1000).optional(),
      anchorElapsedMs: z.number().finite().optional(),
      photoOnlyFallback: z.boolean().optional(),
    })
    .optional(),
});

const RETRY_TIPS = [
  'Face a steady, soft light source (avoid strong backlight behind you).',
  'Hold your phone at eye level, about 35–45 cm from your face.',
  'Remove sunglasses or glare and blink naturally inside the glowing ring.',
];

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        code: 'MISSING_SERVICE_KEY',
        error:
          'Server service key is not configured. Add SUPABASE_SERVICE_ROLE_KEY to .env.local from Supabase Dashboard -> Project Settings -> API Keys.',
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = checkInSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid check-in scan payload.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // Always use authoritative server time in Asia/Dhaka
  const syncNow = new Date();
  const admin = createAdminClient();
  const staffId = auth.session.userId;
  const offlineCapture = parsed.data.offlineCapture;

  let isOfflineSync = false;
  let effectiveCheckInTime = syncNow;
  let offlineTimeSource: OfflineTimeSource | null = null;
  let offlineTimeVerified = true;
  let offlineTimeNote: string | null = null;

  if (offlineCapture) {
    // Idempotency check so flaky mobile reconnects never create duplicate attendance rows
    const { data: existingOffline } = await admin
      .from('attendance')
      .select(
        'id, check_in_time, status, match_score, checkin_distance_meters, offline_time_verified',
      )
      .eq('staff_id', staffId)
      .eq('client_queue_id', offlineCapture.queueId)
      .maybeSingle();

    if (existingOffline) {
      return NextResponse.json({
        matched: true,
        alreadySynced: true,
        attendanceId: existingOffline.id,
        status: existingOffline.status,
        checkInTime: existingOffline.check_in_time,
        matchScore: existingOffline.match_score ?? 0,
        distanceMeters: existingOffline.checkin_distance_meters ?? null,
        offlineTimeVerified: existingOffline.offline_time_verified,
      });
    }

    const verifiedAnchor = verifyOfflineTimeAnchor(offlineCapture.anchorToken, staffId);
    const timeRes = resolveOfflineCaptureTime({
      serverSyncNowMs: syncNow.getTime(),
      capturedAtMs: offlineCapture.capturedAtMs,
      captureElapsedMs: offlineCapture.captureElapsedMs,
      syncElapsedMs: offlineCapture.syncElapsedMs,
      gpsFixTimeMs: offlineCapture.gpsFixTimeMs,
      verifiedAnchorServerMs: verifiedAnchor?.serverNowMs,
      anchorElapsedMs: offlineCapture.anchorElapsedMs,
    });

    if (!timeRes.ok) {
      return NextResponse.json(
        {
          matched: false,
          error: timeRes.reason,
          tips: ['Open Check-In again inside the shop for a fresh capture.'],
        },
        { status: 400 },
      );
    }

    isOfflineSync = true;
    effectiveCheckInTime = new Date(timeRes.effectiveCheckInMs);
    offlineTimeSource = timeRes.source;
    offlineTimeVerified = timeRes.verified;
    offlineTimeNote = timeRes.reason ?? null;
  }

  const todayDhaka = toDhakaDateKey(effectiveCheckInTime);

  if (!isShopOpen(effectiveCheckInTime)) {
    return NextResponse.json(
      { error: 'Shop is closed on Fridays (Asia/Dhaka). Attendance check-in is disabled.' },
      { status: 400 },
    );
  }

  const settings = await loadShopBiometricSettings(admin);

  // 0. Mandatory Shop Map Geofence Enforcement (blocks check-in outside pinned shop area)
  const geofenceCheck = evaluateShopGeofence(
    settings,
    parsed.data.location,
    effectiveCheckInTime.getTime(),
  );
  if (!geofenceCheck.allowed) {
    await admin.from('face_scan_attempts').insert({
      staff_id: staffId,
      liveness_passed: false,
      result:
        geofenceCheck.code === 'OUTSIDE_GEOFENCE' || geofenceCheck.code === 'MOCK_LOCATION'
          ? 'outside_geofence'
          : 'liveness_failed',
      liveness_reason: geofenceCheck.reason ?? 'Shop geofence check failed',
      client_meta: {
        geofenceCode: geofenceCheck.code ?? 'OUTSIDE_GEOFENCE',
        distanceMeters: geofenceCheck.distanceMeters ?? null,
        maxRadiusMeters: settings.shopRadiusMeters,
        ...(parsed.data.location ?? {}),
      },
    });

    return NextResponse.json(
      {
        matched: false,
        outsideGeofence: true,
        geofenceCode: geofenceCheck.code,
        distanceMeters: geofenceCheck.distanceMeters ?? null,
        maxRadiusMeters: settings.shopRadiusMeters,
        failedCount: 0,
        canRequestManualReview: false,
        error:
          geofenceCheck.reason ??
          'Attendance check-in is only allowed inside the selected shop location.',
        tips: [
          `Stand inside ${settings.shopLocationLabel || 'your shop'} (within ${settings.shopRadiusMeters}m) and tap Retry.`,
          'Keep device Location / GPS turned ON with High Accuracy.',
        ],
      },
      { status: 403 },
    );
  }

  // 1. Rate-limit check over recent failed attempts
  const rateWindowIso = new Date(
    syncNow.getTime() - settings.rateLimitWindowMinutes * 60_000,
  ).toISOString();
  const thirtyMinIso = new Date(syncNow.getTime() - 30 * 60_000).toISOString();

  const { count: recentRateCount } = await admin
    .from('face_scan_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('staff_id', staffId)
    .in('result', ['mismatch', 'liveness_failed'])
    .gte('created_at', rateWindowIso);

  if ((recentRateCount ?? 0) >= settings.maxAttemptsPerWindow) {
    await admin.from('face_scan_attempts').insert({
      staff_id: staffId,
      liveness_passed: false,
      result: 'rate_limited',
      liveness_reason: 'Exceeded biometric retry rate limit',
    });

    return NextResponse.json(
      {
        matched: false,
        rateLimited: true,
        failedCount: recentRateCount ?? settings.maxAttemptsPerWindow,
        canRequestManualReview: true,
        error: `Too many failed face attempts. Wait ${settings.rateLimitWindowMinutes} minutes or submit a manual photo review.`,
        tips: RETRY_TIPS,
      },
      { status: 429 },
    );
  }

  // 2. Capture freshness & replay protection
  const { livenessProof, embedding, photoDataUrl, captureNonce, capturedAtMs } = parsed.data;
  if (!isOfflineSync) {
    const freshness = verifyBiometricCaptureFreshness(capturedAtMs, syncNow.getTime());
    if (!freshness.valid) {
      await admin.from('face_scan_attempts').insert({
        staff_id: staffId,
        liveness_passed: false,
        result: 'liveness_failed',
        liveness_reason: freshness.reason ?? 'Biometric capture freshness check failed',
        client_meta: {
          ...livenessProof,
          ...(captureNonce ? { captureNonce } : {}),
          ...(capturedAtMs !== undefined ? { capturedAtMs } : {}),
        },
      });

      return NextResponse.json(
        {
          matched: false,
          replayRejected: true,
          failedCount: 1,
          canRequestManualReview: false,
          error: freshness.reason ?? 'Stale biometric capture rejected.',
          tips: RETRY_TIPS,
        },
        { status: 422 },
      );
    }
  }

  if (captureNonce) {
    const { data: replayedAttempt } = await admin
      .from('face_scan_attempts')
      .select('id')
      .eq('staff_id', staffId)
      .gte('created_at', rateWindowIso)
      .contains('client_meta', { captureNonce })
      .limit(1)
      .maybeSingle();

    if (replayedAttempt) {
      await admin.from('face_scan_attempts').insert({
        staff_id: staffId,
        liveness_passed: false,
        result: 'liveness_failed',
        liveness_reason: 'Duplicate captureNonce replay rejected',
        client_meta: { captureNonce },
      });

      return NextResponse.json(
        {
          matched: false,
          replayRejected: true,
          failedCount: 1,
          canRequestManualReview: false,
          error: 'Duplicate biometric scan payload detected. Please capture a fresh live scan.',
          tips: RETRY_TIPS,
        },
        { status: 409 },
      );
    }
  }

  // 3. Server-side liveness verification (supports fast blink/head-turn and natural 3D micro-motion)
  const hasExplicitChallenge = livenessProof.blinkDetected || livenessProof.headTurnDetected;
  const hasMicroMotion =
    Boolean(livenessProof.microMotionDetected) && livenessProof.motionVariance >= 0.2;
  const livenessValid =
    livenessProof.sampleFrames >= 4 &&
    ((hasExplicitChallenge &&
      (livenessProof.motionVariance >= 0.15 || livenessProof.sampleFrames >= 5)) ||
      hasMicroMotion);

  if (!livenessValid) {
    await admin.from('face_scan_attempts').insert({
      staff_id: staffId,
      liveness_passed: false,
      result: 'liveness_failed',
      liveness_reason: 'Missing blink/head-turn or insufficient 3D motion variance',
      client_meta: {
        ...livenessProof,
        ...(captureNonce ? { captureNonce } : {}),
        ...(capturedAtMs !== undefined ? { capturedAtMs } : {}),
      },
    });

    const { count: failCount } = await admin
      .from('face_scan_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('staff_id', staffId)
      .in('result', ['mismatch', 'liveness_failed'])
      .gte('created_at', thirtyMinIso);

    const totalFails = failCount ?? 1;
    return NextResponse.json(
      {
        matched: false,
        livenessFailed: true,
        failedCount: totalFails,
        canRequestManualReview: totalFails >= settings.failedAttemptsBeforeManualReview,
        error: 'Liveness check did not detect a natural blink or head movement.',
        tips: RETRY_TIPS,
      },
      { status: 422 },
    );
  }

  // 4. Load staff biometric template & privacy consent server-side (never expose embedding to client)
  const { data: userRow } = await admin.from('users').select('*').eq('id', staffId).single();

  if (!userRow || !userRow.active) {
    return NextResponse.json({ error: 'Staff profile is inactive or missing.' }, { status: 403 });
  }

  if ('biometric_consent_at' in userRow && userRow.biometric_consent_at === null) {
    return NextResponse.json(
      {
        matched: false,
        consentRequired: true,
        failedCount: 0,
        canRequestManualReview: false,
        error: 'Biometric consent is required before using automated face recognition check-in.',
        tips: ['Review and accept the Oida Oiday Biometric Privacy Notice to scan live.'],
      },
      { status: 403 },
    );
  }

  const storedEnrollment = deserializeEnrollmentFromStorage(userRow.face_embedding);
  if (!storedEnrollment) {
    await admin.from('face_scan_attempts').insert({
      staff_id: staffId,
      liveness_passed: true,
      result: 'no_enrollment',
      liveness_reason: 'No 5-angle face template enrolled yet',
    });

    return NextResponse.json(
      {
        matched: false,
        notEnrolled: true,
        failedCount: 3,
        canRequestManualReview: true,
        error:
          'Your face has not been enrolled yet. Ask the Shop Owner to enroll your 5 angles, or send a manual photo review.',
        tips: RETRY_TIPS,
      },
      { status: 400 },
    );
  }

  // 4. Auto-close expired past shifts & resolve today's shift schedule for this staff member
  await runAutoCloseExpiredShifts(admin, syncNow);

  const { data: todayRows } = await admin
    .from('schedule')
    .select('*')
    .eq('shift_date', todayDhaka)
    .eq('is_friday_closed', false)
    .order('shift_code', { ascending: true });

  const allToday = todayRows ?? [];
  const currentShift = getCurrentShift(effectiveCheckInTime);
  const targetSchedule = resolveCheckInTargetSlot(
    allToday,
    staffId,
    getDhakaMinutesOfDay(effectiveCheckInTime),
    currentShift,
  );

  if (!targetSchedule) {
    return NextResponse.json(
      {
        matched: false,
        error: `No active shift is assigned to you today (${todayDhaka}) in Asia/Dhaka.`,
        tips: ['Ask the Shop Owner to assign your shift in the Admin Schedule before checking in.'],
      },
      { status: 400 },
    );
  }

  if (targetSchedule.status !== 'scheduled') {
    return NextResponse.json(
      {
        matched: false,
        error: `You have already checked in for Shift ${targetSchedule.shift_code} (${targetSchedule.status.replace('_', ' ')}).`,
        tips: ['Return to the Staff Portal to view your live shift status.'],
      },
      { status: 400 },
    );
  }

  // 5. Compare probe embedding against stored template on the server
  const photoOnlyOfflineFallback = Boolean(isOfflineSync && offlineCapture?.photoOnlyFallback);
  const comparison = photoOnlyOfflineFallback
    ? { score: 0, bestAngle: 'center' as const }
    : compareProbeAgainstEnrollment(embedding, storedEnrollment);

  if (!photoOnlyOfflineFallback && comparison.score < settings.faceMatchThreshold) {
    await admin.from('face_scan_attempts').insert({
      staff_id: staffId,
      schedule_id: targetSchedule.id,
      match_score: comparison.score,
      liveness_passed: true,
      result: 'mismatch',
      liveness_reason: `Below threshold (${settings.faceMatchThreshold})`,
      client_meta: {
        bestAngle: comparison.bestAngle,
        ...(captureNonce ? { captureNonce } : {}),
      },
    });

    const { count: failCount } = await admin
      .from('face_scan_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('staff_id', staffId)
      .in('result', ['mismatch', 'liveness_failed'])
      .gte('created_at', thirtyMinIso);

    const totalFails = failCount ?? 1;

    if (totalFails >= settings.failedAttemptsBeforeManualReview) {
      const { data: admins } = await admin
        .from('users')
        .select('id')
        .eq('role', 'admin')
        .eq('active', true);

      if (admins && admins.length > 0) {
        await Promise.all(
          admins.map((a) =>
            dispatchNotificationWithPush({
              db: admin,
              userId: a.id,
              type: 'failed_face_scan',
              title: `Repeated Face Scan Failures (${userRow.name})`,
              body: `${userRow.name} failed ${totalFails} face scans (last score ${(comparison.score * 100).toFixed(1)}%). Manual review may follow.`,
              url: '/admin',
            }),
          ),
        );
      }
    }

    return NextResponse.json(
      {
        matched: false,
        matchScore: comparison.score,
        threshold: settings.faceMatchThreshold,
        failedCount: totalFails,
        canRequestManualReview: totalFails >= settings.failedAttemptsBeforeManualReview,
        error: `Face match score (${(comparison.score * 100).toFixed(1)}%) was below the ${(settings.faceMatchThreshold * 100).toFixed(0)}% threshold.`,
        tips: RETRY_TIPS,
      },
      { status: 422 },
    );
  }

  // 6. Match succeeded -> upload private photo, insert attendance, run Phase 4 shift engine
  const requiresOfflineAdminHold =
    photoOnlyOfflineFallback || (isOfflineSync && !offlineTimeVerified);

  try {
    const { path: storagePath, signedUrl } = await uploadPrivateFaceCapture(
      admin,
      staffId,
      isOfflineSync ? 'offline' : 'checkin',
      photoDataUrl,
    );

    const shiftCode = targetSchedule.shift_code as ShiftCode;

    const { data: createdAttendance, error: attErr } = await admin
      .from('attendance')
      .insert({
        staff_id: staffId,
        schedule_id: targetSchedule.id,
        check_in_time: effectiveCheckInTime.toISOString(),
        photo_url: storagePath,
        match_score: photoOnlyOfflineFallback ? null : comparison.score,
        status: 'pending',
        is_manual_review: requiresOfflineAdminHold,
        is_offline_sync: isOfflineSync,
        offline_captured_at: isOfflineSync ? effectiveCheckInTime.toISOString() : null,
        offline_synced_at: isOfflineSync ? syncNow.toISOString() : null,
        offline_time_source: offlineTimeSource,
        offline_time_verified: offlineTimeVerified,
        client_queue_id: offlineCapture?.queueId ?? null,
        ...(parsed.data.location
          ? {
              checkin_latitude: parsed.data.location.latitude,
              checkin_longitude: parsed.data.location.longitude,
              checkin_accuracy_meters: parsed.data.location.accuracyMeters ?? null,
              checkin_distance_meters: geofenceCheck.distanceMeters ?? null,
            }
          : {}),
        ...(requiresOfflineAdminHold
          ? {
              notes:
                offlineTimeNote ??
                'Offline selfie captured without face descriptor; pending Admin visual approval.',
            }
          : {}),
      })
      .select('*')
      .single();

    if (attErr || !createdAttendance) {
      throw new Error(attErr?.message ?? 'Failed to insert attendance record.');
    }

    const shiftOutcome = requiresOfflineAdminHold
      ? {
          shiftStatus: 'arrived' as const,
          attendanceStatus: 'pending' as const,
          waitingForHandover: false,
          isLate: false,
          lateMinutes: 0,
        }
      : await applyVerifiedCheckInShiftState({
          db: admin,
          staffId,
          staffName: userRow.name,
          attendanceId: createdAttendance.id,
          targetSchedule,
          allTodaySchedules: allToday,
          serverNow: effectiveCheckInTime,
          matchScore: comparison.score,
          isOfflineSync,
        });

    if (isOfflineSync && !requiresOfflineAdminHold) {
      await runAutoCloseExpiredShifts(admin, syncNow);
    }

    await admin.from('face_scan_attempts').insert({
      staff_id: staffId,
      schedule_id: targetSchedule.id,
      match_score: photoOnlyOfflineFallback ? null : comparison.score,
      liveness_passed: !photoOnlyOfflineFallback,
      result: requiresOfflineAdminHold ? 'manual_review' : 'matched',
      liveness_reason: isOfflineSync
        ? `Offline sync (${offlineTimeSource ?? 'verified'}${offlineTimeNote ? ` · ${offlineTimeNote}` : ''})`
        : null,
      photo_path: storagePath,
      client_meta: {
        bestAngle: comparison.bestAngle,
        ...livenessProof,
        ...(captureNonce ? { captureNonce } : {}),
        ...(capturedAtMs !== undefined ? { capturedAtMs } : {}),
        ...(isOfflineSync ? { isOfflineSync: true, offlineTimeSource } : {}),
        ...(geofenceCheck.distanceMeters !== undefined
          ? { distanceMeters: geofenceCheck.distanceMeters }
          : {}),
      },
    });

    return NextResponse.json({
      matched: true,
      attendanceId: createdAttendance.id,
      shiftCode,
      status: shiftOutcome.attendanceStatus,
      shiftStatus: shiftOutcome.shiftStatus,
      checkInTime: createdAttendance.check_in_time,
      matchScore: comparison.score,
      threshold: settings.faceMatchThreshold,
      distanceMeters: geofenceCheck.distanceMeters ?? null,
      isOfflineSync,
      offlineTimeVerified,
      photoSignedUrl: signedUrl,
      waitingForHandover: shiftOutcome.waitingForHandover,
      isLate: shiftOutcome.isLate,
      lateMinutes: shiftOutcome.lateMinutes,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save attendance record.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
