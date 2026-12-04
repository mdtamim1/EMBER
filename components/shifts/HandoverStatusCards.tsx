'use client';

import { useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { ArrowRightLeft, BellRing, CheckCircle2, Clock, Flame, Timer } from 'lucide-react';
import {
  AvatarFireRing,
  Badge,
  GlassCard,
  GlowButton,
  ShiftProgressRing,
  useToast,
} from '@/components/ui';
import { evaluateWaitingHandoverStatus } from '@/features/shifts/engine';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import { triggerHaptic } from '@/lib/haptics';
import { getInitials } from '@/lib/utils';
import type { ShiftCode } from '@/types';
import { formatSecondsAsClock, useLiveNowMs } from './shift-ui-helpers';

export interface PendingOutgoingHandoverView {
  id: string;
  requestedAt: string;
  incomingStaffId: string;
  incomingStaffName: string;
  incomingPhotoSignedUrl: string | null;
  incomingCheckInTime: string;
  shiftDate: string;
  incomingShiftCode: ShiftCode;
  outgoingShiftCode: ShiftCode;
  reminderCount: number;
}

export interface PendingIncomingHandoverView {
  id: string;
  requestedAt: string;
  outgoingStaffId: string;
  outgoingStaffName: string;
  shiftDate: string;
  incomingShiftCode: ShiftCode;
  outgoingShiftCode: ShiftCode;
  reminderCount: number;
  lastRemindedAt: string | null;
}

const REMINDER_COOLDOWN_MS = 3 * 60 * 1000;

interface LiveDutyTimerCardProps {
  shiftCode: ShiftCode;
  shiftDate: string;
  actualStartAtIso: string;
  isLate: boolean;
  lateMinutes: number;
  customStartTime?: string | null;
  customEndTime?: string | null;
}

export function LiveDutyTimerCard({
  shiftCode,
  shiftDate,
  actualStartAtIso,
  isLate,
  lateMinutes,
  customStartTime,
  customEndTime,
}: LiveDutyTimerCardProps) {
  const nowMs = useLiveNowMs();
  const shiftWindow = resolveScheduleSlotWindow({
    shift_code: shiftCode,
    custom_start_time: customStartTime,
    custom_end_time: customEndTime,
  });
  const startMs = Date.parse(actualStartAtIso);
  const boundaryEndMs = Date.parse(`${shiftDate}T${shiftWindow.endTime}:00+06:00`);

  const elapsedSeconds = nowMs !== null ? Math.max(0, Math.floor((nowMs - startMs) / 1000)) : 0;
  const scheduledWindowSeconds = Math.max(60, shiftWindow.durationMinutes * 60);
  const remainingSeconds =
    nowMs !== null ? Math.floor((boundaryEndMs - nowMs) / 1000) : scheduledWindowSeconds;
  const isPastBoundary = nowMs !== null && nowMs > boundaryEndMs;
  const progressRatio =
    nowMs !== null ? Math.max(0, Math.min(1, elapsedSeconds / scheduledWindowSeconds)) : 0;
  const progressPct = Math.round(progressRatio * 100);

  return (
    <GlassCard variant="ember" animatedBorder className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Timer className="h-4 w-4 text-[#FFB347]" />
          <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
            Active Duty · Shift {shiftCode} ({shiftWindow.label})
          </h3>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="on_duty" pulse>
            On Duty
          </Badge>
          {isLate && lateMinutes > 0 && <Badge variant="waiting">+{lateMinutes}m late</Badge>}
        </div>
      </div>

      <div className="flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#0A0706]/60 p-3 sm:flex-row">
        <ShiftProgressRing
          progress={progressRatio}
          label={nowMs !== null ? `${progressPct}%` : '--'}
          sublabel={isPastBoundary ? 'OVER' : 'SHIFT'}
          isOverdue={isPastBoundary}
          ariaLabel={`Shift ${shiftCode} completion ${progressPct} percent`}
        />

        <div className="grid w-full flex-1 grid-cols-3 gap-2.5 text-center">
          <div>
            <p className="text-[10px] tracking-wider text-[#AD9B92] uppercase">Duty Start</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#FFF7F2]">
              {formatInTimeZone(new Date(actualStartAtIso), SHOP_TIMEZONE, 'HH:mm')} BDT
            </p>
          </div>
          <div>
            <p className="text-[10px] tracking-wider text-[#AD9B92] uppercase">Elapsed</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#FFB347]">
              {nowMs !== null ? formatSecondsAsClock(elapsedSeconds) : '--:--'}
            </p>
          </div>
          <div>
            <p className="text-[10px] tracking-wider text-[#AD9B92] uppercase">
              {isPastBoundary ? 'Past End' : 'Until End'}
            </p>
            <p
              className={`mt-0.5 font-mono text-sm font-bold ${
                isPastBoundary ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {nowMs !== null
                ? `${isPastBoundary ? '+' : ''}${formatSecondsAsClock(Math.abs(remainingSeconds))}`
                : '--:--'}
            </p>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-[#D7C7BF]">
        {shiftCode === 'C'
          ? 'Closing Ember closes automatically at 22:00 BDT with no outgoing handover required.'
          : `Scheduled boundary: ${shiftWindow.endTime} BDT. Outgoing duty ends once incoming checks in and you approve handover.`}
      </p>
    </GlassCard>
  );
}

interface HandoverStatusCardsProps {
  pendingOutgoing: PendingOutgoingHandoverView[];
  pendingIncoming: PendingIncomingHandoverView[];
  handoverTimeoutMinutes: number;
  onActionComplete: () => void;
}

export function HandoverStatusCards({
  pendingOutgoing,
  pendingIncoming,
  handoverTimeoutMinutes,
  onActionComplete,
}: HandoverStatusCardsProps) {
  const nowMs = useLiveNowMs();
  const { pushToast } = useToast();
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [remindingId, setRemindingId] = useState<string | null>(null);

  if (pendingOutgoing.length === 0 && pendingIncoming.length === 0) {
    return null;
  }

  const handleApproveHandover = async (handoverId: string) => {
    setApprovingId(handoverId);
    try {
      const res = await fetch('/api/handovers/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoverId }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not approve handover.');
      }

      const ledgerSummary = payload.ledgerEntry
        ? `${payload.ledgerEntry.minutes} min overlap recorded on duty ledger.`
        : 'Exact boundary handover logged with zero overlap debt.';
      triggerHaptic('success');
      pushToast({
        title: 'Handover Approved',
        description: ledgerSummary,
        variant: 'success',
      });
      onActionComplete();
    } catch (err) {
      pushToast({
        title: 'Handover approval failed',
        description: err instanceof Error ? err.message : 'Unable to approve handover.',
        variant: 'error',
      });
    } finally {
      setApprovingId(null);
    }
  };

  const handleSendReminder = async (handoverId: string) => {
    setRemindingId(handoverId);
    try {
      const res = await fetch('/api/handovers/remind', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoverId }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not send reminder.');
      }

      pushToast({
        title: payload.isOverdue ? 'Escalated to Outgoing & Owner' : 'Reminder Ping Sent',
        description: `Outgoing staff notified (ping #${payload.reminderCount}).`,
        variant: payload.isOverdue ? 'warning' : 'ember',
      });
      onActionComplete();
    } catch (err) {
      pushToast({
        title: 'Reminder failed',
        description: err instanceof Error ? err.message : 'Unable to send reminder.',
        variant: 'error',
      });
    } finally {
      setRemindingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {pendingOutgoing.map((item) => {
        const evalStatus =
          nowMs !== null
            ? evaluateWaitingHandoverStatus(
                new Date(item.requestedAt),
                new Date(nowMs),
                handoverTimeoutMinutes,
              )
            : null;

        return (
          <GlassCard key={item.id} variant="ember" animatedBorder className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-[#FFB347]" />
                <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                  Incoming Handover Waiting · Shift {item.outgoingShiftCode} → Shift{' '}
                  {item.incomingShiftCode}
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                {item.reminderCount > 0 && (
                  <Badge variant="waiting" pulse>
                    Pinged {item.reminderCount}x
                  </Badge>
                )}
                <Badge variant="ember" pulse>
                  Action Needed
                </Badge>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0A0706]/60 p-3">
              <div className="flex items-center gap-3">
                {item.incomingPhotoSignedUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.incomingPhotoSignedUrl}
                    alt={item.incomingStaffName}
                    className="h-12 w-12 rounded-xl border border-[#FF6A1A]/40 -scale-x-100 object-cover"
                  />
                ) : (
                  <AvatarFireRing
                    name={item.incomingStaffName}
                    initials={getInitials(item.incomingStaffName)}
                    status="waiting"
                    size="md"
                  />
                )}
                <div>
                  <p className="font-display text-sm font-bold text-[#FFF7F2]">
                    {item.incomingStaffName}
                  </p>
                  <p className="font-mono text-[11px] text-[#FFB347]">
                    Arrived{' '}
                    {formatInTimeZone(
                      new Date(item.incomingCheckInTime),
                      SHOP_TIMEZONE,
                      'HH:mm:ss',
                    )}{' '}
                    BDT
                  </p>
                </div>
              </div>

              <div className="text-right">
                <p className="text-[10px] tracking-wider text-[#9B8A82] uppercase">Waiting Time</p>
                <p className="font-mono text-base font-bold text-[#FFE099]">
                  {evalStatus ? formatSecondsAsClock(evalStatus.elapsedSeconds) : '--:--'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#D7C7BF]">
                Your Shift {item.outgoingShiftCode} stays active until you approve this handover.
              </p>
              <GlowButton
                variant="primary"
                size="md"
                loading={approvingId === item.id}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
                onClick={() => handleApproveHandover(item.id)}
              >
                Approve Handover
              </GlowButton>
            </div>
          </GlassCard>
        );
      })}

      {pendingIncoming.map((item) => {
        const evalStatus =
          nowMs !== null
            ? evaluateWaitingHandoverStatus(
                new Date(item.requestedAt),
                new Date(nowMs),
                handoverTimeoutMinutes,
              )
            : null;
        const totalWindowSec = handoverTimeoutMinutes * 60;
        const progressPct = evalStatus
          ? Math.min(
              100,
              Math.round((evalStatus.elapsedSeconds / Math.max(1, totalWindowSec)) * 100),
            )
          : 0;
        const cooldownRemainingSec =
          nowMs !== null && item.lastRemindedAt
            ? Math.max(
                0,
                Math.ceil((Date.parse(item.lastRemindedAt) + REMINDER_COOLDOWN_MS - nowMs) / 1000),
              )
            : 0;

        return (
          <GlassCard key={item.id} variant="elevated" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-300" />
                <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                  Waiting for Approval · Shift {item.incomingShiftCode}
                </h3>
              </div>
              <Badge variant={evalStatus?.isOverdue ? 'rejected' : 'waiting'} pulse>
                {evalStatus?.isOverdue
                  ? `Overdue (${handoverTimeoutMinutes}m+)`
                  : 'Waiting on Outgoing'}
              </Badge>
            </div>

            <div className="space-y-2 rounded-xl border border-white/10 bg-[#0A0706]/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#D7C7BF]">
                  Outgoing: <strong className="text-[#FFF7F2]">{item.outgoingStaffName}</strong>{' '}
                  (Shift {item.outgoingShiftCode})
                </span>
                <span className="font-mono text-[#FFB347]">
                  Checked in{' '}
                  {formatInTimeZone(new Date(item.requestedAt), SHOP_TIMEZONE, 'HH:mm:ss')} BDT
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <p className="text-[10px] tracking-wider text-[#9B8A82] uppercase">
                    Elapsed Wait
                  </p>
                  <p className="font-mono text-base font-bold text-[#FFF7F2]">
                    {evalStatus ? formatSecondsAsClock(evalStatus.elapsedSeconds) : '--:--'}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                  <p className="text-[10px] tracking-wider text-[#9B8A82] uppercase">
                    {evalStatus?.isOverdue ? 'Timeout Exceeded' : 'Timeout Countdown'}
                  </p>
                  <p
                    className={`font-mono text-base font-bold ${
                      evalStatus?.isOverdue ? 'text-rose-300' : 'text-[#FFB347]'
                    }`}
                  >
                    {evalStatus
                      ? evalStatus.isOverdue
                        ? `+${formatSecondsAsClock(evalStatus.elapsedSeconds - totalWindowSec)}`
                        : formatSecondsAsClock(evalStatus.remainingSecondsToTimeout)
                      : '--:--'}
                  </p>
                </div>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full transition-all duration-700 ${
                    evalStatus?.isOverdue
                      ? 'bg-gradient-to-r from-amber-400 to-rose-500'
                      : 'bg-gradient-to-r from-[#FF6A1A] to-[#FFE099]'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-[11px] text-[#9B8A82]">
                <Flame className="h-3.5 w-3.5 text-[#FF6A1A]" />
                On-time arrivals incur zero overlap debt even if approval takes longer.
              </p>
              <GlowButton
                variant="secondary"
                size="sm"
                loading={remindingId === item.id}
                disabled={cooldownRemainingSec > 0}
                leftIcon={<BellRing className="h-3.5 w-3.5 text-[#FFB347]" />}
                onClick={() => handleSendReminder(item.id)}
              >
                {cooldownRemainingSec > 0
                  ? `Cooldown ${formatSecondsAsClock(cooldownRemainingSec)}`
                  : 'Send Reminder Ping'}
              </GlowButton>
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}
