import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildMonthlyFoldersSummary,
  buildSettlementMonthLedger,
  computeStaffAccountsForMonth,
  nonNegativeBdt,
  type ComputedSettlementMonth,
  type DailyMoneySettlementLike,
  type MonthlyFolderSummary,
  type StaffAccountMonthlySummary,
  type StaffPayoutLike,
} from '@/features/settlement';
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
  staffAccounts: StaffAccountMonthlySummary[];
  colleagueOptions: Array<{ id: string; name: string }>;
  recentAuditLogs: SettlementAuditItem[];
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

  const payoutsQuery =
    viewerRole === 'admin'
      ? db
          .from('money_staff_payouts')
          .select('*')
          .eq('month_key', monthKey)
          .order('payout_date', { ascending: true })
          .order('created_at', { ascending: true })
      : db
          .from('money_staff_payouts')
          .select('*')
          .eq('month_key', monthKey)
          .eq('staff_id', viewerId)
          .order('payout_date', { ascending: true })
          .order('created_at', { ascending: true });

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

  const profilesPromise =
    viewerRole === 'admin' || canEnterDailySettlement
      ? db
          .from('staff_public_profiles')
          .select('id, name, role, active')
          .eq('active', true)
          .order('name')
      : Promise.resolve({
          data: [] as Array<{ id: string; name: string; role: string; active: boolean }>,
        });

  const auditPromise =
    viewerRole === 'admin'
      ? db
          .from('audit_log')
          .select('*')
          .in('entity_type', [
            'daily_money_settlements',
            'money_staff_payouts',
            'settlement_permissions',
          ])
          .order('created_at', { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] as Database['public']['Tables']['audit_log']['Row'][] });

  const [
    yearRowsRes,
    selectedMonthExtraRes,
    priorYearLastRes,
    priorMonthLastRes,
    payoutsRes,
    usersRes,
    profilesRes,
    auditRes,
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
    payoutsQuery,
    usersPromise,
    profilesPromise,
    auditPromise,
  ]);

  const yearRows = (yearRowsRes.data ?? []) as DailyMoneySettlementLike[];
  const selectedMonthRows = monthKey.startsWith(`${year}-`)
    ? yearRows.filter((r) => r.month_key === monthKey)
    : ((selectedMonthExtraRes.data ?? []) as DailyMoneySettlementLike[]);

  const usersList = usersRes.data ?? [];
  const profilesList = profilesRes.data ?? [];
  const nameById = new Map<string, string>();
  for (const p of profilesList) nameById.set(p.id, p.name);
  for (const u of usersList) nameById.set(u.id, u.name);

  const rawPayouts = (payoutsRes.data ?? []) as StaffPayoutLike[];
  const enrichedPayouts: StaffPayoutLike[] = rawPayouts.map((p) => ({
    ...p,
    staff_name: nameById.get(p.staff_id) ?? 'Staff Member',
  }));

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
  });

  const monthLedger = buildSettlementMonthLedger({
    monthKey,
    rows: selectedMonthRows,
    payouts: enrichedPayouts,
    carryInFromPriorMonthBdt,
  });

  const staffAccounts = computeStaffAccountsForMonth({
    staff: usersList.map((u) => ({
      ...u,
      role: viewerRole === 'staff' ? 'staff' : u.role,
    })),
    payoutsInMonth: enrichedPayouts,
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
    actor_name: (row.actor_id ? nameById.get(row.actor_id) : null) ?? 'Shop Owner',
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
    staffAccounts,
    colleagueOptions,
    recentAuditLogs,
  };
}
