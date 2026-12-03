import { clsx, type ClassValue } from 'clsx';
import { formatInTimeZone } from 'date-fns-tz';
import { twMerge } from 'tailwind-merge';
import { SHIFT_WINDOWS, SHOP_TIMEZONE } from './constants';
import type { ShiftCode } from '@/types';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatMinutesAsDuration(totalMinutes: number): string {
  const absMinutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(absMinutes / 60);
  const mins = absMinutes % 60;

  if (hours === 0) return `${mins} min`;
  if (mins === 0) return `${hours}h 00m`;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

export interface DhakaClockSnapshot {
  timeString: string;
  secondsString: string;
  dateLabel: string;
  weekdayName: string;
  isFridayClosed: boolean;
  activeShift: ShiftCode | null;
  statusText: string;
}

export function getDhakaClockSnapshot(now: Date = new Date()): DhakaClockSnapshot {
  const timeString = formatInTimeZone(now, SHOP_TIMEZONE, 'HH:mm');
  const secondsString = formatInTimeZone(now, SHOP_TIMEZONE, 'ss');
  const dateLabel = formatInTimeZone(now, SHOP_TIMEZONE, 'EEE, dd MMM yyyy');
  const weekdayName = formatInTimeZone(now, SHOP_TIMEZONE, 'EEEE');
  const hour = Number(formatInTimeZone(now, SHOP_TIMEZONE, 'H'));
  const isFridayClosed = weekdayName === 'Friday';

  if (isFridayClosed) {
    return {
      timeString,
      secondsString,
      dateLabel,
      weekdayName,
      isFridayClosed: true,
      activeShift: null,
      statusText: 'Shop Closed (Friday)',
    };
  }

  let activeShift: ShiftCode | null = null;
  if (hour >= 7 && hour < 12) activeShift = 'A';
  else if (hour >= 12 && hour < 17) activeShift = 'B';
  else if (hour >= 17 && hour < 22) activeShift = 'C';

  const statusText = activeShift
    ? `Shift ${activeShift} Active (${SHIFT_WINDOWS[activeShift].startTime}–${SHIFT_WINDOWS[activeShift].endTime})`
    : hour < 7
      ? 'Opening Soon (Shift A at 07:00)'
      : 'Closed After 22:00';

  return {
    timeString,
    secondsString,
    dateLabel,
    weekdayName,
    isFridayClosed: false,
    activeShift,
    statusText,
  };
}

export function normalizePhoneE164(input: string): string {
  const cleaned = input.replace(/[\s\-()]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.startsWith('880')) return `+${cleaned}`;
  if (cleaned.startsWith('01') && cleaned.length === 11) return `+88${cleaned}`;
  if (cleaned.startsWith('1') && cleaned.length === 10) return `+880${cleaned}`;
  return `+${cleaned}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
