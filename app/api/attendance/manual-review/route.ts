import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { evaluateShopGeofence } from '@/lib/geofence';
import { createAdminClient } from '@/lib/supabase/admin';
import { resolveCheckInTargetSlot } from '@/lib/shift-windows';
import { loadShopBiometricSettings, uploadPrivateFaceCapture } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { consumeRateLimit } from '@/server/security';
import { getCurrentShift, getDhakaMinutesOfDay, isShopOpen, toDhakaDateKey } from '@/server/time';

const manualReviewSchema = z.object({
  photoDataUrl: z.string().min(64),
  note: z.string().max(300).optional(),
  location: z
    .object({
      latitude: z.number().finite(),
      longitude: z.number().finite(),
      accuracyMeters: z.number().finite().min(0).optional(),
      capturedAtMs: z.number().finite().optional(),
      isMock: z.boolean().optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const limit = consumeRateLimit(`manual-review:${auth.session.userId}`, 5, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many manual review submissions. Please wait a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        code: 'MISSING_SERVICE_KEY',
        error:
          'Add SUPABASE_SERVICE_ROLE_KEY to .env.local to submit server-verified manual review photos.',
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

  const parsed = manualReviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Photo capture is required for manual review.' },
      { status: 400 },
    );
  }

  const serverNow = new Date();
  if (!isShopOpen(serverNow)) {
    return NextResponse.json({ error: 'Shop is closed on Fridays (Asia/Dhaka).' }, { status: 400 });
  }

  const admin = createAdminClient();
  const staffId = auth.session.userId;
  const settings = await loadShopBiometricSettings(admin);

  const geofenceCheck = evaluateShopGeofence(settings, parsed.data.location, serverNow.getTime());
  if (!geofenceCheck.allowed) {
    return NextResponse.json(
      {
        outsideGeofence: true,
        error:
          geofenceCheck.reason ??
          'Manual attendance review is only accepted from inside the pinned shop area.',
      },
      { status: 403 },
    );
  }

  const windowIso = new Date(serverNow.getTime() - 45 * 60_000).toISOString();

  const { count: failedCount } = await admin
    .from('face_scan_attempts')
    .select('id', { count: 'exact', head: true })
    .eq('staff_id', staffId)
    .in('result', ['mismatch', 'liveness_failed', 'rate_limited', 'no_enrollment'])
    .gte('created_at', windowIso);

  if ((failedCount ?? 0) < settings.failedAttemptsBeforeManualReview) {
    return NextResponse.json(
      {
        error: `Complete at least ${settings.failedAttemptsBeforeManualReview} automated face scan attempts before requesting manual review.`,
      },
      { status: 400 },
    );
  }

  const todayDhaka = toDhakaDateKey(serverNow);
  const { data: todayRows } = await admin
    .from('schedule')
    .select('*')
    .eq('shift_date', todayDhaka)
    .eq('assigned_staff_id', staffId)
    .eq('is_friday_closed', false)
    .order('shift_code', { ascending: true });

  const currentShift = getCurrentShift(serverNow);
  const targetSchedule = resolveCheckInTargetSlot(
    todayRows ?? [],
    staffId,
    getDhakaMinutesOfDay(serverNow),
    currentShift,
  );

  if (!targetSchedule) {
    return NextResponse.json(
      { error: `No shift assigned to you today (${todayDhaka}).` },
      { status: 400 },
    );
  }

  try {
    const { path: storagePath, signedUrl } = await uploadPrivateFaceCapture(
      admin,
      staffId,
      'manual',
      parsed.data.photoDataUrl,
    );

    const { data: created, error: attErr } = await admin
      .from('attendance')
      .insert({
        staff_id: staffId,
        schedule_id: targetSchedule.id,
        check_in_time: serverNow.toISOString(),
        photo_url: storagePath,
        match_score: null,
        status: 'pending',
        is_manual_review: true,
        ...(parsed.data.location
          ? {
              checkin_latitude: parsed.data.location.latitude,
              checkin_longitude: parsed.data.location.longitude,
              checkin_accuracy_meters: parsed.data.location.accuracyMeters ?? null,
              checkin_distance_meters: geofenceCheck.distanceMeters ?? null,
            }
          : {}),
        notes:
          parsed.data.note?.trim() ||
          `Manual review requested after ${failedCount} failed automated scans`,
      })
      .select('*')
      .single();

    if (attErr || !created) {
      throw new Error(attErr?.message ?? 'Could not create manual review record.');
    }

    await admin.from('face_scan_attempts').insert({
      staff_id: staffId,
      schedule_id: targetSchedule.id,
      liveness_passed: false,
      result: 'manual_review',
      photo_path: storagePath,
      liveness_reason: 'Submitted fallback photo for admin approval',
    });

    await admin.from('team_activity_feed').insert({
      actor_id: staffId,
      actor_name: auth.session.profile.name,
      event_type: 'handover_pending',
      shift_date: todayDhaka,
      shift_code: targetSchedule.shift_code,
      summary: `Manual photo review submitted · Shift ${targetSchedule.shift_code}`,
      detail: 'Awaiting Admin review',
      tone: 'waiting',
    });

    const { data: admins } = await admin
      .from('users')
      .select('id')
      .eq('role', 'admin')
      .eq('active', true);

    if (admins && admins.length > 0) {
      await admin.from('notifications').insert(
        admins.map((a) => ({
          user_id: a.id,
          type: 'manual_attendance_review',
          title: `Manual Attendance Review · ${auth.session.profile.name}`,
          body: `${auth.session.profile.name} submitted a check-in photo for Shift ${targetSchedule.shift_code} after failed face scans.`,
        })),
      );
    }

    return NextResponse.json({
      ok: true,
      attendanceId: created.id,
      status: 'pending',
      checkInTime: created.check_in_time,
      shiftCode: targetSchedule.shift_code,
      photoSignedUrl: signedUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Manual review submission failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
