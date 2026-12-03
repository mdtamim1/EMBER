import { describe, expect, it } from 'vitest';
import {
  computeShopPairBalances,
  isFridayDhakaDate,
  planBulkScheduleAssignments,
  planCopyWeekSchedule,
} from '../schedule-helpers';

describe('Phase 7 Admin Schedule & Ledger Settle Helpers', () => {
  it('locks Fridays closed when bulk-assigning shifts across a date range', () => {
    expect(isFridayDhakaDate('2026-12-04')).toBe(true);
    expect(isFridayDhakaDate('2026-12-05')).toBe(false);

    const plan = planBulkScheduleAssignments({
      startDate: '2026-12-03', // Thu
      endDate: '2026-12-05', // Sat (includes Fri Dec 04)
      shiftCodes: ['A'],
      staffId: 'rafi',
    });

    expect(plan.ok).toBe(true);
    expect(plan.skippedFridayDates).toEqual(['2026-12-04']);

    const thuSlot = plan.slotsToUpsert.find(
      (s) => s.shiftDate === '2026-12-03' && s.shiftCode === 'A',
    );
    expect(thuSlot?.assignedStaffId).toBe('rafi');
    expect(thuSlot?.isFridayClosed).toBe(false);

    const friSlots = plan.slotsToUpsert.filter((s) => s.shiftDate === '2026-12-04');
    expect(friSlots).toHaveLength(3);
    expect(
      friSlots.every(
        (s) => s.isFridayClosed && s.assignedStaffId === null && s.status === 'friday_closed',
      ),
    ).toBe(true);
  });

  it('copies last week assignments into target week while keeping Friday locked', () => {
    const plan = planCopyWeekSchedule({
      sourceWeekStart: '2026-11-28',
      targetWeekStart: '2026-12-05',
      sourceSlots: [
        { shiftDate: '2026-11-28', shiftCode: 'A', assignedStaffId: 'rafi', isFridayClosed: false },
        {
          shiftDate: '2026-11-28',
          shiftCode: 'B',
          assignedStaffId: 'sabbir',
          isFridayClosed: false,
        },
        {
          shiftDate: '2026-11-28',
          shiftCode: 'C',
          assignedStaffId: 'nabil',
          isFridayClosed: false,
        },
      ],
    });

    expect(plan.ok).toBe(true);
    expect(plan.skippedFridayDates).toEqual(['2026-12-11']);

    const satTargetA = plan.slotsToUpsert.find(
      (s) => s.shiftDate === '2026-12-05' && s.shiftCode === 'A',
    );
    expect(satTargetA?.assignedStaffId).toBe('rafi');
  });

  it('computes net pair balance and settles cleanly to zero on settlement entry', () => {
    const unsettled = computeShopPairBalances([
      { from_staff_id: 'rafi', to_staff_id: 'sabbir', minutes: 120, settled: false },
      { from_staff_id: 'sabbir', to_staff_id: 'rafi', minutes: 30, settled: false },
    ]);
    expect(unsettled).toHaveLength(1);
    expect(unsettled[0].debtorId).toBe('rafi');
    expect(unsettled[0].creditorId).toBe('sabbir');
    expect(unsettled[0].absMinutes).toBe(90);

    // After Admin settles: mark old rows settled=true + insert balancing 90m settlement from sabbir -> rafi
    const settled = computeShopPairBalances([
      { from_staff_id: 'rafi', to_staff_id: 'sabbir', minutes: 120, settled: true },
      { from_staff_id: 'sabbir', to_staff_id: 'rafi', minutes: 30, settled: true },
      { from_staff_id: 'sabbir', to_staff_id: 'rafi', minutes: 90, settled: true },
    ]);
    expect(settled).toHaveLength(0);
  });
});
