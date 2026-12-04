import { describe, expect, it } from 'vitest';
import {
  buildAppsScriptTemplate,
  buildGoogleSheetMonthPayload,
  buildSettlementMonthLedger,
  computeEmployeeAccountsForMonth,
  parseSpreadsheetId,
} from '@/features/settlement';

describe('Google Sheets settlement payload & helper formatting', () => {
  it('parses spreadsheet IDs from full Google Sheets URLs and raw IDs', () => {
    expect(
      parseSpreadsheetId(
        'https://docs.google.com/spreadsheets/d/1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA/edit?gid=0#gid=0',
      ),
    ).toBe('1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA');
    expect(parseSpreadsheetId('1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA')).toBe(
      '1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA',
    );
    expect(parseSpreadsheetId('not a sheet')).toBeNull();
  });

  it('builds rectangular 14-column month matrices matching daily ledger and kormocari summaries', () => {
    const monthLedger = buildSettlementMonthLedger({
      monthKey: '2026-12',
      carryInFromPriorMonthBdt: 640,
      rows: [
        {
          id: 'day-1',
          settlement_date: '2026-12-01',
          month_key: '2026-12',
          cash_in_bdt: 520,
          opening_cash_override_bdt: null,
          bazar_bdt: 5920,
          daily_utility_bdt: 1000,
          water_bill_bdt: 200,
          electricity_bill_bdt: 0,
          shop_rent_bdt: 0,
          employ_misc_bdt: 1500,
          employ_payouts_bdt: 500,
          today_savings_bdt: 100,
          notes: 'Day one test',
          bill_notes: 'WASA',
          entered_by_role: 'admin',
          is_admin_verified: true,
          verified_at: '2026-12-01T15:00:00Z',
          created_by: 'u1',
          updated_by: 'u1',
          updated_at: '2026-12-01T15:00:00Z',
        },
      ],
      payouts: [
        {
          id: 'p1',
          settlement_id: 'day-1',
          payout_date: '2026-12-01',
          month_key: '2026-12',
          staff_id: null,
          employee_id: 'emp-1',
          employee_name: 'Karim',
          amount_bdt: 500,
          payout_type: 'advance',
          notes: 'Cash advance',
          created_by: 'u1',
          created_at: '2026-12-01T12:00:00Z',
        },
      ],
    });

    const employeeAccounts = computeEmployeeAccountsForMonth({
      employees: [
        {
          id: 'emp-1',
          name: 'Karim',
          phone: '01700000000',
          designation: 'Sales Boy',
          monthly_base_salary_bdt: 8000,
          active: true,
        },
      ],
      payoutsInMonth: [
        {
          id: 'p1',
          settlement_id: 'day-1',
          payout_date: '2026-12-01',
          month_key: '2026-12',
          staff_id: null,
          employee_id: 'emp-1',
          employee_name: 'Karim',
          amount_bdt: 500,
          payout_type: 'advance',
          notes: 'Cash advance',
          created_by: 'u1',
          created_at: '2026-12-01T12:00:00Z',
        },
      ],
    });

    const payload = buildGoogleSheetMonthPayload({
      spreadsheetId: '1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA',
      monthLedger,
      employeeAccounts,
      syncedAtDhaka: '04 Dec 2026 04:50 PM',
    });

    expect(payload.sheetTitle).toBe('December 2026');
    expect(payload.dailyRowCount).toBe(1);
    expect(payload.employeeRowCount).toBe(1);
    for (const row of payload.values) {
      expect(row).toHaveLength(payload.columnCount);
    }

    // Header row is row index 4 (1-based Row 5)
    expect(payload.values[4].slice(0, 7)).toEqual([
      'Date',
      'Cash In (BDT)',
      'Today Sell (BDT)',
      'Bazar (BDT)',
      'Utility Total (BDT)',
      'Employ Total (BDT)',
      'Today Savings (BDT)',
    ]);
    // Daily data row: Today Sell = 520 + 5920 + 1000 (Daily Misc only; 200 water bill is from savings) + 2000 + 100 - 640 = 8900
    expect(payload.values[5].slice(0, 8)).toEqual([
      '2026-12-01',
      520,
      8900,
      5920,
      1200,
      2000,
      100,
      200,
    ]);
    // Totals row: Remaining Total Savings = 100 saved - 200 water bill = -100
    expect(payload.values[payload.totalsRowIndex - 1]?.[5]).toBe(2000);
    expect(payload.values[payload.totalsRowIndex - 1]?.[6]).toBe(-100);
  });

  it('embeds target spreadsheet ID and sync secret cleanly in generated Apps Script', () => {
    const script = buildAppsScriptTemplate({
      spreadsheetId: 'sheet-id-123',
      syncSecret: 'secret-abc-999',
    });
    expect(script).toContain("const SPREADSHEET_ID = 'sheet-id-123';");
    expect(script).toContain("const SYNC_SECRET = 'secret-abc-999';");
    expect(script).toContain('function doPost(e)');
    expect(script).toContain('SpreadsheetApp.openById');
  });
});
