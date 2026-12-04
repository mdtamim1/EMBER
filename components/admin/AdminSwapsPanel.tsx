'use client';

import { useMemo, useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { ArrowLeftRight, Ban, CheckCircle2, Clock, Gavel, Scale, ShieldAlert } from 'lucide-react';
import { Badge, EmptyState, GlassCard, GlowButton, useToast } from '@/components/ui';
import { AdminSplitShiftCard } from './AdminSplitShiftCard';
import { computeShopPairBalances } from '@/features/admin/schedule-helpers';
import { resolveEffectiveTargetList } from '@/features/swaps/engine';
import { SHIFT_WINDOWS, SHOP_TIMEZONE } from '@/lib/constants';
import { formatMinutesAsDuration } from '@/lib/utils';
import type { ShiftCode } from '@/types';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];
type SwapRow = Database['public']['Tables']['swap_requests']['Row'];
type LedgerRow = Database['public']['Tables']['ledger_entries']['Row'];

interface StaffOption {
  id: string;
  name: string;
  active: boolean;
  role: string;
}

interface AdminSwapsPanelProps {
  swaps: SwapRow[];
  schedule: ScheduleRow[];
  users: StaffOption[];
  ledgerEntries: LedgerRow[];
  todayDhaka: string;
  onRefresh: () => void;
}

export function AdminSwapsPanel({
  swaps,
  schedule,
  users,
  ledgerEntries,
  todayDhaka,
  onRefresh,
}: AdminSwapsPanelProps) {
  const { pushToast } = useToast();
  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const staffPool = useMemo(() => users.filter((u) => u.active && u.role === 'staff'), [users]);
  const eligibleFutureSlots = useMemo(
    () =>
      schedule.filter(
        (s) =>
          !s.is_friday_closed &&
          !s.split_group_id &&
          s.status === 'scheduled' &&
          s.shift_date >= todayDhaka,
      ),
    [schedule, todayDhaka],
  );

  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expiringCheck, setExpiringCheck] = useState(false);

  const [assignDraftBySwap, setAssignDraftBySwap] = useState<
    Record<string, { coverStaffId: string; reason: string }>
  >({});

  const [directSlotId, setDirectSlotId] = useState<string>(eligibleFutureSlots[0]?.id ?? '');
  const [directCoverId, setDirectCoverId] = useState<string>(staffPool[0]?.id ?? '');
  const [directReason, setDirectReason] = useState<string>('');
  const [directSubmitting, setDirectSubmitting] = useState(false);

  // Pair Settlement & Manual Adjustment
  const pairBalances = useMemo(() => computeShopPairBalances(ledgerEntries), [ledgerEntries]);
  const [settleReasonByPair, setSettleReasonByPair] = useState<Record<string, string>>({});
  const [settlingKey, setSettlingKey] = useState<string | null>(null);
  const [adjFromId, setAdjFromId] = useState<string>(staffPool[0]?.id ?? '');
  const [adjToId, setAdjToId] = useState<string>(staffPool[1]?.id ?? staffPool[0]?.id ?? '');
  const [adjMinutes, setAdjMinutes] = useState<number>(30);
  const [adjReason, setAdjReason] = useState<string>('');
  const [adjSaving, setAdjSaving] = useState(false);

  const filteredSwaps = useMemo(() => {
    if (statusFilter === 'all') return swaps;
    return swaps.filter((s) => s.status === statusFilter);
  }, [swaps, statusFilter]);

  const handleRunExpire = async () => {
    setExpiringCheck(true);
    try {
      const res = await fetch('/api/swaps/expire', { method: 'POST' });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Failed to check expiry.');
      pushToast({
        title:
          payload.expiredCount > 0
            ? `Expired ${payload.expiredCount} unanswered swap(s)`
            : 'All pending swaps still within deadline',
        variant: payload.expiredCount > 0 ? 'warning' : 'info',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Expiry check failed',
        description: err instanceof Error ? err.message : 'Unable to check.',
        variant: 'error',
      });
    } finally {
      setExpiringCheck(false);
    }
  };

  const handleAdminCancelSwap = async (swapId: string) => {
    setBusyId(swapId);
    try {
      const res = await fetch('/api/swaps/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ swapId, reason: 'Cancelled by Admin from Control Center' }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not cancel swap.');
      pushToast({ title: 'Swap cancelled & logged in audit trail', variant: 'info' });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Cancel failed',
        description: err instanceof Error ? err.message : 'Unable to cancel swap.',
        variant: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleForceAssignSwap = async (swap: SwapRow) => {
    const draft = assignDraftBySwap[swap.id];
    const coverStaffId =
      draft?.coverStaffId || staffPool.find((u) => u.id !== swap.requester_id)?.id || '';
    const reason = (draft?.reason ?? '').trim();

    if (!coverStaffId) {
      pushToast({ title: 'Pick a covering colleague first', variant: 'warning' });
      return;
    }
    if (reason.length < 3) {
      pushToast({ title: 'Enter a logged reason (min 3 characters)', variant: 'warning' });
      return;
    }

    setBusyId(swap.id);
    try {
      const res = await fetch('/api/admin/swaps/force-assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduleId: swap.schedule_id,
          coverStaffId,
          swapId: swap.id,
          reason,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not force-assign.');

      pushToast({
        title: 'Swap Force-Assigned',
        description: `Schedule updated & ${(payload.ledgerMinutes / 60).toFixed(0)}h swap ledger entry recorded.`,
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Force-assign failed',
        description: err instanceof Error ? err.message : 'Unable to force-assign.',
        variant: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDirectForceAssign = async () => {
    const effectiveSlotId =
      eligibleFutureSlots.find((s) => s.id === directSlotId)?.id ??
      eligibleFutureSlots[0]?.id ??
      '';
    if (!effectiveSlotId || !directCoverId) {
      pushToast({ title: 'Pick a shift slot and covering staff', variant: 'warning' });
      return;
    }
    if (directReason.trim().length < 3) {
      pushToast({ title: 'Provide a reason for the audit log', variant: 'warning' });
      return;
    }

    setDirectSubmitting(true);
    try {
      const res = await fetch('/api/admin/swaps/force-assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduleId: effectiveSlotId,
          coverStaffId: directCoverId,
          reason: directReason.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Failed to assign shift.');

      pushToast({
        title: 'Shift Reassigned by Admin',
        description: 'Staff notified, schedule updated, and swap ledger entry created.',
        variant: 'success',
      });
      setDirectReason('');
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Reassignment failed',
        description: err instanceof Error ? err.message : 'Unable to assign.',
        variant: 'error',
      });
    } finally {
      setDirectSubmitting(false);
    }
  };

  const handleSettlePair = async (staffAId: string, staffBId: string, pairKey: string) => {
    const reason = (settleReasonByPair[pairKey] ?? '').trim() || 'Marked settled by Shop Owner';
    setSettlingKey(pairKey);
    try {
      const res = await fetch('/api/admin/ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'settle_pair', staffAId, staffBId, reason }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Failed to settle balance.');

      pushToast({
        title: `Settled ${formatMinutesAsDuration(payload.settledMinutes)} balance`,
        description: 'Marked paid back and logged in permanent audit trail.',
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Settlement failed',
        description: err instanceof Error ? err.message : 'Unable to settle.',
        variant: 'error',
      });
    } finally {
      setSettlingKey(null);
    }
  };

  const handleManualAdjustment = async () => {
    if (!adjFromId || !adjToId || adjFromId === adjToId) {
      pushToast({ title: 'Pick two distinct staff members', variant: 'warning' });
      return;
    }
    if (adjReason.trim().length < 3) {
      pushToast({ title: 'Enter an adjustment reason (min 3 chars)', variant: 'warning' });
      return;
    }

    setAdjSaving(true);
    try {
      const res = await fetch('/api/admin/ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'adjust',
          fromStaffId: adjFromId,
          toStaffId: adjToId,
          minutes: Number(adjMinutes),
          entryDate: todayDhaka,
          reason: adjReason.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Adjustment failed.');

      pushToast({
        title: `Logged ${formatMinutesAsDuration(payload.adjustedMinutes)} ledger adjustment`,
        variant: 'success',
      });
      setAdjReason('');
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Adjustment failed',
        description: err instanceof Error ? err.message : 'Unable to adjust ledger.',
        variant: 'error',
      });
    } finally {
      setAdjSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminSplitShiftCard
        schedule={schedule}
        staffRoster={staffPool}
        todayDhaka={todayDhaka}
        onRefresh={onRefresh}
      />

      <GlassCard variant="ember" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#FFB347]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#FFF7F2]">
                Admin Force-Assign Shift Cover
              </h2>
              <p className="text-xs text-[#D7C7BF]">
                Directly assign a covering colleague to any scheduled shift with audit reason &amp;
                5h swap ledger entry
              </p>
            </div>
          </div>
          <GlowButton
            variant="secondary"
            size="sm"
            loading={expiringCheck}
            leftIcon={<Clock className="h-3.5 w-3.5 text-[#FFB347]" />}
            onClick={handleRunExpire}
          >
            Check Expired Swaps
          </GlowButton>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <select
            aria-label="Target shift slot"
            value={directSlotId}
            onChange={(e) => setDirectSlotId(e.target.value)}
            className="h-10 rounded-xl border border-white/15 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2]"
          >
            {eligibleFutureSlots.map((slot) => {
              const ownerName = slot.assigned_staff_id
                ? (userMap.get(slot.assigned_staff_id)?.name.split(' ')[0] ?? 'Staff')
                : 'Open';
              return (
                <option key={slot.id} value={slot.id}>
                  {slot.shift_date} · Shift {slot.shift_code} ({ownerName})
                </option>
              );
            })}
          </select>

          <select
            aria-label="Covering staff member"
            value={directCoverId}
            onChange={(e) => setDirectCoverId(e.target.value)}
            className="h-10 rounded-xl border border-white/15 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2]"
          >
            {staffPool.map((u) => (
              <option key={u.id} value={u.id}>
                Assign: {u.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={directReason}
            onChange={(e) => setDirectReason(e.target.value)}
            placeholder="Reason (e.g. Emergency medical absence)"
            className="h-10 rounded-xl border border-white/15 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2] placeholder:text-[#7D6C64]"
          />

          <GlowButton
            variant="primary"
            size="sm"
            loading={directSubmitting}
            leftIcon={<Gavel className="h-3.5 w-3.5" />}
            onClick={handleDirectForceAssign}
          >
            Force-Assign Cover
          </GlowButton>
        </div>
      </GlassCard>

      <GlassCard variant="default" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-[#FFB347]" />
            <h3 className="font-display text-base font-bold text-[#FFF7F2]">
              Duty Swap Requests ({filteredSwaps.length})
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'pending', 'accepted', 'rejected', 'expired', 'cancelled'] as const).map(
              (statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setStatusFilter(statusKey)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                    statusFilter === statusKey
                      ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-[#FFF7F2]'
                      : 'border-white/10 bg-[#0A0706]/60 text-[#9B8A82]'
                  }`}
                >
                  {statusKey}
                </button>
              ),
            )}
          </div>
        </div>

        {filteredSwaps.length === 0 ? (
          <EmptyState
            icon={<ArrowLeftRight className="h-5 w-5" />}
            title="No swap requests matching filter"
            description="Staff-initiated cover requests and force-assigned shifts appear here."
          />
        ) : (
          <div className="space-y-3">
            {filteredSwaps.map((swap) => {
              const reqName = userMap.get(swap.requester_id)?.name ?? 'Staff';
              const accName = swap.accepted_by_id
                ? (userMap.get(swap.accepted_by_id)?.name ?? 'Staff')
                : null;
              const targets = resolveEffectiveTargetList({
                targetStaffId: swap.target_staff_id,
                targetStaffIds: swap.target_staff_ids ?? [],
              });
              const targetSummary =
                targets.length === 0
                  ? 'Anyone Available'
                  : targets.map((id) => userMap.get(id)?.name.split(' ')[0] ?? 'Staff').join(', ');

              const draft = assignDraftBySwap[swap.id] ?? {
                coverStaffId: staffPool.find((u) => u.id !== swap.requester_id)?.id ?? '',
                reason: '',
              };

              return (
                <div
                  key={swap.id}
                  className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#0A0706]/60 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-sm font-bold text-[#FFF7F2]">
                          {reqName} · {swap.shift_date} Shift {swap.shift_code} (
                          {SHIFT_WINDOWS[swap.shift_code as ShiftCode].startTime}–
                          {SHIFT_WINDOWS[swap.shift_code as ShiftCode].endTime})
                        </p>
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
                      <p className="mt-0.5 text-xs text-[#D7C7BF]">
                        {accName ? `Accepted by ${accName}` : `Targets: ${targetSummary}`} · Reason:
                        &ldquo;{swap.reason}&rdquo;
                      </p>
                      {swap.expires_at && (
                        <p className="mt-0.5 font-mono text-[10px] text-[#9B8A82]">
                          Deadline:{' '}
                          {formatInTimeZone(
                            new Date(swap.expires_at),
                            SHOP_TIMEZONE,
                            'yyyy-MM-dd HH:mm',
                          )}{' '}
                          BDT
                        </p>
                      )}
                    </div>

                    {swap.status === 'pending' && (
                      <GlowButton
                        variant="secondary"
                        size="sm"
                        loading={busyId === swap.id}
                        leftIcon={<Ban className="h-3.5 w-3.5" />}
                        onClick={() => handleAdminCancelSwap(swap.id)}
                      >
                        Cancel Swap
                      </GlowButton>
                    )}
                  </div>

                  {swap.status === 'pending' && (
                    <div className="flex flex-col gap-2 border-t border-white/[0.06] pt-3 sm:flex-row">
                      <select
                        value={draft.coverStaffId}
                        onChange={(e) =>
                          setAssignDraftBySwap((prev) => ({
                            ...prev,
                            [swap.id]: { ...draft, coverStaffId: e.target.value },
                          }))
                        }
                        className="h-9 rounded-xl border border-white/12 bg-black/50 px-3 text-xs text-[#FFF7F2]"
                      >
                        {staffPool
                          .filter((u) => u.id !== swap.requester_id)
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              Cover by: {u.name}
                            </option>
                          ))}
                      </select>

                      <input
                        type="text"
                        value={draft.reason}
                        onChange={(e) =>
                          setAssignDraftBySwap((prev) => ({
                            ...prev,
                            [swap.id]: { ...draft, reason: e.target.value },
                          }))
                        }
                        placeholder="Force-assign reason (min 3 chars)"
                        className="h-9 flex-1 rounded-xl border border-white/12 bg-black/50 px-3 text-xs text-[#FFF7F2] placeholder:text-[#7D6C64]"
                      />

                      <GlowButton
                        variant="danger"
                        size="sm"
                        loading={busyId === swap.id}
                        leftIcon={<Gavel className="h-3.5 w-3.5" />}
                        onClick={() => handleForceAssignSwap(swap)}
                      >
                        Force-Assign
                      </GlowButton>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Open Colleague Pair Balances & Settlement */}
      <GlassCard variant="default" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[#FFB347]" />
            <div>
              <h3 className="font-display text-base font-bold text-[#FFF7F2]">
                Colleague Balances &amp; Payback Settlement ({pairBalances.length})
              </h3>
              <p className="text-xs text-[#9B8A82]">
                Settle owed balances (marks paid back) or add manual ledger adjustments
              </p>
            </div>
          </div>
          <Badge variant={pairBalances.length > 0 ? 'waiting' : 'approved'}>
            {pairBalances.length > 0 ? `${pairBalances.length} active pair(s)` : 'All Settled'}
          </Badge>
        </div>

        {pairBalances.length > 0 && (
          <div className="space-y-2.5">
            {pairBalances.map((pair) => {
              const pairKey = `${pair.staffAId}|${pair.staffBId}`;
              const debtorName = userMap.get(pair.debtorId)?.name ?? 'Staff';
              const creditorName = userMap.get(pair.creditorId)?.name ?? 'Staff';
              return (
                <div
                  key={pairKey}
                  className="flex flex-col gap-2.5 rounded-2xl border border-[#FF6A1A]/25 bg-[#0A0706]/65 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-display text-sm font-bold text-[#FFF7F2]">
                      {debtorName} owes {creditorName}{' '}
                      <span className="font-mono text-[#FFB347]">
                        {formatMinutesAsDuration(pair.absMinutes)}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#9B8A82]">
                      {pair.unsettledCount} unsettled ledger event(s)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={settleReasonByPair[pairKey] ?? ''}
                      onChange={(e) =>
                        setSettleReasonByPair((prev) => ({ ...prev, [pairKey]: e.target.value }))
                      }
                      placeholder="Settlement note (optional)"
                      className="h-9 rounded-xl border border-white/12 bg-black/50 px-3 text-xs text-[#FFF7F2] placeholder:text-[#7D6C64]"
                    />
                    <GlowButton
                      variant="primary"
                      size="sm"
                      loading={settlingKey === pairKey}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() => handleSettlePair(pair.staffAId, pair.staffBId, pairKey)}
                    >
                      Settle Balance
                    </GlowButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid gap-2.5 border-t border-white/[0.06] pt-3 sm:grid-cols-5">
          <select
            aria-label="Debtor staff"
            value={adjFromId}
            onChange={(e) => setAdjFromId(e.target.value)}
            className="h-9 rounded-xl border border-white/12 bg-black/50 px-2.5 text-xs text-[#FFF7F2]"
          >
            {staffPool.map((u) => (
              <option key={u.id} value={u.id}>
                From: {u.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Creditor staff"
            value={adjToId}
            onChange={(e) => setAdjToId(e.target.value)}
            className="h-9 rounded-xl border border-white/12 bg-black/50 px-2.5 text-xs text-[#FFF7F2]"
          >
            {staffPool.map((u) => (
              <option key={u.id} value={u.id}>
                To: {u.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={1440}
            value={adjMinutes}
            onChange={(e) => setAdjMinutes(Number(e.target.value))}
            aria-label="Minutes"
            className="h-9 rounded-xl border border-white/12 bg-black/50 px-2.5 text-xs text-[#FFF7F2]"
          />
          <input
            type="text"
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
            placeholder="Adjustment reason"
            className="h-9 rounded-xl border border-white/12 bg-black/50 px-2.5 text-xs text-[#FFF7F2] placeholder:text-[#7D6C64]"
          />
          <GlowButton
            variant="secondary"
            size="sm"
            loading={adjSaving}
            onClick={handleManualAdjustment}
          >
            Log Adjustment
          </GlowButton>
        </div>
      </GlassCard>

      <GlassCard variant="default" className="space-y-3">
        <h3 className="font-display text-base font-bold text-[#FFF7F2]">
          Shop-Wide Ledger Entries ({ledgerEntries.length})
        </h3>
        {ledgerEntries.map((entry) => {
          const fromName = userMap.get(entry.from_staff_id)?.name ?? 'Staff';
          const toName = userMap.get(entry.to_staff_id)?.name ?? 'Staff';
          return (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FF6A1A]/18 bg-[#0A0706]/60 p-3.5"
            >
              <div>
                <p className="font-display text-sm font-semibold text-[#FFF7F2]">
                  {fromName} owes {toName}{' '}
                  <span className="text-[#FFB347]">{formatMinutesAsDuration(entry.minutes)}</span>
                </p>
                <p className="mt-1 text-xs text-[#9B8A82]">
                  {entry.entry_date} · {entry.reason}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {entry.settled && <Badge variant="approved">Settled</Badge>}
                <Badge
                  variant={
                    entry.source === 'swap'
                      ? 'swapped'
                      : entry.source === 'settlement'
                        ? 'approved'
                        : 'ember'
                  }
                >
                  {entry.source}
                </Badge>
              </div>
            </div>
          );
        })}
      </GlassCard>
    </div>
  );
}
