import { describe, expect, it } from 'vitest';
import {
  computeColleagueBalances,
  computeStaffDutyHours,
  getDhakaShopWeekRange,
  type DutyScheduleLike,
  type LedgerEntryLike,
} from '../calculations';

function dhaka(isoLocal: string): string {
  return new Date(`${isoLocal}+06:00`).toISOString();
}

describe('Phase 5 Staff Hours & Colleague Ledger Calculations', () => {
  it('computes Saturday-Thursday shop week range cleanly in Asia/Dhaka', () => {
    expect(getDhakaShopWeekRange('2026-12-03')).toEqual({
      start: '2026-11-28',
      end: '2026-12-04',
    });
    expect(getDhakaShopWeekRange('2026-12-05')).toEqual({
      start: '2026-12-05',
      end: '2026-12-11',
    });
  });

  it('summarizes worked hours across today, week, and month while skipping Friday', () => {
    const schedule: DutyScheduleLike[] = [
      {
        id: 's-1',
        shift_date: '2026-12-01',
        shift_code: 'A',
        assigned_staff_id: 'rafi',
        status: 'handed_over',
        is_friday_closed: false,
        actual_start_at: dhaka('2026-12-01T07:00:00'),
        actual_end_at: dhaka('2026-12-01T12:20:00'),
        is_late: false,
        late_minutes: 0,
      },
      {
        id: 's-2',
        shift_date: '2026-12-03',
        shift_code: 'A',
        assigned_staff_id: 'rafi',
        status: 'on_duty',
        is_friday_closed: false,
        actual_start_at: dhaka('2026-12-03T07:10:00'),
        actual_end_at: null,
        is_late: true,
        late_minutes: 10,
      },
      {
        id: 's-fri',
        shift_date: '2026-12-04',
        shift_code: 'A',
        assigned_staff_id: 'rafi',
        status: 'friday_closed',
        is_friday_closed: true,
        actual_start_at: null,
        actual_end_at: null,
        is_late: false,
        late_minutes: 0,
      },
    ];

    const summary = computeStaffDutyHours({
      schedule,
      ledgerEntries: [
        {
          id: 'l-1',
          from_staff_id: 'sabbir',
          to_staff_id: 'rafi',
          minutes: 20,
          entry_date: '2026-12-01',
          reason: 'Late arrival overlap',
          source: 'overlap',
          created_at: dhaka('2026-12-01T12:20:00'),
        },
      ],
      staffId: 'rafi',
      todayDhaka: '2026-12-03',
      now: new Date(dhaka('2026-12-03T10:10:00')),
    });

    // Today active 07:10 -> 10:10 = 180 min
    expect(summary.todayMinutes).toBe(180);
    // Week includes Dec 1 (320 min) + Dec 3 (180 min) = 500 min
    expect(summary.weekMinutes).toBe(500);
    expect(summary.monthMinutes).toBe(500);
    expect(summary.monthOvertimeMinutes).toBe(20);
    expect(summary.monthCoveredMinutes).toBe(20);
    expect(summary.shiftsCompletedMonth).toBe(1);
    expect(summary.lateCountMonth).toBe(1);
    expect(summary.lateMinutesMonth).toBe(10);
  });

  it('aggregates per-colleague I owe / Owed to me balances separated by source', () => {
    const entries: LedgerEntryLike[] = [
      {
        id: '1',
        from_staff_id: 'rafi',
        to_staff_id: 'sabbir',
        minutes: 38,
        entry_date: '2026-12-02',
        reason: 'Rafi checked in late',
        source: 'overlap',
        created_at: dhaka('2026-12-02T12:38:00'),
      },
      {
        id: '2',
        from_staff_id: 'sabbir',
        to_staff_id: 'rafi',
        minutes: 300,
        entry_date: '2026-12-03',
        reason: 'Rafi covered Shift B swap',
        source: 'swap',
        created_at: dhaka('2026-12-03T17:00:00'),
      },
      {
        id: '3',
        from_staff_id: 'rafi',
        to_staff_id: 'nabil',
        minutes: 15,
        entry_date: '2026-12-01',
        reason: 'Early arrival overlap',
        source: 'overlap',
        created_at: dhaka('2026-12-01T16:45:00'),
      },
    ];

    const portfolio = computeColleagueBalances({
      entries,
      staffId: 'rafi',
      namesById: new Map([
        ['rafi', 'Rafi'],
        ['sabbir', 'Sabbir'],
        ['nabil', 'Nabil'],
      ]),
    });

    // Net with Sabbir: +300 - 38 = +262 (Sabbir owes Rafi 262 min)
    // Net with Nabil: -15 (Rafi owes Nabil 15 min)
    expect(portfolio.totalOwedToMeMinutes).toBe(262);
    expect(portfolio.totalIOweMinutes).toBe(15);
    expect(portfolio.netBalanceMinutes).toBe(247);

    const sabbirCard = portfolio.colleagues.find((c) => c.colleagueId === 'sabbir');
    expect(sabbirCard).toBeDefined();
    expect(sabbirCard?.swapNetMinutes).toBe(300);
    expect(sabbirCard?.overlapNetMinutes).toBe(-38);
    expect(sabbirCard?.history).toHaveLength(2);
    expect(sabbirCard?.history[0].id).toBe('2'); // newest first
  });
});
