import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toDhakaDateKey } from '@/server/time';

const IDS = {
  admin: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01',
  staffA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02',
  staffB: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa03',
};

type DbRow = Record<string, unknown>;

function createSettlementMockDb() {
  const tables: Record<string, DbRow[]> = {
    users: [
      {
        id: IDS.admin,
        name: 'Shop Owner',
        role: 'admin',
        active: true,
        monthly_base_salary_bdt: 0,
        can_enter_daily_settlement: true,
      },
      {
        id: IDS.staffA,
        name: 'Md Jisan',
        role: 'staff',
        active: true,
        monthly_base_salary_bdt: 12000,
        can_enter_daily_settlement: false,
      },
      {
        id: IDS.staffB,
        name: 'Nadia Islam',
        role: 'staff',
        active: true,
        monthly_base_salary_bdt: 10000,
        can_enter_daily_settlement: false,
      },
    ],
    staff_public_profiles: [
      { id: IDS.admin, name: 'Shop Owner', role: 'admin', active: true },
      { id: IDS.staffA, name: 'Md Jisan', role: 'staff', active: true },
      { id: IDS.staffB, name: 'Nadia Islam', role: 'staff', active: true },
    ],
    daily_money_settlements: [],
    money_staff_payouts: [],
    shop_employees: [],
    google_sheets_sync_config: [
      {
        id: 1,
        enabled: false,
        spreadsheet_id: '1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA',
        spreadsheet_url:
          'https://docs.google.com/spreadsheets/d/1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA/edit',
        webhook_url: '',
        sync_secret: 'test-secret-001',
        service_account_json: '',
        last_synced_at: null,
        last_synced_month: '',
        last_sync_status: 'not_configured',
        last_sync_error: '',
      },
    ],
    notifications: [],
    audit_log: [],
  };

  const recomputeEmployPayouts = (date: string) => {
    const settlement = tables.daily_money_settlements.find((r) => r.settlement_date === date);
    if (!settlement) return;
    const sum = tables.money_staff_payouts
      .filter((p) => p.payout_date === date)
      .reduce((acc, p) => acc + Number(p.amount_bdt ?? 0), 0);
    settlement.employ_payouts_bdt = sum;
    settlement.employ_total_bdt = Number(settlement.employ_misc_bdt ?? 0) + sum;
    settlement.utility_total_bdt =
      Number(settlement.daily_utility_bdt ?? 0) +
      Number(settlement.water_bill_bdt ?? 0) +
      Number(settlement.electricity_bill_bdt ?? 0) +
      Number(settlement.shop_rent_bdt ?? 0);
  };

  const from = (tableName: string) => {
    let mode: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let payloadData: DbRow | DbRow[] | null = null;
    const predicates: Array<(row: DbRow) => boolean> = [];
    const orders: Array<{ col: string; ascending: boolean }> = [];
    let limitCount: number | null = null;

    const execute = () => {
      const list = tables[tableName] ?? [];
      const matches = (row: DbRow) => predicates.every((fn) => fn(row));

      if (mode === 'insert') {
        const items = Array.isArray(payloadData) ? payloadData : [payloadData ?? {}];
        const inserted = items.map((item) => {
          const now = new Date().toISOString();
          const record: DbRow = {
            id: (item.id as string | undefined) ?? crypto.randomUUID(),
            created_at: now,
            updated_at: now,
            ...item,
          };

          if (tableName === 'money_staff_payouts') {
            const pDate = String(record.payout_date);
            let settlement = tables.daily_money_settlements.find(
              (s) => s.settlement_date === pDate,
            );
            if (!settlement) {
              settlement = {
                id: crypto.randomUUID(),
                settlement_date: pDate,
                month_key: pDate.slice(0, 7),
                cash_in_bdt: 0,
                opening_cash_override_bdt: null,
                bazar_bdt: 0,
                daily_utility_bdt: 0,
                water_bill_bdt: 0,
                electricity_bill_bdt: 0,
                shop_rent_bdt: 0,
                utility_total_bdt: 0,
                employ_misc_bdt: 0,
                employ_payouts_bdt: 0,
                employ_total_bdt: 0,
                today_savings_bdt: 0,
                notes: '',
                bill_notes: '',
                entered_by_role: 'admin',
                is_admin_verified: false,
                verified_by: null,
                verified_at: null,
                created_by: record.created_by ?? null,
                updated_by: record.created_by ?? null,
                created_at: now,
                updated_at: now,
              };
              tables.daily_money_settlements.push(settlement);
            }
            record.settlement_id = settlement.id;
            list.push(record);
            recomputeEmployPayouts(pDate);
            return { ...record };
          }

          list.push(record);
          return { ...record };
        });
        return { data: inserted, error: null };
      }

      if (mode === 'upsert') {
        const item = (Array.isArray(payloadData) ? payloadData[0] : payloadData) ?? {};
        const now = new Date().toISOString();
        if (tableName === 'google_sheets_sync_config') {
          const idVal = Number(item.id ?? 1);
          const existing = list.find((r) => Number(r.id) === idVal);
          if (existing) {
            Object.assign(existing, item, { updated_at: now });
            return { data: [{ ...existing }], error: null };
          }
          const rec: DbRow = { id: idVal, created_at: now, updated_at: now, ...item };
          list.push(rec);
          return { data: [{ ...rec }], error: null };
        }
        const dateKey = String(item.settlement_date);
        const existing = list.find((r) => r.settlement_date === dateKey);
        if (existing) {
          Object.assign(existing, item, { updated_at: now });
          recomputeEmployPayouts(dateKey);
          return { data: [{ ...existing }], error: null };
        }
        const record: DbRow = {
          id: crypto.randomUUID(),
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
          verified_by: null,
          verified_at: null,
          created_at: now,
          updated_at: now,
          ...item,
        };
        list.push(record);
        recomputeEmployPayouts(dateKey);
        return { data: [{ ...record }], error: null };
      }

      if (mode === 'update') {
        const updated: DbRow[] = [];
        for (const row of list) {
          if (matches(row)) {
            const prevDate = row.payout_date ? String(row.payout_date) : null;
            Object.assign(row, payloadData, { updated_at: new Date().toISOString() });
            if (tableName === 'money_staff_payouts') {
              if (prevDate) recomputeEmployPayouts(prevDate);
              recomputeEmployPayouts(String(row.payout_date));
            }
            updated.push({ ...row });
          }
        }
        return { data: updated, error: null };
      }

      if (mode === 'delete') {
        const kept: DbRow[] = [];
        const deleted: DbRow[] = [];
        for (const row of list) {
          if (matches(row)) deleted.push(row);
          else kept.push(row);
        }
        tables[tableName] = kept;
        if (tableName === 'money_staff_payouts') {
          for (const d of deleted) recomputeEmployPayouts(String(d.payout_date));
        }
        return { data: deleted, error: null };
      }

      let rows = list.filter(matches).map((r) => ({ ...r }));
      for (const ord of [...orders].reverse()) {
        rows.sort((a, b) => {
          const va = String(a[ord.col] ?? '');
          const vb = String(b[ord.col] ?? '');
          return ord.ascending ? va.localeCompare(vb) : vb.localeCompare(va);
        });
      }
      if (limitCount !== null) rows = rows.slice(0, limitCount);
      return { data: rows, error: null };
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      insert(data: DbRow | DbRow[]) {
        mode = 'insert';
        payloadData = data;
        return builder;
      },
      upsert(data: DbRow | DbRow[]) {
        mode = 'upsert';
        payloadData = data;
        return builder;
      },
      update(patch: DbRow) {
        mode = 'update';
        payloadData = patch;
        return builder;
      },
      delete() {
        mode = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        predicates.push((row) => row[col] === val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        predicates.push((row) => vals.includes(row[col]));
        return builder;
      },
      lt(col: string, val: string | number) {
        predicates.push((row) => String(row[col] ?? '') < String(val));
        return builder;
      },
      gte(col: string, val: string | number) {
        predicates.push((row) => String(row[col] ?? '') >= String(val));
        return builder;
      },
      lte(col: string, val: string | number) {
        predicates.push((row) => String(row[col] ?? '') <= String(val));
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orders.push({ col, ascending: opts?.ascending ?? true });
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      async single() {
        const res = execute();
        if (!res.data[0]) return { data: null, error: { message: 'Not found' } };
        return { data: res.data[0], error: null };
      },
      async maybeSingle() {
        const res = execute();
        return { data: res.data[0] ?? null, error: null };
      },
      then(onFulfilled?: (val: { data: DbRow[]; error: null }) => unknown) {
        return Promise.resolve(execute()).then(onFulfilled);
      },
    };
    return builder;
  };

  return { tables, client: { from } };
}

const mockState = vi.hoisted(() => ({
  db: null as ReturnType<typeof createSettlementMockDb> | null,
  currentUserId: '' as string,
}));

vi.mock('@/server/attendance-service', () => ({
  getAdminOrSessionClient: async () => mockState.db!.client,
}));

vi.mock('@/server/auth', () => ({
  requireApiAuth: async (requiredRole?: 'admin' | 'staff') => {
    const user = mockState.db!.tables.users.find((u) => u.id === mockState.currentUserId);
    if (!user) return { ok: false, status: 401, error: 'Auth required' };
    if (requiredRole === 'admin' && user.role !== 'admin') {
      return { ok: false, status: 403, error: 'Admin required' };
    }
    return {
      ok: true,
      session: {
        userId: user.id,
        role: user.role,
        profile: { ...user },
        profileSynced: true,
      },
    };
  },
}));

import { GET as getSettlement, POST as postSettlement } from '@/app/api/settlement/route';

function makePost(body: unknown) {
  return new Request('http://localhost:3000/api/settlement', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Money Settlement & Business Audit E2E Workflow', () => {
  const todayDhaka = toDhakaDateKey(new Date());
  const yesterdayDate = toDhakaDateKey(new Date(Date.now() - 86_400_000));

  beforeEach(() => {
    mockState.db = createSettlementMockDb();
    mockState.currentUserId = IDS.admin;
  });

  it('enforces staff view-only mode, allows delegated Leave Mode entry ONLY on todayDhaka, tracks bills + employee salary, and locks past dates', async () => {
    // 1. Seed yesterday's closing Cash In = 2000 by Admin
    const seedYesterday = await postSettlement(
      makePost({
        action: 'upsert_daily',
        settlementDate: yesterdayDate,
        cashInBdt: 2000,
        bazarBdt: 3000,
        dailyUtilityBdt: 200,
        waterBillBdt: 500,
        electricityBillBdt: 0,
        shopRentBdt: 0,
        employMiscBdt: 0,
        todaySavingsBdt: 1000,
        notes: 'Yesterday closed cleanly',
      }),
    );
    expect(seedYesterday.status).toBe(200);

    // 1b. Admin creates separate salaried Shop Employee (Kormocari: Karim Mia, base 12000)
    const createEmp = await postSettlement(
      makePost({
        action: 'create_shop_employee',
        name: 'Karim Mia',
        designation: 'Helper',
        phone: '01711111111',
        monthlyBaseSalaryBdt: 12000,
      }),
    );
    expect(createEmp.status).toBe(200);
    const { employee } = await createEmp.json();
    const empId = String(employee.id);

    // 2. Non-delegated Staff A tries to enter today's settlement -> blocked 403 (View Mode Only)
    mockState.currentUserId = IDS.staffA;
    const blockedViewOnly = await postSettlement(
      makePost({
        action: 'upsert_daily',
        settlementDate: todayDhaka,
        cashInBdt: 5000,
        bazarBdt: 4000,
        dailyUtilityBdt: 300,
        waterBillBdt: 0,
        electricityBillBdt: 0,
        shopRentBdt: 0,
        employMiscBdt: 0,
        todaySavingsBdt: 2000,
      }),
    );
    expect(blockedViewOnly.status).toBe(403);

    // 3. Admin grants Leave Mode access to Staff A
    mockState.currentUserId = IDS.admin;
    const grantRes = await postSettlement(
      makePost({
        action: 'set_staff_salary_and_access',
        staffId: IDS.staffA,
        canEnterDailySettlement: true,
      }),
    );
    expect(grantRes.status).toBe(200);

    // 4. Delegated Staff A tries to edit yesterday -> MUST BE BLOCKED 403
    mockState.currentUserId = IDS.staffA;
    const blockedPastEdit = await postSettlement(
      makePost({
        action: 'upsert_daily',
        settlementDate: yesterdayDate,
        cashInBdt: 9999,
        bazarBdt: 0,
        dailyUtilityBdt: 0,
        waterBillBdt: 0,
        electricityBillBdt: 0,
        shopRentBdt: 0,
        employMiscBdt: 0,
        todaySavingsBdt: 0,
      }),
    );
    expect(blockedPastEdit.status).toBe(403);

    // 5. Delegated Staff Partner A submits today's settlement + records 1000 BDT advance given to Shop Employee Karim Mia
    const staffSaveToday = await postSettlement(
      makePost({
        action: 'upsert_daily',
        settlementDate: todayDhaka,
        cashInBdt: 6000,
        bazarBdt: 4000,
        dailyUtilityBdt: 500,
        waterBillBdt: 0,
        electricityBillBdt: 0,
        shopRentBdt: 0,
        employMiscBdt: 0,
        todaySavingsBdt: 2500,
        notes: 'Admin on leave, entered by duty partner',
        inlinePayout: {
          employeeId: empId,
          amountBdt: 1000,
          payoutType: 'advance',
          notes: 'Took 1000 from cash drawer',
        },
      }),
    );
    expect(staffSaveToday.status).toBe(200);

    // 6. Admin adds Current Bill (1200) + Dokan Vara (10000) and pays remaining month-end salary (11000) to Karim Mia on todayDhaka
    mockState.currentUserId = IDS.admin;
    const billRes = await postSettlement(
      makePost({
        action: 'update_utility_bill',
        settlementDate: todayDhaka,
        electricityBillBdt: 1200,
        shopRentBdt: 10000,
        billNotes: 'DESCO + December Shop Rent',
      }),
    );
    expect(billRes.status).toBe(200);

    const salaryRes = await postSettlement(
      makePost({
        action: 'record_staff_payout',
        payoutDate: todayDhaka,
        employeeId: empId,
        amountBdt: 11000,
        payoutType: 'salary',
        notes: 'Month-end salary close',
      }),
    );
    expect(salaryRes.status).toBe(200);

    // 7. Admin verifies/locks today's settlement -> Staff A can no longer edit today!
    const verifyRes = await postSettlement(
      makePost({
        action: 'verify_settlement_day',
        settlementDate: todayDhaka,
        verified: true,
      }),
    );
    expect(verifyRes.status).toBe(200);

    mockState.currentUserId = IDS.staffA;
    const blockedAfterVerify = await postSettlement(
      makePost({
        action: 'upsert_daily',
        settlementDate: todayDhaka,
        cashInBdt: 7000,
        bazarBdt: 4000,
        dailyUtilityBdt: 500,
        waterBillBdt: 0,
        electricityBillBdt: 1200,
        shopRentBdt: 10000,
        employMiscBdt: 0,
        todaySavingsBdt: 2500,
      }),
    );
    expect(blockedAfterVerify.status).toBe(403);

    // 8. Verify GET /api/settlement from Staff A perspective:
    // Cash In (6000) + Bazar (4000) + Daily Misc Utility (500) + Employ (1000+11000=12000) + Savings (2500) - Prev Cash (2000) = 23000 Today Sell
    // Specific Bills across yesterday (500 water) + today (1200 electric + 10000 rent = 11200) deduct directly from Total Savings:
    // Net Total Savings = (1000 + 2500 saved) - (500 + 1200 + 10000 bills) = -8200 (independent of month boundary)
    const monthKey = todayDhaka.slice(0, 7);
    const sameMonth = yesterdayDate.slice(0, 7) === monthKey;
    const staffGet = await getSettlement(
      new Request(`http://localhost:3000/api/settlement?month=${monthKey}`),
    );
    expect(staffGet.status).toBe(200);
    const { workspace } = await staffGet.json();
    const todayComputed = workspace.monthLedger.days.find(
      (d: { settlementDate: string }) => d.settlementDate === todayDhaka,
    );
    expect(todayComputed.prevCashBdt).toBe(2000);
    expect(todayComputed.utilityTotalBdt).toBe(11700);
    expect(todayComputed.specificBillsTotalBdt).toBe(11200);
    expect(todayComputed.employTotalBdt).toBe(12000);
    expect(todayComputed.todaySellBdt).toBe(23000);
    expect(workspace.monthLedger.totals.grossTodaySavingsBdt).toBe(sameMonth ? 3500 : 2500);
    expect(workspace.monthLedger.totals.totalSpecificBillsBdt).toBe(sameMonth ? 11700 : 11200);
    expect(workspace.monthLedger.totals.totalSavingsBdt).toBe(-8200);
    expect(workspace.employeeAccounts).toHaveLength(1);
    expect(workspace.employeeAccounts[0].employeeName).toBe('Karim Mia');
    expect(workspace.employeeAccounts[0].advancesAndAllowancesBdt).toBe(1000);
    expect(workspace.employeeAccounts[0].salaryPaidBdt).toBe(11000);
    expect(workspace.employeeAccounts[0].totalReceivedBdt).toBe(12000);
    expect(workspace.employeeAccounts[0].remainingSalaryDueBdt).toBe(0);
    expect(workspace.recentAuditLogs).toEqual([]); // Hidden from staff
    expect(workspace.googleSheetsSync).toBeNull(); // Webhook secret hidden from staff
  });

  it('automatically syncs Admin daily settlements to configured Google Spreadsheet webhook', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          ok: true,
          sheetTitle: 'December 2026',
          rowsWritten: 8,
        }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      mockState.currentUserId = IDS.staffA;
      const staffBlockedCfg = await postSettlement(
        makePost({
          action: 'configure_google_sheets',
          spreadsheetInput:
            'https://docs.google.com/spreadsheets/d/1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA/edit',
          webhookUrl: 'https://script.google.com/macros/s/test-deploy/exec',
          enabled: true,
        }),
      );
      expect(staffBlockedCfg.status).toBe(403);

      mockState.currentUserId = IDS.admin;
      const todayDhaka = toDhakaDateKey(new Date());
      const monthKey = todayDhaka.slice(0, 7);

      const cfgRes = await postSettlement(
        makePost({
          action: 'configure_google_sheets',
          spreadsheetInput:
            'https://docs.google.com/spreadsheets/d/1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA/edit',
          webhookUrl: 'https://script.google.com/macros/s/test-deploy/exec',
          enabled: true,
          syncMonths: [monthKey],
        }),
      );
      expect(cfgRes.status).toBe(200);
      const cfgBody = await cfgRes.json();
      expect(cfgBody.googleSheetsSync.enabled).toBe(true);
      expect(cfgBody.syncResults[0].synced).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // Saving a new daily hishab from Admin triggers automatic sync
      const saveRes = await postSettlement(
        makePost({
          action: 'upsert_daily',
          settlementDate: todayDhaka,
          cashInBdt: 1500,
          bazarBdt: 4000,
          dailyUtilityBdt: 1000,
          waterBillBdt: 0,
          electricityBillBdt: 0,
          shopRentBdt: 0,
          employMiscBdt: 1200,
          todaySavingsBdt: 300,
          notes: 'Live sync check',
        }),
      );
      expect(saveRes.status).toBe(200);
      const saveBody = await saveRes.json();
      expect(saveBody.sheetSync.synced).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const lastCall = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
      expect(lastCall[0]).toBe('https://script.google.com/macros/s/test-deploy/exec');
      const sentBody = JSON.parse(String(lastCall[1].body));
      expect(sentBody.secret).toBe('test-secret-001');
      expect(sentBody.monthKey).toBe(monthKey);
      expect(sentBody.values.some((r: unknown[]) => r[0] === todayDhaka && r[1] === 1500)).toBe(
        true,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
