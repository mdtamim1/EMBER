'use client';

import { useMemo, useState } from 'react';
import { GitFork, RotateCcw, Sparkles } from 'lucide-react';
import { Badge, GlassCard, GlowButton, useToast } from '@/components/ui';
import { addDaysDhakaKey, isFridayDhakaDate } from '@/features/admin/schedule-helpers';
import { computeSplitShiftBreakdown, SPLIT_DEFAULT_TIME } from '@/features/shifts/split';
import { cn, formatMinutesAsDuration } from '@/lib/utils';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];

interface StaffOption {
  id: string;
  name: string;
}

interface AdminSplitShiftCardProps {
  schedule: ScheduleRow[];
  staffRoster: StaffOption[];
  todayDhaka: string;
  onRefresh: () => void;
}

const SPLIT_PRESETS = [
  { time: '14:00', label: '2:00 PM (7h + 8h)' },
  { time: '14:30', label: '2:30 PM (7.5h + 7.5h)' },
  { time: '15:00', label: '3:00 PM (8h + 7h)' },
  { time: '16:00', label: '4:00 PM (9h + 6h)' },
] as const;

function pickNextOpenDate(baseDate: string): string {
  let cursor = baseDate;
  for (let i = 0; i < 4; i += 1) {
    if (!isFridayDhakaDate(cursor)) return cursor;
    cursor = addDaysDhakaKey(cursor, 1);
  }
  return baseDate;
}

export function AdminSplitShiftCard({
  schedule,
  staffRoster,
  todayDhaka,
  onRefresh,
}: AdminSplitShiftCardProps) {
  const { pushToast } = useToast();
  const nextOpenToday = useMemo(() => pickNextOpenDate(todayDhaka), [todayDhaka]);
  const nextOpenTomorrow = useMemo(
    () => pickNextOpenDate(addDaysDhakaKey(todayDhaka, 1)),
    [todayDhaka],
  );

  const [shiftDate, setShiftDate] = useState<string>(nextOpenToday);
  const [customSelections, setCustomSelections] = useState<{
    absentId?: string;
    morningId?: string;
    eveningId?: string;
    splitTime?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);

  const dateSlots = useMemo(
    () => schedule.filter((s) => s.shift_date === shiftDate),
    [schedule, shiftDate],
  );
  const activeSplitGroup = dateSlots.find((s) => Boolean(s.split_group_id))?.split_group_id ?? null;

  const defaults = useMemo(() => {
    const slotA = dateSlots.find((s) => s.shift_code === 'A');
    const slotB = dateSlots.find((s) => s.shift_code === 'B');
    const slotC = dateSlots.find((s) => s.shift_code === 'C');

    const fallbackMorning = slotA?.assigned_staff_id ?? staffRoster[0]?.id ?? '';
    const fallbackAbsent =
      slotB?.assigned_staff_id ??
      staffRoster.find((u) => u.id !== fallbackMorning)?.id ??
      staffRoster[1]?.id ??
      '';
    const fallbackEvening =
      slotC?.assigned_staff_id ??
      staffRoster.find((u) => u.id !== fallbackMorning && u.id !== fallbackAbsent)?.id ??
      staffRoster[2]?.id ??
      '';

    return {
      morningId: fallbackMorning,
      absentId: fallbackAbsent,
      eveningId: fallbackEvening,
      splitTime: slotA?.custom_end_time ?? SPLIT_DEFAULT_TIME,
    };
  }, [dateSlots, staffRoster]);

  const morningStaffId = customSelections.morningId ?? defaults.morningId;
  const absentStaffId = customSelections.absentId ?? defaults.absentId;
  const eveningStaffId = customSelections.eveningId ?? defaults.eveningId;
  const splitTime = customSelections.splitTime ?? defaults.splitTime;

  const staffNameById = useMemo(
    () => new Map(staffRoster.map((s) => [s.id, s.name])),
    [staffRoster],
  );
  const breakdownResult = useMemo(() => computeSplitShiftBreakdown(splitTime), [splitTime]);
  const isFriday = isFridayDhakaDate(shiftDate);
  const hasThreeStaff = staffRoster.length >= 3;

  const handleApplySplit = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'split_cover',
          shiftDate,
          absentStaffId,
          morningStaffId,
          eveningStaffId,
          splitTime,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not set up split shift cover.');

      pushToast({
        title: `Automated Split Cover active (${shiftDate})`,
        description: `Handover at ${splitTime} · 5h absent shift split into automated ledger entries.`,
        variant: 'success',
      });
      setCustomSelections({});
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Split cover failed',
        description: err instanceof Error ? err.message : 'Unable to save split cover.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearSplit = async () => {
    setClearing(true);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'clear_split_cover', shiftDate }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not clear split shift cover.');

      pushToast({
        title: `Split Cover cleared for ${shiftDate}`,
        description: 'Restored standard 5h A/B/C shifts and removed linked split ledger entries.',
        variant: 'info',
      });
      setCustomSelections({});
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Clear split cover failed',
        description: err instanceof Error ? err.message : 'Unable to clear split cover.',
        variant: 'error',
      });
    } finally {
      setClearing(false);
    }
  };

  const morningFirst = staffNameById.get(morningStaffId)?.split(' ')[0] ?? 'Morning Staff';
  const absentFirst = staffNameById.get(absentStaffId)?.split(' ')[0] ?? 'Absent Staff';
  const eveningFirst = staffNameById.get(eveningStaffId)?.split(' ')[0] ?? 'Evening Staff';

  return (
    <GlassCard variant="ember" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <GitFork className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB347]" />
          <div>
            <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
              2-Staff Split Shift (Absent Day Auto-Calculator)
            </h3>
            <p className="text-xs text-[#D7C7BF]">
              When 1 staff is absent, 2 staff split 07:00–22:00 at any time (e.g. 15:00 = 8h + 7h).
              Face check-in, direct handover, and 3h + 2h ledger update automatically.
            </p>
          </div>
        </div>
        {activeSplitGroup ? (
          <Badge variant="approved">Active on {shiftDate}</Badge>
        ) : (
          <Badge variant="gold" icon={<Sparkles className="h-3 w-3" />}>
            Automated
          </Badge>
        )}
      </div>

      {!hasThreeStaff ? (
        <p className="rounded-xl border border-amber-500/25 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200">
          Add at least 3 active staff accounts in Staff Roster to split 1 absent shift between 2
          covering colleagues.
        </p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-5">
            <div>
              <div className="flex items-center justify-between">
                <label className="text-[10px] text-[#9B8A82] uppercase">Date</label>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShiftDate(nextOpenToday);
                      setCustomSelections({});
                    }}
                    className={cn(
                      'cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold',
                      shiftDate === nextOpenToday
                        ? 'bg-[#FF6A1A]/30 text-[#FFE0A3]'
                        : 'text-[#9B8A82] hover:text-[#FFF7F2]',
                    )}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShiftDate(nextOpenTomorrow);
                      setCustomSelections({});
                    }}
                    className={cn(
                      'cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold',
                      shiftDate === nextOpenTomorrow
                        ? 'bg-[#FF6A1A]/30 text-[#FFE0A3]'
                        : 'text-[#9B8A82] hover:text-[#FFF7F2]',
                    )}
                  >
                    Tomorrow
                  </button>
                </div>
              </div>
              <input
                type="date"
                value={shiftDate}
                onChange={(e) => {
                  setShiftDate(e.target.value);
                  setCustomSelections({});
                }}
                className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0706]/80 px-2.5 text-xs text-[#FFF7F2]"
              />
            </div>

            <div>
              <label className="text-[10px] text-[#9B8A82] uppercase">Absent Staff (5h)</label>
              <select
                aria-label="Absent staff member"
                value={absentStaffId}
                onChange={(e) =>
                  setCustomSelections((prev) => ({ ...prev, absentId: e.target.value }))
                }
                className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0706]/80 px-2.5 text-xs text-[#FFF7F2]"
              >
                {staffRoster.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] text-[#9B8A82] uppercase">
                Morning (07:00–{splitTime})
              </label>
              <select
                aria-label="Morning covering staff"
                value={morningStaffId}
                onChange={(e) =>
                  setCustomSelections((prev) => ({ ...prev, morningId: e.target.value }))
                }
                className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0706]/80 px-2.5 text-xs text-[#FFF7F2]"
              >
                {staffRoster.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] text-[#9B8A82] uppercase">
                Closing ({splitTime}–22:00)
              </label>
              <select
                aria-label="Evening closing covering staff"
                value={eveningStaffId}
                onChange={(e) =>
                  setCustomSelections((prev) => ({ ...prev, eveningId: e.target.value }))
                }
                className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0706]/80 px-2.5 text-xs text-[#FFF7F2]"
              >
                {staffRoster.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] text-[#9B8A82] uppercase">Handover Time</label>
              <input
                type="time"
                aria-label="Split handover time"
                min="12:00"
                max="17:00"
                value={splitTime}
                onChange={(e) =>
                  setCustomSelections((prev) => ({ ...prev, splitTime: e.target.value }))
                }
                className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0706]/80 px-2.5 font-mono text-xs text-[#FFF7F2]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-[#9B8A82] uppercase">Quick Split:</span>
            {SPLIT_PRESETS.map((preset) => (
              <button
                key={preset.time}
                type="button"
                onClick={() => setCustomSelections((prev) => ({ ...prev, splitTime: preset.time }))}
                className={cn(
                  'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition',
                  splitTime === preset.time
                    ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-[#FFF7F2]'
                    : 'border-white/10 bg-[#0A0706]/60 text-[#D7C7BF] hover:border-white/25',
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {isFriday ? (
            <p className="rounded-xl border border-stone-500/30 bg-stone-900/50 px-3 py-2 text-xs text-stone-300">
              {shiftDate} is Friday — shop is permanently closed.
            </p>
          ) : !breakdownResult.ok ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
              {breakdownResult.error}
            </p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3">
                <p className="text-[10px] font-semibold text-emerald-300 uppercase">
                  {morningFirst} · {breakdownResult.data.morningStartTime}–
                  {breakdownResult.data.morningEndTime}
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-[#FFF7F2]">
                  {formatMinutesAsDuration(breakdownResult.data.morningTotalMinutes)} duty
                </p>
                <p className="text-[11px] text-emerald-200/90">
                  {absentFirst} owes {morningFirst}{' '}
                  <span className="font-mono font-bold">
                    +{formatMinutesAsDuration(breakdownResult.data.morningExtraMinutes)}
                  </span>{' '}
                  ({breakdownResult.data.morningExtraMinutes}m)
                </p>
              </div>

              <div className="rounded-xl border border-sky-500/25 bg-sky-950/20 p-3">
                <p className="text-[10px] font-semibold text-sky-300 uppercase">
                  {eveningFirst} · {breakdownResult.data.eveningStartTime}–
                  {breakdownResult.data.eveningEndTime}
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-[#FFF7F2]">
                  {formatMinutesAsDuration(breakdownResult.data.eveningTotalMinutes)} duty
                </p>
                <p className="text-[11px] text-sky-200/90">
                  {absentFirst} owes {eveningFirst}{' '}
                  <span className="font-mono font-bold">
                    +{formatMinutesAsDuration(breakdownResult.data.eveningExtraMinutes)}
                  </span>{' '}
                  ({breakdownResult.data.eveningExtraMinutes}m)
                </p>
              </div>

              <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3">
                <p className="text-[10px] font-semibold text-amber-300 uppercase">
                  {absentFirst} · Absent (Covered)
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-[#FFF7F2]">0h 0m worked</p>
                <p className="text-[11px] text-amber-200/90">
                  Total owed:{' '}
                  <span className="font-mono font-bold">
                    {formatMinutesAsDuration(breakdownResult.data.absentShiftMinutes)}
                  </span>{' '}
                  (1 shift)
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {activeSplitGroup && (
              <GlowButton
                variant="secondary"
                size="sm"
                loading={clearing}
                leftIcon={<RotateCcw className="h-3.5 w-3.5 text-amber-300" />}
                onClick={handleClearSplit}
              >
                Clear Split Cover
              </GlowButton>
            )}
            <GlowButton
              variant="primary"
              size="sm"
              loading={saving}
              disabled={isFriday || !breakdownResult.ok}
              leftIcon={<GitFork className="h-3.5 w-3.5" />}
              onClick={handleApplySplit}
            >
              {activeSplitGroup ? 'Update Automated Split Cover' : 'Apply Automated Split Cover'}
            </GlowButton>
          </div>
        </>
      )}
    </GlassCard>
  );
}
