import { formatMinutesToHHMM, normalizeSplitRole, parseTimeToMinutes } from '@/lib/shift-windows';
import { SHIFT_WINDOWS } from '@/lib/constants';
import { isFridayDhakaDate } from '@/features/admin/schedule-helpers';

export const SPLIT_DEFAULT_TIME = '15:00';
export const SPLIT_MIN_TIME_MINUTES = 12 * 60; // 12:00 (07:00-12:00 = 5h, 12:00-22:00 = 10h)
export const SPLIT_MAX_TIME_MINUTES = 17 * 60; // 17:00 (07:00-17:00 = 10h, 17:00-22:00 = 5h)
export const SPLIT_SHOP_OPEN_MINUTES = 7 * 60; // 07:00
export const SPLIT_SHOP_CLOSE_MINUTES = 22 * 60; // 22:00
export const SPLIT_BASE_SHIFT_MINUTES = SHIFT_WINDOWS.A.durationHours * 60; // 300m (5h)

export interface SplitCoverBreakdown {
  splitTime: string;
  splitMinutesOfDay: number;
  morningStartTime: string;
  morningEndTime: string;
  eveningStartTime: string;
  eveningEndTime: string;
  morningTotalMinutes: number;
  eveningTotalMinutes: number;
  morningExtraMinutes: number;
  eveningExtraMinutes: number;
  absentShiftMinutes: number;
}

export interface SplitCoverExistingSlotLike {
  shift_code: string;
  assigned_staff_id: string | null;
  original_staff_id: string | null;
  status: string;
  split_role?: string | null;
  split_group_id?: string | null;
}

export type SplitCoverValidationResult =
  | {
      ok: true;
      breakdown: SplitCoverBreakdown;
    }
  | {
      ok: false;
      error: string;
    };

export function computeSplitShiftBreakdown(
  splitTime: string = SPLIT_DEFAULT_TIME,
): { ok: true; data: SplitCoverBreakdown } | { ok: false; error: string } {
  const trimmed = splitTime.trim();
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(trimmed)) {
    return { ok: false, error: 'Use valid HH:MM time format (for example 15:00).' };
  }

  const mins = parseTimeToMinutes(trimmed);
  if (mins < SPLIT_MIN_TIME_MINUTES || mins > SPLIT_MAX_TIME_MINUTES) {
    return {
      ok: false,
      error: `Split handover time must be between ${formatMinutesToHHMM(SPLIT_MIN_TIME_MINUTES)} and ${formatMinutesToHHMM(SPLIT_MAX_TIME_MINUTES)}.`,
    };
  }

  const morningTotalMinutes = mins - SPLIT_SHOP_OPEN_MINUTES;
  const eveningTotalMinutes = SPLIT_SHOP_CLOSE_MINUTES - mins;
  const morningExtraMinutes = morningTotalMinutes - SPLIT_BASE_SHIFT_MINUTES;
  const eveningExtraMinutes = eveningTotalMinutes - SPLIT_BASE_SHIFT_MINUTES;

  return {
    ok: true,
    data: {
      splitTime: trimmed,
      splitMinutesOfDay: mins,
      morningStartTime: formatMinutesToHHMM(SPLIT_SHOP_OPEN_MINUTES),
      morningEndTime: trimmed,
      eveningStartTime: trimmed,
      eveningEndTime: formatMinutesToHHMM(SPLIT_SHOP_CLOSE_MINUTES),
      morningTotalMinutes,
      eveningTotalMinutes,
      morningExtraMinutes,
      eveningExtraMinutes,
      absentShiftMinutes: SPLIT_BASE_SHIFT_MINUTES,
    },
  };
}

export function validateSplitCoverSetup(params: {
  shiftDate: string;
  absentStaffId: string;
  morningStaffId: string;
  eveningStaffId: string;
  splitTime?: string;
  existingSlots: SplitCoverExistingSlotLike[];
  hasSettledExistingLedger?: boolean;
}): SplitCoverValidationResult {
  const {
    shiftDate,
    absentStaffId,
    morningStaffId,
    eveningStaffId,
    splitTime = SPLIT_DEFAULT_TIME,
    existingSlots,
    hasSettledExistingLedger = false,
  } = params;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(shiftDate)) {
    return { ok: false, error: 'Invalid date format (expected YYYY-MM-DD).' };
  }
  if (isFridayDhakaDate(shiftDate)) {
    return { ok: false, error: 'Shop is closed on Fridays; split cover cannot be set on Friday.' };
  }
  if (!absentStaffId || !morningStaffId || !eveningStaffId) {
    return { ok: false, error: 'Select the absent staff member and both covering staff members.' };
  }
  if (
    absentStaffId === morningStaffId ||
    absentStaffId === eveningStaffId ||
    morningStaffId === eveningStaffId
  ) {
    return {
      ok: false,
      error:
        'Absent staff, Morning (07:00) cover, and Evening (closing) cover must be 3 distinct staff members.',
    };
  }
  if (hasSettledExistingLedger) {
    return {
      ok: false,
      error: 'Existing split ledger entries for this date are already settled.',
    };
  }

  const breakdownRes = computeSplitShiftBreakdown(splitTime);
  if (!breakdownRes.ok) {
    return { ok: false, error: breakdownRes.error };
  }

  const slotA = existingSlots.find((s) => s.shift_code === 'A') ?? null;
  const slotB = existingSlots.find((s) => s.shift_code === 'B') ?? null;
  const slotC = existingSlots.find((s) => s.shift_code === 'C') ?? null;

  if (slotA) {
    if (slotA.status === 'arrived' || slotA.status === 'handed_over' || slotA.status === 'closed') {
      return {
        ok: false,
        error: `Shift A on ${shiftDate} is already ${slotA.status.replace('_', ' ')} and cannot be converted to split cover.`,
      };
    }
    if (slotA.status === 'on_duty' && slotA.assigned_staff_id !== morningStaffId) {
      return {
        ok: false,
        error:
          'Shift A is already on duty with another staff member — choose that staff as Morning cover.',
      };
    }
  }

  if (slotB) {
    const isCoveredAbsentB = normalizeSplitRole(slotB.split_role) === 'absent_covered';
    if (
      slotB.status === 'arrived' ||
      slotB.status === 'on_duty' ||
      slotB.status === 'handed_over' ||
      (slotB.status === 'closed' && !isCoveredAbsentB)
    ) {
      return {
        ok: false,
        error: `Shift B on ${shiftDate} is already ${slotB.status.replace('_', ' ')} and cannot be split-covered.`,
      };
    }
  }

  if (slotC && slotC.status !== 'scheduled') {
    return {
      ok: false,
      error: `Shift C on ${shiftDate} is already ${slotC.status.replace('_', ' ')} and cannot be reassigned.`,
    };
  }

  return { ok: true, breakdown: breakdownRes.data };
}
