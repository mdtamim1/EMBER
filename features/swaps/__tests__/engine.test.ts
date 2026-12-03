import { describe, expect, it } from 'vitest';
import {
  computeSwapExpiresAt,
  evaluateSwapAcceptance,
  evaluateSwapDecline,
  hasScheduleOverlapConflict,
  shouldSwapAutoExpire,
  validateSwapCreation,
  type SwapRequestEntity,
  type SwapScheduleSlot,
} from '../engine';

function dhaka(isoLocal: string): Date {
  return new Date(`${isoLocal}+06:00`);
}

function makeSlot(overrides: Partial<SwapScheduleSlot> = {}): SwapScheduleSlot {
  return {
    id: 'sched-b',
    shiftDate: '2026-12-06', // Sunday (open)
    shiftCode: 'B',
    assignedStaffId: 'rafi',
    originalStaffId: 'rafi',
    status: 'scheduled',
    isFridayClosed: false,
    ...overrides,
  };
}

function makeSwap(overrides: Partial<SwapRequestEntity> = {}): SwapRequestEntity {
  return {
    id: 'swap-1',
    requesterId: 'rafi',
    targetStaffId: null,
    targetStaffIds: [],
    declinedByIds: [],
    acceptedById: null,
    scheduleId: 'sched-b',
    shiftDate: '2026-12-06',
    shiftCode: 'B',
    reason: 'Doctor appointment',
    status: 'pending',
    expiresAt: dhaka('2026-12-06T12:00:00'),
    ...overrides,
  };
}

describe('Phase 6 Duty Swap & Cover Engine', () => {
  it('blocks cover requests on Fridays, past shifts, non-owned slots, or empty reason', () => {
    const fridaySlot = makeSlot({ shiftDate: '2026-12-04', isFridayClosed: true });
    expect(
      validateSwapCreation({
        slot: fridaySlot,
        requesterId: 'rafi',
        targetStaffIds: ['sabbir'],
        activeStaffIds: ['rafi', 'sabbir', 'nabil'],
        reason: 'Sick',
        hasExistingPendingSwap: false,
        now: dhaka('2026-12-03T10:00:00'),
      }).ok,
    ).toBe(false);

    const pastSlot = makeSlot({ shiftDate: '2026-12-05', shiftCode: 'A' });
    expect(
      validateSwapCreation({
        slot: pastSlot,
        requesterId: 'rafi',
        targetStaffIds: ['sabbir'],
        activeStaffIds: ['rafi', 'sabbir'],
        reason: 'Sick',
        hasExistingPendingSwap: false,
        now: dhaka('2026-12-05T07:05:00'),
      }).ok,
    ).toBe(false);

    expect(
      validateSwapCreation({
        slot: makeSlot({ assignedStaffId: 'sabbir' }),
        requesterId: 'rafi',
        targetStaffIds: ['nabil'],
        activeStaffIds: ['rafi', 'sabbir', 'nabil'],
        reason: 'Family event',
        hasExistingPendingSwap: false,
        now: dhaka('2026-12-05T10:00:00'),
      }).ok,
    ).toBe(false);

    expect(
      validateSwapCreation({
        slot: makeSlot(),
        requesterId: 'rafi',
        targetStaffIds: ['sabbir'],
        activeStaffIds: ['rafi', 'sabbir'],
        reason: 'no',
        hasExistingPendingSwap: false,
        now: dhaka('2026-12-05T10:00:00'),
      }).ok,
    ).toBe(false);
  });

  it('normalizes anyone vs single-target vs multi-colleague targets with configurable expiry', () => {
    const single = validateSwapCreation({
      slot: makeSlot(),
      requesterId: 'rafi',
      targetStaffIds: ['sabbir', 'rafi'],
      activeStaffIds: ['rafi', 'sabbir', 'nabil'],
      reason: 'Medical checkup',
      hasExistingPendingSwap: false,
      expiryMinutesBeforeShift: 15,
      now: dhaka('2026-12-05T10:00:00'),
    });
    expect(single.ok).toBe(true);
    expect(single.normalizedTargetStaffId).toBe('sabbir');
    expect(single.normalizedTargetStaffIds).toEqual(['sabbir']);
    expect(single.expiresAt?.toISOString()).toBe(dhaka('2026-12-06T11:45:00').toISOString());

    const anyone = validateSwapCreation({
      slot: makeSlot(),
      requesterId: 'rafi',
      targetStaffIds: [],
      activeStaffIds: ['rafi', 'sabbir', 'nabil'],
      reason: 'Family trip',
      hasExistingPendingSwap: false,
      now: dhaka('2026-12-05T10:00:00'),
    });
    expect(anyone.ok).toBe(true);
    expect(anyone.normalizedTargetStaffId).toBeNull();
    expect(anyone.normalizedTargetStaffIds).toEqual([]);
  });

  it('prevents overlapping shift conflicts while allowing adjacent double shifts', () => {
    const daySlots: SwapScheduleSlot[] = [
      makeSlot({ id: 'a', shiftCode: 'A', assignedStaffId: 'sabbir' }),
      makeSlot({ id: 'b', shiftCode: 'B', assignedStaffId: 'rafi' }),
      makeSlot({ id: 'c', shiftCode: 'C', assignedStaffId: 'nabil' }),
    ];

    // Nabil already owns Shift C -> cannot cover Shift C again
    const sameConflict = hasScheduleOverlapConflict({
      candidateStaffId: 'nabil',
      targetDate: '2026-12-06',
      targetShiftCode: 'C',
      daySlots,
    });
    expect(sameConflict.hasConflict).toBe(true);

    // Sabbir owns Shift A (07-12) -> covering Shift B (12-17) has zero overlap, just adjacent double shift
    const adjacent = hasScheduleOverlapConflict({
      candidateStaffId: 'sabbir',
      targetDate: '2026-12-06',
      targetShiftCode: 'B',
      daySlots,
    });
    expect(adjacent.hasConflict).toBe(false);
    expect(adjacent.adjacentDoubleShift).toBe(true);
  });

  it('accepts valid swap, reassigns shift preserving original owner, and credits 5 hours (300m)', () => {
    const targetSlot = makeSlot({ id: 'sched-b', shiftCode: 'B', assignedStaffId: 'rafi' });
    const daySlots = [
      makeSlot({ id: 'sched-a', shiftCode: 'A', assignedStaffId: 'sabbir' }),
      targetSlot,
      makeSlot({ id: 'sched-c', shiftCode: 'C', assignedStaffId: 'nabil' }),
    ];

    const res = evaluateSwapAcceptance({
      swap: makeSwap({ targetStaffIds: ['sabbir', 'nabil'] }),
      targetSlot,
      daySlots,
      responderId: 'sabbir',
      activeStaffIds: ['rafi', 'sabbir', 'nabil'],
      now: dhaka('2026-12-06T09:00:00'),
    });

    expect(res.ok).toBe(true);
    expect(res.nextSwapStatus).toBe('accepted');
    expect(res.nextAssignedStaffId).toBe('sabbir');
    expect(res.nextOriginalStaffId).toBe('rafi');
    expect(res.adjacentDoubleShift).toBe(true);
    expect(res.ledgerDraft).toEqual({
      fromStaffId: 'rafi',
      toStaffId: 'sabbir',
      minutes: 300,
      entryDate: '2026-12-06',
      source: 'swap',
      reason: 'Duty cover accepted for Shift B (Doctor appointment)',
    });
  });

  it('handles 1-to-1 reject vs multi-target decline vs auto-expiry cleanly', () => {
    const directReject = evaluateSwapDecline({
      swap: makeSwap({ targetStaffId: 'sabbir', targetStaffIds: ['sabbir'] }),
      responderId: 'sabbir',
      now: dhaka('2026-12-06T09:00:00'),
    });
    expect(directReject.ok).toBe(true);
    expect(directReject.nextSwapStatus).toBe('rejected');

    const firstMultiDecline = evaluateSwapDecline({
      swap: makeSwap({ targetStaffIds: ['sabbir', 'nabil'] }),
      responderId: 'sabbir',
      now: dhaka('2026-12-06T09:00:00'),
    });
    expect(firstMultiDecline.ok).toBe(true);
    expect(firstMultiDecline.nextSwapStatus).toBe('pending');
    expect(firstMultiDecline.nextDeclinedByIds).toEqual(['sabbir']);

    const secondMultiDecline = evaluateSwapDecline({
      swap: makeSwap({
        targetStaffIds: ['sabbir', 'nabil'],
        declinedByIds: firstMultiDecline.nextDeclinedByIds,
      }),
      responderId: 'nabil',
      now: dhaka('2026-12-06T09:00:00'),
    });
    expect(secondMultiDecline.nextSwapStatus).toBe('rejected');

    const expiry = computeSwapExpiresAt('2026-12-06', 'B', 15);
    expect(
      shouldSwapAutoExpire(makeSwap({ expiresAt: expiry }), dhaka('2026-12-06T11:46:00')),
    ).toBe(true);
  });
});
