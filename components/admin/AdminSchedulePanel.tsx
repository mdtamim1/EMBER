'use client';

import { useMemo, useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  GripVertical,
  Layers,
  Lock,
} from 'lucide-react';
import { Badge, GlassCard, GlowButton, useToast } from '@/components/ui';
import {
  addDaysDhakaKey,
  enumerateDateKeys,
  isFridayDhakaDate,
} from '@/features/admin/schedule-helpers';
import { getDhakaShopWeekRange } from '@/features/ledger';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import { cn } from '@/lib/utils';
import type { ShiftCode } from '@/types';
import type { Database } from '@/types/database';
import { AdminSplitShiftCard } from './AdminSplitShiftCard';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];

interface StaffUserOption {
  id: string;
  name: string;
  role: string;
  active: boolean;
}

interface AdminSchedulePanelProps {
  schedule: ScheduleRow[];
  users: StaffUserOption[];
  todayDhaka: string;
  runningAutoClose: boolean;
  onRunAutoClose: () => void;
  onRefresh: () => void;
}

const WEEKDAY_HEADERS_SAT_FIRST = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;

function buildMonthGridCells(monthPrefix: string): Array<string | null> {
  const [yStr, mStr] = monthPrefix.split('-');
  const days = new Date(Date.UTC(Number(yStr), Number(mStr), 0)).getUTCDate();
  const firstUtcDay = new Date(`${monthPrefix}-01T12:00:00+06:00`).getUTCDay();
  const offset = (firstUtcDay + 1) % 7;
  const cells: Array<string | null> = Array.from({ length: offset }, () => null);
  for (let d = 1; d <= days; d += 1) {
    cells.push(`${monthPrefix}-${String(d).padStart(2, '0')}`);
  }
  return cells;
}

export function AdminSchedulePanel({
  schedule,
  users,
  todayDhaka,
  runningAutoClose,
  onRunAutoClose,
  onRefresh,
}: AdminSchedulePanelProps) {
  const { pushToast } = useToast();
  const staffRoster = useMemo(() => users.filter((u) => u.active && u.role === 'staff'), [users]);
  const userNameMap = useMemo(() => new Map(users.map((u) => [u.id, u.name])), [users]);

  const initialWeekStart = useMemo(() => getDhakaShopWeekRange(todayDhaka).start, [todayDhaka]);
  const [weekStart, setWeekStart] = useState(initialWeekStart);
  const [viewMode, setViewMode] = useState<'week' | 'month'>('week');
  const [selectedMonthDate, setSelectedMonthDate] = useState(todayDhaka);

  const [draggedStaffId, setDraggedStaffId] = useState<string | null>(null);
  const [brushStaffId, setBrushStaffId] = useState<string | null | undefined>(undefined);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [copyingWeek, setCopyingWeek] = useState(false);

  // Bulk assign state
  const [bulkStart, setBulkStart] = useState(todayDhaka);
  const [bulkEnd, setBulkEnd] = useState(addDaysDhakaKey(todayDhaka, 5));
  const [bulkShifts, setBulkShifts] = useState<ShiftCode[]>(['A']);
  const [bulkStaffId, setBulkStaffId] = useState<string>(staffRoster[0]?.id ?? '');
  const [bulkSaving, setBulkSaving] = useState(false);

  const slotLookup = useMemo(() => {
    const map = new Map<string, ScheduleRow>();
    for (const row of schedule) {
      map.set(`${row.shift_date}|${row.shift_code}`, row);
    }
    return map;
  }, [schedule]);

  const weekDates = useMemo(
    () => enumerateDateKeys(weekStart, addDaysDhakaKey(weekStart, 6)),
    [weekStart],
  );

  const monthPrefix = todayDhaka.slice(0, 7);
  const monthCells = useMemo(() => buildMonthGridCells(monthPrefix), [monthPrefix]);

  const handleAssignSlot = async (
    shiftDate: string,
    shiftCode: ShiftCode,
    staffId: string | null,
  ) => {
    if (isFridayDhakaDate(shiftDate)) {
      pushToast({ title: 'Fridays are permanently closed', variant: 'warning' });
      return;
    }

    const key = `${shiftDate}|${shiftCode}`;
    setSavingKey(key);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'assign', shiftDate, shiftCode, staffId }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not update slot.');

      const label = staffId ? (userNameMap.get(staffId)?.split(' ')[0] ?? 'Staff') : 'Open';
      pushToast({
        title: `${shiftDate} · Shift ${shiftCode} → ${label}`,
        variant: 'success',
        durationMs: 2200,
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Assignment blocked',
        description: err instanceof Error ? err.message : 'Unable to assign slot.',
        variant: 'error',
      });
    } finally {
      setSavingKey(null);
      setDraggedStaffId(null);
    }
  };

  const handleCopyLastWeek = async () => {
    const sourceWeekStart = addDaysDhakaKey(weekStart, -7);
    setCopyingWeek(true);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'copy_week',
          sourceWeekStart,
          targetWeekStart: weekStart,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Copy last week failed.');

      pushToast({
        title: `Copied ${payload.updatedCount} slot(s) into ${weekStart}`,
        description: 'Fridays kept locked as closed.',
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Copy week failed',
        description: err instanceof Error ? err.message : 'Unable to copy schedule.',
        variant: 'error',
      });
    } finally {
      setCopyingWeek(false);
    }
  };

  const handleBulkAssign = async () => {
    setBulkSaving(true);
    try {
      const res = await fetch('/api/admin/schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bulk_assign',
          startDate: bulkStart,
          endDate: bulkEnd,
          shiftCodes: bulkShifts,
          staffId: bulkStaffId || null,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Bulk assign failed.');

      pushToast({
        title: `Bulk updated ${payload.updatedCount} slot(s)`,
        description:
          payload.skippedFridays?.length > 0
            ? `Locked ${payload.skippedFridays.length} Friday(s) closed.`
            : 'Schedule saved.',
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Bulk assign failed',
        description: err instanceof Error ? err.message : 'Unable to bulk assign.',
        variant: 'error',
      });
    } finally {
      setBulkSaving(false);
    }
  };

  const toggleBulkShift = (code: ShiftCode) => {
    setBulkShifts((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code],
    );
  };

  const renderSlotCard = (dateKey: string, code: ShiftCode) => {
    const existing = slotLookup.get(`${dateKey}|${code}`);
    const win = resolveScheduleSlotWindow(existing ?? { shift_code: code });
    const assignedId = existing?.assigned_staff_id ?? '';
    const isLockedLive = existing
      ? existing.status !== 'scheduled' || Boolean(existing.split_group_id)
      : false;
    const isSaving = savingKey === `${dateKey}|${code}`;

    return (
      <div
        key={`${dateKey}|${code}`}
        onDragOver={(e) => {
          if (!isLockedLive && draggedStaffId !== null) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          const droppedId = e.dataTransfer.getData('text/ember-staff-id') || draggedStaffId;
          if (!isLockedLive && droppedId !== null) {
            handleAssignSlot(dateKey, code, droppedId === '__OPEN__' ? null : droppedId);
          }
        }}
        onClick={() => {
          if (!isLockedLive && brushStaffId !== undefined) {
            handleAssignSlot(dateKey, code, brushStaffId);
          }
        }}
        className={cn(
          'rounded-xl border p-2.5 transition',
          brushStaffId !== undefined && !isLockedLive && 'cursor-pointer hover:border-[#FFB347]',
          draggedStaffId !== null && !isLockedLive
            ? 'border-dashed border-[#FF6A1A]/75 bg-[#FF6A1A]/10'
            : win.isAbsentCovered
              ? 'border-amber-500/25 bg-amber-950/15'
              : win.isCustomSplit
                ? 'border-[#FF6A1A]/35 bg-[#FF6A1A]/10'
                : 'border-white/[0.08] bg-white/[0.03]',
          isSaving && 'opacity-60',
        )}
      >
        <div className="flex items-center justify-between gap-1 text-[10px]">
          <span className="font-mono font-bold text-[#FFB347]">
            Shift {code} (
            {win.isAbsentCovered ? 'Absent Covered' : `${win.startTime}–${win.endTime}`})
          </span>
          <div className="flex items-center gap-1">
            {win.isCustomSplit && !win.isAbsentCovered && (
              <Badge variant="gold" className="px-1.5 py-0 text-[9px]">
                Split
              </Badge>
            )}
            {existing && (
              <Badge
                variant={
                  win.isAbsentCovered
                    ? 'waiting'
                    : existing.status === 'on_duty'
                      ? 'on_duty'
                      : existing.status === 'arrived'
                        ? 'waiting'
                        : existing.status === 'handed_over' || existing.status === 'closed'
                          ? 'approved'
                          : 'neutral'
                }
              >
                {win.isAbsentCovered ? 'covered' : existing.status.replace('_', ' ')}
              </Badge>
            )}
          </div>
        </div>

        <select
          aria-label={`${dateKey} Shift ${code} staff`}
          disabled={isLockedLive || isSaving}
          value={assignedId}
          onChange={(e) => handleAssignSlot(dateKey, code, e.target.value || null)}
          onClick={(e) => e.stopPropagation()}
          className="mt-2 h-8 w-full rounded-lg border border-white/10 bg-[#0A0706]/85 px-2 text-xs text-[#FFF7F2] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="">Open / Unassigned</option>
          {staffRoster.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Control Header & Drag Palette */}
      <GlassCard variant="ember" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#FFF7F2]">
              Schedule Control &amp; Drag-and-Drop Assignment
            </h2>
            <p className="text-xs text-[#D7C7BF]">
              Drag a staff pill (or tap to arm brush) and drop on any Shift A/B/C card · Fridays
              remain locked closed
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-white/10 bg-[#0A0706]/70 p-1">
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold',
                  viewMode === 'week'
                    ? 'bg-[#FF6A1A] text-white'
                    : 'text-[#9B8A82] hover:text-[#FFF7F2]',
                )}
              >
                <CalendarRange className="h-3.5 w-3.5" />
                Week
              </button>
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold',
                  viewMode === 'month'
                    ? 'bg-[#FF6A1A] text-white'
                    : 'text-[#9B8A82] hover:text-[#FFF7F2]',
                )}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Month
              </button>
            </div>

            <GlowButton
              variant="secondary"
              size="sm"
              loading={copyingWeek}
              leftIcon={<Copy className="h-3.5 w-3.5 text-[#FFB347]" />}
              onClick={handleCopyLastWeek}
            >
              Copy Last Week
            </GlowButton>

            <GlowButton
              variant="secondary"
              size="sm"
              loading={runningAutoClose}
              leftIcon={<Clock className="h-3.5 w-3.5 text-[#FFB347]" />}
              onClick={onRunAutoClose}
            >
              22:00 Auto-Close
            </GlowButton>
          </div>
        </div>

        {/* Draggable / Click-Brush Staff Pills */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-[#0A0706]/60 p-3">
          <span className="mr-1 text-[11px] font-semibold text-[#9B8A82] uppercase">
            Drag / Tap Staff:
          </span>
          {staffRoster.map((st) => {
            const activeBrush = brushStaffId === st.id;
            return (
              <div
                key={st.id}
                draggable
                onDragStart={(e) => {
                  setDraggedStaffId(st.id);
                  e.dataTransfer.setData('text/ember-staff-id', st.id);
                }}
                onDragEnd={() => setDraggedStaffId(null)}
                onClick={() => setBrushStaffId(activeBrush ? undefined : st.id)}
                className={cn(
                  'inline-flex cursor-grab items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition active:cursor-grabbing',
                  activeBrush
                    ? 'border-[#FFB347] bg-[#FF6A1A] text-white shadow-[0_0_16px_-4px_rgba(255,106,26,0.8)]'
                    : 'border-white/15 bg-white/[0.05] text-[#FFF7F2] hover:border-[#FF6A1A]/50',
                )}
              >
                <GripVertical className="h-3 w-3 text-[#FFB347]" />
                {st.name}
              </div>
            );
          })}
          <button
            type="button"
            draggable
            onDragStart={(e) => {
              setDraggedStaffId('__OPEN__');
              e.dataTransfer.setData('text/ember-staff-id', '__OPEN__');
            }}
            onDragEnd={() => setDraggedStaffId(null)}
            onClick={() => setBrushStaffId(brushStaffId === null ? undefined : null)}
            className={cn(
              'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition',
              brushStaffId === null
                ? 'border-amber-400 bg-amber-950/60 text-amber-200'
                : 'border-white/10 bg-white/[0.03] text-[#9B8A82] hover:text-[#FFF7F2]',
            )}
          >
            Unassign Brush
          </button>
        </div>
      </GlassCard>

      {/* Week or Month Calendar */}
      {viewMode === 'week' ? (
        <GlassCard variant="default" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#FFB347]">
              Week: {weekStart} → {addDaysDhakaKey(weekStart, 6)}
            </span>
            <div className="flex items-center gap-2">
              <GlowButton
                variant="secondary"
                size="sm"
                leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
                onClick={() => setWeekStart(addDaysDhakaKey(weekStart, -7))}
              >
                Prev
              </GlowButton>
              <GlowButton
                variant="secondary"
                size="sm"
                onClick={() => setWeekStart(initialWeekStart)}
              >
                Current
              </GlowButton>
              <GlowButton
                variant="secondary"
                size="sm"
                rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
                onClick={() => setWeekStart(addDaysDhakaKey(weekStart, 7))}
              >
                Next
              </GlowButton>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {weekDates.map((dateKey) => {
              const isFriday = isFridayDhakaDate(dateKey);
              return (
                <div
                  key={dateKey}
                  className={cn(
                    'space-y-2.5 rounded-2xl border p-3',
                    isFriday
                      ? 'border-stone-500/25 bg-stone-900/45'
                      : dateKey === todayDhaka
                        ? 'border-[#FF6A1A]/50 bg-[#1A110D]/80'
                        : 'border-white/[0.08] bg-[#0A0706]/60',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#FFF7F2]">
                      {formatInTimeZone(
                        new Date(`${dateKey}T12:00:00+06:00`),
                        SHOP_TIMEZONE,
                        'EEE · dd MMM',
                      )}
                    </span>
                    {isFriday ? (
                      <Badge variant="closed" icon={<Lock className="h-3 w-3" />}>
                        Closed
                      </Badge>
                    ) : dateKey === todayDhaka ? (
                      <Badge variant="ember" pulse>
                        Today
                      </Badge>
                    ) : null}
                  </div>

                  {isFriday ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-stone-600/25 bg-black/30 py-8 text-center">
                      <Lock className="h-5 w-5 text-stone-400" />
                      <p className="mt-2 text-xs font-semibold text-stone-300">
                        Friday Locked Closed
                      </p>
                      <p className="mt-0.5 text-[11px] text-stone-500">No shifts allowed</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(['A', 'B', 'C'] as const).map((code) => renderSlotCard(dateKey, code))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </GlassCard>
      ) : (
        <GlassCard variant="default" className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
              {formatInTimeZone(
                new Date(`${monthPrefix}-01T12:00:00+06:00`),
                SHOP_TIMEZONE,
                'MMMM yyyy',
              )}{' '}
              Calendar
            </h3>
            <Badge variant="closed">Fridays Locked Closed</Badge>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center">
            {WEEKDAY_HEADERS_SAT_FIRST.map((dayName) => (
              <div
                key={dayName}
                className={cn(
                  'py-1 text-[10px] font-bold tracking-wider uppercase',
                  dayName === 'Fri' ? 'text-stone-400' : 'text-[#9B8A82]',
                )}
              >
                {dayName}
              </div>
            ))}
            {monthCells.map((dateKey, idx) => {
              if (!dateKey) {
                return <div key={`empty-${idx}`} className="h-14 rounded-lg bg-white/[0.015]" />;
              }
              const isFriday = isFridayDhakaDate(dateKey);
              const assignedCount = (['A', 'B', 'C'] as const).filter((c) =>
                Boolean(slotLookup.get(`${dateKey}|${c}`)?.assigned_staff_id),
              ).length;
              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => setSelectedMonthDate(dateKey)}
                  className={cn(
                    'flex h-14 cursor-pointer flex-col items-center justify-between rounded-lg border p-1.5 text-xs transition',
                    isFriday
                      ? 'border-stone-600/30 bg-stone-900/60 text-stone-400'
                      : 'border-white/[0.07] bg-[#0A0706]/60 text-[#FFF7F2]',
                    selectedMonthDate === dateKey && 'ring-2 ring-[#FFB347]',
                  )}
                >
                  <span className="font-mono text-[11px] font-bold">{dateKey.slice(8)}</span>
                  <span className="font-mono text-[9px] text-[#FFB347]">
                    {isFriday ? 'LOCKED' : `${assignedCount}/3`}
                  </span>
                </button>
              );
            })}
          </div>

          {!isFridayDhakaDate(selectedMonthDate) ? (
            <div className="grid gap-3 pt-2 md:grid-cols-3">
              {(['A', 'B', 'C'] as const).map((code) => renderSlotCard(selectedMonthDate, code))}
            </div>
          ) : (
            <p className="rounded-xl border border-stone-500/25 bg-stone-900/45 p-3 text-xs text-stone-300">
              {selectedMonthDate} is Friday — shop closed and locked.
            </p>
          )}
        </GlassCard>
      )}

      {/* Automated 2-Staff Split Absent Cover */}
      <AdminSplitShiftCard
        schedule={schedule}
        staffRoster={staffRoster}
        todayDhaka={todayDhaka}
        onRefresh={onRefresh}
      />

      {/* Bulk Assign Toolbar */}
      <GlassCard variant="default" className="space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#FFB347]" />
          <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
            Bulk Assign Shifts Across Dates (Auto-Skips Fridays)
          </h3>
        </div>

        <div className="grid gap-3 md:grid-cols-5">
          <div>
            <label className="text-[10px] text-[#9B8A82] uppercase">From Date</label>
            <input
              type="date"
              value={bulkStart}
              onChange={(e) => setBulkStart(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2]"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#9B8A82] uppercase">To Date</label>
            <input
              type="date"
              value={bulkEnd}
              onChange={(e) => setBulkEnd(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2]"
            />
          </div>
          <div>
            <label className="text-[10px] text-[#9B8A82] uppercase">Shift(s)</label>
            <div className="mt-1 flex gap-1.5">
              {(['A', 'B', 'C'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleBulkShift(code)}
                  className={cn(
                    'h-10 flex-1 cursor-pointer rounded-xl border font-mono text-xs font-bold transition',
                    bulkShifts.includes(code)
                      ? 'border-[#FF6A1A] bg-[#FF6A1A]/25 text-[#FFF7F2]'
                      : 'border-white/10 bg-[#0A0706]/70 text-[#9B8A82]',
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[10px] text-[#9B8A82] uppercase">Staff</label>
            <select
              value={bulkStaffId}
              onChange={(e) => setBulkStaffId(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2]"
            >
              <option value="">Open / Unassign</option>
              {staffRoster.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <GlowButton
              variant="primary"
              size="md"
              fullWidth
              loading={bulkSaving}
              onClick={handleBulkAssign}
            >
              Apply Bulk Assign
            </GlowButton>
          </div>
        </div>
      </GlassCard>
    </div>
  );
}
