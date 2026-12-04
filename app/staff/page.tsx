import type {
  PendingIncomingHandoverView,
  PendingOutgoingHandoverView,
} from '@/components/shifts/HandoverStatusCards';
import { StaffPortalClient } from '@/components/staff/StaffPortalClient';
import { hasSupabaseServiceKey } from '@/lib/env';
import type { ShopGeofenceConfig } from '@/lib/geofence';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { createPrivateFaceSignedUrl, getAdminOrSessionClient } from '@/server/attendance-service';
import { requireAuthenticatedRole } from '@/server/auth';
import { runPreShiftReminderScheduler } from '@/server/notifications';
import { loadMoneySettlementWorkspace } from '@/server/settlement';
import { runAutoCloseExpiredShifts } from '@/server/shifts';
import { runAutoExpireSwapRequests } from '@/server/swaps';
import { toDhakaDateKey } from '@/server/time';
import type { ShiftCode } from '@/types';

export const dynamic = 'force-dynamic';

function getScheduleQueryBounds(todayDhaka: string, now: Date): { start: string; end: string } {
  const [yearStr, monthStr] = todayDhaka.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
  const monthStart = `${yearStr}-${monthStr}-01`;
  const monthEnd = `${yearStr}-${monthStr}-${String(daysInMonth).padStart(2, '0')}`;
  const fourteenDaysAhead = toDhakaDateKey(new Date(now.getTime() + 14 * 86_400_000));
  return {
    start: monthStart,
    end: fourteenDaysAhead > monthEnd ? fourteenDaysAhead : monthEnd,
  };
}

export default async function StaffPortalPage() {
  const session = await requireAuthenticatedRole();
  const supabase = await createClient();
  const storageClient = await getAdminOrSessionClient();
  const now = new Date();
  const todayDhaka = toDhakaDateKey(now);
  const scheduleBounds = getScheduleQueryBounds(todayDhaka, now);

  if (hasSupabaseServiceKey()) {
    const adminDb = createAdminClient();
    await Promise.all([
      runAutoCloseExpiredShifts(adminDb, now).catch(() => null),
      runAutoExpireSwapRequests(adminDb, now).catch(() => null),
      runPreShiftReminderScheduler(adminDb, now).catch(() => null),
    ]);
  }

  const [
    profilesRes,
    scheduleRes,
    feedRes,
    ledgerRes,
    notificationsRes,
    latestAttRes,
    pendingHandoversRes,
    swapRequestsRes,
    settingsRes,
    myPhotoSignedUrl,
    settlementWorkspace,
  ] = await Promise.all([
    supabase.from('staff_public_profiles').select('*').eq('role', 'staff').order('name'),
    supabase
      .from('schedule')
      .select('*')
      .gte('shift_date', scheduleBounds.start)
      .lte('shift_date', scheduleBounds.end)
      .order('shift_date', { ascending: true })
      .order('shift_code', { ascending: true })
      .limit(180),
    supabase
      .from('team_activity_feed')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(24),
    supabase.from('ledger_entries').select('*').order('entry_date', { ascending: false }),
    supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(40),
    supabase
      .from('attendance')
      .select('id, check_in_time, match_score, status, photo_url, is_manual_review')
      .eq('staff_id', session.userId)
      .order('check_in_time', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('handovers')
      .select('*')
      .eq('status', 'pending')
      .order('requested_at', { ascending: false }),
    supabase.from('swap_requests').select('*').order('created_at', { ascending: false }).limit(40),
    supabase
      .from('shop_settings')
      .select(
        'shift_reminder_minutes, handover_timeout_minutes, voice_reminder_text, geofence_enabled, shop_latitude, shop_longitude, shop_radius_meters, shop_location_label',
      )
      .eq('id', 1)
      .maybeSingle(),
    createPrivateFaceSignedUrl(storageClient, session.profile.photo_url, 3600),
    loadMoneySettlementWorkspace(storageClient, {
      viewerId: session.userId,
      viewerRole: session.role === 'admin' ? 'admin' : 'staff',
      canEnterDailySettlement: Boolean(session.profile.can_enter_daily_settlement),
      monthKey: todayDhaka.slice(0, 7),
      year: Number.parseInt(todayDhaka.slice(0, 4), 10),
      todayDhaka,
    }),
  ]);

  const profiles = profilesRes.data ?? [];
  const nameById = new Map(profiles.map((p) => [p.id, p.name]));
  const scheduleRows = scheduleRes.data ?? [];
  const rawHandovers = pendingHandoversRes.data ?? [];
  const shiftReminderMinutes = settingsRes.data?.shift_reminder_minutes ?? 15;
  const handoverTimeoutMinutes = settingsRes.data?.handover_timeout_minutes ?? 15;
  const voiceReminderText =
    settingsRes.data?.voice_reminder_text ??
    'Apnar duty 15 minute por shuru hobe, dokane ashar jonno ready hon';
  const shopGeofence: ShopGeofenceConfig = {
    geofenceEnabled: Boolean(settingsRes.data?.geofence_enabled),
    shopLatitude:
      typeof settingsRes.data?.shop_latitude === 'number' ? settingsRes.data.shop_latitude : null,
    shopLongitude:
      typeof settingsRes.data?.shop_longitude === 'number' ? settingsRes.data.shop_longitude : null,
    shopRadiusMeters: settingsRes.data?.shop_radius_meters ?? 50,
    shopLocationLabel: settingsRes.data?.shop_location_label ?? '',
  };

  const scheduleMetaById = new Map(
    scheduleRows.map((s) => [
      s.id,
      { shiftDate: s.shift_date, shiftCode: s.shift_code as ShiftCode },
    ]),
  );

  if (rawHandovers.length > 0) {
    const missingScheduleIds = Array.from(
      new Set(
        rawHandovers
          .flatMap((h) => [h.schedule_id, h.outgoing_schedule_id])
          .filter((id): id is string => Boolean(id))
          .filter((id) => !scheduleMetaById.has(id)),
      ),
    );
    if (missingScheduleIds.length > 0) {
      const { data: extraSlots } = await supabase
        .from('schedule')
        .select('id, shift_date, shift_code')
        .in('id', missingScheduleIds);
      for (const s of extraSlots ?? []) {
        scheduleMetaById.set(s.id, {
          shiftDate: s.shift_date,
          shiftCode: s.shift_code as ShiftCode,
        });
      }
    }
  }

  const outgoingRows = rawHandovers.filter((h) => h.outgoing_staff_id === session.userId);
  const attLookup = new Map<string, { photoSignedUrl: string | null; checkInTime: string }>();
  const outgoingAttIds = outgoingRows
    .map((h) => h.attendance_id)
    .filter((id): id is string => Boolean(id));

  if (outgoingAttIds.length > 0 && hasSupabaseServiceKey()) {
    const { data: attRows } = await storageClient
      .from('attendance')
      .select('id, photo_url, check_in_time')
      .in('id', outgoingAttIds);

    await Promise.all(
      (attRows ?? []).map(async (att) => {
        attLookup.set(att.id, {
          photoSignedUrl: await createPrivateFaceSignedUrl(storageClient, att.photo_url, 1800),
          checkInTime: att.check_in_time,
        });
      }),
    );
  }

  const pendingOutgoingHandovers: PendingOutgoingHandoverView[] = outgoingRows.map((h) => {
    const incomingSlot = scheduleMetaById.get(h.schedule_id);
    const outgoingSlot = h.outgoing_schedule_id
      ? scheduleMetaById.get(h.outgoing_schedule_id)
      : null;
    const incomingCode: ShiftCode = incomingSlot?.shiftCode ?? 'B';
    const outgoingCode: ShiftCode = outgoingSlot?.shiftCode ?? (incomingCode === 'C' ? 'B' : 'A');
    const att = h.attendance_id ? attLookup.get(h.attendance_id) : undefined;

    return {
      id: h.id,
      requestedAt: h.requested_at,
      incomingStaffId: h.incoming_staff_id,
      incomingStaffName: nameById.get(h.incoming_staff_id) ?? 'Incoming Staff',
      incomingPhotoSignedUrl: att?.photoSignedUrl ?? null,
      incomingCheckInTime: att?.checkInTime ?? h.requested_at,
      shiftDate: incomingSlot?.shiftDate ?? todayDhaka,
      incomingShiftCode: incomingCode,
      outgoingShiftCode: outgoingCode,
      reminderCount: h.reminder_count ?? 0,
    };
  });

  const pendingIncomingHandovers: PendingIncomingHandoverView[] = rawHandovers
    .filter((h) => h.incoming_staff_id === session.userId)
    .map((h) => {
      const incomingSlot = scheduleMetaById.get(h.schedule_id);
      const outgoingSlot = h.outgoing_schedule_id
        ? scheduleMetaById.get(h.outgoing_schedule_id)
        : null;
      const incomingCode: ShiftCode = incomingSlot?.shiftCode ?? 'B';
      const outgoingCode: ShiftCode = outgoingSlot?.shiftCode ?? (incomingCode === 'C' ? 'B' : 'A');

      return {
        id: h.id,
        requestedAt: h.requested_at,
        outgoingStaffId: h.outgoing_staff_id,
        outgoingStaffName: nameById.get(h.outgoing_staff_id) ?? 'Outgoing Staff',
        shiftDate: incomingSlot?.shiftDate ?? todayDhaka,
        incomingShiftCode: incomingCode,
        outgoingShiftCode: outgoingCode,
        reminderCount: h.reminder_count ?? 0,
        lastRemindedAt: h.last_reminded_at,
      };
    });

  const latestAttendance = latestAttRes.data
    ? {
        id: latestAttRes.data.id,
        checkInTime: latestAttRes.data.check_in_time,
        matchScore: latestAttRes.data.match_score,
        status: latestAttRes.data.status,
        isManualReview: latestAttRes.data.is_manual_review,
        photoSignedUrl: await createPrivateFaceSignedUrl(
          storageClient,
          latestAttRes.data.photo_url,
          1800,
        ),
      }
    : null;

  return (
    <StaffPortalClient
      userId={session.userId}
      role={session.role}
      profileSynced={session.profileSynced}
      userName={session.profile.name}
      userPhone={session.profile.phone}
      myPhotoSignedUrl={myPhotoSignedUrl}
      voiceAlertsEnabled={session.profile.voice_alerts_enabled ?? true}
      voiceReminderText={voiceReminderText}
      shiftReminderMinutes={shiftReminderMinutes}
      hasPinConfigured={Boolean(session.profile.pin_hash)}
      pinUpdatedAt={session.profile.pin_updated_at ?? null}
      todayDhaka={todayDhaka}
      profiles={profiles}
      schedule={scheduleRows}
      feed={feedRes.data ?? []}
      ledgerEntries={ledgerRes.data ?? []}
      notifications={notificationsRes.data ?? []}
      latestAttendance={latestAttendance}
      pendingOutgoingHandovers={pendingOutgoingHandovers}
      pendingIncomingHandovers={pendingIncomingHandovers}
      handoverTimeoutMinutes={handoverTimeoutMinutes}
      shopGeofence={shopGeofence}
      swapRequests={swapRequestsRes.data ?? []}
      initialSettlementWorkspace={settlementWorkspace}
    />
  );
}
