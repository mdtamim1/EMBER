import { fromZonedTime } from 'date-fns-tz';
import { SHOP_CLOSING_HOUR, SHOP_TIMEZONE } from '@/lib/constants';
import {
  clampToClosingTime,
  getShiftWindowBounds,
  isShopOpen,
  toDhakaDateKey,
} from '@/server/time';
import type { ShiftCode, ShiftLifecycleStatus } from '@/types';

export interface EngineScheduleSlot {
  id: string;
  shiftDate: string; // YYYY-MM-DD in Asia/Dhaka
  shiftCode: ShiftCode;
  assignedStaffId: string | null;
  status: ShiftLifecycleStatus | 'friday_closed';
  isFridayClosed: boolean;
  actualStartAt: Date | null;
  actualEndAt: Date | null;
  customStartTime?: string | null;
  customEndTime?: string | null;
  splitRole?: string | null;
}

export interface ComputedLedgerDraft {
  fromStaffId: string;
  toStaffId: string;
  minutes: number;
  entryDate: string;
  reason: string;
  source: 'overlap';
  scheduleId: string;
}

export type FirstShiftCheckInResult =
  | {
      ok: true;
      nextStatus: 'on_duty';
      actualStartAt: Date;
      isLate: boolean;
      lateMinutes: number;
    }
  | {
      ok: false;
      reason: string;
    };

export type IncomingCheckInResult =
  | {
      ok: true;
      requiresHandoverApproval: boolean;
      incomingStatus: 'arrived' | 'on_duty';
      incomingActualStartAt: Date | null;
      arrivalTime: Date;
      isLate: boolean;
      lateMinutes: number;
    }
  | {
      ok: false;
      reason: string;
    };

export type HandoverResolutionResult =
  | {
      ok: true;
      outgoingStatus: 'handed_over';
      incomingStatus: 'on_duty';
      outgoingActualEndAt: Date;
      incomingActualStartAt: Date;
      incomingLateMinutes: number;
      ledgerEntry: ComputedLedgerDraft | null;
    }
  | {
      ok: false;
      reason: string;
    };

export interface WaitingHandoverStatus {
  elapsedMinutes: number;
  elapsedSeconds: number;
  remainingSecondsToTimeout: number;
  isOverdue: boolean;
}

export interface AutoCloseEvaluation {
  shouldClose: boolean;
  closedAt: Date | null;
}

export function diffWholeMinutes(later: Date, earlier: Date): number {
  const diffMs = later.getTime() - earlier.getTime();
  if (diffMs <= 0) return 0;
  return Math.floor(diffMs / 60_000);
}

export function formatOverlapLedgerLabel(
  fromFirstName: string,
  toFirstName: string,
  minutes: number,
): string {
  return `${fromFirstName} owes ${toFirstName} ${minutes} min`;
}

/**
 * Shift A check-in rule:
 * - Skipped/blocked completely on Fridays.
 * - Check-in at/before 07:00 starts Shift A cleanly at 07:00 (isLate = false).
 * - Check-in after 07:00 puts Shift A on_duty at clamped check-in time and flags late arrival.
 */
export function processFirstShiftCheckIn(
  slot: EngineScheduleSlot,
  rawCheckInTime: Date,
): FirstShiftCheckInResult {
  if (slot.isFridayClosed || !isShopOpen(slot.shiftDate) || !isShopOpen(rawCheckInTime)) {
    return { ok: false, reason: 'Shop is closed on Fridays (Asia/Dhaka).' };
  }
  if (slot.shiftCode !== 'A') {
    return { ok: false, reason: 'processFirstShiftCheckIn is only valid for Shift A.' };
  }
  if (!slot.assignedStaffId) {
    return { ok: false, reason: 'Shift A has no assigned staff member.' };
  }

  const checkInClamped = clampToClosingTime(rawCheckInTime);
  const { start: scheduledStart } = getShiftWindowBounds(slot.shiftDate, 'A', {
    customStartTime: slot.customStartTime,
    customEndTime: slot.customEndTime,
  });

  if (checkInClamped.getTime() <= scheduledStart.getTime()) {
    return {
      ok: true,
      nextStatus: 'on_duty',
      actualStartAt: scheduledStart,
      isLate: false,
      lateMinutes: 0,
    };
  }

  const lateMinutes = diffWholeMinutes(checkInClamped, scheduledStart);
  return {
    ok: true,
    nextStatus: 'on_duty',
    actualStartAt: checkInClamped,
    isLate: lateMinutes > 0,
    lateMinutes,
  };
}

/**
 * Shift B / C incoming check-in rule:
 * - If outgoing shift is still 'on_duty', incoming MUST wait for outgoing approval ('arrived', actualStart = null).
 * - If outgoing shift never started or already closed/handed_over, incoming starts 'on_duty' immediately.
 */
export function evaluateIncomingCheckIn(
  incomingSlot: EngineScheduleSlot,
  outgoingSlot: EngineScheduleSlot | null,
  rawCheckInTime: Date,
): IncomingCheckInResult {
  if (
    incomingSlot.isFridayClosed ||
    !isShopOpen(incomingSlot.shiftDate) ||
    !isShopOpen(rawCheckInTime)
  ) {
    return { ok: false, reason: 'Shop is closed on Fridays (Asia/Dhaka).' };
  }

  const arrivalTime = clampToClosingTime(rawCheckInTime);
  const { start: scheduledStart } = getShiftWindowBounds(
    incomingSlot.shiftDate,
    incomingSlot.shiftCode,
    {
      customStartTime: incomingSlot.customStartTime,
      customEndTime: incomingSlot.customEndTime,
    },
  );
  const lateMinutes = diffWholeMinutes(arrivalTime, scheduledStart);
  const requiresHandoverApproval = Boolean(
    outgoingSlot && outgoingSlot.assignedStaffId && outgoingSlot.status === 'on_duty',
  );

  if (requiresHandoverApproval) {
    return {
      ok: true,
      requiresHandoverApproval: true,
      incomingStatus: 'arrived',
      incomingActualStartAt: null,
      arrivalTime,
      isLate: lateMinutes > 0,
      lateMinutes,
    };
  }

  return {
    ok: true,
    requiresHandoverApproval: false,
    incomingStatus: 'on_duty',
    incomingActualStartAt: arrivalTime,
    arrivalTime,
    isLate: lateMinutes > 0,
    lateMinutes,
  };
}

/**
 * Documented Handover Accounting Rule:
 * - Duty handover instant is approvalTime clamped to 22:00 Asia/Dhaka.
 * - Outgoing duty ends at handoverTime; incoming duty starts at handoverTime.
 * - If incoming arrived AFTER scheduled boundary (was late) and handoverTime > boundary:
 *     incoming owes outgoing (handoverTime - boundary) minutes (covered time).
 * - If incoming arrived BEFORE boundary AND outgoing approves BEFORE boundary:
 *     outgoing receives (boundary - handoverTime) early minutes -> outgoing owes incoming those minutes.
 * - If incoming arrived ON TIME (<= boundary) and outgoing delayed clicking Approve (> boundary):
 *     0 overlap debt is charged to the on-time incoming staff.
 */
export function resolveHandoverApproval(params: {
  outgoingSlot: EngineScheduleSlot;
  incomingSlot: EngineScheduleSlot;
  arrivalTime: Date;
  approvalTime: Date;
  notePrefix?: string;
}): HandoverResolutionResult {
  const { outgoingSlot, incomingSlot, arrivalTime, approvalTime, notePrefix } = params;

  if (
    outgoingSlot.isFridayClosed ||
    incomingSlot.isFridayClosed ||
    !isShopOpen(incomingSlot.shiftDate)
  ) {
    return { ok: false, reason: 'No handovers occur on Fridays (shop closed).' };
  }
  if (!outgoingSlot.assignedStaffId || !incomingSlot.assignedStaffId) {
    return { ok: false, reason: 'Both outgoing and incoming staff must be assigned.' };
  }

  const clampedArrival = clampToClosingTime(arrivalTime);
  const handoverTime = clampToClosingTime(approvalTime);
  const { start: boundaryTime } = getShiftWindowBounds(
    incomingSlot.shiftDate,
    incomingSlot.shiftCode,
    {
      customStartTime: incomingSlot.customStartTime,
      customEndTime: incomingSlot.customEndTime,
    },
  );

  const prefix = notePrefix ? `${notePrefix}: ` : '';
  let ledgerEntry: ComputedLedgerDraft | null = null;
  let incomingLateMinutes = 0;

  if (
    clampedArrival.getTime() > boundaryTime.getTime() &&
    handoverTime.getTime() > boundaryTime.getTime()
  ) {
    const coveredMinutes = diffWholeMinutes(handoverTime, boundaryTime);
    incomingLateMinutes = coveredMinutes;
    if (coveredMinutes > 0 && outgoingSlot.assignedStaffId !== incomingSlot.assignedStaffId) {
      ledgerEntry = {
        fromStaffId: incomingSlot.assignedStaffId,
        toStaffId: outgoingSlot.assignedStaffId,
        minutes: coveredMinutes,
        entryDate: incomingSlot.shiftDate,
        reason: `${prefix}Shift ${incomingSlot.shiftCode} late handover covered past boundary (+${coveredMinutes} min)`,
        source: 'overlap',
        scheduleId: incomingSlot.id,
      };
    }
  } else if (
    clampedArrival.getTime() < boundaryTime.getTime() &&
    handoverTime.getTime() < boundaryTime.getTime()
  ) {
    const earlyMinutes = diffWholeMinutes(boundaryTime, handoverTime);
    if (earlyMinutes > 0 && outgoingSlot.assignedStaffId !== incomingSlot.assignedStaffId) {
      ledgerEntry = {
        fromStaffId: outgoingSlot.assignedStaffId,
        toStaffId: incomingSlot.assignedStaffId,
        minutes: earlyMinutes,
        entryDate: incomingSlot.shiftDate,
        reason: `${prefix}Early handover approved before Shift ${incomingSlot.shiftCode} start (+${earlyMinutes} min given)`,
        source: 'overlap',
        scheduleId: incomingSlot.id,
      };
    }
  }

  return {
    ok: true,
    outgoingStatus: 'handed_over',
    incomingStatus: 'on_duty',
    outgoingActualEndAt: handoverTime,
    incomingActualStartAt: handoverTime,
    incomingLateMinutes,
    ledgerEntry,
  };
}

export function resolveAdminHandoverOverride(params: {
  outgoingSlot: EngineScheduleSlot;
  incomingSlot: EngineScheduleSlot;
  arrivalTime: Date;
  overrideTime: Date;
  reason: string;
}): HandoverResolutionResult {
  return resolveHandoverApproval({
    outgoingSlot: params.outgoingSlot,
    incomingSlot: params.incomingSlot,
    arrivalTime: params.arrivalTime,
    approvalTime: params.overrideTime,
    notePrefix: `Admin override (${params.reason.trim()})`,
  });
}

export function evaluateWaitingHandoverStatus(
  requestedAt: Date,
  now: Date = new Date(),
  timeoutMinutes = 15,
): WaitingHandoverStatus {
  const elapsedSeconds = Math.max(0, Math.floor((now.getTime() - requestedAt.getTime()) / 1000));
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  const timeoutSeconds = Math.max(60, timeoutMinutes * 60);
  const remainingSecondsToTimeout = Math.max(0, timeoutSeconds - elapsedSeconds);

  return {
    elapsedMinutes,
    elapsedSeconds,
    remainingSecondsToTimeout,
    isOverdue: elapsedSeconds >= timeoutSeconds,
  };
}

/**
 * Evaluates whether a shift should be automatically closed at 22:00 Asia/Dhaka:
 * - Skips Fridays completely.
 * - Closes active shifts ('on_duty' or 'arrived') once clock reaches/passes 22:00 on shiftDate (or on a subsequent open day).
 * - Clamps closing timestamp strictly to shiftDate 22:00:00.000 Asia/Dhaka.
 */
export function evaluateAutoCloseAtClosing(
  slot: EngineScheduleSlot,
  now: Date = new Date(),
): AutoCloseEvaluation {
  if (slot.isFridayClosed || !isShopOpen(slot.shiftDate)) {
    return { shouldClose: false, closedAt: null };
  }
  if (slot.status !== 'on_duty' && slot.status !== 'arrived') {
    return { shouldClose: false, closedAt: null };
  }

  const closingInstant = fromZonedTime(
    `${slot.shiftDate}T${String(SHOP_CLOSING_HOUR).padStart(2, '0')}:00:00.000`,
    SHOP_TIMEZONE,
  );
  const todayDhaka = toDhakaDateKey(now);

  if (slot.shiftDate < todayDhaka || now.getTime() >= closingInstant.getTime()) {
    return {
      shouldClose: true,
      closedAt: closingInstant,
    };
  }

  return { shouldClose: false, closedAt: null };
}
