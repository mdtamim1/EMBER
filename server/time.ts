import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import {
  SHIFT_WINDOWS,
  SHOP_CLOSED_WEEKDAY_INDEX,
  SHOP_CLOSING_HOUR,
  SHOP_TIMEZONE,
} from '@/lib/constants';
import type { ShiftCode } from '@/types';

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function resolveDateInDhaka(input: Date | string): Date {
  if (input instanceof Date) {
    return input;
  }
  if (DATE_KEY_PATTERN.test(input)) {
    return fromZonedTime(`${input}T12:00:00`, SHOP_TIMEZONE);
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid date input: ${input}`);
  }
  return parsed;
}

/**
 * Returns the YYYY-MM-DD calendar date in Asia/Dhaka.
 */
export function toDhakaDateKey(date: Date = new Date()): string {
  return formatInTimeZone(date, SHOP_TIMEZONE, 'yyyy-MM-dd');
}

/**
 * Returns day-of-week index matching JS Date (0 = Sunday ... 5 = Friday, 6 = Saturday) in Asia/Dhaka.
 */
export function getDhakaWeekdayIndex(input: Date | string = new Date()): number {
  const date = resolveDateInDhaka(input);
  const isoDay = Number(formatInTimeZone(date, SHOP_TIMEZONE, 'i')); // 1 (Mon) .. 7 (Sun)
  return isoDay === 7 ? 0 : isoDay;
}

/**
 * Shop is closed every Friday in Asia/Dhaka. Returns true Saturday through Thursday.
 */
export function isShopOpen(date: Date | string = new Date()): boolean {
  return getDhakaWeekdayIndex(date) !== SHOP_CLOSED_WEEKDAY_INDEX;
}

/**
 * Returns minutes elapsed since 00:00 in Asia/Dhaka (0..1439).
 */
export function getDhakaMinutesOfDay(date: Date = new Date()): number {
  const hour = Number(formatInTimeZone(date, SHOP_TIMEZONE, 'H'));
  const minute = Number(formatInTimeZone(date, SHOP_TIMEZONE, 'm'));
  return hour * 60 + minute;
}

/**
 * Returns the active shift ('A', 'B', or 'C') in Asia/Dhaka, or null if closed / outside 07:00-22:00.
 * Shift A: 07:00 <= t < 12:00
 * Shift B: 12:00 <= t < 17:00
 * Shift C: 17:00 <= t < 22:00
 */
export function getCurrentShift(now: Date = new Date()): ShiftCode | null {
  if (!isShopOpen(now)) {
    return null;
  }

  const minutes = getDhakaMinutesOfDay(now);
  if (minutes >= 7 * 60 && minutes < 12 * 60) return 'A';
  if (minutes >= 12 * 60 && minutes < 17 * 60) return 'B';
  if (minutes >= 17 * 60 && minutes < SHOP_CLOSING_HOUR * 60) return 'C';
  return null;
}

/**
 * Clamps any timestamp on its Asia/Dhaka calendar date to at most 22:00:00.000 Asia/Dhaka.
 * Nothing is calculated after shop closing time (22:00).
 */
export function clampToClosingTime(time: Date): Date {
  const dateKey = toDhakaDateKey(time);
  const closingInstant = fromZonedTime(
    `${dateKey}T${String(SHOP_CLOSING_HOUR).padStart(2, '0')}:00:00.000`,
    SHOP_TIMEZONE,
  );
  if (time.getTime() > closingInstant.getTime()) {
    return closingInstant;
  }
  return new Date(time.getTime());
}

const HHMM_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Returns exact UTC start and end Date instants for a given YYYY-MM-DD and shift code in Asia/Dhaka.
 * Supports optional split-shift custom HH:MM boundary overrides.
 */
export function getShiftWindowBounds(
  dateKey: string,
  shiftCode: ShiftCode,
  overrides?: { customStartTime?: string | null; customEndTime?: string | null },
): { start: Date; end: Date } {
  if (!DATE_KEY_PATTERN.test(dateKey)) {
    throw new Error(`Expected YYYY-MM-DD dateKey, received: ${dateKey}`);
  }
  const win = SHIFT_WINDOWS[shiftCode];
  const startClock =
    overrides?.customStartTime && HHMM_TIME_PATTERN.test(overrides.customStartTime)
      ? overrides.customStartTime
      : win.startTime;
  const endClock =
    overrides?.customEndTime && HHMM_TIME_PATTERN.test(overrides.customEndTime)
      ? overrides.customEndTime
      : win.endTime;

  return {
    start: fromZonedTime(`${dateKey}T${startClock}:00.000`, SHOP_TIMEZONE),
    end: fromZonedTime(`${dateKey}T${endClock}:00.000`, SHOP_TIMEZONE),
  };
}
