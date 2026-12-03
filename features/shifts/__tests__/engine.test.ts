import { describe, expect, it } from 'vitest';
import {
  evaluateAutoCloseAtClosing,
  evaluateIncomingCheckIn,
  evaluateWaitingHandoverStatus,
  formatOverlapLedgerLabel,
  processFirstShiftCheckIn,
  resolveAdminHandoverOverride,
  resolveHandoverApproval,
  type EngineScheduleSlot,
} from '../engine';

function dhaka(isoLocal: string): Date {
  return new Date(`${isoLocal}+06:00`);
}

function makeSlot(overrides: Partial<EngineScheduleSlot> = {}): EngineScheduleSlot {
  return {
    id: 'sched-1',
    shiftDate: '2026-12-05', // Saturday (open)
    shiftCode: 'A',
    assignedStaffId: 'staff-a',
    status: 'scheduled',
    isFridayClosed: false,
    actualStartAt: null,
    actualEndAt: null,
    ...overrides,
  };
}

describe('Phase 4 Shift Engine & Overlap Calculator', () => {
  it('handles Friday completely skipped for check-in, handover, and auto-close', () => {
    const fridaySlot = makeSlot({
      shiftDate: '2026-12-04', // Friday
      shiftCode: 'A',
      isFridayClosed: true,
      status: 'friday_closed',
    });

    const firstResult = processFirstShiftCheckIn(fridaySlot, dhaka('2026-12-04T06:58:00'));
    expect(firstResult.ok).toBe(false);
    if (!firstResult.ok) {
      expect(firstResult.reason).toMatch(/friday/i);
    }

    const closeResult = evaluateAutoCloseAtClosing(
      makeSlot({
        shiftDate: '2026-12-04',
        shiftCode: 'C',
        status: 'on_duty',
        isFridayClosed: true,
      }),
      dhaka('2026-12-04T22:15:00'),
    );
    expect(closeResult.shouldClose).toBe(false);
  });

  it('puts Shift A on duty on time (<= 07:00) and flags late arrival (> 07:00)', () => {
    const slot = makeSlot({ shiftDate: '2026-12-05', shiftCode: 'A', assignedStaffId: 'rafi' });

    const onTime = processFirstShiftCheckIn(slot, dhaka('2026-12-05T06:55:00'));
    expect(onTime.ok).toBe(true);
    if (onTime.ok) {
      expect(onTime.nextStatus).toBe('on_duty');
      expect(onTime.actualStartAt.toISOString()).toBe(dhaka('2026-12-05T07:00:00').toISOString());
      expect(onTime.isLate).toBe(false);
      expect(onTime.lateMinutes).toBe(0);
    }

    const late = processFirstShiftCheckIn(slot, dhaka('2026-12-05T07:19:00'));
    expect(late.ok).toBe(true);
    if (late.ok) {
      expect(late.nextStatus).toBe('on_duty');
      expect(late.actualStartAt.toISOString()).toBe(dhaka('2026-12-05T07:19:00').toISOString());
      expect(late.isLate).toBe(true);
      expect(late.lateMinutes).toBe(19);
    }
  });

  it('handles on-time handover with zero overlap ledger entries', () => {
    const outgoing = makeSlot({
      id: 'sched-a',
      shiftCode: 'A',
      assignedStaffId: 'sabbir',
      status: 'on_duty',
      actualStartAt: dhaka('2026-12-05T07:00:00'),
    });
    const incoming = makeSlot({
      id: 'sched-b',
      shiftCode: 'B',
      assignedStaffId: 'rafi',
      status: 'scheduled',
    });

    const arrivalTime = dhaka('2026-12-05T11:58:00');
    const arrival = evaluateIncomingCheckIn(incoming, outgoing, arrivalTime);
    expect(arrival.ok).toBe(true);
    if (arrival.ok) {
      expect(arrival.requiresHandoverApproval).toBe(true);
      expect(arrival.incomingStatus).toBe('arrived');
      expect(arrival.incomingActualStartAt).toBeNull();
    }

    const approvalTime = dhaka('2026-12-05T12:00:00');
    const handover = resolveHandoverApproval({
      outgoingSlot: outgoing,
      incomingSlot: { ...incoming, status: 'arrived' },
      arrivalTime,
      approvalTime,
    });

    expect(handover.ok).toBe(true);
    if (handover.ok) {
      expect(handover.outgoingStatus).toBe('handed_over');
      expect(handover.incomingStatus).toBe('on_duty');
      expect(handover.outgoingActualEndAt.toISOString()).toBe(
        dhaka('2026-12-05T12:00:00').toISOString(),
      );
      expect(handover.incomingActualStartAt.toISOString()).toBe(
        dhaka('2026-12-05T12:00:00').toISOString(),
      );
      expect(handover.ledgerEntry).toBeNull();
    }
  });

  it('records covered overlap minutes when incoming arrives late (Rafi owes Sabbir 38 min)', () => {
    const outgoing = makeSlot({
      id: 'sched-a',
      shiftCode: 'A',
      assignedStaffId: 'sabbir',
      status: 'on_duty',
      actualStartAt: dhaka('2026-12-05T07:00:00'),
    });
    const incoming = makeSlot({
      id: 'sched-b',
      shiftCode: 'B',
      assignedStaffId: 'rafi',
      status: 'arrived',
    });

    const handover = resolveHandoverApproval({
      outgoingSlot: outgoing,
      incomingSlot: incoming,
      arrivalTime: dhaka('2026-12-05T12:35:00'),
      approvalTime: dhaka('2026-12-05T12:38:00'),
    });

    expect(handover.ok).toBe(true);
    if (handover.ok) {
      expect(handover.incomingLateMinutes).toBe(38);
      expect(handover.ledgerEntry).not.toBeNull();
      expect(handover.ledgerEntry?.fromStaffId).toBe('rafi');
      expect(handover.ledgerEntry?.toStaffId).toBe('sabbir');
      expect(handover.ledgerEntry?.minutes).toBe(38);
      expect(handover.ledgerEntry?.source).toBe('overlap');
      expect(formatOverlapLedgerLabel('Rafi', 'Sabbir', handover.ledgerEntry!.minutes)).toBe(
        'Rafi owes Sabbir 38 min',
      );
    }
  });

  it('records early minutes given to outgoing when incoming arrives and is approved early', () => {
    const outgoing = makeSlot({
      id: 'sched-b',
      shiftCode: 'B',
      assignedStaffId: 'sabbir',
      status: 'on_duty',
      actualStartAt: dhaka('2026-12-05T12:00:00'),
    });
    const incoming = makeSlot({
      id: 'sched-c',
      shiftCode: 'C',
      assignedStaffId: 'nabil',
      status: 'arrived',
    });

    const handover = resolveHandoverApproval({
      outgoingSlot: outgoing,
      incomingSlot: incoming,
      arrivalTime: dhaka('2026-12-05T16:42:00'),
      approvalTime: dhaka('2026-12-05T16:46:00'),
    });

    expect(handover.ok).toBe(true);
    if (handover.ok) {
      expect(handover.incomingLateMinutes).toBe(0);
      expect(handover.ledgerEntry).not.toBeNull();
      expect(handover.ledgerEntry?.fromStaffId).toBe('sabbir');
      expect(handover.ledgerEntry?.toStaffId).toBe('nabil');
      expect(handover.ledgerEntry?.minutes).toBe(14);
      expect(handover.ledgerEntry?.source).toBe('overlap');
    }
  });

  it('keeps incoming waiting when outgoing has not approved, tracks countdown, and supports admin override', () => {
    const requestedAt = dhaka('2026-12-05T11:59:00');
    const waitStatus = evaluateWaitingHandoverStatus(requestedAt, dhaka('2026-12-05T12:16:00'), 15);
    expect(waitStatus.elapsedMinutes).toBe(17);
    expect(waitStatus.isOverdue).toBe(true);
    expect(waitStatus.remainingSecondsToTimeout).toBe(0);

    // Incoming arrived on time (11:59), outgoing ignored approval until 12:20 -> Admin overrides
    const outgoing = makeSlot({
      id: 'sched-a',
      shiftCode: 'A',
      assignedStaffId: 'sabbir',
      status: 'on_duty',
      actualStartAt: dhaka('2026-12-05T07:00:00'),
    });
    const incoming = makeSlot({
      id: 'sched-b',
      shiftCode: 'B',
      assignedStaffId: 'rafi',
      status: 'arrived',
    });

    const overrideRes = resolveAdminHandoverOverride({
      outgoingSlot: outgoing,
      incomingSlot: incoming,
      arrivalTime: requestedAt,
      overrideTime: dhaka('2026-12-05T12:20:00'),
      reason: 'Outgoing staff left phone in locker',
    });

    expect(overrideRes.ok).toBe(true);
    if (overrideRes.ok) {
      expect(overrideRes.outgoingStatus).toBe('handed_over');
      expect(overrideRes.incomingStatus).toBe('on_duty');
      // On-time incoming is NOT penalized for outgoing staff failing to approve
      expect(overrideRes.ledgerEntry).toBeNull();
      expect(overrideRes.incomingLateMinutes).toBe(0);
    }
  });

  it('auto-closes Shift C and forgotten shifts strictly at 22:00 Asia/Dhaka (ignores after 22:00)', () => {
    const shiftC = makeSlot({
      id: 'sched-c',
      shiftDate: '2026-12-05',
      shiftCode: 'C',
      assignedStaffId: 'nabil',
      status: 'on_duty',
      actualStartAt: dhaka('2026-12-05T17:00:00'),
    });

    // At 21:59 -> still open
    expect(evaluateAutoCloseAtClosing(shiftC, dhaka('2026-12-05T21:59:59')).shouldClose).toBe(
      false,
    );

    // At 22:45 -> closes strictly at 22:00:00+06:00
    const closedC = evaluateAutoCloseAtClosing(shiftC, dhaka('2026-12-05T22:45:00'));
    expect(closedC.shouldClose).toBe(true);
    expect(closedC.closedAt?.toISOString()).toBe(dhaka('2026-12-05T22:00:00').toISOString());

    // Handover approval arriving after 22:00 is clamped strictly to 22:00
    const outgoing = makeSlot({
      id: 'sched-b',
      shiftCode: 'B',
      assignedStaffId: 'sabbir',
      status: 'on_duty',
      actualStartAt: dhaka('2026-12-05T12:00:00'),
    });
    const incoming = makeSlot({
      id: 'sched-c',
      shiftCode: 'C',
      assignedStaffId: 'nabil',
      status: 'arrived',
    });
    const lateCloseHandover = resolveHandoverApproval({
      outgoingSlot: outgoing,
      incomingSlot: incoming,
      arrivalTime: dhaka('2026-12-05T22:12:00'),
      approvalTime: dhaka('2026-12-05T22:18:00'),
    });
    expect(lateCloseHandover.ok).toBe(true);
    if (lateCloseHandover.ok) {
      expect(lateCloseHandover.outgoingActualEndAt.toISOString()).toBe(
        dhaka('2026-12-05T22:00:00').toISOString(),
      );
      expect(lateCloseHandover.incomingActualStartAt.toISOString()).toBe(
        dhaka('2026-12-05T22:00:00').toISOString(),
      );
    }
  });
});
