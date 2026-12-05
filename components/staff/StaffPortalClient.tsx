'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatInTimeZone } from 'date-fns-tz';
import {
  ArrowLeftRight,
  ChevronRight,
  Clock,
  KeyRound,
  MapPin,
  Radio,
  Scale,
  ScanFace,
  Users,
  Wallet,
} from 'lucide-react';
import { FaceCheckInScanner } from '@/components/attendance/FaceCheckInScanner';
import { PushSubscriptionPrompt } from '@/components/notifications/PushSubscriptionPrompt';
import { VoiceShiftAlertOverlay } from '@/components/notifications/VoiceShiftAlertOverlay';
import { StaffMoneySettlementPanel } from '@/components/settlement/StaffMoneySettlementPanel';
import {
  HandoverStatusCards,
  LiveDutyTimerCard,
  type PendingIncomingHandoverView,
  type PendingOutgoingHandoverView,
} from '@/components/shifts/HandoverStatusCards';
import { useLiveNowMs } from '@/components/shifts/shift-ui-helpers';
import { StaffShell, type StaffNavKey } from '@/components/shell';
import {
  EMBER_APP_RESUMED_EVENT,
  EMBER_NATIVE_BACK_EVENT,
} from '@/components/shell/CapacitorBridge';
import { FlameOrb, PageTransition, TiltCard } from '@/components/three';
import {
  AnimatedCounter,
  AvatarFireRing,
  Badge,
  EmptyState,
  GlassCard,
  GlowButton,
  useToast,
} from '@/components/ui';
import { preloadFaceModels } from '@/features/attendance/face-engine';
import { computeColleagueBalances, computeStaffDutyHours } from '@/features/ledger';
import { buildMonthlyAccountingReport } from '@/features/reports';
import { formatBdt } from '@/features/settlement';
import {
  deliverImmediateNativeNotification,
  isNativeApp,
  requestNativeNotificationPermissionOnce,
  syncShiftLocalReminders,
} from '@/lib/capacitor';
import { SHOP_TIMEZONE } from '@/lib/constants';
import type { ShopGeofenceConfig } from '@/lib/geofence';
import { getPendingOfflineQueue, refreshOfflineBootstrapContext } from '@/lib/offline-queue';
import { syncPendingOfflineCheckIns } from '@/lib/offline-sync';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import { useEmberRealtime } from '@/lib/supabase/realtime';
import { formatMinutesAsDuration, getInitials } from '@/lib/utils';
import type { MoneySettlementWorkspacePayload } from '@/server/settlement';
import type { ShiftCode, UserRole } from '@/types';
import type { Database } from '@/types/database';
import { StaffDutyView } from './StaffDutyView';
import { StaffHoursPanel } from './StaffHoursPanel';
import { StaffLedgerPanel } from './StaffLedgerPanel';
import { StaffNotificationsPanel } from './StaffNotificationsPanel';
import { StaffProfilePanel } from './StaffProfilePanel';
import { IncomingCoverInvites, RequestCoverModal, StaffSwapHistoryCard } from './StaffSwapsPanel';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];
type PublicProfileRow = Database['public']['Tables']['staff_public_profiles']['Row'];
type FeedRow = Database['public']['Tables']['team_activity_feed']['Row'];
type LedgerRow = Database['public']['Tables']['ledger_entries']['Row'];
type NotificationRow = Database['public']['Tables']['notifications']['Row'];
type SwapRow = Database['public']['Tables']['swap_requests']['Row'];

const LOCAL_ALARM_DISMISS_PREFIX = 'ember_local_alarm_ack_v1:';

interface StaffPortalClientProps {
  userId: string;
  role: UserRole;
  profileSynced?: boolean;
  userName: string;
  userPhone: string;
  myPhotoSignedUrl: string | null;
  voiceAlertsEnabled: boolean;
  voiceReminderText: string;
  shiftReminderMinutes?: number;
  hasPinConfigured: boolean;
  pinUpdatedAt: string | null;
  todayDhaka: string;
  profiles: PublicProfileRow[];
  schedule: ScheduleRow[];
  feed: FeedRow[];
  ledgerEntries: LedgerRow[];
  notifications: NotificationRow[];
  latestAttendance: {
    id: string;
    checkInTime: string;
    matchScore: number | null;
    status: string;
    isManualReview: boolean;
    photoSignedUrl: string | null;
  } | null;
  pendingOutgoingHandovers: PendingOutgoingHandoverView[];
  pendingIncomingHandovers: PendingIncomingHandoverView[];
  handoverTimeoutMinutes: number;
  shopGeofence: ShopGeofenceConfig;
  swapRequests: SwapRow[];
  initialSettlementWorkspace: MoneySettlementWorkspacePayload;
}

function getHeroDutyStatus(
  todayClosed: boolean,
  primaryShift: ScheduleRow | null,
): {
  label: string;
  variant: 'closed' | 'neutral' | 'waiting' | 'on_duty' | 'approved';
  orbMode: 'idle' | 'scanning' | 'on_duty';
  canCheckIn: boolean;
  ctaLabel: string;
} {
  if (todayClosed) {
    return {
      label: 'Shop Closed (Friday)',
      variant: 'closed',
      orbMode: 'idle',
      canCheckIn: false,
      ctaLabel: 'Shop Closed (Friday)',
    };
  }
  if (!primaryShift) {
    return {
      label: 'Not Started · No Shift Assigned',
      variant: 'neutral',
      orbMode: 'idle',
      canCheckIn: true,
      ctaLabel: 'Check In',
    };
  }
  if (primaryShift.status === 'arrived') {
    return {
      label: 'Waiting Approval',
      variant: 'waiting',
      orbMode: 'scanning',
      canCheckIn: false,
      ctaLabel: 'Waiting for Handover Approval',
    };
  }
  if (primaryShift.status === 'on_duty') {
    return {
      label: 'On Duty',
      variant: 'on_duty',
      orbMode: 'on_duty',
      canCheckIn: false,
      ctaLabel: `On Duty · Shift ${primaryShift.shift_code}`,
    };
  }
  if (primaryShift.split_role === 'absent_covered') {
    return {
      label: 'Absent · Split Covered',
      variant: 'neutral',
      orbMode: 'idle',
      canCheckIn: false,
      ctaLabel: 'Shift Covered by Colleagues',
    };
  }
  if (primaryShift.status === 'handed_over' || primaryShift.status === 'closed') {
    return {
      label: 'Done for Today',
      variant: 'approved',
      orbMode: 'idle',
      canCheckIn: false,
      ctaLabel: `Shift ${primaryShift.shift_code} Done`,
    };
  }
  return {
    label: 'Not Started',
    variant: 'neutral',
    orbMode: 'idle',
    canCheckIn: true,
    ctaLabel: `Check In · Shift ${primaryShift.shift_code}`,
  };
}

const REALTIME_UPDATES: Record<string, { title: string; description: string }> = {
  attendance: { title: 'Attendance Updated', description: 'Check-in status synced.' },
  schedule: { title: 'Shift Roster Updated', description: 'Upcoming schedule refreshed.' },
  notifications: { title: 'New Notification', description: 'Check Alerts for details.' },
  handovers: { title: 'Handover Updated', description: 'Shift handover state refreshed.' },
  swap_requests: { title: 'Duty Swap Updated', description: 'Swap request status refreshed.' },
  ledger_entries: { title: 'Hours Ledger Updated', description: 'Duty hour balance updated.' },
  team_activity_feed: { title: 'Team Activity', description: 'New shop floor update.' },
  daily_money_settlements: {
    title: 'Shop Hishab Updated',
    description: 'Daily money settlement synchronized.',
  },
  money_staff_payouts: {
    title: 'Employ Cash Ledger Updated',
    description: 'Shop employee payment recorded.',
  },
  shop_employees: {
    title: 'Shop Employees Updated',
    description: 'Employee directory refreshed.',
  },
};

export function StaffPortalClient({
  userId,
  role,
  profileSynced = true,
  userName,
  userPhone,
  myPhotoSignedUrl,
  voiceAlertsEnabled,
  voiceReminderText,
  shiftReminderMinutes = 15,
  hasPinConfigured,
  pinUpdatedAt,
  todayDhaka,
  profiles,
  schedule,
  feed,
  ledgerEntries,
  notifications,
  latestAttendance,
  pendingOutgoingHandovers,
  pendingIncomingHandovers,
  handoverTimeoutMinutes,
  shopGeofence,
  swapRequests,
  initialSettlementWorkspace,
}: StaffPortalClientProps) {
  const router = useRouter();
  const { pushToast } = useToast();
  const liveNowMs = useLiveNowMs();
  const [activeTab, setActiveTab] = useState<StaffNavKey>('home');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [coverModalScheduleId, setCoverModalScheduleId] = useState<string | null>(null);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [dismissedLocalAlarms, setDismissedLocalAlarms] = useState<string[]>([]);
  const seenNotifIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      preloadFaceModels();
    }, 350);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleNativeBack = (event: Event) => {
      if (scannerOpen) {
        event.preventDefault();
        setScannerOpen(false);
        return;
      }
      if (coverModalOpen) {
        event.preventDefault();
        setCoverModalOpen(false);
        return;
      }
      if (activeTab !== 'home') {
        event.preventDefault();
        setActiveTab('home');
      }
    };

    window.addEventListener(EMBER_NATIVE_BACK_EVENT, handleNativeBack);
    return () => window.removeEventListener(EMBER_NATIVE_BACK_EVENT, handleNativeBack);
  }, [activeTab, coverModalOpen, scannerOpen]);

  useEffect(() => {
    let active = true;
    const setupNativeAlarms = async () => {
      if (isNativeApp()) {
        await requestNativeNotificationPermissionOnce();
      }
      if (!active) return;
      await syncShiftLocalReminders(schedule, userId, shiftReminderMinutes);
    };
    void setupNativeAlarms();
    return () => {
      active = false;
    };
  }, [schedule, userId, shiftReminderMinutes]);

  useEffect(() => {
    let active = true;

    const runBootstrapAndSync = async () => {
      try {
        const { items } = await getPendingOfflineQueue(userId);
        if (active) setPendingOfflineCount(items.length);

        if (navigator.onLine) {
          await refreshOfflineBootstrapContext();
          if (items.length > 0) {
            if (active) setSyncingOffline(true);
            const outcome = await syncPendingOfflineCheckIns(userId);
            if (!active) return;
            setPendingOfflineCount(outcome.remainingCount);
            if (outcome.syncedCount > 0) {
              const firstSynced = outcome.syncedCheckIns[0];
              const clockLabel = firstSynced
                ? formatInTimeZone(new Date(firstSynced.checkInTime), SHOP_TIMEZONE, 'HH:mm')
                : '';
              pushToast({
                title: 'Offline Check-In Uploaded',
                description: clockLabel
                  ? `Attendance & duty time recorded from ${clockLabel} BDT.`
                  : 'Queued attendance uploaded cleanly.',
                variant: 'success',
                durationMs: 4500,
              });
              router.refresh();
            }
            if (outcome.errors.length > 0) {
              pushToast({
                title: 'Offline Check-In Notice',
                description: outcome.errors[0],
                variant: 'warning',
                durationMs: 5000,
              });
            }
          }
        }
      } finally {
        if (active) setSyncingOffline(false);
      }
    };

    void runBootstrapAndSync();

    const handleTrigger = () => {
      void runBootstrapAndSync();
    };
    window.addEventListener('online', handleTrigger);
    window.addEventListener(EMBER_APP_RESUMED_EVENT, handleTrigger);
    return () => {
      active = false;
      window.removeEventListener('online', handleTrigger);
      window.removeEventListener(EMBER_APP_RESUMED_EVENT, handleTrigger);
    };
  }, [pushToast, router, userId]);

  useEffect(() => {
    if (seenNotifIdsRef.current === null) {
      seenNotifIdsRef.current = new Set(notifications.map((n) => n.id));
      return;
    }

    const seen = seenNotifIdsRef.current;
    for (const item of notifications) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        if (!item.read_at) {
          void deliverImmediateNativeNotification({
            idKey: item.id,
            title: item.title,
            body: item.body,
            route: '/staff?tab=alerts',
          });
        }
      }
    }
  }, [notifications]);

  useEmberRealtime({
    channelName: `ember-staff-${userId}`,
    tables: [
      'attendance',
      'schedule',
      'notifications',
      'team_activity_feed',
      'handovers',
      'swap_requests',
      'ledger_entries',
      'daily_money_settlements',
      'money_staff_payouts',
      'shop_employees',
    ],
    onChange: (table) => {
      const msg = REALTIME_UPDATES[table] ?? {
        title: 'Status Updated',
        description: 'Latest shift data synced.',
      };
      pushToast({
        title: msg.title,
        description: msg.description,
        variant: 'info',
        durationMs: 2400,
      });
      router.refresh();
    },
  });

  const nameById = useMemo(() => new Map(profiles.map((p) => [p.id, p.name])), [profiles]);
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read_at).length,
    [notifications],
  );

  const todayMyShifts = useMemo(
    () =>
      schedule.filter((row) => row.shift_date === todayDhaka && row.assigned_staff_id === userId),
    [schedule, todayDhaka, userId],
  );
  const todayClosed = useMemo(
    () =>
      schedule.some((row) => row.shift_date === todayDhaka && row.is_friday_closed) ||
      new Date(`${todayDhaka}T12:00:00+06:00`).getUTCDay() === 5,
    [schedule, todayDhaka],
  );
  const primaryShift = useMemo(
    () =>
      todayMyShifts.find((s) => s.split_role !== 'absent_covered' && s.status === 'arrived') ??
      todayMyShifts.find((s) => s.split_role !== 'absent_covered' && s.status === 'on_duty') ??
      todayMyShifts.find((s) => s.split_role !== 'absent_covered' && s.status === 'scheduled') ??
      todayMyShifts.find((s) => s.split_role !== 'absent_covered') ??
      todayMyShifts[0] ??
      null,
    [todayMyShifts],
  );
  const primaryShiftWindow = useMemo(
    () => (primaryShift ? resolveScheduleSlotWindow(primaryShift) : null),
    [primaryShift],
  );

  const heroState = getHeroDutyStatus(todayClosed, primaryShift);

  const hoursSummary = useMemo(
    () =>
      computeStaffDutyHours({
        schedule,
        ledgerEntries,
        staffId: userId,
        todayDhaka,
        now: liveNowMs !== null ? new Date(liveNowMs) : new Date(`${todayDhaka}T12:00:00+06:00`),
      }),
    [schedule, ledgerEntries, userId, todayDhaka, liveNowMs],
  );

  const ledgerPortfolio = useMemo(
    () =>
      computeColleagueBalances({ entries: ledgerEntries, staffId: userId, namesById: nameById }),
    [ledgerEntries, userId, nameById],
  );

  const myMonthlyRow = useMemo(() => {
    const report = buildMonthlyAccountingReport({
      monthKey: todayDhaka.slice(0, 7),
      staffUsers: [{ id: userId, name: userName, role, active: true }],
      schedule,
      ledgerEntries,
      now: liveNowMs !== null ? new Date(liveNowMs) : new Date(`${todayDhaka}T12:00:00+06:00`),
    });
    return report.staffRows.find((r) => r.staffId === userId) ?? null;
  }, [todayDhaka, userId, userName, role, schedule, ledgerEntries, liveNowMs]);

  const colleagues = useMemo(
    () => profiles.filter((p) => p.id !== userId && p.role === 'staff' && p.active),
    [profiles, userId],
  );
  const staffDirectoryMembers = useMemo(
    () => profiles.filter((p) => p.role === 'staff' && p.active),
    [profiles],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setTimeout(() => {
      try {
        const persisted: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (
            key?.startsWith(LOCAL_ALARM_DISMISS_PREFIX) &&
            window.localStorage.getItem(key) === '1'
          ) {
            persisted.push(key.slice(LOCAL_ALARM_DISMISS_PREFIX.length));
          }
        }
        if (persisted.length > 0) {
          setDismissedLocalAlarms((prev) => Array.from(new Set([...prev, ...persisted])));
        }
      } catch {
        // Ignore storage read restrictions
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const localDueAlarm = useMemo<NotificationRow | null>(() => {
    if (liveNowMs === null || todayClosed) return null;
    const leadMinutes = Math.max(1, Math.min(120, Math.round(shiftReminderMinutes)));
    const leadMs = leadMinutes * 60_000;

    // Skip local trigger when an unread server shift reminder is already active
    if (notifications.some((n) => !n.read_at && n.type === 'shift_reminder')) {
      return null;
    }

    const dueSlot = todayMyShifts.find((slot) => {
      if (
        slot.is_friday_closed ||
        slot.status !== 'scheduled' ||
        slot.split_role === 'absent_covered'
      ) {
        return false;
      }
      const win = resolveScheduleSlotWindow(slot);
      const startMs = Date.parse(`${slot.shift_date}T${win.startTime}:00+06:00`);
      const triggerMs = startMs - leadMs;
      if (!Number.isFinite(startMs) || liveNowMs < triggerMs || liveNowMs >= startMs) {
        return false;
      }
      const localId = `local-alarm:${slot.id}:${slot.shift_date}:${slot.shift_code}`;
      return !dismissedLocalAlarms.includes(localId);
    });

    if (!dueSlot) return null;

    const win = resolveScheduleSlotWindow(dueSlot);
    const startMs = Date.parse(`${dueSlot.shift_date}T${win.startTime}:00+06:00`);
    const localId = `local-alarm:${dueSlot.id}:${dueSlot.shift_date}:${dueSlot.shift_code}`;
    const minsLeft = Math.max(1, Math.ceil((startMs - liveNowMs) / 60_000));
    const firstName = userName.split(' ')[0] || 'Staff';

    return {
      id: localId,
      user_id: userId,
      type: 'shift_reminder',
      title: `Duty Alarm: Shift ${dueSlot.shift_code} in ${minsLeft} min`,
      body: `${firstName}, your ${win.label} (${win.startTime}–${win.endTime} BDT) starts at ${win.startTime}.`,
      voice_text: `${firstName}, ${voiceReminderText}`,
      payload: {
        shiftDate: dueSlot.shift_date,
        shiftCode: dueSlot.shift_code,
        isLocalAlarm: true,
      },
      read_at: null,
      created_at: new Date(liveNowMs).toISOString(),
    };
  }, [
    dismissedLocalAlarms,
    liveNowMs,
    notifications,
    shiftReminderMinutes,
    todayClosed,
    todayMyShifts,
    userId,
    userName,
    voiceReminderText,
  ]);

  const overlayNotifications = useMemo(
    () => (localDueAlarm ? [localDueAlarm, ...notifications] : notifications),
    [localDueAlarm, notifications],
  );

  const handleDismissLocalAlarm = (id: string) => {
    setDismissedLocalAlarms((prev) => (prev.includes(id) ? prev : [...prev, id]));
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(`${LOCAL_ALARM_DISMISS_PREFIX}${id}`, '1');
      } catch {
        // Ignore storage write restrictions
      }
    }
  };

  const eligibleCoverShifts = useMemo(() => {
    const compareMs = liveNowMs ?? Date.parse(`${todayDhaka}T00:00:00+06:00`);
    return schedule.filter((row) => {
      if (
        row.assigned_staff_id !== userId ||
        row.is_friday_closed ||
        row.status !== 'scheduled' ||
        row.split_role
      ) {
        return false;
      }
      const win = resolveScheduleSlotWindow(row);
      const shiftStartMs = Date.parse(`${row.shift_date}T${win.startTime}:00+06:00`);
      return shiftStartMs > compareMs;
    });
  }, [schedule, userId, liveNowMs, todayDhaka]);

  const openCoverModalFor = (scheduleId?: string) => {
    setCoverModalScheduleId(scheduleId ?? null);
    setCoverModalOpen(true);
  };

  const handleCloseScanner = useCallback(() => setScannerOpen(false), []);
  const handleScannerSuccess = useCallback(() => router.refresh(), [router]);

  return (
    <>
      <FaceCheckInScanner
        open={scannerOpen}
        staffId={userId}
        geofence={shopGeofence}
        onClose={handleCloseScanner}
        onSuccessComplete={handleScannerSuccess}
      />

      <RequestCoverModal
        open={coverModalOpen}
        onClose={() => setCoverModalOpen(false)}
        initialScheduleId={coverModalScheduleId}
        eligibleShifts={eligibleCoverShifts}
        allSchedule={schedule}
        colleagues={colleagues}
        todayDhaka={todayDhaka}
        onCreated={() => router.refresh()}
      />

      <VoiceShiftAlertOverlay
        notifications={overlayNotifications}
        voiceAlertsEnabled={voiceAlertsEnabled}
        defaultVoiceText={voiceReminderText}
        onAcknowledgeComplete={() => router.refresh()}
        onDismissLocalAlert={handleDismissLocalAlarm}
      />

      <StaffShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        staffName={userName}
        staffInitials={getInitials(userName)}
        staffPhotoUrl={myPhotoSignedUrl}
        staffStatus={
          primaryShift?.status === 'on_duty'
            ? 'on_duty'
            : primaryShift?.status === 'arrived'
              ? 'waiting'
              : 'idle'
        }
        unreadAlerts={unreadCount}
        canSwitchToAdmin={role === 'admin'}
        showSignOut
        onPullToRefresh={() => router.refresh()}
      >
        <PageTransition key={activeTab}>
          {activeTab === 'home' && (
            <div className="space-y-5">
              {!profileSynced && (
                <GlassCard variant="default" className="border-amber-400/35 bg-amber-500/10 p-3.5">
                  <p className="text-xs leading-relaxed text-amber-100">
                    Syncing your staff profile — pull down to refresh if shifts do not appear right
                    away.
                  </p>
                </GlassCard>
              )}

              {pendingOfflineCount > 0 && (
                <GlassCard variant="default" className="border-amber-400/35 bg-amber-500/10 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-amber-100">
                      <p className="font-semibold text-[#FFB347]">
                        {syncingOffline
                          ? 'Uploading offline check-in...'
                          : `${pendingOfflineCount} offline check-in saved on phone`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#D7C7BF]">
                        Your exact selfie capture time is locked and will sync automatically when
                        internet is active.
                      </p>
                    </div>
                    <GlowButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={syncingOffline}
                      onClick={async () => {
                        setSyncingOffline(true);
                        try {
                          const outcome = await syncPendingOfflineCheckIns(userId);
                          setPendingOfflineCount(outcome.remainingCount);
                          if (outcome.syncedCount > 0) {
                            pushToast({
                              title: 'Offline Check-In Uploaded',
                              description: 'Duty timer synced from your exact capture time.',
                              variant: 'success',
                            });
                            router.refresh();
                          } else if (outcome.errors.length > 0) {
                            pushToast({
                              title: 'Sync Notice',
                              description: outcome.errors[0],
                              variant: 'warning',
                            });
                          }
                        } finally {
                          setSyncingOffline(false);
                        }
                      }}
                    >
                      Sync Now
                    </GlowButton>
                  </div>
                </GlassCard>
              )}

              <PushSubscriptionPrompt compact reminderMinutes={shiftReminderMinutes} />

              <HandoverStatusCards
                pendingOutgoing={pendingOutgoingHandovers}
                pendingIncoming={pendingIncomingHandovers}
                handoverTimeoutMinutes={handoverTimeoutMinutes}
                onActionComplete={() => router.refresh()}
              />

              <IncomingCoverInvites
                swaps={swapRequests}
                allSchedule={schedule}
                userId={userId}
                namesById={nameById}
                onActionComplete={() => router.refresh()}
              />

              {primaryShift?.status === 'on_duty' && primaryShift.actual_start_at && (
                <LiveDutyTimerCard
                  shiftCode={primaryShift.shift_code as ShiftCode}
                  shiftDate={primaryShift.shift_date}
                  actualStartAtIso={primaryShift.actual_start_at}
                  isLate={primaryShift.is_late}
                  lateMinutes={primaryShift.late_minutes}
                  customStartTime={primaryShift.custom_start_time}
                  customEndTime={primaryShift.custom_end_time}
                />
              )}

              <TiltCard variant="ember" animatedBorder>
                <div className="flex flex-col items-center text-center">
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Badge
                      variant={heroState.variant}
                      pulse={
                        primaryShift?.status === 'on_duty' || primaryShift?.status === 'arrived'
                      }
                    >
                      {heroState.label}
                    </Badge>

                    {!todayClosed && primaryShift && primaryShiftWindow && (
                      <Badge variant="ember">
                        Shift {primaryShift.shift_code} ·{' '}
                        {primaryShiftWindow.isAbsentCovered
                          ? 'Absent · Covered'
                          : `${primaryShiftWindow.startTime}–${primaryShiftWindow.endTime} BDT`}
                      </Badge>
                    )}

                    {shopGeofence.geofenceEnabled && (
                      <Badge variant="ember" icon={<MapPin className="h-3 w-3" />}>
                        Shop Zone Only ({shopGeofence.shopRadiusMeters}m)
                      </Badge>
                    )}
                  </div>

                  <div className="my-3">
                    <FlameOrb mode={heroState.orbMode} size="md" />
                  </div>

                  <h2 className="font-display text-2xl font-bold text-[#FFF7F2]">
                    Salam, {userName.split(' ')[0]}
                  </h2>
                  <p className="mt-1 text-xs text-[#D7C7BF]">
                    {primaryShift && primaryShiftWindow
                      ? primaryShiftWindow.isAbsentCovered
                        ? `Absent · Covered (${primaryShift.note ?? 'Split cover logged in Ledger'})`
                        : `${primaryShiftWindow.label} (${primaryShiftWindow.startTime}–${primaryShiftWindow.endTime} BDT)`
                      : todayClosed
                        ? 'Friday off — shop closed in Asia/Dhaka'
                        : 'Personal Staff Portal · Asia/Dhaka'}
                  </p>

                  {primaryShift && (primaryShift.actual_start_at || primaryShift.actual_end_at) && (
                    <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/10 bg-[#0A0706]/55 px-3 py-1 font-mono text-[11px] text-[#FFE099]">
                      {primaryShift.actual_start_at && (
                        <span>
                          Started{' '}
                          {formatInTimeZone(
                            new Date(primaryShift.actual_start_at),
                            SHOP_TIMEZONE,
                            'HH:mm',
                          )}{' '}
                          BDT
                        </span>
                      )}
                      {primaryShift.actual_end_at && (
                        <span>
                          · Ended{' '}
                          {formatInTimeZone(
                            new Date(primaryShift.actual_end_at),
                            SHOP_TIMEZONE,
                            'HH:mm',
                          )}{' '}
                          BDT
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-4 w-full space-y-2.5">
                    <GlowButton
                      variant="primary"
                      size="hero"
                      fullWidth
                      disabled={!heroState.canCheckIn}
                      leftIcon={<ScanFace className="h-6 w-6" />}
                      onClick={() => setScannerOpen(true)}
                    >
                      {heroState.ctaLabel}
                    </GlowButton>

                    {eligibleCoverShifts.length > 0 && (
                      <GlowButton
                        variant="secondary"
                        size="sm"
                        fullWidth
                        leftIcon={<ArrowLeftRight className="h-3.5 w-3.5 text-[#FFB347]" />}
                        onClick={() =>
                          openCoverModalFor(
                            primaryShift?.status === 'scheduled' ? primaryShift.id : undefined,
                          )
                        }
                      >
                        Request Shift Cover ({eligibleCoverShifts.length} upcoming)
                      </GlowButton>
                    )}
                  </div>

                  {/* Quick Personal Metrics Navigation Strip */}
                  <div className="mt-4 grid w-full grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('hours')}
                      className="cursor-pointer rounded-xl border border-white/10 bg-[#0A0706]/60 p-2.5 text-left transition hover:border-[#FF6A1A]/45"
                    >
                      <p className="flex items-center justify-between text-[10px] text-[#9B8A82]">
                        <span>My Hours</span>
                        <Clock className="h-3 w-3 text-[#FFB347]" />
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-[#FFF7F2]">
                        {formatMinutesAsDuration(hoursSummary.weekMinutes)}
                      </p>
                      <p className="text-[10px] text-[#9B8A82]">This week</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('ledger')}
                      className="cursor-pointer rounded-xl border border-white/10 bg-[#0A0706]/60 p-2.5 text-left transition hover:border-[#FF6A1A]/45"
                    >
                      <p className="flex items-center justify-between text-[10px] text-[#9B8A82]">
                        <span>Net Ledger</span>
                        <Scale className="h-3 w-3 text-[#FFB347]" />
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-sm font-bold ${
                          ledgerPortfolio.netBalanceMinutes > 0
                            ? 'text-emerald-300'
                            : ledgerPortfolio.netBalanceMinutes < 0
                              ? 'text-amber-300'
                              : 'text-[#FFF7F2]'
                        }`}
                      >
                        {ledgerPortfolio.netBalanceMinutes > 0
                          ? '+'
                          : ledgerPortfolio.netBalanceMinutes < 0
                            ? '-'
                            : ''}
                        {formatMinutesAsDuration(Math.abs(ledgerPortfolio.netBalanceMinutes))}
                      </p>
                      <p className="text-[10px] text-[#9B8A82]">
                        <AnimatedCounter value={ledgerEntries.length} /> entries
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="cursor-pointer rounded-xl border border-white/10 bg-[#0A0706]/60 p-2.5 text-left transition hover:border-[#FF6A1A]/45"
                    >
                      <p className="flex items-center justify-between text-[10px] text-[#9B8A82]">
                        <span>Profile &amp; PIN</span>
                        <KeyRound className="h-3 w-3 text-[#FFB347]" />
                      </p>
                      <p className="mt-0.5 font-mono text-xs font-bold text-[#FFF7F2]">
                        {hasPinConfigured ? 'PIN Active' : 'Set PIN'}
                      </p>
                      <p className="truncate text-[10px] text-[#9B8A82]">{userPhone}</p>
                    </button>
                  </div>
                </div>
              </TiltCard>

              {/* Quick Shop Hishab & My Salary Shortcut */}
              <GlassCard
                variant={
                  initialSettlementWorkspace.viewerCanEnterDailySettlement ? 'ember' : 'default'
                }
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF6A1A]/18 text-[#FFB347]">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-display text-sm font-bold text-[#FFF7F2]">
                        Shop Hishab &amp; Business Audit
                      </p>
                      <Badge
                        variant={
                          initialSettlementWorkspace.viewerCanEnterDailySettlement
                            ? 'approved'
                            : 'neutral'
                        }
                      >
                        {initialSettlementWorkspace.viewerCanEnterDailySettlement
                          ? 'Today Entry Unlocked'
                          : 'View Only'}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-[#9B8A82]">
                      {`${initialSettlementWorkspace.monthLedger.monthLabel} · Sell ${formatBdt(
                        initialSettlementWorkspace.monthLedger.totals.totalSellBdt,
                      )} · Savings ${formatBdt(
                        initialSettlementWorkspace.monthLedger.totals.totalSavingsBdt,
                      )}`}
                    </p>
                  </div>
                </div>
                <GlowButton
                  variant={
                    initialSettlementWorkspace.viewerCanEnterDailySettlement
                      ? 'primary'
                      : 'secondary'
                  }
                  size="sm"
                  onClick={() => setActiveTab('accounts')}
                >
                  Open Hishab
                </GlowButton>
              </GlassCard>

              {latestAttendance && (
                <GlassCard variant="default" className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {latestAttendance.photoSignedUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={latestAttendance.photoSignedUrl}
                        alt="Latest check-in photo"
                        className="h-12 w-12 rounded-xl border border-[#FF6A1A]/35 -scale-x-100 object-cover"
                      />
                    ) : (
                      <AvatarFireRing
                        name={userName}
                        initials={getInitials(userName)}
                        photoUrl={myPhotoSignedUrl}
                        status="on_duty"
                        size="md"
                      />
                    )}
                    <div>
                      <p className="font-display text-xs font-bold text-[#FFF7F2]">
                        Last Check-In:{' '}
                        {formatInTimeZone(
                          new Date(latestAttendance.checkInTime),
                          SHOP_TIMEZONE,
                          'dd MMM · HH:mm',
                        )}
                      </p>
                      <p className="text-[11px] text-[#9B8A82]">
                        {latestAttendance.isManualReview
                          ? 'Manual photo review'
                          : latestAttendance.matchScore !== null
                            ? `Face match ${(latestAttendance.matchScore * 100).toFixed(1)}%`
                            : 'Biometric check-in'}
                      </p>
                    </div>
                  </div>
                  <Badge
                    variant={
                      latestAttendance.status === 'approved'
                        ? 'approved'
                        : latestAttendance.status === 'rejected'
                          ? 'rejected'
                          : 'pending'
                    }
                  >
                    {latestAttendance.status}
                  </Badge>
                </GlassCard>
              )}

              <GlassCard variant="default" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                    Team Activity Feed (Live)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('team')}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#FFB347] hover:underline"
                  >
                    View all
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                {feed.length === 0 ? (
                  <p className="text-xs text-[#9B8A82]">No team activity recorded yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {feed.slice(0, 5).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#0A0706]/50 px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-3">
                          <AvatarFireRing
                            name={item.actor_name}
                            initials={getInitials(item.actor_name)}
                            status={
                              item.tone === 'on_duty'
                                ? 'on_duty'
                                : item.tone === 'waiting'
                                  ? 'waiting'
                                  : 'idle'
                            }
                            size="sm"
                          />
                          <div>
                            <p className="text-xs font-semibold text-[#FFF7F2]">
                              {item.actor_name}
                            </p>
                            <p className="text-[11px] text-[#9B8A82]">{item.summary}</p>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-[#FFB347]">
                          {item.shift_code ? `Shift ${item.shift_code}` : item.shift_date}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>
            </div>
          )}

          {activeTab === 'duty' && (
            <div className="space-y-5">
              <IncomingCoverInvites
                swaps={swapRequests}
                allSchedule={schedule}
                userId={userId}
                namesById={nameById}
                onActionComplete={() => router.refresh()}
              />

              <StaffDutyView
                schedule={schedule}
                todayDhaka={todayDhaka}
                userId={userId}
                namesById={nameById}
                onRequestCover={(scheduleId) => openCoverModalFor(scheduleId)}
              />

              <StaffSwapHistoryCard
                swaps={swapRequests}
                userId={userId}
                namesById={nameById}
                onOpenRequestModal={() => openCoverModalFor()}
                onActionComplete={() => router.refresh()}
              />
            </div>
          )}

          {activeTab === 'hours' && (
            <StaffHoursPanel summary={hoursSummary} monthlyRow={myMonthlyRow} />
          )}

          {activeTab === 'accounts' && (
            <StaffMoneySettlementPanel
              initialWorkspace={initialSettlementWorkspace}
              onRefreshParent={() => router.refresh()}
            />
          )}

          {activeTab === 'team' && (
            <div className="space-y-5">
              <GlassCard variant="default" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-emerald-400" />
                    <h3 className="font-display text-base font-bold text-[#FFF7F2]">
                      Realtime Team Activity
                    </h3>
                  </div>
                  <Badge variant="on_duty" pulse>
                    Live · Private data hidden
                  </Badge>
                </div>

                {feed.length === 0 ? (
                  <EmptyState
                    icon={<Radio className="h-5 w-5" />}
                    title="Quiet floor right now"
                    description="Check-ins, handover approvals, swaps, and auto-closings stream live here."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {feed.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0A0706]/55 px-3.5 py-3"
                      >
                        <div className="flex items-start gap-3">
                          <AvatarFireRing
                            name={item.actor_name}
                            initials={getInitials(item.actor_name)}
                            status={
                              item.tone === 'on_duty'
                                ? 'on_duty'
                                : item.tone === 'waiting'
                                  ? 'waiting'
                                  : 'idle'
                            }
                            size="sm"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-xs font-bold text-[#FFF7F2]">{item.actor_name}</p>
                              <Badge
                                variant={
                                  item.tone === 'on_duty'
                                    ? 'on_duty'
                                    : item.tone === 'waiting'
                                      ? 'waiting'
                                      : item.tone === 'swapped'
                                        ? 'swapped'
                                        : 'rejected'
                                }
                              >
                                {item.event_type.replace(/_/g, ' ')}
                              </Badge>
                            </div>
                            <p className="mt-0.5 text-xs text-[#D7C7BF]">{item.summary}</p>
                            {item.detail && (
                              <p className="mt-0.5 text-[11px] text-[#9B8A82]">{item.detail}</p>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono text-[10px] text-[#9B8A82]">
                          <p className="text-[#FFB347]">
                            {item.shift_code ? `Shift ${item.shift_code}` : item.shift_date}
                          </p>
                          <p>
                            {formatInTimeZone(
                              new Date(item.created_at),
                              SHOP_TIMEZONE,
                              'dd MMM HH:mm',
                            )}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </GlassCard>

              <GlassCard variant="default" className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-[#FFB347]" />
                    <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                      Shop Team Directory
                    </h3>
                  </div>
                  <Badge variant="neutral">Phones &amp; Biometrics hidden</Badge>
                </div>
                <div className="space-y-2">
                  {staffDirectoryMembers.map((member) => (
                    <div
                      key={member.id}
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0A0706]/55 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-3">
                        <AvatarFireRing
                          name={member.name}
                          initials={getInitials(member.name)}
                          photoUrl={member.id === userId ? myPhotoSignedUrl : null}
                          status={member.role === 'admin' ? 'admin' : 'on_duty'}
                          size="sm"
                        />
                        <div>
                          <p className="text-sm font-semibold text-[#FFF7F2]">
                            {member.name} {member.id === userId ? '(You)' : ''}
                          </p>
                          <p className="text-[11px] text-[#9B8A82] uppercase">{member.role}</p>
                        </div>
                      </div>
                      <Badge variant={member.role === 'admin' ? 'gold' : 'ember'}>
                        {member.role}
                      </Badge>
                    </div>
                  ))}
                </div>
              </GlassCard>
            </div>
          )}

          {activeTab === 'ledger' && <StaffLedgerPanel portfolio={ledgerPortfolio} />}

          {activeTab === 'alerts' && (
            <StaffNotificationsPanel
              notifications={notifications}
              unreadCount={unreadCount}
              voiceAlertsEnabled={voiceAlertsEnabled}
              voiceReminderText={voiceReminderText}
              reminderMinutes={shiftReminderMinutes}
              onRefresh={() => router.refresh()}
            />
          )}

          {activeTab === 'profile' && (
            <StaffProfilePanel
              userName={userName}
              userPhone={userPhone}
              role={role}
              photoSignedUrl={myPhotoSignedUrl}
              voiceAlertsEnabled={voiceAlertsEnabled}
              hasPinConfigured={hasPinConfigured}
              pinUpdatedAt={pinUpdatedAt}
              onOpenAlertsTab={() => setActiveTab('alerts')}
              onRefresh={() => router.refresh()}
            />
          )}
        </PageTransition>
      </StaffShell>
    </>
  );
}
