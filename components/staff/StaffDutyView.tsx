'use client';

import { useMemo, useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { ArrowLeftRight, CalendarClock, CalendarDays, CalendarRange, Lock } from 'lucide-react';
import { Badge, GlassCard, GlowButton } from '@/components/ui';
import { getDhakaShopWeekRange } from '@/features/ledger';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import { cn } from '@/lib/utils';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];
type DutySubView = 'today' | 'week' | 'month';

interface StaffDutyViewProps {
  schedule: ScheduleRow[];
  todayDhaka: string;
  userId: string;
  namesById: Map<string, string>;
  onRequestCover?: (scheduleId: string) => void;
}

const WEEKDAY_HEADERS_SAT_FIRST = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const;

function buildMonthCalendarCells(monthPrefix: string): Array<string | null> {
  const [yearStr, monthStr] = monthPrefix.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const firstDayUtc = new Date(`${monthPrefix}-01T12:00:00+06:00`).getUTCDay();
  const leadingEmpty = (firstDayUtc + 1) % 7; // Sat=0, Sun=1, ..., Fri=6

  const cells: Array<string | null> = Array.from({ length: leadingEmpty }, () => null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(`${monthPrefix}-${String(d).padStart(2, '0')}`);
  }
  return cells;
}

function getDateRangeList(startKey: string, endKey: string): string[] {
  const out: string[] = [];
  const cursor = new Date(`${startKey}T12:00:00+06:00`);
  const end = new Date(`${endKey}T12:00:00+06:00`);
  while (cursor.getTime() <= end.getTime()) {
    const y = cursor.getUTCFullYear();
    const m = String(cursor.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cursor.getUTCDate()).padStart(2, '0');
    out.push(`${y}-${m}-${d}`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

function isFridayDateKey(dateKey: string): boolean {
  return new Date(`${dateKey}T12:00:00+06:00`).getUTCDay() === 5;
}

export function StaffDutyView({
  schedule,
  todayDhaka,
  userId,
  namesById,
  onRequestCover,
}: StaffDutyViewProps) {
  const [viewMode, setViewMode] = useState<DutySubView>('week');
  const [selectedMonthDate, setSelectedMonthDate] = useState<string>(todayDhaka);

  const slotsByDate = useMemo(() => {
    const grouped = new Map<string, ScheduleRow[]>();
    for (const row of schedule) {
      const existing = grouped.get(row.shift_date);
      if (existing) {
        existing.push(row);
      } else {
        grouped.set(row.shift_date, [row]);
      }
    }
    return grouped;
  }, [schedule]);

  const weekRange = useMemo(() => getDhakaShopWeekRange(todayDhaka), [todayDhaka]);
  const weekDates = useMemo(
    () => getDateRangeList(weekRange.start, weekRange.end),
    [weekRange.end, weekRange.start],
  );
  const monthPrefix = todayDhaka.slice(0, 7);
  const monthCells = useMemo(() => buildMonthCalendarCells(monthPrefix), [monthPrefix]);

  const renderDayCard = (dateKey: string) => {
    const daySlots = slotsByDate.get(dateKey) ?? [];
    const isFriday = isFridayDateKey(dateKey) || daySlots.some((s) => s.is_friday_closed);

    return (
      <div
        key={dateKey}
        className={cn(
          'rounded-xl border p-3',
          isFriday
            ? 'border-stone-500/25 bg-stone-900/45'
            : dateKey === todayDhaka
              ? 'border-[#FF6A1A]/40 bg-[#1A110D]/80'
              : 'border-white/[0.07] bg-[#0A0706]/60',
        )}
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold text-[#FFF7F2]">
            {formatInTimeZone(new Date(`${dateKey}T12:00:00+06:00`), SHOP_TIMEZONE, 'EEE · dd MMM')}
          </span>
          {isFriday ? (
            <Badge variant="closed" icon={<Lock className="h-3 w-3" />}>
              Friday Off
            </Badge>
          ) : dateKey === todayDhaka ? (
            <Badge variant="ember" pulse>
              Today
            </Badge>
          ) : null}
        </div>

        {isFriday ? (
          <p className="text-xs text-[#9B8A82]">
            Shop closed every Friday — no shifts, no attendance, no ledger charges.
          </p>
        ) : daySlots.length === 0 ? (
          <p className="text-xs text-[#9B8A82]">No shifts scheduled for this date yet.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {daySlots.map((slot) => {
              const firstName = slot.assigned_staff_id
                ? (namesById.get(slot.assigned_staff_id)?.split(' ')[0] ?? 'Staff')
                : 'Open';
              const isMine = slot.assigned_staff_id === userId;
              const win = resolveScheduleSlotWindow(slot);

              return (
                <div
                  key={slot.id}
                  className={cn(
                    'rounded-lg border px-2.5 py-2',
                    win.isAbsentCovered
                      ? 'border-amber-500/30 bg-amber-950/15'
                      : isMine
                        ? 'border-[#FF6A1A]/55 bg-[#FF6A1A]/14'
                        : 'border-white/[0.06] bg-white/[0.02]',
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[11px] font-bold text-[#FFB347]">
                      Shift {slot.shift_code}
                    </span>
                    <span className="font-mono text-[10px] text-[#9B8A82]">
                      {win.isAbsentCovered ? 'Absent Covered' : `${win.startTime}–${win.endTime}`}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-semibold text-[#FFF7F2]">
                    {firstName} {isMine ? '(You)' : ''}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-[#D7C7BF]">
                    {win.isAbsentCovered
                      ? 'split covered (0h)'
                      : `${slot.status.replace('_', ' ')}${slot.late_minutes > 0 ? ` (+${slot.late_minutes}m late)` : ''}`}
                  </p>
                  {slot.actual_start_at && (
                    <p className="mt-0.5 font-mono text-[10px] text-[#9B8A82]">
                      {formatInTimeZone(new Date(slot.actual_start_at), SHOP_TIMEZONE, 'HH:mm')}
                      {slot.actual_end_at
                        ? `→${formatInTimeZone(new Date(slot.actual_end_at), SHOP_TIMEZONE, 'HH:mm')}`
                        : '→live'}
                    </p>
                  )}
                  {isMine &&
                    slot.status === 'scheduled' &&
                    !isFriday &&
                    slot.shift_date >= todayDhaka &&
                    onRequestCover && (
                      <div className="mt-2">
                        <GlowButton
                          variant="secondary"
                          size="sm"
                          fullWidth
                          leftIcon={<ArrowLeftRight className="h-3 w-3 text-[#FFB347]" />}
                          onClick={() => onRequestCover(slot.id)}
                        >
                          Request Cover
                        </GlowButton>
                      </div>
                    )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <GlassCard variant="default" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-[#FFB347]" />
          <h3 className="font-display text-base font-bold text-[#FFF7F2]">
            My Duty Schedule (Asia/Dhaka)
          </h3>
        </div>

        <div className="inline-flex rounded-xl border border-white/10 bg-[#0A0706]/70 p-1">
          {(
            [
              { id: 'today', label: 'Today', icon: CalendarClock },
              { id: 'week', label: 'This Week', icon: CalendarRange },
              { id: 'month', label: 'Month', icon: CalendarDays },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewMode(id)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition',
                viewMode === id
                  ? 'bg-gradient-to-r from-[#FF6A1A] to-[#E5231B] text-white shadow-[0_0_16px_-4px_rgba(255,106,26,0.75)]'
                  : 'text-[#9B8A82] hover:text-[#FFF7F2]',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {viewMode === 'today' && <div className="space-y-2.5">{renderDayCard(todayDhaka)}</div>}

      {viewMode === 'week' && (
        <div className="space-y-2.5">{weekDates.map((d) => renderDayCard(d))}</div>
      )}

      {viewMode === 'month' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-[#D7C7BF]">
            <span>
              Month:{' '}
              <strong className="font-mono text-[#FFB347]">
                {formatInTimeZone(
                  new Date(`${monthPrefix}-01T12:00:00+06:00`),
                  SHOP_TIMEZONE,
                  'MMMM yyyy',
                )}
              </strong>
            </span>
            <Badge variant="closed">Fridays Marked Off</Badge>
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

              const daySlots = slotsByDate.get(dateKey) ?? [];
              const isFriday = isFridayDateKey(dateKey) || daySlots.some((s) => s.is_friday_closed);
              const myShifts = daySlots.filter((s) => s.assigned_staff_id === userId);
              const isSelected = selectedMonthDate === dateKey;
              const isToday = dateKey === todayDhaka;

              return (
                <button
                  key={dateKey}
                  type="button"
                  onClick={() => setSelectedMonthDate(dateKey)}
                  className={cn(
                    'flex h-14 cursor-pointer flex-col items-center justify-between rounded-lg border p-1.5 text-xs transition',
                    isFriday
                      ? 'border-stone-600/30 bg-stone-900/60 text-stone-400'
                      : myShifts.length > 0
                        ? 'border-[#FF6A1A]/45 bg-[#FF6A1A]/15 text-[#FFF7F2]'
                        : 'border-white/[0.06] bg-[#0A0706]/55 text-[#D7C7BF]',
                    isSelected && 'ring-2 ring-[#FFB347]',
                    isToday && 'border-[#FFB347]',
                  )}
                >
                  <span className="font-mono text-[11px] font-bold">{dateKey.slice(8)}</span>
                  {isFriday ? (
                    <span className="text-[9px] tracking-tight text-stone-400 uppercase">Off</span>
                  ) : myShifts.length > 0 ? (
                    <span className="rounded bg-[#FF6A1A]/30 px-1 font-mono text-[9px] font-bold text-[#FFE099]">
                      {myShifts.map((s) => s.shift_code).join('+')}
                    </span>
                  ) : (
                    <span className="text-[9px] text-[#6E605A]">—</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-1">{renderDayCard(selectedMonthDate)}</div>
        </div>
      )}
    </GlassCard>
  );
}
