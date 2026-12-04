import { describe, expect, it } from 'vitest';
import { computeShiftWorkedMinutes } from '@/features/ledger';
import { buildMonthlyAccountingReport } from '@/features/reports';
import {
  findOutgoingSlotForIncoming,
  resolveCheckInTargetSlot,
  resolveScheduleSlotWindow,
} from '@/lib/shift-windows';
import {
  evaluateIncomingCheckIn,
  resolveHandoverApproval,
  type EngineScheduleSlot,
} from '../engine';
import { computeSplitShiftBreakdown, validateSplitCoverSetup } from '../split';

function dhaka(isoLocal: string): Date {
  return new Date(`${isoLocal}+06:00`);
}

describe('Automated 2-Staff Split Absent Shift Cover', () => {
  it('computes exact 3h (180m) + 2h (120m) split at 15:00 across a 15h shop day', () => {
    const res = computeSplitShiftBreakdown('15:00');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.morningStartTime).toBe('07:00');
      expect(res.data.morningEndTime).toBe('15:00');
      expect(res.data.eveningStartTime).toBe('15:00');
      expect(res.data.eveningEndTime).toBe('22:00');
      expect(res.data.morningTotalMinutes).toBe(480); // 8h
      expect(res.data.eveningTotalMinutes).toBe(420); // 7h
      expect(res.data.morningExtraMinutes).toBe(180); // +3h 0m
      expect(res.data.eveningExtraMinutes).toBe(120); // +2h 0m
      expect(res.data.morningExtraMinutes + res.data.eveningExtraMinutes).toBe(300); // 5h absent shift
    }
  });

  it('supports boundary and custom split times while rejecting out-of-range times', () => {
    const half = computeSplitShiftBreakdown('14:30');
    expect(half.ok).toBe(true);
    if (half.ok) {
      expect(half.data.morningExtraMinutes).toBe(150);
      expect(half.data.eveningExtraMinutes).toBe(150);
    }

    const noonSplit = computeSplitShiftBreakdown('12:00');
    expect(noonSplit.ok).toBe(true);
    if (noonSplit.ok) {
      expect(noonSplit.data.morningExtraMinutes).toBe(0);
      expect(noonSplit.data.eveningExtraMinutes).toBe(300);
    }

    expect(computeSplitShiftBreakdown('11:30').ok).toBe(false);
    expect(computeSplitShiftBreakdown('17:30').ok).toBe(false);
    expect(computeSplitShiftBreakdown('invalid').ok).toBe(false);
  });

  it('validates Fridays, distinct 3 staff, and permits live same-morning Shift A on_duty transitions', () => {
    // Rejects Friday
    expect(
      validateSplitCoverSetup({
        shiftDate: '2026-12-04',
        absentStaffId: 'u-absent',
        morningStaffId: 'u-morning',
        eveningStaffId: 'u-evening',
        splitTime: '15:00',
        existingSlots: [],
      }).ok,
    ).toBe(false);

    // Rejects non-distinct staff
    expect(
      validateSplitCoverSetup({
        shiftDate: '2026-12-05',
        absentStaffId: 'u-1',
        morningStaffId: 'u-1',
        eveningStaffId: 'u-2',
        splitTime: '15:00',
        existingSlots: [],
      }).ok,
    ).toBe(false);

    // Permits same-day setup when morningStaffId is already on_duty on Shift A
    const liveMorningOk = validateSplitCoverSetup({
      shiftDate: '2026-12-05',
      absentStaffId: 'u-absent',
      morningStaffId: 'u-morning',
      eveningStaffId: 'u-evening',
      splitTime: '15:00',
      existingSlots: [
        {
          shift_code: 'A',
          assigned_staff_id: 'u-morning',
          original_staff_id: 'u-morning',
          status: 'on_duty',
        },
        {
          shift_code: 'B',
          assigned_staff_id: 'u-absent',
          original_staff_id: 'u-absent',
          status: 'scheduled',
        },
        {
          shift_code: 'C',
          assigned_staff_id: 'u-evening',
          original_staff_id: 'u-evening',
          status: 'scheduled',
        },
      ],
    });
    expect(liveMorningOk.ok).toBe(true);
  });

  it('routes 15:00 face check-in, A->C handover, 0 overlap error, and 8h/7h/0h monthly accounting', () => {
    const slotA: EngineScheduleSlot = {
      id: 'slot-a',
      shiftDate: '2026-12-05',
      shiftCode: 'A',
      assignedStaffId: 'staff-1',
      status: 'on_duty',
      isFridayClosed: false,
      actualStartAt: dhaka('2026-12-05T07:00:00'),
      actualEndAt: null,
      customStartTime: '07:00',
      customEndTime: '15:00',
      splitRole: 'morning_cover',
    };
    const slotC: EngineScheduleSlot = {
      id: 'slot-c',
      shiftDate: '2026-12-05',
      shiftCode: 'C',
      assignedStaffId: 'staff-2',
      status: 'scheduled',
      isFridayClosed: false,
      actualStartAt: null,
      actualEndAt: null,
      customStartTime: '15:00',
      customEndTime: '22:00',
      splitRole: 'evening_cover',
    };

    const scheduleRows = [
      {
        id: 'slot-a',
        shift_date: '2026-12-05',
        shift_code: 'A',
        assigned_staff_id: 'staff-1',
        status: 'on_duty',
        is_friday_closed: false,
        actual_start_at: dhaka('2026-12-05T07:00:00').toISOString(),
        actual_end_at: null,
        is_late: false,
        late_minutes: 0,
        custom_start_time: '07:00',
        custom_end_time: '15:00',
        split_role: 'morning_cover',
      },
      {
        id: 'slot-b',
        shift_date: '2026-12-05',
        shift_code: 'B',
        assigned_staff_id: 'staff-absent',
        status: 'closed',
        is_friday_closed: false,
        actual_start_at: null,
        actual_end_at: null,
        is_late: false,
        late_minutes: 0,
        custom_start_time: null,
        custom_end_time: null,
        split_role: 'absent_covered',
      },
      {
        id: 'slot-c',
        shift_date: '2026-12-05',
        shift_code: 'C',
        assigned_staff_id: 'staff-2',
        status: 'scheduled',
        is_friday_closed: false,
        actual_start_at: null,
        actual_end_at: null,
        is_late: false,
        late_minutes: 0,
        custom_start_time: '15:00',
        custom_end_time: '22:00',
        split_role: 'evening_cover',
      },
    ];

    // 1. Resolve Staff 2 checking in at 15:00 (Dhaka 900m, fallback normal shift at 15:00 is B!)
    const pickedTarget = resolveCheckInTargetSlot(scheduleRows, 'staff-2', 15 * 60, 'B');
    expect(pickedTarget?.id).toBe('slot-c');
    expect(resolveCheckInTargetSlot(scheduleRows, 'staff-absent', 13 * 60, 'B')).toBeNull();

    // 2. Skip covered absent Shift B so C hands over directly from A
    const pickedOutgoing = findOutgoingSlotForIncoming(scheduleRows, 'C');
    expect(pickedOutgoing?.id).toBe('slot-a');

    // 3. Incoming evaluates on-time at 15:00 against custom boundary 15:00 (0m late, waits for A approval)
    const arrival = evaluateIncomingCheckIn(slotC, slotA, dhaka('2026-12-05T15:00:00'));
    expect(arrival.ok).toBe(true);
    if (arrival.ok) {
      expect(arrival.isLate).toBe(false);
      expect(arrival.lateMinutes).toBe(0);
      expect(arrival.requiresHandoverApproval).toBe(true);
    }

    // 4. Handover at 15:00 ends A at 15:00, starts C at 15:00, with 0 spurious overlap ledger
    const handover = resolveHandoverApproval({
      outgoingSlot: slotA,
      incomingSlot: { ...slotC, status: 'arrived' },
      arrivalTime: dhaka('2026-12-05T15:00:00'),
      approvalTime: dhaka('2026-12-05T15:00:00'),
    });
    expect(handover.ok).toBe(true);
    if (handover.ok) {
      expect(handover.ledgerEntry).toBeNull();
      expect(handover.outgoingActualEndAt.toISOString()).toBe(
        dhaka('2026-12-05T15:00:00').toISOString(),
      );
      expect(handover.incomingActualStartAt.toISOString()).toBe(
        dhaka('2026-12-05T15:00:00').toISOString(),
      );
    }

    // 5. Late arrival at 15:20 logs exact 20m past 15:00 split boundary
    const lateHandover = resolveHandoverApproval({
      outgoingSlot: slotA,
      incomingSlot: { ...slotC, status: 'arrived' },
      arrivalTime: dhaka('2026-12-05T15:20:00'),
      approvalTime: dhaka('2026-12-05T15:20:00'),
    });
    expect(lateHandover.ok).toBe(true);
    if (lateHandover.ok) {
      expect(lateHandover.incomingLateMinutes).toBe(20);
      expect(lateHandover.ledgerEntry?.minutes).toBe(20);
      expect(lateHandover.ledgerEntry?.fromStaffId).toBe('staff-2');
      expect(lateHandover.ledgerEntry?.toStaffId).toBe('staff-1');
    }

    // 6. Finalized worked hours + zero overtime + Monthly Accounting Report matches 8h, 7h, and 0h
    const finalizedSchedule = [
      {
        ...scheduleRows[0],
        status: 'handed_over',
        actual_end_at: dhaka('2026-12-05T15:00:00').toISOString(),
      },
      scheduleRows[1],
      {
        ...scheduleRows[2],
        status: 'closed',
        actual_start_at: dhaka('2026-12-05T15:00:00').toISOString(),
        actual_end_at: dhaka('2026-12-05T22:00:00').toISOString(),
      },
    ];

    expect(computeShiftWorkedMinutes(finalizedSchedule[0], Date.now())).toEqual({
      workedMinutes: 480,
      overtimeMinutes: 0,
    });
    expect(computeShiftWorkedMinutes(finalizedSchedule[1], Date.now())).toEqual({
      workedMinutes: 0,
      overtimeMinutes: 0,
    });
    expect(computeShiftWorkedMinutes(finalizedSchedule[2], Date.now())).toEqual({
      workedMinutes: 420,
      overtimeMinutes: 0,
    });
    expect(resolveScheduleSlotWindow(finalizedSchedule[0]).durationMinutes).toBe(480);
    expect(resolveScheduleSlotWindow(finalizedSchedule[2]).durationMinutes).toBe(420);

    const report = buildMonthlyAccountingReport({
      monthKey: '2026-12',
      staffUsers: [
        { id: 'staff-1', name: 'Staff One', role: 'staff', active: true },
        { id: 'staff-2', name: 'Staff Two', role: 'staff', active: true },
        { id: 'staff-absent', name: 'Absent Staff', role: 'staff', active: true },
      ],
      schedule: finalizedSchedule,
      ledgerEntries: [
        {
          id: 'l-1',
          from_staff_id: 'staff-absent',
          to_staff_id: 'staff-1',
          minutes: 180,
          entry_date: '2026-12-05',
          reason: 'Split absent cover (07:00-15:00 · +3h 0m)',
          source: 'swap',
          created_at: dhaka('2026-12-05T00:00:00').toISOString(),
        },
        {
          id: 'l-2',
          from_staff_id: 'staff-absent',
          to_staff_id: 'staff-2',
          minutes: 120,
          entry_date: '2026-12-05',
          reason: 'Split absent cover (15:00-22:00 · +2h 0m)',
          source: 'swap',
          created_at: dhaka('2026-12-05T00:00:00').toISOString(),
        },
      ],
      now: dhaka('2026-12-05T23:00:00'),
    });

    const row1 = report.staffRows.find((r) => r.staffId === 'staff-1')!;
    const row2 = report.staffRows.find((r) => r.staffId === 'staff-2')!;
    const rowAbs = report.staffRows.find((r) => r.staffId === 'staff-absent')!;

    expect(row1.totalWorkedMinutes).toBe(480);
    expect(row1.swapCoveredMinutes).toBe(180);
    expect(row1.netBalanceMinutes).toBe(180);

    expect(row2.totalWorkedMinutes).toBe(420);
    expect(row2.swapCoveredMinutes).toBe(120);
    expect(row2.netBalanceMinutes).toBe(120);

    expect(rowAbs.shiftsAssigned).toBe(1);
    expect(rowAbs.shiftsWorked).toBe(0);
    expect(rowAbs.totalWorkedMinutes).toBe(0);
    expect(rowAbs.swapOwedMinutes).toBe(300);
    expect(rowAbs.netBalanceMinutes).toBe(-300);
  });
});
