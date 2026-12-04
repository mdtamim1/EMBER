import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildMonthlyFoldersSummary,
  buildSettlementMonthLedger,
  computeEmployeeAccountsForMonth,
  computeStaffAccountsForMonth,
  nonNegativeBdt,
  roundBdt,
  type ComputedSettlementMonth,
  type DailyMoneySettlementLike,
  type GoogleSheetsSyncClientStatus,
  type MonthlyFolderSummary,
  type PartnerStaffAccessItem,
  type ShopEmployeeAccountMonthlySummary,
  type ShopEmployeeLike,
  type StaffAccountMonthlySummary,
  type StaffPayoutLike,
} from '@/features/settlement';
import { loadAdminGoogleSheetsSyncStatus } from './google-sheets-sync';
import type { Database } from '@/types/database';

export interface SettlementAuditItem {
  id: string;
  actor_id: string | null;
  actor_name: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface MoneySettlementWorkspacePayload {
  selectedYear: number;
  selectedMonthKey: string;
  todayDhaka: string;
  viewerRole: 'admin' | 'staff';
  viewerCanEnterDailySettlement: boolean;
  monthlyFolders: MonthlyFolderSummary[];
  monthLedger: ComputedSettlementMonth;
  employeeAccounts: ShopEmployeeAccountMonthlySummary[];
  employeeOptions: Array<{ id: string; name: string; designation: string }>;
  partnerStaffAccessList: PartnerStaffAccessItem[];
  staffAccounts: StaffAccountMonthlySummary[];
  colleagueOptions: Array<{ id: string; name: string }>;
  recentAuditLogs: SettlementAuditItem[];
  googleSheetsSync: GoogleSheetsSyncClientStatus | null;
}

/**
 * Sums remaining accumulated shop savings (`today_savings - water - electricity - rent`)
 * across all settlement dates strictly prior to `beforeDateKey`.
 */
export async function loadPriorSavingsBalanceBeforeDate(
  db: SupabaseClient<Database>,
  beforeDateKey: string,
): Promise<number> {
  const { data } = await db
    .from('daily_money_settlements')
    .select('today_savings_bdt, water_bill_bdt, electricity_bill_bdt, shop_rent_bdt')
    .lt('settlement_date', beforeDateKey);

  let balance = 0;
  for (const row of data ?? []) {
    balance +=
      nonNegativeBdt(row.today_savings_bdt) -
      (nonNegativeBdt(row.water_bill_bdt) +
        nonNegativeBdt(row.electricity_bill_bdt) +
        nonNegativeBdt(row.shop_rent_bdt));
  }
  return roundBdt(balance);
}

export async function loadMoneySettlementWorkspace(
  db: SupabaseClient<Database>,
  params: {
    viewerId: string;
    viewerRole: 'admin' | 'staff';
    canEnterDailySettlement: boolean;
    monthKey: string;
    year: number;
    todayDhaka: string;
  },
): Promise<MoneySettlementWorkspacePayload> {
  const { viewerId, viewerRole, canEnterDailySettlement, monthKey, year, todayDhaka } = params;
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const monthStart = `${monthKey}-01`;

  const usersPromise =
    viewerRole === 'admin'
      ? db
          .from('users')
          .select('id, name, role, active, monthly_base_salary_bdt, can_enter_daily_settlement')
          .order('name')
      : db
          .from('users')
          .select('id, name, role, active, monthly_base_salary_bdt, can_enter_daily_settlement')
          .eq('id', viewerId);

  const profilesPromise = db
    .from('staff_public_profiles')
    .select('id, name, role, active')
    .eq('active', true)
    .order('name');

  const auditPromise =
    viewerRole === 'admin'
      ? db
          .from('audit_log')
          .select('*')
          .in('entity_type', [
            'daily_money_settlements',
            'money_staff_payouts',
            'settlement_permissions',
            'shop_employees',
            'google_sheets_sync_config',
          ])
          .order('created_at', { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] as Database['public']['Tables']['audit_log']['Row'][] });

  const sheetSyncPromise =
    viewerRole === 'admin' ? loadAdminGoogleSheetsSyncStatus(db) : Promise.resolve(null);

  const [
    yearRowsRes,
    selectedMonthExtraRes,
    priorYearLastRes,
    priorMonthLastRes,
    priorYearCarryInSavingsBdt,
    carryInSavingsBdt,
    payoutsRes,
    employeesRes,
    usersRes,
    profilesRes,
    auditRes,
    googleSheetsSync,
  ] = await Promise.all([
    db
      .from('daily_money_settlements')
      .select('*')
      .gte('settlement_date', yearStart)
      .lte('settlement_date', yearEnd)
      .order('settlement_date', { ascending: true }),
    monthKey.startsWith(`${year}-`)
      ? Promise.resolve({ data: [] as DailyMoneySettlementLike[] })
      : db
          .from('daily_money_settlements')
          .select('*')
          .eq('month_key', monthKey)
          .order('settlement_date', { ascending: true }),
    db
      .from('daily_money_settlements')
      .select('cash_in_bdt')
      .lt('settlement_date', yearStart)
      .order('settlement_date', { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from('daily_money_settlements')
      .select('cash_in_bdt')
      .lt('settlement_date', monthStart)
      .order('settlement_date', { ascending: false })
      .limit(1)
      .maybeSingle(),
    loadPriorSavingsBalanceBeforeDate(db, yearStart),
    loadPriorSavingsBalanceBeforeDate(db, monthStart),
    db
      .from('money_staff_payouts')
      .select('*')
      .eq('month_key', monthKey)
      .order('payout_date', { ascending: true })
      .order('created_at', { ascending: true }),
    db
      .from('shop_employees')
      .select('*')
      .order('active', { ascending: false })
      .order('name', { ascending: true }),
    usersPromise,
    profilesPromise,
    auditPromise,
    sheetSyncPromise,
  ]);

  const yearRows = (yearRowsRes.data ?? []) as DailyMoneySettlementLike[];
  const selectedMonthRows = monthKey.startsWith(`${year}-`)
    ? yearRows.filter((r) => r.month_key === monthKey)
    : ((selectedMonthExtraRes.data ?? []) as DailyMoneySettlementLike[]);

  const employeesList = (employeesRes.data ?? []) as ShopEmployeeLike[];
  const usersList = usersRes.data ?? [];
  const profilesList = profilesRes.data ?? [];

  const staffNameById = new Map<string, string>();
  for (const p of profilesList) staffNameById.set(p.id, p.name);
  for (const u of usersList) staffNameById.set(u.id, u.name);

  const employeeNameById = new Map<string, string>();
  for (const e of employeesList) employeeNameById.set(e.id, e.name);

  const rawPayouts = (payoutsRes.data ?? []) as StaffPayoutLike[];
  const enrichedPayouts: StaffPayoutLike[] = rawPayouts.map((p) => {
    const empName = p.employee_id ? employeeNameById.get(p.employee_id) : undefined;
    const staffName = p.staff_id ? staffNameById.get(p.staff_id) : undefined;
    return {
      ...p,
      employee_name: empName,
      staff_name: empName ?? staffName ?? 'Shop Employee',
    };
  });

  const priorYearCarryInBdt = priorYearLastRes.data
    ? nonNegativeBdt(priorYearLastRes.data.cash_in_bdt)
    : 0;
  const carryInFromPriorMonthBdt = priorMonthLastRes.data
    ? nonNegativeBdt(priorMonthLastRes.data.cash_in_bdt)
    : 0;

  const monthlyFolders = buildMonthlyFoldersSummary({
    year,
    rows: yearRows,
    priorYearCarryInBdt,
    priorYearCarryInSavingsBdt,
  });

  const monthLedger = buildSettlementMonthLedger({
    monthKey,
    rows: selectedMonthRows,
    payouts: enrichedPayouts,
    carryInFromPriorMonthBdt,
    carryInSavingsBdt,
  });

  const employeeAccounts = computeEmployeeAccountsForMonth({
    employees: employeesList,
    payoutsInMonth: enrichedPayouts,
  });

  const employeeOptions = employeesList
    .filter((e) => e.active)
    .map((e) => ({ id: e.id, name: e.name, designation: e.designation }));

  const partnerStaffAccessList: PartnerStaffAccessItem[] = usersList
    .filter((u) => u.role === 'staff')
    .map((u) => ({
      staffId: u.id,
      staffName: u.name,
      active: u.active,
      canEnterDailySettlement: Boolean(u.can_enter_daily_settlement),
    }));

  const staffAccounts = computeStaffAccountsForMonth({
    staff: usersList.map((u) => ({
      ...u,
      role: viewerRole === 'staff' ? 'staff' : u.role,
    })),
    payoutsInMonth: enrichedPayouts.filter((p) => !p.employee_id && Boolean(p.staff_id)),
  });

  const colleagueOptions =
    viewerRole === 'admin'
      ? usersList
          .filter((u) => u.active && u.role === 'staff')
          .map((u) => ({ id: u.id, name: u.name }))
      : profilesList
          .filter((p) => p.active && p.role === 'staff')
          .map((p) => ({ id: p.id, name: p.name }));

  const recentAuditLogs: SettlementAuditItem[] = (auditRes.data ?? []).map((row) => ({
    id: row.id,
    actor_id: row.actor_id,
    actor_name: (row.actor_id ? staffNameById.get(row.actor_id) : null) ?? 'Shop Owner',
    action: row.action,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    details:
      row.details && typeof row.details === 'object' && !Array.isArray(row.details)
        ? (row.details as Record<string, unknown>)
        : {},
    created_at: row.created_at,
  }));

  return {
    selectedYear: year,
    selectedMonthKey: monthKey,
    todayDhaka,
    viewerRole,
    viewerCanEnterDailySettlement: viewerRole === 'admin' || canEnterDailySettlement,
    monthlyFolders,
    monthLedger,
    employeeAccounts,
    employeeOptions,
    partnerStaffAccessList,
    staffAccounts,
    colleagueOptions,
    recentAuditLogs,
    googleSheetsSync,
  };
}
