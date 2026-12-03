import { describe, expect, it } from 'vitest';
import {
  buildMonthlyAccountingReport,
  buildMonthlyReportCsv,
  getMonthDateBounds,
} from '../monthly';

function dhaka(isoLocal: string): string {
  return new Date(`${isoLocal}+06:00`).toISOString();
}

describe('Phase 9 Monthly Accounting & Report Calculations', () => {
  it('excludes Fridays cleanly and matches monthly worked + ledger totals to the exact minute', () => {
    const bounds = getMonthDateBounds('2026-12');
    expect(bounds.fridayDates).toEqual(['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25']);
    expect(bounds.openDates.length + bounds.fridayDates.length).toBe(31);

    const staffUsers = [
      { id: 'rafi', name: 'Rafi Islam', role: 'staff', active: true },
      { id: 'sabbir', name: 'Sabbir Ahmed', role: 'staff', active: true },
    ];

    const schedule = [
      {
        id: 's1',
        shift_date: '2026-12-03',
        shift_code: 'A',
        assigned_staff_id: 'rafi',
        status: 'handed_over',
        is_friday_closed: false,
        actual_start_at: dhaka('2026-12-03T07:00:00'),
        actual_end_at: dhaka('2026-12-03T12:25:00'), // 325 min worked (+25m extra)
        is_late: false,
        late_minutes: 0,
      },
      {
        id: 's2',
        shift_date: '2026-12-03',
        shift_code: 'B',
        assigned_staff_id: 'sabbir',
        status: 'handed_over',
        is_friday_closed: false,
        actual_start_at: dhaka('2026-12-03T12:25:00'),
        actual_end_at: dhaka('2026-12-03T17:00:00'), // 275 min worked (arrived +25m late)
        is_late: true,
        late_minutes: 25,
      },
      {
        // Rogue Friday record must never be counted
        id: 's-fri',
        shift_date: '2026-12-04',
        shift_code: 'A',
        assigned_staff_id: 'rafi',
        status: 'closed',
        is_friday_closed: true,
        actual_start_at: dhaka('2026-12-04T07:00:00'),
        actual_end_at: dhaka('2026-12-04T12:00:00'),
        is_late: false,
        late_minutes: 0,
      },
    ];

    const ledgerEntries = [
      {
        id: 'l1',
        from_staff_id: 'sabbir',
        to_staff_id: 'rafi',
        minutes: 25,
        entry_date: '2026-12-03',
        reason: 'Sabbir arrived late, Rafi covered 25m',
        source: 'overlap',
        created_at: dhaka('2026-12-03T12:25:00'),
      },
      {
        id: 'l2',
        from_staff_id: 'rafi',
        to_staff_id: 'sabbir',
        minutes: 300,
        entry_date: '2026-12-06',
        reason: 'Sabbir covered Shift A swap for Rafi',
        source: 'swap',
        created_at: dhaka('2026-12-06T12:00:00'),
      },
    ];

    const report = buildMonthlyAccountingReport({
      monthKey: '2026-12',
      staffUsers,
      schedule,
      ledgerEntries,
      now: new Date(dhaka('2026-12-06T18:00:00')),
    });

    expect(report.openDaysCount).toBe(27);
    expect(report.fridayClosedCount).toBe(4);
    expect(report.totalShiftsWorked).toBe(2);
    expect(report.totalWorkedMinutes).toBe(600);
    expect(report.totalLateCount).toBe(1);
    expect(report.totalOverlapMinutes).toBe(25);
    expect(report.totalSwapMinutes).toBe(300);

    const rafi = report.staffRows.find((r) => r.staffId === 'rafi')!;
    const sabbir = report.staffRows.find((r) => r.staffId === 'sabbir')!;

    expect(rafi.shiftsWorked).toBe(1);
    expect(rafi.totalWorkedMinutes).toBe(325);
    expect(rafi.overlapCoveredMinutes).toBe(25);
    expect(rafi.swapOwedMinutes).toBe(300);
    expect(rafi.netBalanceMinutes).toBe(-275);

    expect(sabbir.shiftsWorked).toBe(1);
    expect(sabbir.totalWorkedMinutes).toBe(275);
    expect(sabbir.lateCount).toBe(1);
    expect(sabbir.overlapOwedMinutes).toBe(25);
    expect(sabbir.swapCoveredMinutes).toBe(300);
    expect(sabbir.netBalanceMinutes).toBe(275);

    const csv = buildMonthlyReportCsv(report);
    expect(csv).toContain('Rafi Islam');
    expect(csv).toContain('Sabbir Ahmed');
    expect(csv).toContain('SHOP TOTAL (27 open days / 4 Fridays closed)');
  });
});
