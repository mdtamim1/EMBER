import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AdminPortalClient } from '@/components/admin/AdminPortalClient';
import type { SafeAdminStaffMember } from '@/components/admin/AdminStaffPanel';
import type { AdminPendingHandoverItem } from '@/components/shifts/AdminPendingHandoversPanel';
import { addDaysDhakaKey } from '@/features/admin/schedule-helpers';
import { getDhakaShopWeekRange } from '@/features/ledger';
import { isAndroidAppUserAgent } from '@/lib/app-context';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  createPrivateFaceSignedUrl,
  getAdminOrSessionClient,
  loadShopBiometricSettings,
} from '@/server/attendance-service';
import { requireAuthenticatedRole } from '@/server/auth';
import { runPreShiftReminderScheduler } from '@/server/notifications';
import { loadMonthlyAccountingSnapshot } from '@/server/reports';
import { loadMoneySettlementWorkspace } from '@/server/settlement';
import { runAutoCloseExpiredShifts } from '@/server/shifts';
import { runAutoExpireSwapRequests } from '@/server/swaps';
import { toDhakaDateKey } from '@/server/time';
import type { ShiftCode } from '@/types';

export const dynamic = 'force-dynamic';

function getAdminScheduleRange(todayDhaka: string): { start: string; end: string } {
  const currentWeekStart = getDhakaShopWeekRange(todayDhaka).start;
  const prevWeekStart = addDaysDhakaKey(currentWeekStart, -7);
  const [yStr, mStr] = todayDhaka.split('-');
  const daysInMonth = new Date(Date.UTC(Number(yStr), Number(mStr), 0)).getUTCDate();
  const monthStart = `${yStr}-${mStr}-01`;
  const monthEnd = `${yStr}-${mStr}-${String(daysInMonth).padStart(2, '0')}`;
  const threeWeeksAhead = addDaysDhakaKey(todayDhaka, 21);

  return {
    start: prevWeekStart < monthStart ? prevWeekStart : monthStart,
    end: threeWeeksAhead > monthEnd ? threeWeeksAhead : monthEnd,
  };
}

export default async function AdminPanelPage() {
  if (isAndroidAppUserAgent((await headers()).get('user-agent'))) {
    redirect('/staff');
  }

  const session = await requireAuthenticatedRole('admin');
  const supabase = await createClient();
  const storageClient = await getAdminOrSessionClient();
  const now = new Date();
  const todayDhaka = toDhakaDateKey(now);
  const schedBounds = getAdminScheduleRange(todayDhaka);

  if (hasSupabaseServiceKey()) {
    const adminDb = createAdminClient();
    await Promise.all([
      runAutoCloseExpiredShifts(adminDb, now).catch(() => null),
      runAutoExpireSwapRequests(adminDb, now).catch(() => null),
      runPreShiftReminderScheduler(adminDb, now).catch(() => null),
    ]);
  }

  const [
    usersRes,
    scheduleRes,
    attendanceRes,
    handoversRes,
    swapRequestsRes,
    ledgerRes,
    feedRes,
    auditRes,
    scanAttemptsRes,
    deliveriesRes,
    settings,
    monthlySnapshot,
    settlementWorkspace,
  ] = await Promise.all([
    supabase.from('users').select('*').order('role').order('name'),
    supabase
      .from('schedule')
      .select('*')
      .gte('shift_date', schedBounds.start)
      .lte('shift_date', schedBounds.end)
      .order('shift_date', { ascending: true })
      .order('shift_code', { ascending: true })
      .limit(300),
    supabase.from('attendance').select('*').order('check_in_time', { ascending: false }).limit(60),
    supabase.from('handovers').select('*').order('requested_at', { ascending: false }).limit(20),
    supabase.from('swap_requests').select('*').order('created_at', { ascending: false }).limit(50),
    supabase
      .from('ledger_entries')
      .select('*')
      .order('entry_date', { ascending: false })
      .limit(100),
    supabase
      .from('team_activity_feed')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(18),
    supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(60),
    supabase
      .from('face_scan_attempts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30),
    supabase
      .from('notification_deliveries')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(60),
    loadShopBiometricSettings(storageClient),
    loadMonthlyAccountingSnapshot(storageClient, todayDhaka.slice(0, 7), now),
    loadMoneySettlementWorkspace(storageClient, {
      viewerId: session.userId,
      viewerRole: 'admin',
      canEnterDailySettlement: true,
      monthKey: todayDhaka.slice(0, 7),
      year: Number.parseInt(todayDhaka.slice(0, 4), 10),
      todayDhaka,
    }),
  ]);

  const rawAttendance = attendanceRes.data ?? [];
  const attendanceWithUrls = await Promise.all(
    rawAttendance.map(async (row) => ({
      ...row,
      photoSignedUrl: await createPrivateFaceSignedUrl(storageClient, row.photo_url, 1800),
    })),
  );

  const safeUsers: SafeAdminStaffMember[] = (usersRes.data ?? []).map((u) => ({
    id: u.id,
    name: u.name,
    phone: u.phone,
    role: u.role,
    active: u.active,
    photo_url: u.photo_url,
    face_enrolled_at: u.face_enrolled_at,
    face_sample_count: u.face_sample_count,
    biometric_consent_at: 'biometric_consent_at' in u ? u.biometric_consent_at : null,
    hasPin: Boolean(u.pin_hash),
  }));

  const nameById = new Map(safeUsers.map((u) => [u.id, u.name]));
  const scheduleRows = scheduleRes.data ?? [];
  const scheduleMetaById = new Map(
    scheduleRows.map((s) => [
      s.id,
      { shiftDate: s.shift_date, shiftCode: s.shift_code as ShiftCode },
    ]),
  );
  const attUrlById = new Map(attendanceWithUrls.map((a) => [a.id, a.photoSignedUrl]));

  const pendingHandoverRows = (handoversRes.data ?? []).filter((h) => h.status === 'pending');
  if (pendingHandoverRows.length > 0) {
    const missingIds = Array.from(
      new Set(
        pendingHandoverRows
          .flatMap((h) => [h.schedule_id, h.outgoing_schedule_id])
          .filter((id): id is string => Boolean(id))
          .filter((id) => !scheduleMetaById.has(id)),
      ),
    );
    if (missingIds.length > 0) {
      const { data: extraSlots } = await supabase
        .from('schedule')
        .select('id, shift_date, shift_code')
        .in('id', missingIds);
      for (const s of extraSlots ?? []) {
        scheduleMetaById.set(s.id, {
          shiftDate: s.shift_date,
          shiftCode: s.shift_code as ShiftCode,
        });
      }
    }
  }

  const pendingHandoverItems: AdminPendingHandoverItem[] = pendingHandoverRows.map((h) => {
    const incomingSlot = scheduleMetaById.get(h.schedule_id);
    const outgoingSlot = h.outgoing_schedule_id
      ? scheduleMetaById.get(h.outgoing_schedule_id)
      : null;
    const incomingCode: ShiftCode = incomingSlot?.shiftCode ?? 'B';
    const outgoingCode: ShiftCode = outgoingSlot?.shiftCode ?? (incomingCode === 'C' ? 'B' : 'A');

    return {
      id: h.id,
      requestedAt: h.requested_at,
      outgoingStaffName: nameById.get(h.outgoing_staff_id) ?? 'Outgoing Staff',
      incomingStaffName: nameById.get(h.incoming_staff_id) ?? 'Incoming Staff',
      incomingPhotoSignedUrl: h.attendance_id ? (attUrlById.get(h.attendance_id) ?? null) : null,
      shiftDate: incomingSlot?.shiftDate ?? todayDhaka,
      outgoingShiftCode: outgoingCode,
      incomingShiftCode: incomingCode,
      reminderCount: h.reminder_count ?? 0,
    };
  });

  return (
    <AdminPortalClient
      adminName={session.profile.name}
      todayDhaka={todayDhaka}
      users={safeUsers}
      schedule={scheduleRows}
      attendance={attendanceWithUrls}
      handovers={handoversRes.data ?? []}
      pendingHandoverItems={pendingHandoverItems}
      handoverTimeoutMinutes={settings.handoverTimeoutMinutes}
      swapRequests={swapRequestsRes.data ?? []}
      ledgerEntries={ledgerRes.data ?? []}
      feed={feedRes.data ?? []}
      auditLogs={auditRes.data ?? []}
      scanAttempts={scanAttemptsRes.data ?? []}
      deliveries={deliveriesRes.data ?? []}
      settings={settings}
      initialMonthlyReport={monthlySnapshot.report}
      initialMonthClosure={monthlySnapshot.closure}
      initialSettlementWorkspace={settlementWorkspace}
    />
  );
}
