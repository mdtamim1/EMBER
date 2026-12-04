import { SHIFT_WINDOWS } from './constants';
import type { ShiftCode } from '@/types';

export type SplitRole = 'morning_cover' | 'absent_covered' | 'evening_cover';

export interface ScheduleWindowLike {
  shift_code: string;
  custom_start_time?: string | null;
  custom_end_time?: string | null;
  split_role?: string | null;
}

export interface ResolvedShiftWindow {
  code: ShiftCode;
  label: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  isCustomSplit: boolean;
  isAbsentCovered: boolean;
  splitRole: SplitRole | null;
}

const HHMM_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeToMinutes(hhmm: string): number {
  const match = HHMM_PATTERN.exec(hhmm.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function normalizeShiftCode(shiftCode: string): ShiftCode {
  return shiftCode === 'A' || shiftCode === 'B' || shiftCode === 'C' ? shiftCode : 'A';
}

export function normalizeSplitRole(role: string | null | undefined): SplitRole | null {
  if (role === 'morning_cover' || role === 'absent_covered' || role === 'evening_cover') {
    return role;
  }
  return null;
}

/**
 * Resolves effective start/end window and expected duration for a schedule slot,
 * supporting split-absent cover overrides while preserving base SHIFT_WINDOWS defaults.
 */
export function resolveScheduleSlotWindow(slot: ScheduleWindowLike): ResolvedShiftWindow {
  const code = normalizeShiftCode(slot.shift_code);
  const base = SHIFT_WINDOWS[code];
  const splitRole = normalizeSplitRole(slot.split_role);
  const isAbsentCovered = splitRole === 'absent_covered';

  const hasCustomStart = Boolean(
    slot.custom_start_time && HHMM_PATTERN.test(slot.custom_start_time),
  );
  const hasCustomEnd = Boolean(slot.custom_end_time && HHMM_PATTERN.test(slot.custom_end_time));

  const startTime = hasCustomStart ? slot.custom_start_time! : base.startTime;
  const endTime = hasCustomEnd ? slot.custom_end_time! : base.endTime;

  const startMins = parseTimeToMinutes(startTime);
  const endMins = parseTimeToMinutes(endTime);
  const rawDuration = endMins > startMins ? endMins - startMins : base.durationHours * 60;

  return {
    code,
    label:
      splitRole === 'morning_cover'
        ? 'Split Cover (Morning)'
        : splitRole === 'evening_cover'
          ? 'Split Cover (Closing)'
          : isAbsentCovered
            ? 'Absent · Split Covered'
            : base.label,
    startTime,
    endTime,
    durationMinutes: isAbsentCovered ? 0 : rawDuration,
    isCustomSplit: Boolean(hasCustomStart || hasCustomEnd || splitRole !== null),
    isAbsentCovered,
    splitRole,
  };
}

/**
 * Picks the target schedule slot for a staff member checking in at a given Dhaka time-of-day.
 * Skips slots marked `absent_covered` and matches custom split time windows before defaulting.
 */
export function resolveCheckInTargetSlot<
  T extends ScheduleWindowLike & {
    id: string;
    assigned_staff_id: string | null;
    status: string;
  },
>(
  daySlots: T[],
  staffId: string,
  dhakaMinutesOfDay: number,
  fallbackShiftCode: ShiftCode | null,
): T | null {
  const mySlots = daySlots.filter(
    (row) =>
      row.assigned_staff_id === staffId && normalizeSplitRole(row.split_role) !== 'absent_covered',
  );
  if (mySlots.length === 0) return null;

  // Prefer a scheduled slot whose effective window covers the current check-in time
  const activeWindowMatch = mySlots.find((row) => {
    const win = resolveScheduleSlotWindow(row);
    const startMins = parseTimeToMinutes(win.startTime);
    const endMins = parseTimeToMinutes(win.endTime);
    return dhakaMinutesOfDay >= startMins && dhakaMinutesOfDay < endMins;
  });
  if (activeWindowMatch) return activeWindowMatch;

  // Allow early arrival (e.g. evening cover scanning 15-30m before 15:00) on a scheduled slot
  if (mySlots.length === 1) {
    return mySlots[0] ?? null;
  }

  return (
    (fallbackShiftCode ? mySlots.find((row) => row.shift_code === fallbackShiftCode) : undefined) ??
    mySlots.find((row) => row.status === 'scheduled') ??
    mySlots[0] ??
    null
  );
}

/**
 * Finds the previous active outgoing slot for an incoming B or C check-in.
 * When Shift B is marked `absent_covered`, Shift C hands over directly from Shift A.
 */
export function findOutgoingSlotForIncoming<
  T extends { shift_code: string; split_role?: string | null },
>(daySlots: T[], incomingShiftCode: ShiftCode): T | null {
  if (incomingShiftCode === 'B') {
    return daySlots.find((r) => r.shift_code === 'A') ?? null;
  }
  if (incomingShiftCode === 'C') {
    const slotB = daySlots.find((r) => r.shift_code === 'B') ?? null;
    if (slotB && normalizeSplitRole(slotB.split_role) === 'absent_covered') {
      return daySlots.find((r) => r.shift_code === 'A') ?? null;
    }
    return slotB;
  }
  return null;
}
