import { SHIFT_WINDOWS } from '@/lib/constants';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import type { ShiftCode, SwapStatus } from '@/types';

export interface SwapScheduleSlot {
  id: string;
  shiftDate: string;
  shiftCode: ShiftCode;
  assignedStaffId: string | null;
  originalStaffId: string | null;
  status: string;
  isFridayClosed: boolean;
  customStartTime?: string | null;
  customEndTime?: string | null;
  splitRole?: string | null;
}

export interface SwapRequestEntity {
  id: string;
  requesterId: string;
  targetStaffId: string | null;
  targetStaffIds: string[];
  declinedByIds: string[];
  acceptedById: string | null;
  scheduleId: string;
  shiftDate: string;
  shiftCode: ShiftCode;
  reason: string;
  status: SwapStatus;
  expiresAt: Date | null;
}

export interface SwapOverlapConflictResult {
  hasConflict: boolean;
  conflictReason: string | null;
  adjacentDoubleShift: boolean;
}

export interface SwapCreationValidationResult {
  ok: boolean;
  reason?: string;
  normalizedTargetStaffId: string | null;
  normalizedTargetStaffIds: string[];
  expiresAt?: Date;
}

export interface SwapAcceptResolution {
  ok: boolean;
  reason?: string;
  shouldMarkExpired?: boolean;
  nextSwapStatus?: 'accepted';
  nextAssignedStaffId?: string;
  nextOriginalStaffId?: string;
  adjacentDoubleShift?: boolean;
  ledgerDraft?: {
    fromStaffId: string;
    toStaffId: string;
    minutes: number;
    entryDate: string;
    source: 'swap';
    reason: string;
  };
}

export interface SwapDeclineResolution {
  ok: boolean;
  reason?: string;
  nextSwapStatus?: 'rejected' | 'pending';
  nextDeclinedByIds?: string[];
}

function isFridayInDhaka(dateKey: string): boolean {
  return new Date(`${dateKey}T12:00:00+06:00`).getUTCDay() === 5;
}

function getSlotTimeBoundsMs(
  shiftDate: string,
  shiftCode: ShiftCode,
  customStartTime?: string | null,
  customEndTime?: string | null,
): { startMs: number; endMs: number } {
  const win = resolveScheduleSlotWindow({
    shift_code: shiftCode,
    custom_start_time: customStartTime,
    custom_end_time: customEndTime,
  });
  return {
    startMs: Date.parse(`${shiftDate}T${win.startTime}:00+06:00`),
    endMs: Date.parse(`${shiftDate}T${win.endTime}:00+06:00`),
  };
}

export function computeSwapExpiresAt(
  shiftDate: string,
  shiftCode: ShiftCode,
  expiryMinutesBeforeShift = 0,
): Date {
  const { startMs } = getSlotTimeBoundsMs(shiftDate, shiftCode);
  const clampedLead = Math.max(0, Math.min(240, Math.floor(expiryMinutesBeforeShift)));
  return new Date(startMs - clampedLead * 60_000);
}

export function resolveEffectiveTargetList(swap: {
  targetStaffId: string | null;
  targetStaffIds: string[];
}): string[] {
  const set = new Set<string>(swap.targetStaffIds.filter(Boolean));
  if (swap.targetStaffId) {
    set.add(swap.targetStaffId);
  }
  return Array.from(set);
}

export function hasScheduleOverlapConflict(params: {
  candidateStaffId: string;
  targetDate: string;
  targetShiftCode: ShiftCode;
  daySlots: SwapScheduleSlot[];
}): SwapOverlapConflictResult {
  const { candidateStaffId, targetDate, targetShiftCode, daySlots } = params;
  const targetBounds = getSlotTimeBoundsMs(targetDate, targetShiftCode);

  let adjacentDoubleShift = false;

  for (const slot of daySlots) {
    if (slot.shiftDate !== targetDate || slot.isFridayClosed || slot.status === 'friday_closed') {
      continue;
    }
    if (slot.assignedStaffId !== candidateStaffId) {
      continue;
    }
    if (slot.shiftCode === targetShiftCode) {
      return {
        hasConflict: true,
        conflictReason: `Already assigned to Shift ${targetShiftCode} on ${targetDate}.`,
        adjacentDoubleShift: false,
      };
    }

    const slotBounds = getSlotTimeBoundsMs(
      slot.shiftDate,
      slot.shiftCode,
      slot.customStartTime,
      slot.customEndTime,
    );
    const overlaps =
      slotBounds.startMs < targetBounds.endMs && targetBounds.startMs < slotBounds.endMs;
    if (overlaps) {
      return {
        hasConflict: true,
        conflictReason: `Time overlap with Shift ${slot.shiftCode} (${SHIFT_WINDOWS[slot.shiftCode].startTime}–${SHIFT_WINDOWS[slot.shiftCode].endTime}).`,
        adjacentDoubleShift: false,
      };
    }

    // Same-day non-overlapping shift means covering this creates a double shift.
    adjacentDoubleShift = true;
  }

  return {
    hasConflict: false,
    conflictReason: null,
    adjacentDoubleShift,
  };
}

export function validateSwapCreation(params: {
  slot: SwapScheduleSlot;
  requesterId: string;
  targetStaffIds: string[];
  activeStaffIds: string[];
  reason: string;
  hasExistingPendingSwap: boolean;
  expiryMinutesBeforeShift?: number;
  now?: Date;
}): SwapCreationValidationResult {
  const {
    slot,
    requesterId,
    targetStaffIds,
    activeStaffIds,
    reason,
    hasExistingPendingSwap,
    expiryMinutesBeforeShift = 0,
    now = new Date(),
  } = params;

  if (slot.isFridayClosed || isFridayInDhaka(slot.shiftDate)) {
    return {
      ok: false,
      reason: 'Shop is closed on Fridays; swaps cannot be requested for Fridays.',
      normalizedTargetStaffId: null,
      normalizedTargetStaffIds: [],
    };
  }

  if (slot.assignedStaffId !== requesterId) {
    return {
      ok: false,
      reason: 'You can only request cover for a shift currently assigned to you.',
      normalizedTargetStaffId: null,
      normalizedTargetStaffIds: [],
    };
  }

  if (slot.splitRole) {
    return {
      ok: false,
      reason: 'Split absent cover shifts are managed by Admin and cannot be self-swapped.',
      normalizedTargetStaffId: null,
      normalizedTargetStaffIds: [],
    };
  }

  if (slot.status !== 'scheduled') {
    return {
      ok: false,
      reason: `Cover cannot be requested once a shift is ${slot.status.replace('_', ' ')}.`,
      normalizedTargetStaffId: null,
      normalizedTargetStaffIds: [],
    };
  }

  if (hasExistingPendingSwap) {
    return {
      ok: false,
      reason: 'A pending cover request already exists for this shift.',
      normalizedTargetStaffId: null,
      normalizedTargetStaffIds: [],
    };
  }

  const trimmedReason = reason.trim();
  if (trimmedReason.length < 3) {
    return {
      ok: false,
      reason: 'Provide a clear reason (at least 3 characters) for cover.',
      normalizedTargetStaffId: null,
      normalizedTargetStaffIds: [],
    };
  }

  const expiresAt = computeSwapExpiresAt(slot.shiftDate, slot.shiftCode, expiryMinutesBeforeShift);
  if (now.getTime() >= expiresAt.getTime()) {
    return {
      ok: false,
      reason: 'Shift start / cover cutoff time has already passed.',
      normalizedTargetStaffId: null,
      normalizedTargetStaffIds: [],
    };
  }

  const activeSet = new Set(activeStaffIds);
  const cleanedTargets = Array.from(
    new Set(targetStaffIds.filter((id) => Boolean(id) && id !== requesterId && activeSet.has(id))),
  );

  if (targetStaffIds.length > 0 && cleanedTargets.length === 0) {
    return {
      ok: false,
      reason: 'Pick at least one valid active colleague or choose "Anyone Available".',
      normalizedTargetStaffId: null,
      normalizedTargetStaffIds: [],
    };
  }

  return {
    ok: true,
    normalizedTargetStaffId: cleanedTargets.length === 1 ? cleanedTargets[0] : null,
    normalizedTargetStaffIds: cleanedTargets,
    expiresAt,
  };
}

export function shouldSwapAutoExpire(
  swap: Pick<SwapRequestEntity, 'status' | 'expiresAt' | 'shiftDate' | 'shiftCode'>,
  now: Date = new Date(),
): boolean {
  if (swap.status !== 'pending') return false;
  const expiry = swap.expiresAt ?? computeSwapExpiresAt(swap.shiftDate, swap.shiftCode, 0);
  return now.getTime() >= expiry.getTime();
}

export function evaluateSwapAcceptance(params: {
  swap: SwapRequestEntity;
  targetSlot: SwapScheduleSlot;
  daySlots: SwapScheduleSlot[];
  responderId: string;
  activeStaffIds: string[];
  now?: Date;
}): SwapAcceptResolution {
  const { swap, targetSlot, daySlots, responderId, activeStaffIds, now = new Date() } = params;

  if (swap.status !== 'pending') {
    return { ok: false, reason: `Cover request is already ${swap.status}.` };
  }

  if (shouldSwapAutoExpire(swap, now)) {
    return {
      ok: false,
      shouldMarkExpired: true,
      reason: 'This cover request expired before shift start.',
    };
  }

  if (targetSlot.isFridayClosed || isFridayInDhaka(targetSlot.shiftDate)) {
    return { ok: false, reason: 'Shop is closed on Fridays.' };
  }

  if (targetSlot.status !== 'scheduled') {
    return {
      ok: false,
      reason: `Target shift is no longer scheduled (${targetSlot.status}).`,
    };
  }

  if (!activeStaffIds.includes(responderId)) {
    return { ok: false, reason: 'Only active staff members can accept shift cover.' };
  }

  if (responderId === swap.requesterId) {
    return { ok: false, reason: 'You cannot accept your own cover request.' };
  }

  const targets = resolveEffectiveTargetList(swap);
  if (targets.length > 0 && !targets.includes(responderId)) {
    return { ok: false, reason: 'You were not invited on this targeted cover request.' };
  }

  const conflict = hasScheduleOverlapConflict({
    candidateStaffId: responderId,
    targetDate: targetSlot.shiftDate,
    targetShiftCode: targetSlot.shiftCode,
    daySlots,
  });

  if (conflict.hasConflict) {
    return {
      ok: false,
      reason: conflict.conflictReason ?? 'Shift overlap conflict prevents accepting.',
    };
  }

  const coverMinutes = SHIFT_WINDOWS[targetSlot.shiftCode].durationHours * 60;
  return {
    ok: true,
    nextSwapStatus: 'accepted',
    nextAssignedStaffId: responderId,
    nextOriginalStaffId:
      targetSlot.originalStaffId ?? targetSlot.assignedStaffId ?? swap.requesterId,
    adjacentDoubleShift: conflict.adjacentDoubleShift,
    ledgerDraft: {
      fromStaffId: swap.requesterId,
      toStaffId: responderId,
      minutes: coverMinutes,
      entryDate: targetSlot.shiftDate,
      source: 'swap',
      reason: `Duty cover accepted for Shift ${targetSlot.shiftCode} (${swap.reason})`,
    },
  };
}

export function evaluateSwapDecline(params: {
  swap: SwapRequestEntity;
  responderId: string;
  now?: Date;
}): SwapDeclineResolution {
  const { swap, responderId, now = new Date() } = params;

  if (swap.status !== 'pending') {
    return { ok: false, reason: `Cover request is already ${swap.status}.` };
  }

  if (shouldSwapAutoExpire(swap, now)) {
    return { ok: false, reason: 'Cover request already expired.' };
  }

  if (responderId === swap.requesterId) {
    return { ok: false, reason: 'Requester should cancel instead of declining.' };
  }

  const targets = resolveEffectiveTargetList(swap);
  if (targets.length > 0 && !targets.includes(responderId)) {
    return { ok: false, reason: 'You are not a target of this cover request.' };
  }

  const nextDeclined = Array.from(new Set([...swap.declinedByIds, responderId]));

  // Single-colleague direct request marks whole request rejected immediately.
  if (targets.length === 1) {
    return {
      ok: true,
      nextSwapStatus: 'rejected',
      nextDeclinedByIds: nextDeclined,
    };
  }

  // Multi-colleague targeted request marks rejected only once every invited target has declined.
  if (targets.length > 1 && targets.every((id) => nextDeclined.includes(id))) {
    return {
      ok: true,
      nextSwapStatus: 'rejected',
      nextDeclinedByIds: nextDeclined,
    };
  }

  return {
    ok: true,
    nextSwapStatus: 'pending',
    nextDeclinedByIds: nextDeclined,
  };
}
