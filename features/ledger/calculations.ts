import { SHIFT_WINDOWS } from '@/lib/constants';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import type { ShiftCode } from '@/types';

export interface DutyScheduleLike {
  id: string;
  shift_date: string;
  shift_code: string;
  assigned_staff_id: string | null;
  status: string;
  is_friday_closed: boolean;
  actual_start_at: string | null;
  actual_end_at: string | null;
  is_late: boolean;
  late_minutes: number;
  custom_start_time?: string | null;
  custom_end_time?: string | null;
  split_role?: string | null;
}

export interface LedgerEntryLike {
  id: string;
  from_staff_id: string;
  to_staff_id: string;
  minutes: number;
  entry_date: string;
  reason: string;
  source: string;
  created_at: string;
}

export interface DutyShiftWorkLog {
  scheduleId: string;
  shiftDate: string;
  shiftCode: ShiftCode;
  status: string;
  startTime: string;
  endTime: string;
  isCustomSplit: boolean;
  isAbsentCovered: boolean;
  workedMinutes: number;
  overtimeMinutes: number;
  isLate: boolean;
  lateMinutes: number;
  actualStartAt: string | null;
  actualEndAt: string | null;
}

export interface StaffDutyHoursSummary {
  todayMinutes: number;
  weekMinutes: number;
  monthMinutes: number;
  monthScheduledMinutes: number;
  monthOvertimeMinutes: number;
  monthCoveredMinutes: number;
  shiftsCompletedMonth: number;
  lateCountMonth: number;
  lateMinutesMonth: number;
  weekRange: { start: string; end: string };
  monthPrefix: string;
  monthLogs: DutyShiftWorkLog[];
}

export interface ColleagueLedgerHistoryItem {
  id: string;
  entryDate: string;
  minutes: number;
  direction: 'i_owe' | 'owed_to_me';
  source: 'overlap' | 'swap' | 'adjustment' | 'settlement';
  reason: string;
  createdAt: string;
}

export interface ColleagueLedgerSummary {
  colleagueId: string;
  colleagueName: string;
  iOweMinutes: number;
  owedToMeMinutes: number;
  netMinutes: number;
  overlapNetMinutes: number;
  swapNetMinutes: number;
  adjustmentNetMinutes: number;
  history: ColleagueLedgerHistoryItem[];
}

export interface LedgerPortfolioTotals {
  totalIOweMinutes: number;
  totalOwedToMeMinutes: number;
  netBalanceMinutes: number;
  totalSwapNetMinutes: number;
  totalOverlapNetMinutes: number;
  colleagues: ColleagueLedgerSummary[];
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const anchor = new Date(`${dateKey}T12:00:00+06:00`);
  anchor.setUTCDate(anchor.getUTCDate() + deltaDays);
  const year = anchor.getUTCFullYear();
  const month = String(anchor.getUTCMonth() + 1).padStart(2, '0');
  const day = String(anchor.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Shop week in Asia/Dhaka runs Saturday -> Thursday (with Friday closed).
 */
export function getDhakaShopWeekRange(dateKey: string): { start: string; end: string } {
  const noon = new Date(`${dateKey}T12:00:00+06:00`);
  const utcDay = noon.getUTCDay(); // 0=Sun .. 6=Sat (aligned because 12:00+06:00 == 06:00 UTC same date)
  const daysSinceSaturday = (utcDay + 1) % 7;
  const start = addDaysToDateKey(dateKey, -daysSinceSaturday);
  const end = addDaysToDateKey(start, 6);
  return { start, end };
}

function getScheduledWindowMs(row: DutyScheduleLike): {
  startMs: number;
  endMs: number;
  closingMs: number;
} {
  const win = resolveScheduleSlotWindow(row);
  return {
    startMs: Date.parse(`${row.shift_date}T${win.startTime}:00+06:00`),
    endMs: Date.parse(`${row.shift_date}T${win.endTime}:00+06:00`),
    closingMs: Date.parse(`${row.shift_date}T22:00:00+06:00`),
  };
}

export function computeShiftWorkedMinutes(
  row: DutyScheduleLike,
  nowMs: number,
): { workedMinutes: number; overtimeMinutes: number } {
  if (
    row.is_friday_closed ||
    row.status === 'friday_closed' ||
    row.split_role === 'absent_covered'
  ) {
    return { workedMinutes: 0, overtimeMinutes: 0 };
  }

  const { startMs: schedStartMs, endMs: schedEndMs, closingMs } = getScheduledWindowMs(row);

  if (row.status === 'handed_over' || row.status === 'closed') {
    const startMs = row.actual_start_at ? Date.parse(row.actual_start_at) : schedStartMs;
    const rawEndMs = row.actual_end_at ? Date.parse(row.actual_end_at) : schedEndMs;
    const clampedEndMs = Math.min(closingMs, Math.max(startMs, rawEndMs));
    const workedMinutes = Math.max(0, Math.round((clampedEndMs - startMs) / 60_000));
    const overtimeMinutes = Math.max(0, Math.round((clampedEndMs - schedEndMs) / 60_000));
    return { workedMinutes, overtimeMinutes };
  }

  if (row.status === 'on_duty' && row.actual_start_at) {
    const startMs = Date.parse(row.actual_start_at);
    const cappedNowMs = Math.min(nowMs, closingMs);
    if (cappedNowMs <= startMs) {
      return { workedMinutes: 0, overtimeMinutes: 0 };
    }
    const workedMinutes = Math.floor((cappedNowMs - startMs) / 60_000);
    const overtimeMinutes = Math.max(0, Math.floor((cappedNowMs - schedEndMs) / 60_000));
    return { workedMinutes, overtimeMinutes };
  }

  return { workedMinutes: 0, overtimeMinutes: 0 };
}

export function computeStaffDutyHours(params: {
  schedule: DutyScheduleLike[];
  ledgerEntries?: LedgerEntryLike[];
  staffId: string;
  todayDhaka: string;
  now?: Date;
}): StaffDutyHoursSummary {
  const { schedule, ledgerEntries = [], staffId, todayDhaka, now = new Date() } = params;
  const nowMs = now.getTime();
  const weekRange = getDhakaShopWeekRange(todayDhaka);
  const monthPrefix = todayDhaka.slice(0, 7);

  let todayMinutes = 0;
  let weekMinutes = 0;
  let monthMinutes = 0;
  let monthScheduledMinutes = 0;
  let monthOvertimeMinutes = 0;
  let shiftsCompletedMonth = 0;
  let lateCountMonth = 0;
  let lateMinutesMonth = 0;

  const monthLogs: DutyShiftWorkLog[] = [];

  for (const row of schedule) {
    if (row.assigned_staff_id !== staffId || row.is_friday_closed) continue;

    const code = (
      row.shift_code === 'A' || row.shift_code === 'B' || row.shift_code === 'C'
        ? row.shift_code
        : 'A'
    ) as ShiftCode;
    const { workedMinutes, overtimeMinutes } = computeShiftWorkedMinutes(row, nowMs);

    if (row.shift_date === todayDhaka) {
      todayMinutes += workedMinutes;
    }
    if (row.shift_date >= weekRange.start && row.shift_date <= weekRange.end) {
      weekMinutes += workedMinutes;
    }
    if (row.shift_date.startsWith(monthPrefix)) {
      const slotWindow = resolveScheduleSlotWindow(row);
      const isAbsentCovered = slotWindow.isAbsentCovered;
      monthMinutes += workedMinutes;
      monthScheduledMinutes += isAbsentCovered
        ? SHIFT_WINDOWS[code].durationHours * 60
        : slotWindow.durationMinutes;
      monthOvertimeMinutes += overtimeMinutes;
      if (!isAbsentCovered && (row.status === 'handed_over' || row.status === 'closed')) {
        shiftsCompletedMonth += 1;
      }
      if (row.is_late || row.late_minutes > 0) {
        lateCountMonth += 1;
        lateMinutesMonth += row.late_minutes;
      }

      monthLogs.push({
        scheduleId: row.id,
        shiftDate: row.shift_date,
        shiftCode: code,
        status: isAbsentCovered ? 'absent_covered' : row.status,
        startTime: slotWindow.startTime,
        endTime: slotWindow.endTime,
        isCustomSplit: slotWindow.isCustomSplit,
        isAbsentCovered,
        workedMinutes,
        overtimeMinutes,
        isLate: row.is_late,
        lateMinutes: row.late_minutes,
        actualStartAt: row.actual_start_at,
        actualEndAt: row.actual_end_at,
      });
    }
  }

  monthLogs.sort((a, b) => b.shiftDate.localeCompare(a.shiftDate));

  let monthCoveredMinutes = 0;
  for (const entry of ledgerEntries) {
    if (!entry.entry_date.startsWith(monthPrefix)) continue;
    if (entry.to_staff_id === staffId) {
      monthCoveredMinutes += entry.minutes;
    }
  }

  return {
    todayMinutes,
    weekMinutes,
    monthMinutes,
    monthScheduledMinutes,
    monthOvertimeMinutes,
    monthCoveredMinutes,
    shiftsCompletedMonth,
    lateCountMonth,
    lateMinutesMonth,
    weekRange,
    monthPrefix,
    monthLogs,
  };
}

export function computeColleagueBalances(params: {
  entries: LedgerEntryLike[];
  staffId: string;
  namesById: Map<string, string>;
}): LedgerPortfolioTotals {
  const { entries, staffId, namesById } = params;
  const map = new Map<string, ColleagueLedgerSummary>();

  const ensureColleague = (colleagueId: string): ColleagueLedgerSummary => {
    const existing = map.get(colleagueId);
    if (existing) return existing;
    const created: ColleagueLedgerSummary = {
      colleagueId,
      colleagueName: namesById.get(colleagueId) ?? 'Colleague',
      iOweMinutes: 0,
      owedToMeMinutes: 0,
      netMinutes: 0,
      overlapNetMinutes: 0,
      swapNetMinutes: 0,
      adjustmentNetMinutes: 0,
      history: [],
    };
    map.set(colleagueId, created);
    return created;
  };

  for (const entry of entries) {
    if (entry.from_staff_id === entry.to_staff_id) continue;

    const isIOwe = entry.from_staff_id === staffId;
    const isOwedToMe = entry.to_staff_id === staffId;
    if (!isIOwe && !isOwedToMe) continue;

    const colleagueId = isIOwe ? entry.to_staff_id : entry.from_staff_id;
    const summary = ensureColleague(colleagueId);
    const signed = isOwedToMe ? entry.minutes : -entry.minutes;

    if (isIOwe) {
      summary.iOweMinutes += entry.minutes;
    } else {
      summary.owedToMeMinutes += entry.minutes;
    }
    summary.netMinutes += signed;

    const normalizedSource: ColleagueLedgerHistoryItem['source'] =
      entry.source === 'swap'
        ? 'swap'
        : entry.source === 'settlement'
          ? 'settlement'
          : entry.source === 'adjustment' || entry.source === 'manual_adjustment'
            ? 'adjustment'
            : 'overlap';

    if (normalizedSource === 'swap') {
      summary.swapNetMinutes += signed;
    } else if (normalizedSource === 'adjustment' || normalizedSource === 'settlement') {
      summary.adjustmentNetMinutes += signed;
    } else {
      summary.overlapNetMinutes += signed;
    }

    summary.history.push({
      id: entry.id,
      entryDate: entry.entry_date,
      minutes: entry.minutes,
      direction: isIOwe ? 'i_owe' : 'owed_to_me',
      source: normalizedSource,
      reason: entry.reason,
      createdAt: entry.created_at,
    });
  }

  const colleagues = Array.from(map.values()).map((col) => ({
    ...col,
    history: [...col.history].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  }));

  colleagues.sort((a, b) => Math.abs(b.netMinutes) - Math.abs(a.netMinutes));

  let totalIOweMinutes = 0;
  let totalOwedToMeMinutes = 0;
  let totalSwapNetMinutes = 0;
  let totalOverlapNetMinutes = 0;
  for (const col of colleagues) {
    totalSwapNetMinutes += col.swapNetMinutes;
    totalOverlapNetMinutes += col.overlapNetMinutes;
    if (col.netMinutes > 0) {
      totalOwedToMeMinutes += col.netMinutes;
    } else if (col.netMinutes < 0) {
      totalIOweMinutes += Math.abs(col.netMinutes);
    }
  }

  return {
    totalIOweMinutes,
    totalOwedToMeMinutes,
    netBalanceMinutes: totalOwedToMeMinutes - totalIOweMinutes,
    totalSwapNetMinutes,
    totalOverlapNetMinutes,
    colleagues,
  };
}
