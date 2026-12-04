'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatInTimeZone } from 'date-fns-tz';
import {
  AlertTriangle,
  Camera,
  Check,
  Clock,
  ExternalLink,
  Filter,
  MapPin,
  Radio,
  ScanFace,
  Wallet,
  X,
} from 'lucide-react';
import { AdminAuditPanel } from '@/components/admin/AdminAuditPanel';
import { AdminFaceEnrollmentModal } from '@/components/admin/AdminFaceEnrollmentModal';
import { AdminNotificationsPanel } from '@/components/admin/AdminNotificationsPanel';
import { AdminReportsPanel } from '@/components/admin/AdminReportsPanel';
import { AdminSchedulePanel } from '@/components/admin/AdminSchedulePanel';
import { AdminSettingsPanel } from '@/components/admin/AdminSettingsPanel';
import { AdminStaffPanel, type SafeAdminStaffMember } from '@/components/admin/AdminStaffPanel';
import { AdminSwapsPanel } from '@/components/admin/AdminSwapsPanel';
import { AdminMoneySettlementPanel } from '@/components/settlement/AdminMoneySettlementPanel';
import {
  AdminPendingHandoversPanel,
  type AdminPendingHandoverItem,
} from '@/components/shifts/AdminPendingHandoversPanel';
import { AdminShell, type AdminSectionKey } from '@/components/shell';
import { PageTransition, TiltCard } from '@/components/three';
import {
  AnimatedCounter,
  AvatarFireRing,
  Badge,
  EmptyState,
  GlassCard,
  GlowButton,
  useToast,
} from '@/components/ui';
import type { MonthlyAccountingReport } from '@/features/reports';
import { formatBdt } from '@/features/settlement';
import { SHIFT_WINDOWS, SHOP_TIMEZONE } from '@/lib/constants';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import { useEmberRealtime } from '@/lib/supabase/realtime';
import { cn, getInitials } from '@/lib/utils';
import type { ShopBiometricSettings } from '@/server/attendance-service';
import type { MoneySettlementWorkspacePayload } from '@/server/settlement';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];
type AttendanceWithPhoto = Database['public']['Tables']['attendance']['Row'] & {
  photoSignedUrl: string | null;
};
type HandoverRow = Database['public']['Tables']['handovers']['Row'];
type SwapRow = Database['public']['Tables']['swap_requests']['Row'];
type LedgerRow = Database['public']['Tables']['ledger_entries']['Row'];
type FeedRow = Database['public']['Tables']['team_activity_feed']['Row'];
type AuditRow = Database['public']['Tables']['audit_log']['Row'];
type ScanAttemptRow = Database['public']['Tables']['face_scan_attempts']['Row'];
type DeliveryRow = Database['public']['Tables']['notification_deliveries']['Row'];
type ClosureRow = Database['public']['Tables']['monthly_closures']['Row'];

function buildGoogleMapsPinUrl(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): string | null {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    (latitude === 0 && longitude === 0)
  ) {
    return null;
  }
  return `https://www.google.com/maps/search/?api=1&query=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
}

function AttendanceLocationProof({
  latitude,
  longitude,
  distanceMeters,
  accuracyMeters,
  compact = false,
}: {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  distanceMeters: number | null | undefined;
  accuracyMeters: number | null | undefined;
  compact?: boolean;
}) {
  const mapUrl = buildGoogleMapsPinUrl(latitude, longitude);
  const hasDistance = typeof distanceMeters === 'number' && Number.isFinite(distanceMeters);
  const hasAccuracy = typeof accuracyMeters === 'number' && Number.isFinite(accuracyMeters);

  if (!mapUrl && !hasDistance && !hasAccuracy) {
    return null;
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-1.5',
        compact ? 'mt-1 text-[10px]' : 'mt-1.5 text-[11px]',
      )}
    >
      {hasDistance && (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#FF6A1A]/30 bg-[#FF6A1A]/10 px-2 py-0.5 font-mono text-[#FFB347]">
          {Math.round(distanceMeters)}m from shop
        </span>
      )}
      {hasAccuracy && (
        <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[#D7C7BF]">
          GPS ±{Math.round(accuracyMeters)}m
        </span>
      )}
      {mapUrl && (
        <a
          href={mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-300 transition hover:bg-emerald-500/20"
        >
          <MapPin className="h-2.5 w-2.5" />
          View on Map
          <ExternalLink className="h-2.5 w-2.5" />
        </a>
      )}
    </div>
  );
}

function OfflineSyncProofBadge({
  isOfflineSync,
  timeVerified,
  capturedAt,
  syncedAt,
}: {
  isOfflineSync: boolean;
  timeVerified: boolean;
  capturedAt: string | null;
  syncedAt: string | null;
}) {
  if (!isOfflineSync) return null;

  const capturedLabel = capturedAt
    ? formatInTimeZone(new Date(capturedAt), SHOP_TIMEZONE, 'HH:mm')
    : '??';
  const syncedLabel = syncedAt
    ? formatInTimeZone(new Date(syncedAt), SHOP_TIMEZONE, 'HH:mm')
    : '??';

  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <Badge variant={timeVerified ? 'waiting' : 'rejected'}>
        {timeVerified ? 'Offline Synced' : 'Clock Mismatch · Verify'}
      </Badge>
      <span className="font-mono text-[10px] text-[#D7C7BF]">
        Captured {capturedLabel} → Synced {syncedLabel}
      </span>
    </div>
  );
}

interface AdminPortalClientProps {
  adminName: string;
  todayDhaka: string;
  users: SafeAdminStaffMember[];
  schedule: ScheduleRow[];
  attendance: AttendanceWithPhoto[];
  handovers: HandoverRow[];
  pendingHandoverItems: AdminPendingHandoverItem[];
  handoverTimeoutMinutes: number;
  swapRequests: SwapRow[];
  ledgerEntries: LedgerRow[];
  feed: FeedRow[];
  auditLogs: AuditRow[];
  scanAttempts: ScanAttemptRow[];
  deliveries: DeliveryRow[];
  settings: ShopBiometricSettings;
  initialMonthlyReport: MonthlyAccountingReport;
  initialMonthClosure: ClosureRow | null;
  initialSettlementWorkspace: MoneySettlementWorkspacePayload;
}

export function AdminPortalClient({
  adminName,
  todayDhaka,
  users,
  schedule,
  attendance,
  handovers,
  pendingHandoverItems,
  handoverTimeoutMinutes,
  swapRequests,
  ledgerEntries,
  feed,
  auditLogs,
  scanAttempts,
  deliveries,
  settings,
  initialMonthlyReport,
  initialMonthClosure,
  initialSettlementWorkspace,
}: AdminPortalClientProps) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [activeSection, setActiveSection] = useState<AdminSectionKey>('dashboard');
  const [enrollTarget, setEnrollTarget] = useState<{ id: string; name: string } | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [runningAutoClose, setRunningAutoClose] = useState(false);

  // Attendance Filters
  const [attStaffFilter, setAttStaffFilter] = useState<string>('all');
  const [attDateFilter, setAttDateFilter] = useState<string>('');
  const [attStatusFilter, setAttStatusFilter] = useState<string>('all');

  useEmberRealtime({
    channelName: 'ember-admin-live',
    tables: [
      'attendance',
      'schedule',
      'notifications',
      'team_activity_feed',
      'handovers',
      'swap_requests',
      'ledger_entries',
      'face_scan_attempts',
      'daily_money_settlements',
      'money_staff_payouts',
    ],
    onChange: (table) => {
      pushToast({
        title: `Realtime sync: ${table.replace(/_/g, ' ')}`,
        description: 'Control center updated from Supabase.',
        variant: 'ember',
        durationMs: 2400,
      });
      router.refresh();
    },
  });

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const userNameMap = useMemo(() => new Map(users.map((u) => [u.id, u.name])), [users]);

  const staffUsers = useMemo(() => users.filter((u) => u.role === 'staff'), [users]);
  const staffMembers = useMemo(() => staffUsers.filter((u) => u.active), [staffUsers]);
  const staffAttendance = useMemo(
    () => attendance.filter((att) => userMap.get(att.staff_id)?.role !== 'admin'),
    [attendance, userMap],
  );
  const staffScanAttempts = useMemo(
    () => scanAttempts.filter((attempt) => userMap.get(attempt.staff_id)?.role !== 'admin'),
    [scanAttempts, userMap],
  );
  const enrolledStaffCount = useMemo(
    () => staffMembers.filter((u) => Boolean(u.face_enrolled_at)).length,
    [staffMembers],
  );

  const onDutyTodaySlots = useMemo(
    () =>
      schedule.filter(
        (s) =>
          s.shift_date === todayDhaka &&
          s.status === 'on_duty' &&
          userMap.get(s.assigned_staff_id ?? '')?.role !== 'admin',
      ),
    [schedule, todayDhaka, userMap],
  );
  const waitingSlotsToday = useMemo(
    () =>
      schedule.filter(
        (s) =>
          s.shift_date === todayDhaka &&
          s.status === 'arrived' &&
          userMap.get(s.assigned_staff_id ?? '')?.role !== 'admin',
      ),
    [schedule, todayDhaka, userMap],
  );
  const pendingManualReviews = useMemo(
    () => staffAttendance.filter((a) => a.status === 'pending').length,
    [staffAttendance],
  );
  const pendingHandovers = useMemo(
    () => handovers.filter((h) => h.status === 'pending').length,
    [handovers],
  );

  const failedScansRecent = useMemo(
    () =>
      staffScanAttempts.filter(
        (s) =>
          s.result === 'mismatch' || s.result === 'liveness_failed' || s.result === 'rate_limited',
      ),
    [staffScanAttempts],
  );
  const lateSlotsToday = useMemo(
    () =>
      schedule.filter(
        (s) =>
          s.shift_date === todayDhaka &&
          (s.is_late || s.late_minutes > 0) &&
          userMap.get(s.assigned_staff_id ?? '')?.role !== 'admin',
      ),
    [schedule, todayDhaka, userMap],
  );
  const totalLiveAlerts = pendingHandovers + failedScansRecent.length + lateSlotsToday.length;

  const schedulePreviewDates = useMemo(
    () =>
      Array.from(
        new Set(schedule.filter((s) => s.shift_date >= todayDhaka).map((s) => s.shift_date)),
      ).slice(0, 7),
    [schedule, todayDhaka],
  );

  const filteredAttendance = useMemo(() => {
    return staffAttendance.filter((att) => {
      if (attStaffFilter !== 'all' && att.staff_id !== attStaffFilter) return false;
      if (attStatusFilter !== 'all' && att.status !== attStatusFilter) return false;
      if (attDateFilter) {
        const attDate = formatInTimeZone(new Date(att.check_in_time), SHOP_TIMEZONE, 'yyyy-MM-dd');
        if (attDate !== attDateFilter) return false;
      }
      return true;
    });
  }, [staffAttendance, attStaffFilter, attDateFilter, attStatusFilter]);

  const handleAttendanceReview = async (
    attendanceId: string,
    decision: 'approved' | 'rejected',
  ) => {
    setReviewingId(attendanceId);
    try {
      const res = await fetch('/api/admin/attendance/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attendanceId, decision }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Failed to update review.');

      pushToast({
        title: `Attendance ${decision}`,
        description: 'Shift status updated, notification sent, and audit log recorded.',
        variant: decision === 'approved' ? 'success' : 'warning',
      });
      router.refresh();
    } catch (err) {
      pushToast({
        title: 'Review failed',
        description: err instanceof Error ? err.message : 'Unable to review attendance.',
        variant: 'error',
      });
    } finally {
      setReviewingId(null);
    }
  };

  const handleRunAutoClose = async () => {
    setRunningAutoClose(true);
    try {
      const res = await fetch('/api/shifts/auto-close', { method: 'POST' });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Failed to run auto-close check.');

      pushToast({
        title:
          payload.closedCount > 0
            ? `Auto-closed ${payload.closedCount} expired shift(s)`
            : 'No expired shifts to close',
        description:
          payload.closedCount > 0
            ? 'Clamped cleanly to 22:00 Asia/Dhaka closing time.'
            : 'All active shifts are within live operating boundaries.',
        variant: payload.closedCount > 0 ? 'success' : 'info',
      });
      router.refresh();
    } catch (err) {
      pushToast({
        title: 'Auto-close check failed',
        description: err instanceof Error ? err.message : 'Unable to run auto-close check.',
        variant: 'error',
      });
    } finally {
      setRunningAutoClose(false);
    }
  };

  return (
    <>
      <AdminFaceEnrollmentModal
        open={Boolean(enrollTarget)}
        staff={enrollTarget}
        onClose={() => setEnrollTarget(null)}
        onEnrolled={() => router.refresh()}
      />

      <AdminShell
        title="Admin Control Center"
        subtitle="Full Shop Command: Live Floor, Drag-and-Drop Schedule, Staff, Swaps, Ledger & Audit · Asia/Dhaka"
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        adminName={adminName}
        adminInitials={getInitials(adminName)}
        showSignOut
      >
        <PageTransition key={activeSection}>
          {activeSection === 'dashboard' && (
            <div className="space-y-6">
              {(!settings.geofenceEnabled || settings.shopLatitude === null) && (
                <GlassCard
                  variant="ember"
                  className="flex flex-wrap items-center justify-between gap-3 border-amber-400/35 p-4"
                >
                  <div className="flex items-start gap-3">
                    <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#FFB347]" />
                    <div>
                      <p className="font-display text-sm font-bold text-[#FFF7F2]">
                        Set Shop Location on Map to Lock Attendance
                      </p>
                      <p className="text-xs text-[#D7C7BF]">
                        Pin your shop on the interactive map in Shop Settings so staff can only
                        check in from inside your shop radius.
                      </p>
                    </div>
                  </div>
                  <GlowButton
                    variant="primary"
                    size="sm"
                    onClick={() => setActiveSection('settings')}
                  >
                    Pin Shop on Map
                  </GlowButton>
                </GlassCard>
              )}

              {/* 3D Animated KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <TiltCard variant="ember">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#D7C7BF]">On Duty Now</span>
                      <Badge variant="on_duty" pulse>
                        Live
                      </Badge>
                    </div>
                    <p className="font-display text-3xl font-bold text-[#FFF7F2]">
                      <AnimatedCounter value={onDutyTodaySlots.length} /> / 3
                    </p>
                    <p className="text-xs text-[#9B8A82]">
                      {onDutyTodaySlots.length > 0
                        ? onDutyTodaySlots
                            .map(
                              (s) =>
                                `${s.assigned_staff_id ? (userMap.get(s.assigned_staff_id)?.name.split(' ')[0] ?? 'Staff') : 'Staff'} (${s.shift_code})`,
                            )
                            .join(', ')
                        : `No active shift (${todayDhaka})`}
                    </p>
                  </div>
                </TiltCard>

                <TiltCard variant="default">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#D7C7BF]">Waiting Approvals</span>
                      <Clock className="h-4 w-4 text-amber-400" />
                    </div>
                    <p className="font-display text-3xl font-bold text-amber-300">
                      <AnimatedCounter value={pendingHandovers + pendingManualReviews} />
                    </p>
                    <p className="text-xs text-[#9B8A82]">
                      {pendingHandovers} handovers · {pendingManualReviews} manual reviews
                    </p>
                  </div>
                </TiltCard>

                <TiltCard variant="default">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#D7C7BF]">
                        Floor &amp; Face Alerts
                      </span>
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                    </div>
                    <p
                      className={cn(
                        'font-display text-3xl font-bold',
                        totalLiveAlerts > 0 ? 'text-rose-300' : 'text-emerald-300',
                      )}
                    >
                      <AnimatedCounter value={totalLiveAlerts} />
                    </p>
                    <p className="text-xs text-[#9B8A82]">
                      {lateSlotsToday.length} late · {failedScansRecent.length} failed scans
                    </p>
                  </div>
                </TiltCard>

                <TiltCard variant="default">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#D7C7BF]">Faces Enrolled</span>
                      <ScanFace className="h-4 w-4 text-[#FFB347]" />
                    </div>
                    <p className="font-display text-3xl font-bold text-[#FFF7F2]">
                      <AnimatedCounter value={enrolledStaffCount} /> / {staffMembers.length}
                    </p>
                    <p className="text-xs text-[#9B8A82]">
                      Threshold: {(settings.faceMatchThreshold * 100).toFixed(0)}%
                    </p>
                  </div>
                </TiltCard>
              </div>

              {/* Money Settlement Quick Command Card */}
              <GlassCard
                variant="ember"
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF6A1A]/20 text-[#FFB347]">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-sm font-bold text-[#FFF7F2]">
                        Money Settlement · {initialSettlementWorkspace.monthLedger.monthLabel}
                      </p>
                      <Badge variant="gold">
                        {initialSettlementWorkspace.monthLedger.totals.daysLogged} days logged
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-[#D7C7BF]">
                      Sell{' '}
                      <span className="font-mono font-semibold text-emerald-300">
                        {formatBdt(initialSettlementWorkspace.monthLedger.totals.totalSellBdt)}
                      </span>{' '}
                      · Closing Cash{' '}
                      <span className="font-mono font-semibold text-[#FFF7F2]">
                        {formatBdt(initialSettlementWorkspace.monthLedger.totals.closingCashInBdt)}
                      </span>{' '}
                      · Savings{' '}
                      <span className="font-mono font-semibold text-[#FFB347]">
                        {formatBdt(initialSettlementWorkspace.monthLedger.totals.totalSavingsBdt)}
                      </span>
                    </p>
                  </div>
                </div>
                <GlowButton
                  variant="primary"
                  size="sm"
                  onClick={() => setActiveSection('settlement')}
                >
                  Open Money Settlement
                </GlowButton>
              </GlassCard>

              {/* Active Floor & Alerts Monitor */}
              <GlassCard variant="default" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold text-[#FFF7F2]">
                    Live Floor Status &amp; Exception Alerts ({todayDhaka})
                  </h2>
                  <div className="flex items-center gap-2">
                    <GlowButton
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveSection('notifications')}
                    >
                      Push &amp; Delivery Log ({deliveries.length})
                    </GlowButton>
                    <GlowButton
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveSection('audit')}
                    >
                      View Audit Log ({auditLogs.length})
                    </GlowButton>
                  </div>
                </div>

                <div className="grid gap-2.5 md:grid-cols-3">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3">
                    <p className="text-[11px] font-semibold text-emerald-300 uppercase">
                      Active On Duty ({onDutyTodaySlots.length})
                    </p>
                    <p className="mt-1 text-xs text-[#D7C7BF]">
                      {onDutyTodaySlots.length === 0
                        ? 'Nobody currently clocked in.'
                        : onDutyTodaySlots
                            .map((s) => {
                              const name = s.assigned_staff_id
                                ? (userMap.get(s.assigned_staff_id)?.name ?? 'Staff')
                                : 'Staff';
                              return `${name} · Shift ${s.shift_code}`;
                            })
                            .join(' | ')}
                    </p>
                  </div>

                  <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3">
                    <p className="text-[11px] font-semibold text-amber-300 uppercase">
                      Late / Waiting Arrival ({lateSlotsToday.length + waitingSlotsToday.length})
                    </p>
                    <p className="mt-1 text-xs text-[#D7C7BF]">
                      {lateSlotsToday.length === 0 && waitingSlotsToday.length === 0
                        ? 'No late arrivals or stuck arrivals today.'
                        : [
                            ...lateSlotsToday.map(
                              (s) =>
                                `${s.assigned_staff_id ? (userMap.get(s.assigned_staff_id)?.name.split(' ')[0] ?? 'Staff') : 'Staff'} (+${s.late_minutes}m)`,
                            ),
                            ...waitingSlotsToday.map(
                              (s) =>
                                `${s.assigned_staff_id ? (userMap.get(s.assigned_staff_id)?.name.split(' ')[0] ?? 'Staff') : 'Staff'} waiting approval`,
                            ),
                          ].join(' · ')}
                    </p>
                  </div>

                  <div className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-3">
                    <p className="text-[11px] font-semibold text-rose-300 uppercase">
                      Failed Biometric Scans ({failedScansRecent.length})
                    </p>
                    <p className="mt-1 text-xs text-[#D7C7BF]">
                      {failedScansRecent.length === 0
                        ? 'No failed face scans logged.'
                        : failedScansRecent
                            .slice(0, 3)
                            .map(
                              (a) =>
                                `${userMap.get(a.staff_id)?.name.split(' ')[0] ?? 'Staff'} (${a.result})`,
                            )
                            .join(' · ')}
                    </p>
                  </div>
                </div>
              </GlassCard>

              <AdminPendingHandoversPanel
                handovers={pendingHandoverItems}
                handoverTimeoutMinutes={handoverTimeoutMinutes}
                onActionComplete={() => router.refresh()}
              />

              {/* Live Face Attendance Captures */}
              <GlassCard variant="default" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#FFF7F2]">
                      Recent Check-In Captures (Private Signed Photos)
                    </h2>
                    <p className="text-xs text-[#9B8A82]">
                      Server-verified timestamps and confidence scores streamed live
                    </p>
                  </div>
                  <GlowButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveSection('attendance')}
                  >
                    Open Attendance Filters
                  </GlowButton>
                </div>

                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {staffAttendance.slice(0, 6).map((att) => {
                    const staff = userMap.get(att.staff_id);
                    return (
                      <div
                        key={att.id}
                        className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-[#0A0706]/60 p-3"
                      >
                        {att.photoSignedUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={att.photoSignedUrl}
                            alt={staff?.name ?? 'Check-in photo'}
                            className="h-14 w-14 shrink-0 rounded-xl border border-[#FF6A1A]/35 -scale-x-100 object-cover"
                          />
                        ) : (
                          <AvatarFireRing
                            name={staff?.name ?? 'Staff'}
                            initials={getInitials(staff?.name ?? 'ST')}
                            status={att.status === 'approved' ? 'on_duty' : 'waiting'}
                            size="lg"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <p className="truncate font-display text-xs font-bold text-[#FFF7F2]">
                              {staff?.name ?? 'Staff'}
                            </p>
                            <Badge variant={att.status === 'approved' ? 'approved' : 'pending'}>
                              {att.status}
                            </Badge>
                          </div>
                          <p className="mt-0.5 font-mono text-[11px] text-[#FFB347]">
                            {formatInTimeZone(
                              new Date(att.check_in_time),
                              SHOP_TIMEZONE,
                              'dd MMM · HH:mm:ss',
                            )}
                          </p>
                          <p className="truncate text-[11px] text-[#9B8A82]">
                            {att.is_manual_review
                              ? 'Manual Review Request'
                              : att.match_score !== null
                                ? `Match ${(att.match_score * 100).toFixed(1)}%`
                                : (att.notes ?? 'Checked in')}
                          </p>
                          <AttendanceLocationProof
                            latitude={att.checkin_latitude}
                            longitude={att.checkin_longitude}
                            distanceMeters={att.checkin_distance_meters}
                            accuracyMeters={att.checkin_accuracy_meters}
                            compact
                          />
                          <OfflineSyncProofBadge
                            isOfflineSync={att.is_offline_sync}
                            timeVerified={att.offline_time_verified}
                            capturedAt={att.offline_captured_at ?? att.check_in_time}
                            syncedAt={att.offline_synced_at}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </GlassCard>

              {/* Upcoming 7-Day Schedule Quick Strip */}
              <GlassCard variant="default" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#FFF7F2]">
                      Upcoming 7-Day Floor Snapshot (Asia/Dhaka)
                    </h2>
                    <p className="text-xs text-[#9B8A82]">
                      Shifts A ({SHIFT_WINDOWS.A.startTime}–{SHIFT_WINDOWS.A.endTime}), B (
                      {SHIFT_WINDOWS.B.startTime}–{SHIFT_WINDOWS.B.endTime}), C (
                      {SHIFT_WINDOWS.C.startTime}–{SHIFT_WINDOWS.C.endTime}) · Fridays locked
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <GlowButton
                      variant="primary"
                      size="sm"
                      onClick={() => setActiveSection('schedule')}
                    >
                      Open Drag-and-Drop Schedule
                    </GlowButton>
                    <GlowButton
                      variant="secondary"
                      size="sm"
                      loading={runningAutoClose}
                      leftIcon={<Clock className="h-3.5 w-3.5 text-[#FFB347]" />}
                      onClick={handleRunAutoClose}
                    >
                      22:00 Auto-Close
                    </GlowButton>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
                  {schedulePreviewDates.map((dateKey) => {
                    const daySlots = schedule.filter((s) => s.shift_date === dateKey);
                    const isFriday = daySlots.some((s) => s.is_friday_closed);
                    return (
                      <div
                        key={dateKey}
                        className={
                          isFriday
                            ? 'flex flex-col justify-between rounded-2xl border border-stone-500/25 bg-stone-900/45 p-3 text-center'
                            : 'flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0A0706]/60 p-3'
                        }
                      >
                        <div className="mb-2 flex items-center justify-between gap-1">
                          <span className="font-mono text-[11px] font-bold text-[#FFF7F2]">
                            {dateKey.slice(5)}
                          </span>
                          {dateKey === todayDhaka && (
                            <Badge variant="ember" className="px-1.5 py-0 text-[9px]">
                              Today
                            </Badge>
                          )}
                        </div>
                        {isFriday ? (
                          <div className="my-auto py-4">
                            <Badge variant="closed">CLOSED</Badge>
                            <p className="mt-2 text-[10px] text-[#9B8A82]">Friday off</p>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {daySlots.map((slot) => {
                              const staff = slot.assigned_staff_id
                                ? userMap.get(slot.assigned_staff_id)
                                : null;
                              const win = resolveScheduleSlotWindow(slot);
                              return (
                                <div
                                  key={slot.id}
                                  className="rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1.5"
                                >
                                  <div className="flex items-center justify-between text-[10px]">
                                    <span className="font-mono font-bold text-[#FFB347]">
                                      {slot.shift_code}
                                      {win.isCustomSplit && !win.isAbsentCovered
                                        ? ` (${win.startTime}–${win.endTime})`
                                        : ''}
                                    </span>
                                    <span className="truncate text-[#D7C7BF]">
                                      {staff ? staff.name.split(' ')[0] : 'Open'}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 truncate font-mono text-[9px] text-[#9B8A82]">
                                    {win.isAbsentCovered
                                      ? 'absent covered'
                                      : `${slot.status.replace('_', ' ')}${slot.late_minutes > 0 ? ` +${slot.late_minutes}m` : ''}`}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </GlassCard>

              {/* Recent Team Feed */}
              <GlassCard variant="default" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-[#FFF7F2]">
                    Live Team Activity Feed
                  </h3>
                  <Badge variant="gold" icon={<Radio className="h-3 w-3" />}>
                    Realtime
                  </Badge>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {feed.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-3"
                    >
                      <AvatarFireRing
                        name={item.actor_name}
                        initials={getInitials(item.actor_name)}
                        status={item.tone === 'on_duty' ? 'on_duty' : 'waiting'}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-xs font-semibold text-[#FFF7F2]">
                          {item.actor_name}
                        </p>
                        <p className="text-xs text-[#FFB347]">{item.summary}</p>
                        {item.detail && (
                          <p className="mt-0.5 text-[11px] text-[#9B8A82]">{item.detail}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </div>
          )}

          {activeSection === 'schedule' && (
            <AdminSchedulePanel
              schedule={schedule}
              users={users}
              todayDhaka={todayDhaka}
              runningAutoClose={runningAutoClose}
              onRunAutoClose={handleRunAutoClose}
              onRefresh={() => router.refresh()}
            />
          )}

          {activeSection === 'staff' && (
            <AdminStaffPanel
              users={users}
              onOpenEnrollModal={(target) => setEnrollTarget(target)}
              onRefresh={() => router.refresh()}
            />
          )}

          {activeSection === 'attendance' && (
            <div className="space-y-6">
              <AdminPendingHandoversPanel
                handovers={pendingHandoverItems}
                handoverTimeoutMinutes={handoverTimeoutMinutes}
                onActionComplete={() => router.refresh()}
                showEmptyState
              />

              <GlassCard variant="default" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Filter className="h-4 w-4 text-[#FFB347]" />
                    <h2 className="font-display text-base font-bold text-[#FFF7F2]">
                      Attendance Review ({filteredAttendance.length})
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <GlowButton
                      variant="secondary"
                      size="sm"
                      loading={runningAutoClose}
                      leftIcon={<Clock className="h-3.5 w-3.5 text-[#FFB347]" />}
                      onClick={handleRunAutoClose}
                    >
                      Run 22:00 Auto-Close Check
                    </GlowButton>
                    <Badge variant="on_duty" pulse>
                      Live Stream
                    </Badge>
                  </div>
                </div>

                {/* Staff / Date / Status Filter Strip */}
                <div className="grid gap-2.5 rounded-xl border border-white/10 bg-[#0A0706]/60 p-3 sm:grid-cols-4">
                  <select
                    aria-label="Filter by staff"
                    value={attStaffFilter}
                    onChange={(e) => setAttStaffFilter(e.target.value)}
                    className="h-9 rounded-xl border border-white/12 bg-black/50 px-3 text-xs text-[#FFF7F2]"
                  >
                    <option value="all">All Staff</option>
                    {staffUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>

                  <input
                    type="date"
                    aria-label="Filter by date"
                    value={attDateFilter}
                    onChange={(e) => setAttDateFilter(e.target.value)}
                    className="h-9 rounded-xl border border-white/12 bg-black/50 px-3 text-xs text-[#FFF7F2]"
                  />

                  <select
                    aria-label="Filter by status"
                    value={attStatusFilter}
                    onChange={(e) => setAttStatusFilter(e.target.value)}
                    className="h-9 rounded-xl border border-white/12 bg-black/50 px-3 text-xs text-[#FFF7F2]"
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </select>

                  <GlowButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setAttStaffFilter('all');
                      setAttDateFilter('');
                      setAttStatusFilter('all');
                    }}
                  >
                    Reset Filters
                  </GlowButton>
                </div>

                {filteredAttendance.length === 0 ? (
                  <EmptyState
                    icon={<Camera className="h-5 w-5" />}
                    title="No attendance records match filter"
                    description="Adjust staff, date, or status filter criteria above."
                  />
                ) : (
                  <div className="space-y-3">
                    {filteredAttendance.map((att) => {
                      const staffName = userMap.get(att.staff_id)?.name ?? 'Staff';
                      return (
                        <div
                          key={att.id}
                          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#0A0706]/60 p-4"
                        >
                          <div className="flex items-center gap-3.5">
                            {att.photoSignedUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={att.photoSignedUrl}
                                alt={staffName}
                                className="h-16 w-16 rounded-xl border border-[#FF6A1A]/35 -scale-x-100 object-cover"
                              />
                            ) : (
                              <AvatarFireRing
                                name={staffName}
                                initials={getInitials(staffName)}
                                status={att.status === 'approved' ? 'on_duty' : 'waiting'}
                                size="lg"
                              />
                            )}
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-display text-sm font-bold text-[#FFF7F2]">
                                  {staffName}
                                </p>
                                <Badge
                                  variant={
                                    att.status === 'approved'
                                      ? 'approved'
                                      : att.status === 'rejected'
                                        ? 'rejected'
                                        : 'pending'
                                  }
                                >
                                  {att.status}
                                </Badge>
                                {att.is_manual_review && <Badge variant="waiting">Manual</Badge>}
                              </div>
                              <p className="mt-0.5 font-mono text-xs text-[#FFB347]">
                                {formatInTimeZone(
                                  new Date(att.check_in_time),
                                  SHOP_TIMEZONE,
                                  'yyyy-MM-dd HH:mm:ss zzz',
                                )}
                              </p>
                              <p className="mt-0.5 text-xs text-[#9B8A82]">
                                {att.match_score !== null
                                  ? `Match ${(att.match_score * 100).toFixed(1)}% · `
                                  : ''}
                                {att.notes ?? 'Biometric check-in'}
                              </p>
                              <AttendanceLocationProof
                                latitude={att.checkin_latitude}
                                longitude={att.checkin_longitude}
                                distanceMeters={att.checkin_distance_meters}
                                accuracyMeters={att.checkin_accuracy_meters}
                              />
                              <OfflineSyncProofBadge
                                isOfflineSync={att.is_offline_sync}
                                timeVerified={att.offline_time_verified}
                                capturedAt={att.offline_captured_at ?? att.check_in_time}
                                syncedAt={att.offline_synced_at}
                              />
                            </div>
                          </div>

                          {att.status === 'pending' && (
                            <div className="flex items-center gap-2">
                              <GlowButton
                                variant="primary"
                                size="sm"
                                loading={reviewingId === att.id}
                                leftIcon={<Check className="h-3.5 w-3.5" />}
                                onClick={() => handleAttendanceReview(att.id, 'approved')}
                              >
                                Approve
                              </GlowButton>
                              <GlowButton
                                variant="danger"
                                size="sm"
                                loading={reviewingId === att.id}
                                leftIcon={<X className="h-3.5 w-3.5" />}
                                onClick={() => handleAttendanceReview(att.id, 'rejected')}
                              >
                                Reject
                              </GlowButton>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </GlassCard>

              <GlassCard variant="default" className="space-y-3">
                <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                  Biometric Scan Telemetry ({staffScanAttempts.length})
                </h3>
                {staffScanAttempts.length === 0 ? (
                  <p className="text-xs text-[#9B8A82]">No scan attempts logged yet.</p>
                ) : (
                  <div className="space-y-2">
                    {staffScanAttempts.slice(0, 12).map((attempt) => {
                      const meta =
                        attempt.client_meta && typeof attempt.client_meta === 'object'
                          ? (attempt.client_meta as Record<string, unknown>)
                          : null;
                      const metaLat = typeof meta?.latitude === 'number' ? meta.latitude : null;
                      const metaLng = typeof meta?.longitude === 'number' ? meta.longitude : null;
                      const metaDist =
                        typeof meta?.distanceMeters === 'number' ? meta.distanceMeters : null;
                      const metaAcc =
                        typeof meta?.accuracyMeters === 'number' ? meta.accuracyMeters : null;

                      return (
                        <div
                          key={attempt.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0A0706]/50 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div>
                              <span className="font-semibold text-[#FFF7F2]">
                                {userMap.get(attempt.staff_id)?.name ?? 'Staff'}
                              </span>{' '}
                              <span className="text-[#9B8A82]">
                                · {attempt.liveness_reason ?? attempt.result}
                              </span>
                            </div>
                            <AttendanceLocationProof
                              latitude={metaLat}
                              longitude={metaLng}
                              distanceMeters={metaDist}
                              accuracyMeters={metaAcc}
                              compact
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            {attempt.match_score !== null && (
                              <span className="font-mono text-[#FFB347]">
                                {(attempt.match_score * 100).toFixed(1)}%
                              </span>
                            )}
                            <Badge
                              variant={
                                attempt.result === 'matched'
                                  ? 'approved'
                                  : attempt.result === 'manual_review'
                                    ? 'waiting'
                                    : 'rejected'
                              }
                            >
                              {attempt.result}
                            </Badge>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </GlassCard>
            </div>
          )}

          {activeSection === 'settings' && (
            <AdminSettingsPanel settings={settings} onRefresh={() => router.refresh()} />
          )}

          {activeSection === 'swaps' && (
            <AdminSwapsPanel
              swaps={swapRequests}
              schedule={schedule}
              users={users}
              ledgerEntries={ledgerEntries}
              todayDhaka={todayDhaka}
              onRefresh={() => router.refresh()}
            />
          )}

          {activeSection === 'audit' && (
            <AdminAuditPanel auditLogs={auditLogs} userNamesById={userNameMap} />
          )}

          {activeSection === 'notifications' && (
            <AdminNotificationsPanel
              deliveries={deliveries}
              users={users}
              reminderMinutes={settings.shiftReminderMinutes}
              onRefresh={() => router.refresh()}
            />
          )}

          {activeSection === 'reports' && (
            <AdminReportsPanel
              initialReport={initialMonthlyReport}
              initialClosure={initialMonthClosure}
              onRefresh={() => router.refresh()}
            />
          )}

          {activeSection === 'settlement' && (
            <AdminMoneySettlementPanel
              initialWorkspace={initialSettlementWorkspace}
              onRefreshParent={() => router.refresh()}
            />
          )}
        </PageTransition>
      </AdminShell>
    </>
  );
}
