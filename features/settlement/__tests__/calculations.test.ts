import { describe, expect, it } from 'vitest';
import {
  buildMonthlyFoldersSummary,
  buildSettlementMonthCsv,
  buildSettlementMonthLedger,
  calculateTodaySell,
  computeEmployeeAccountsForMonth,
  computeStaffAccountsForMonth,
  type DailyMoneySettlementLike,
  type StaffPayoutLike,
} from '../calculations';

function makeSettlement(
  date: string,
  overrides: Partial<DailyMoneySettlementLike> = {},
): DailyMoneySettlementLike {
  return {
    id: `set-${date}`,
    settlement_date: date,
    month_key: date.slice(0, 7),
    cash_in_bdt: 0,
    opening_cash_override_bdt: null,
    bazar_bdt: 0,
    daily_utility_bdt: 0,
    water_bill_bdt: 0,
    electricity_bill_bdt: 0,
    shop_rent_bdt: 0,
    employ_misc_bdt: 0,
    employ_payouts_bdt: 0,
    today_savings_bdt: 0,
    notes: '',
    bill_notes: '',
    entered_by_role: 'admin',
    is_admin_verified: false,
    verified_at: null,
    created_by: null,
    updated_by: null,
    updated_at: '2026-12-04T12:00:00Z',
    ...overrides,
  };
}

describe('Money Settlement Calculation Engine', () => {
  it('auto-calculates today sell from daily drawer expenses + savings, and deducts Pani/Current/Dokan Vara from Total Savings instead of Today Sell', () => {
    // Prev cash: 2000; End Cash In: 7000; Bazar: 5000; Daily Misc Utility: 500; Employ: 1000; Savings: 3000
    // Specific Bills paid from savings: 200 water + 300 electricity + 0 rent = 500
    // => Today Sell = (7000 + 5000 + 500 + 1000 + 3000) - 2000 = 14500 (bills do NOT inflate Today Sell)
    const res = calculateTodaySell({
      prevCashBdt: 2000,
      cashInBdt: 7000,
      bazarBdt: 5000,
      dailyUtilityBdt: 500,
      waterBillBdt: 200,
      electricityBillBdt: 300,
      shopRentBdt: 0,
      employTotalBdt: 1000,
      todaySavingsBdt: 3000,
    });

    expect(res.utilityTotalBdt).toBe(1000);
    expect(res.specificBillsTotalBdt).toBe(500);
    expect(res.totalExpensesBdt).toBe(7000);
    expect(res.todaySellBdt).toBe(14500);
    expect(res.hasNegativeSellWarning).toBe(false);
  });

  it('chains previous day Cash In seamlessly into next day Prev Cash across dates and months', () => {
    const payouts: StaffPayoutLike[] = [
      {
        id: 'pay-1',
        settlement_id: 'set-2026-12-02',
        payout_date: '2026-12-02',
        month_key: '2026-12',
        staff_id: 'staff-1',
        staff_name: 'Md Jisan',
        amount_bdt: 1000,
        payout_type: 'advance',
        notes: 'Mid-month cash advance',
        created_by: 'admin-1',
        created_at: '2026-12-02T14:00:00Z',
      },
    ];

    const ledger = buildSettlementMonthLedger({
      monthKey: '2026-12',
      carryInFromPriorMonthBdt: 1500,
      carryInSavingsBdt: 10000,
      payouts,
      rows: [
        makeSettlement('2026-12-01', {
          cash_in_bdt: 2000,
          bazar_bdt: 4000,
          daily_utility_bdt: 400,
          today_savings_bdt: 2000,
        }),
        makeSettlement('2026-12-02', {
          cash_in_bdt: 5000,
          bazar_bdt: 3000,
          daily_utility_bdt: 500,
          water_bill_bdt: 800,
          electricity_bill_bdt: 1200,
          shop_rent_bdt: 10000,
          employ_payouts_bdt: 1000,
          today_savings_bdt: 1500,
          is_admin_verified: true,
        }),
      ],
    });

    // Day 1: 2000 + 4000 + 400 + 2000 - 1500 = 6900
    expect(ledger.days[0]?.prevCashBdt).toBe(1500);
    expect(ledger.days[0]?.todaySellBdt).toBe(6900);

    // Day 2: Prev Cash carries forward = 2000; Daily Misc Utility = 500 (800+1200+10000 bills come from Total Savings); Employ = 1000
    // Today Sell = 5000 + (3000 + 500 + 1000) + 1500 - 2000 = 9000
    // Savings check: Prior 10000 + Saved (2000 + 1500 = 3500) - Bills (800 + 1200 + 10000 = 12000) = 1500 remaining
    expect(ledger.days[1]?.prevCashBdt).toBe(2000);
    expect(ledger.days[1]?.utilityTotalBdt).toBe(12500);
    expect(ledger.days[1]?.specificBillsTotalBdt).toBe(12000);
    expect(ledger.days[1]?.employTotalBdt).toBe(1000);
    expect(ledger.days[1]?.todaySellBdt).toBe(9000);

    expect(ledger.totals.totalSellBdt).toBe(15900);
    expect(ledger.totals.totalWaterBillBdt).toBe(800);
    expect(ledger.totals.totalElectricityBillBdt).toBe(1200);
    expect(ledger.totals.totalShopRentBdt).toBe(10000);
    expect(ledger.totals.totalSpecificBillsBdt).toBe(12000);
    expect(ledger.totals.grossTodaySavingsBdt).toBe(3500);
    expect(ledger.totals.totalSavingsBdt).toBe(1500);
    expect(ledger.totals.totalUtilityBdt).toBe(12900);
    expect(ledger.totals.closingCashInBdt).toBe(5000);

    const csv = buildSettlementMonthCsv(ledger);
    expect(csv).toContain('Pani Bill (BDT)');
    expect(csv).toContain('2026-12-02,2000,5000,9000,3000,500,800,1200,10000,12500,1000,1500');
  });

  it('tracks individual staff mid-month advances + month-end salaries accurately', () => {
    const accounts = computeStaffAccountsForMonth({
      staff: [
        {
          id: 's1',
          name: 'Md Jisan',
          active: true,
          role: 'staff',
          monthly_base_salary_bdt: 12000,
          can_enter_daily_settlement: true,
        },
      ],
      payoutsInMonth: [
        {
          id: 'p1',
          settlement_id: null,
          payout_date: '2026-12-04',
          month_key: '2026-12',
          staff_id: 's1',
          amount_bdt: 1000,
          payout_type: 'advance',
          notes: 'Took 1000 from shop drawer',
          created_by: 'admin',
          created_at: '2026-12-04T10:00:00Z',
        },
        {
          id: 'p2',
          settlement_id: null,
          payout_date: '2026-12-30',
          month_key: '2026-12',
          staff_id: 's1',
          amount_bdt: 11000,
          payout_type: 'salary',
          notes: 'Month-end salary close',
          created_by: 'admin',
          created_at: '2026-12-30T21:00:00Z',
        },
      ],
    });

    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.advancesAndAllowancesBdt).toBe(1000);
    expect(accounts[0]?.salaryPaidBdt).toBe(11000);
    expect(accounts[0]?.totalReceivedBdt).toBe(12000);
    expect(accounts[0]?.remainingSalaryDueBdt).toBe(0);
    expect(accounts[0]?.canEnterDailySettlement).toBe(true);
  });

  it('chains cash across all 12 calendar monthly folders in a year', () => {
    const folders = buildMonthlyFoldersSummary({
      year: 2026,
      priorYearCarryInBdt: 500,
      rows: [
        makeSettlement('2026-01-31', { cash_in_bdt: 2500, bazar_bdt: 1000 }),
        makeSettlement('2026-03-05', { cash_in_bdt: 4000, bazar_bdt: 1500 }),
      ],
    });

    expect(folders).toHaveLength(12);
    expect(folders[0]?.monthKey).toBe('2026-01');
    expect(folders[0]?.totalSellBdt).toBe(3000); // 2500 + 1000 - 500
    expect(folders[1]?.closingCashInBdt).toBe(2500); // Feb empty preserves carry-in
    expect(folders[2]?.totalSellBdt).toBe(3000); // Mar: 4000 + 1500 - 2500 = 3000
  });

  it('preserves authoritative daily employ total even when Staff View filters payouts to own records', () => {
    const ledger = buildSettlementMonthLedger({
      monthKey: '2026-12',
      rows: [
        makeSettlement('2026-12-04', {
          cash_in_bdt: 5000,
          employ_payouts_bdt: 1500, // 1000 Staff A + 500 Staff B in Postgres
        }),
      ],
      payouts: [
        {
          id: 'p-own',
          settlement_id: 'set-2026-12-04',
          payout_date: '2026-12-04',
          month_key: '2026-12',
          staff_id: 'staff-a',
          amount_bdt: 1000,
          payout_type: 'advance',
          notes: 'Own advance only',
          created_by: 'admin',
          created_at: '2026-12-04T12:00:00Z',
        },
      ],
    });

    expect(ledger.days[0]?.employTotalBdt).toBe(1500);
    expect(ledger.days[0]?.todaySellBdt).toBe(6500);
  });

  it('tracks separate shop_employees (kormocari) salaries and mid-month cash advances independently of app staff', () => {
    const accounts = computeEmployeeAccountsForMonth({
      employees: [
        {
          id: 'emp-1',
          name: 'Karim Mia',
          phone: '01700000001',
          designation: 'Shop Helper',
          monthly_base_salary_bdt: 9000,
          active: true,
        },
      ],
      payoutsInMonth: [
        {
          id: 'ep-1',
          settlement_id: 'set-1',
          payout_date: '2026-12-04',
          month_key: '2026-12',
          staff_id: null,
          employee_id: 'emp-1',
          amount_bdt: 1000,
          payout_type: 'advance',
          notes: 'Took 1000 from shop',
          created_by: 'admin',
          created_at: '2026-12-04T11:00:00Z',
        },
        {
          id: 'ep-2',
          settlement_id: 'set-2',
          payout_date: '2026-12-30',
          month_key: '2026-12',
          staff_id: null,
          employee_id: 'emp-1',
          amount_bdt: 8000,
          payout_type: 'salary',
          notes: 'Month-end salary close',
          created_by: 'admin',
          created_at: '2026-12-30T20:00:00Z',
        },
      ],
    });

    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.employeeName).toBe('Karim Mia');
    expect(accounts[0]?.advancesAndAllowancesBdt).toBe(1000);
    expect(accounts[0]?.salaryPaidBdt).toBe(8000);
    expect(accounts[0]?.remainingSalaryDueBdt).toBe(0);
  });
});
