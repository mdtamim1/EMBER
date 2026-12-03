'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { AlertTriangle, ArrowLeftRight, Ban, Check, Clock, Send, Users, X } from 'lucide-react';
import { useLiveNowMs } from '@/components/shifts/shift-ui-helpers';
import { triggerHaptic } from '@/lib/haptics';
import {
  AvatarFireRing,
  Badge,
  EmptyState,
  GlassCard,
  GlowButton,
  Modal,
  useToast,
} from '@/components/ui';
import {
  hasScheduleOverlapConflict,
  resolveEffectiveTargetList,
  type SwapScheduleSlot,
} from '@/features/swaps/engine';
import { SHIFT_WINDOWS, SHOP_TIMEZONE } from '@/lib/constants';
import { cn, getInitials } from '@/lib/utils';
import type { ShiftCode } from '@/types';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];
type PublicProfileRow = Database['public']['Tables']['staff_public_profiles']['Row'];
type SwapRow = Database['public']['Tables']['swap_requests']['Row'];

function toSwapSlots(rows: ScheduleRow[]): SwapScheduleSlot[] {
  return rows.map((row) => ({
    id: row.id,
    shiftDate: row.shift_date,
    shiftCode: row.shift_code as ShiftCode,
    assignedStaffId: row.assigned_staff_id,
    originalStaffId: row.original_staff_id,
    status: row.status,
    isFridayClosed: row.is_friday_closed,
  }));
}

interface RequestCoverModalProps {
  open: boolean;
  onClose: () => void;
  initialScheduleId?: string | null;
  eligibleShifts: ScheduleRow[];
  allSchedule: ScheduleRow[];
  colleagues: PublicProfileRow[];
  todayDhaka: string;
  onCreated: () => void;
}

export function RequestCoverModal({
  open,
  onClose,
  initialScheduleId,
  eligibleShifts,
  allSchedule,
  colleagues,
  onCreated,
}: RequestCoverModalProps) {
  const { pushToast } = useToast();
  const [selectedScheduleId, setSelectedScheduleId] = useState<string>(
    initialScheduleId ?? eligibleShifts[0]?.id ?? '',
  );
  const [audienceMode, setAudienceMode] = useState<'anyone' | 'specific'>('anyone');
  const [selectedColleagues, setSelectedColleagues] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const effectiveScheduleId =
    eligibleShifts.find((s) => s.id === (initialScheduleId || selectedScheduleId))?.id ??
    eligibleShifts[0]?.id ??
    '';

  const chosenShift = eligibleShifts.find((s) => s.id === effectiveScheduleId) ?? null;

  const daySlots = useMemo(() => {
    if (!chosenShift) return [];
    return toSwapSlots(allSchedule.filter((s) => s.shift_date === chosenShift.shift_date));
  }, [allSchedule, chosenShift]);

  const toggleColleague = (colleagueId: string) => {
    setSelectedColleagues((prev) =>
      prev.includes(colleagueId) ? prev.filter((id) => id !== colleagueId) : [...prev, colleagueId],
    );
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg('');

    if (!effectiveScheduleId) {
      setErrorMsg('No upcoming eligible shift available to cover.');
      return;
    }
    if (reason.trim().length < 3) {
      setErrorMsg('Please enter a short reason (at least 3 characters).');
      return;
    }
    if (audienceMode === 'specific' && selectedColleagues.length === 0) {
      setErrorMsg('Pick at least one colleague or switch to "Anyone Available".');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/swaps/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduleId: effectiveScheduleId,
          targetStaffIds: audienceMode === 'anyone' ? [] : selectedColleagues,
          reason: reason.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not submit cover request.');
      }

      pushToast({
        title: 'Cover Request Sent',
        description:
          audienceMode === 'anyone'
            ? 'All eligible colleagues notified.'
            : `${selectedColleagues.length} colleague(s) notified.`,
        variant: 'success',
      });
      setReason('');
      setSelectedColleagues([]);
      onCreated();
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to send request.';
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Request Shift Cover"
      subtitle="Pick a future non-Friday shift, choose colleague(s) or anyone available, and state your reason."
      size="md"
    >
      {eligibleShifts.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight className="h-5 w-5" />}
          title="No upcoming shifts eligible"
          description="Cover requests can only be created for future scheduled non-Friday shifts assigned to you."
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="swap-shift-select"
              className="text-xs font-semibold tracking-wide text-[#D7C7BF] uppercase"
            >
              Shift to Cover
            </label>
            <select
              id="swap-shift-select"
              value={effectiveScheduleId}
              onChange={(e) => setSelectedScheduleId(e.target.value)}
              className="h-11 w-full rounded-xl border border-white/15 bg-[#140F0D] px-3 text-xs text-[#FFF7F2] focus:border-[#FF6A1A] focus:outline-none"
            >
              {eligibleShifts.map((slot) => {
                const win = SHIFT_WINDOWS[slot.shift_code as ShiftCode];
                return (
                  <option key={slot.id} value={slot.id}>
                    {slot.shift_date} · Shift {slot.shift_code} ({win.startTime}–{win.endTime} BDT)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold tracking-wide text-[#D7C7BF] uppercase">
              Who can cover?
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAudienceMode('anyone')}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition',
                  audienceMode === 'anyone'
                    ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-[#FFF7F2]'
                    : 'border-white/10 bg-[#0A0706]/60 text-[#9B8A82]',
                )}
              >
                Anyone Available
              </button>
              <button
                type="button"
                onClick={() => setAudienceMode('specific')}
                className={cn(
                  'cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition',
                  audienceMode === 'specific'
                    ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-[#FFF7F2]'
                    : 'border-white/10 bg-[#0A0706]/60 text-[#9B8A82]',
                )}
              >
                Pick Colleague(s)
              </button>
            </div>

            {audienceMode === 'specific' && chosenShift && (
              <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#0A0706]/65 p-2.5">
                {colleagues.map((col) => {
                  const conflict = hasScheduleOverlapConflict({
                    candidateStaffId: col.id,
                    targetDate: chosenShift.shift_date,
                    targetShiftCode: chosenShift.shift_code as ShiftCode,
                    daySlots,
                  });
                  const checked = selectedColleagues.includes(col.id);

                  return (
                    <button
                      key={col.id}
                      type="button"
                      disabled={conflict.hasConflict}
                      onClick={() => toggleColleague(col.id)}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-50',
                        checked
                          ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-[#FFF7F2]'
                          : 'border-white/[0.06] bg-white/[0.02] text-[#D7C7BF]',
                      )}
                    >
                      <span className="font-medium">{col.name}</span>
                      {conflict.hasConflict ? (
                        <Badge variant="rejected">Overlap conflict</Badge>
                      ) : conflict.adjacentDoubleShift ? (
                        <Badge variant="waiting">Double shift</Badge>
                      ) : checked ? (
                        <Badge variant="approved">Selected</Badge>
                      ) : (
                        <Badge variant="neutral">Free</Badge>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="swap-reason"
              className="text-xs font-semibold tracking-wide text-[#D7C7BF] uppercase"
            >
              Reason
            </label>
            <textarea
              id="swap-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Fever / clinic visit — need someone to cover Shift B"
              maxLength={300}
              className="w-full rounded-xl border border-white/15 bg-[#140F0D] p-3 text-xs text-[#FFF7F2] placeholder:text-[#7D6C64] focus:border-[#FF6A1A] focus:outline-none"
              required
            />
          </div>

          {errorMsg && <p className="text-xs font-medium text-[#FF6B6B]">{errorMsg}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <GlowButton type="button" variant="secondary" size="sm" onClick={onClose}>
              Close
            </GlowButton>
            <GlowButton
              type="submit"
              variant="primary"
              size="sm"
              loading={submitting}
              leftIcon={<Send className="h-3.5 w-3.5" />}
            >
              Send Cover Request
            </GlowButton>
          </div>
        </form>
      )}
    </Modal>
  );
}

interface IncomingCoverInvitesProps {
  swaps: SwapRow[];
  allSchedule: ScheduleRow[];
  userId: string;
  namesById: Map<string, string>;
  onActionComplete: () => void;
}

export function IncomingCoverInvites({
  swaps,
  allSchedule,
  userId,
  namesById,
  onActionComplete,
}: IncomingCoverInvitesProps) {
  const { pushToast } = useToast();
  const liveNowMs = useLiveNowMs();
  const [busyId, setBusyId] = useState<string | null>(null);

  const openInvites = useMemo(() => {
    return swaps.filter((swap) => {
      if (swap.status !== 'pending' || swap.requester_id === userId) return false;
      if ((swap.declined_by_ids ?? []).includes(userId)) return false;
      if (liveNowMs !== null && swap.expires_at && Date.parse(swap.expires_at) <= liveNowMs) {
        return false;
      }
      const targets = resolveEffectiveTargetList({
        targetStaffId: swap.target_staff_id,
        targetStaffIds: swap.target_staff_ids ?? [],
      });
      return targets.length === 0 || targets.includes(userId);
    });
  }, [swaps, userId, liveNowMs]);

  if (openInvites.length === 0) return null;

  const handleRespond = async (swapId: string, decision: 'accept' | 'reject') => {
    setBusyId(swapId);
    try {
      const res = await fetch('/api/swaps/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ swapId, decision }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not process response.');
      }

      if (decision === 'accept') {
        triggerHaptic('success');
      }

      pushToast({
        title: decision === 'accept' ? 'Cover Accepted (+5h Swap Ledger)' : 'Cover Declined',
        description:
          decision === 'accept'
            ? 'Schedule updated immediately and +5h credited to you.'
            : 'Request updated cleanly.',
        variant: decision === 'accept' ? 'success' : 'info',
      });
      onActionComplete();
    } catch (err) {
      pushToast({
        title: 'Action failed',
        description: err instanceof Error ? err.message : 'Unable to respond.',
        variant: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      {openInvites.map((swap) => {
        const requesterName = namesById.get(swap.requester_id) ?? 'Colleague';
        const win = SHIFT_WINDOWS[swap.shift_code as ShiftCode];
        const daySlots = toSwapSlots(allSchedule.filter((s) => s.shift_date === swap.shift_date));
        const conflict = hasScheduleOverlapConflict({
          candidateStaffId: userId,
          targetDate: swap.shift_date,
          targetShiftCode: swap.shift_code as ShiftCode,
          daySlots,
        });

        return (
          <GlassCard key={swap.id} variant="ember" animatedBorder className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="h-4 w-4 text-[#FFB347]" />
                <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                  Cover Request from {requesterName.split(' ')[0]}
                </h3>
              </div>
              <Badge variant="swapped" pulse>
                Shift {swap.shift_code} · +{win.durationHours}h Ledger
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#0A0706]/60 p-3">
              <AvatarFireRing
                name={requesterName}
                initials={getInitials(requesterName)}
                status="waiting"
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-xs font-bold text-[#FFB347]">
                  {swap.shift_date} · Shift {swap.shift_code} ({win.startTime}–{win.endTime} BDT)
                </p>
                <p className="mt-0.5 text-xs text-[#FFF7F2]">&ldquo;{swap.reason}&rdquo;</p>
                {swap.expires_at && (
                  <p className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-[#9B8A82]">
                    <Clock className="h-3 w-3" />
                    Expires{' '}
                    {formatInTimeZone(new Date(swap.expires_at), SHOP_TIMEZONE, 'dd MMM HH:mm')} BDT
                  </p>
                )}
              </div>
            </div>

            {conflict.hasConflict && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                <span>{conflict.conflictReason}</span>
              </div>
            )}

            {!conflict.hasConflict && conflict.adjacentDoubleShift && (
              <p className="text-[11px] text-amber-300">
                Note: You also hold an adjacent shift on {swap.shift_date} (back-to-back double
                shift).
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <GlowButton
                variant="secondary"
                size="sm"
                loading={busyId === swap.id}
                leftIcon={<X className="h-3.5 w-3.5" />}
                onClick={() => handleRespond(swap.id, 'reject')}
              >
                Reject
              </GlowButton>
              <GlowButton
                variant="primary"
                size="sm"
                loading={busyId === swap.id}
                disabled={conflict.hasConflict}
                leftIcon={<Check className="h-3.5 w-3.5" />}
                onClick={() => handleRespond(swap.id, 'accept')}
              >
                Accept Cover (+{win.durationHours}h)
              </GlowButton>
            </div>
          </GlassCard>
        );
      })}
    </div>
  );
}

interface StaffSwapHistoryCardProps {
  swaps: SwapRow[];
  userId: string;
  namesById: Map<string, string>;
  onOpenRequestModal: () => void;
  onActionComplete: () => void;
}

export function StaffSwapHistoryCard({
  swaps,
  userId,
  namesById,
  onOpenRequestModal,
  onActionComplete,
}: StaffSwapHistoryCardProps) {
  const { pushToast } = useToast();
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const handleCancel = async (swapId: string) => {
    setCancellingId(swapId);
    try {
      const res = await fetch('/api/swaps/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ swapId }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error ?? 'Could not cancel request.');
      }
      pushToast({ title: 'Cover Request Cancelled', variant: 'info' });
      onActionComplete();
    } catch (err) {
      pushToast({
        title: 'Cancel failed',
        description: err instanceof Error ? err.message : 'Unable to cancel.',
        variant: 'error',
      });
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <GlassCard variant="default" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#FFB347]" />
          <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
            My Cover &amp; Swap Requests ({swaps.length})
          </h3>
        </div>
        <GlowButton
          variant="primary"
          size="sm"
          leftIcon={<ArrowLeftRight className="h-3.5 w-3.5" />}
          onClick={onOpenRequestModal}
        >
          Request Cover
        </GlowButton>
      </div>

      {swaps.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight className="h-5 w-5" />}
          title="No cover requests yet"
          description="Need a colleague to cover a future non-Friday shift? Tap Request Cover above."
        />
      ) : (
        <div className="space-y-2.5">
          {swaps.slice(0, 12).map((swap) => {
            const requesterName = namesById.get(swap.requester_id)?.split(' ')[0] ?? 'Staff';
            const acceptedName = swap.accepted_by_id
              ? (namesById.get(swap.accepted_by_id)?.split(' ')[0] ?? 'Colleague')
              : null;
            const targets = resolveEffectiveTargetList({
              targetStaffId: swap.target_staff_id,
              targetStaffIds: swap.target_staff_ids ?? [],
            });
            const targetSummary =
              targets.length === 0
                ? 'Anyone'
                : targets.map((id) => namesById.get(id)?.split(' ')[0] ?? 'Colleague').join(', ');

            return (
              <div
                key={swap.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#FFB347]">
                      {swap.shift_date} · Shift {swap.shift_code}
                    </span>
                    <Badge
                      variant={
                        swap.status === 'accepted'
                          ? 'approved'
                          : swap.status === 'pending'
                            ? 'waiting'
                            : swap.status === 'rejected'
                              ? 'rejected'
                              : 'neutral'
                      }
                    >
                      {swap.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-[#FFF7F2]">
                    {swap.requester_id === userId ? 'You' : requesterName} →{' '}
                    {acceptedName ? `Covered by ${acceptedName}` : `To: ${targetSummary}`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#9B8A82]">Reason: {swap.reason}</p>
                </div>

                {swap.status === 'pending' && swap.requester_id === userId && (
                  <GlowButton
                    variant="secondary"
                    size="sm"
                    loading={cancellingId === swap.id}
                    leftIcon={<Ban className="h-3.5 w-3.5" />}
                    onClick={() => handleCancel(swap.id)}
                  >
                    Cancel
                  </GlowButton>
                )}
              </div>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
}
