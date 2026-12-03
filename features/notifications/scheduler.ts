import { SHIFT_WINDOWS } from '@/lib/constants';
import type { ShiftCode } from '@/types';

export interface ReminderScheduleSlot {
  id: string;
  shiftDate: string;
  shiftCode: ShiftCode;
  assignedStaffId: string | null;
  status: string;
  isFridayClosed: boolean;
}

export interface DueShiftReminder {
  scheduleId: string;
  staffId: string;
  shiftDate: string;
  shiftCode: ShiftCode;
  shiftStartAt: Date;
  triggerAt: Date;
  reminderKey: string;
}

function isFridayInDhaka(dateKey: string): boolean {
  return new Date(`${dateKey}T12:00:00+06:00`).getUTCDay() === 5;
}

export function buildShiftReminderKey(
  scheduleId: string,
  staffId: string,
  reminderMinutes: number,
): string {
  return `${scheduleId}:${staffId}:${reminderMinutes}`;
}

export function computeShiftStartAtDhaka(shiftDate: string, shiftCode: ShiftCode): Date {
  const win = SHIFT_WINDOWS[shiftCode];
  return new Date(`${shiftDate}T${win.startTime}:00+06:00`);
}

/**
 * Evaluates which open-day scheduled shifts are within the exact `[start - reminderMinutes, start)`
 * pre-shift window and have not yet been dispatched for the current assigned staff (including swaps).
 */
export function findDuePreShiftReminders(params: {
  slots: ReminderScheduleSlot[];
  existingReminderKeys: Set<string>;
  reminderMinutes: number;
  now?: Date;
}): DueShiftReminder[] {
  const { slots, existingReminderKeys, reminderMinutes, now = new Date() } = params;
  const nowMs = now.getTime();
  const leadMs = Math.max(1, Math.min(120, reminderMinutes)) * 60_000;
  const due: DueShiftReminder[] = [];

  for (const slot of slots) {
    if (slot.isFridayClosed || isFridayInDhaka(slot.shiftDate)) continue;
    if (slot.status !== 'scheduled' || !slot.assignedStaffId) continue;

    const shiftStartAt = computeShiftStartAtDhaka(slot.shiftDate, slot.shiftCode);
    const shiftStartMs = shiftStartAt.getTime();
    const triggerAtMs = shiftStartMs - leadMs;

    if (nowMs < triggerAtMs || nowMs >= shiftStartMs) {
      continue;
    }

    const reminderKey = buildShiftReminderKey(slot.id, slot.assignedStaffId, reminderMinutes);
    if (existingReminderKeys.has(reminderKey)) {
      continue;
    }

    due.push({
      scheduleId: slot.id,
      staffId: slot.assignedStaffId,
      shiftDate: slot.shiftDate,
      shiftCode: slot.shiftCode,
      shiftStartAt,
      triggerAt: new Date(triggerAtMs),
      reminderKey,
    });
  }

  return due;
}

export function buildPreShiftReminderCopy(params: {
  staffName: string;
  shiftCode: ShiftCode;
  shiftDate: string;
  reminderMinutes: number;
  voiceTemplate: string;
}): { title: string; body: string; voiceText: string } {
  const { staffName, shiftCode, shiftDate, reminderMinutes, voiceTemplate } = params;
  const firstName = staffName.split(' ')[0] ?? 'Staff';
  const win = SHIFT_WINDOWS[shiftCode];

  return {
    title: `Shift ${shiftCode} starts in ${reminderMinutes} min`,
    body: `${firstName}, your ${win.label} (${win.startTime}–${win.endTime} BDT) on ${shiftDate} starts soon.`,
    voiceText: `${firstName}, ${voiceTemplate}`,
  };
}
