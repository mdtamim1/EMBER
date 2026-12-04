import { formatInTimeZone } from 'date-fns-tz';
import { SHOP_TIMEZONE } from '@/lib/constants';

export type PayoutType = 'advance' | 'salary' | 'daily_allowance' | 'bonus' | 'other';

export interface DailyMoneySettlementLike {
  id: string;
  settlement_date: string;
  month_key: string;
  cash_in_bdt: number | string;
  opening_cash_override_bdt: number | string | null;
  bazar_bdt: number | string;
  daily_utility_bdt: number | string;
  water_bill_bdt: number | string;
  electricity_bill_bdt: number | string;
  shop_rent_bdt: number | string;
  utility_total_bdt?: number | string;
  employ_misc_bdt: number | string;
  employ_payouts_bdt: number | string;
  employ_total_bdt?: number | string;
  today_savings_bdt: number | string;
  notes: string;
  bill_notes: string;
  entered_by_role: string;
  is_admin_verified: boolean;
  verified_at: string | null;
  created_by: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface StaffPayoutLike {
  id: string;
  settlement_id: string | null;
  payout_date: string;
  month_key: string;
  staff_id: string | null;
  employee_id?: string | null;
  staff_name?: string;
  employee_name?: string;
  amount_bdt: number | string;
  payout_type: string;
  notes: string;
  created_by: string | null;
  created_at: string;
}

export interface ShopEmployeeLike {
  id: string;
  name: string;
  phone: string;
  designation: string;
  monthly_base_salary_bdt: number | string;
  active: boolean;
}

export interface ShopEmployeeAccountMonthlySummary {
  employeeId: string;
  employeeName: string;
  phone: string;
  designation: string;
  active: boolean;
  monthlyBaseSalaryBdt: number;
  advancesAndAllowancesBdt: number;
  salaryPaidBdt: number;
  totalReceivedBdt: number;
  remainingSalaryDueBdt: number;
  overpaidBdt: number;
  payouts: StaffPayoutLike[];
}

export interface PartnerStaffAccessItem {
  staffId: string;
  staffName: string;
  active: boolean;
  canEnterDailySettlement: boolean;
}

export interface ComputedSettlementDay {
  id: string;
  settlementDate: string;
  monthKey: string;
  prevCashBdt: number;
  hasCustomOpeningOverride: boolean;
  openingCashOverrideBdt: number | null;
  cashInBdt: number;
  todaySellBdt: number;
  bazarBdt: number;
  dailyUtilityBdt: number;
  waterBillBdt: number;
  electricityBillBdt: number;
  shopRentBdt: number;
  specificBillsTotalBdt: number;
  utilityTotalBdt: number;
  employMiscBdt: number;
  employPayoutsBdt: number;
  employTotalBdt: number;
  todaySavingsBdt: number;
  netSavingsDeltaBdt: number;
  totalExpensesBdt: number;
  operatingSurplusBdt: number;
  hasNegativeSellWarning: boolean;
  notes: string;
  billNotes: string;
  enteredByRole: 'admin' | 'staff';
  isAdminVerified: boolean;
  verifiedAt: string | null;
  updatedAt: string;
  payouts: StaffPayoutLike[];
}

export interface ComputedSettlementTotals {
  daysLogged: number;
  openingCashBdt: number;
  closingCashInBdt: number;
  totalSellBdt: number;
  totalBazarBdt: number;
  totalDailyUtilityBdt: number;
  totalWaterBillBdt: number;
  totalElectricityBillBdt: number;
  totalShopRentBdt: number;
  totalSpecificBillsBdt: number;
  totalUtilityBdt: number;
  totalEmployBdt: number;
  grossTodaySavingsBdt: number;
  monthNetSavingsBdt: number;
  carryInSavingsBdt: number;
  totalSavingsBdt: number;
  totalExpensesBdt: number;
  operatingNetProfitBdt: number;
  operatingMarginPct: number;
  averageDailySellBdt: number;
  negativeSellDaysCount: number;
}

export interface ComputedSettlementMonth {
  monthKey: string;
  monthLabel: string;
  carryInFromPriorMonthBdt: number;
  carryInSavingsBdt: number;
  days: ComputedSettlementDay[];
  totals: ComputedSettlementTotals;
  auditHealth: {
    verifiedDaysCount: number;
    pendingVerifyDaysCount: number;
    staffEnteredDaysCount: number;
    overrideDays: string[];
    hasAnomalies: boolean;
  };
}

export interface MonthlyFolderSummary {
  monthKey: string;
  monthNumber: number;
  monthShort: string;
  monthName: string;
  daysLogged: number;
  totalSellBdt: number;
  totalExpensesBdt: number;
  totalBillsBdt: number;
  totalEmployBdt: number;
  monthNetSavingsBdt: number;
  totalSavingsBdt: number;
  closingSavingsBdt: number;
  closingCashInBdt: number;
  verifiedDaysCount: number;
}

export interface StaffAccountMonthlySummary {
  staffId: string;
  staffName: string;
  active: boolean;
  monthlyBaseSalaryBdt: number;
  advancesAndAllowancesBdt: number;
  salaryPaidBdt: number;
  totalReceivedBdt: number;
  remainingSalaryDueBdt: number;
  overpaidBdt: number;
  canEnterDailySettlement: boolean;
  payouts: StaffPayoutLike[];
}

export function roundBdt(value: unknown): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : 0;
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100) / 100;
}

export function nonNegativeBdt(value: unknown): number {
  return Math.max(0, roundBdt(value));
}

export function formatBdt(amount: number): string {
  const clean = roundBdt(amount);
  const abs = Math.abs(clean);
  const hasDecimals = Math.abs(abs - Math.round(abs)) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${clean < 0 ? '-' : ''}৳${formatted}`;
}

export function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return monthKey;
  return formatInTimeZone(new Date(`${monthKey}-01T12:00:00+06:00`), SHOP_TIMEZONE, 'MMMM yyyy');
}

export function calculateTodaySell(input: {
  prevCashBdt: number;
  cashInBdt: number;
  bazarBdt: number;
  dailyUtilityBdt: number;
  waterBillBdt: number;
  electricityBillBdt: number;
  shopRentBdt: number;
  employTotalBdt: number;
  todaySavingsBdt: number;
}): {
  utilityTotalBdt: number;
  specificBillsTotalBdt: number;
  totalExpensesBdt: number;
  todaySellBdt: number;
  hasNegativeSellWarning: boolean;
} {
  const prevCash = nonNegativeBdt(input.prevCashBdt);
  const cashIn = nonNegativeBdt(input.cashInBdt);
  const bazar = nonNegativeBdt(input.bazarBdt);
  const dailyUtility = nonNegativeBdt(input.dailyUtilityBdt);
  const specificBillsTotal = roundBdt(
    nonNegativeBdt(input.waterBillBdt) +
      nonNegativeBdt(input.electricityBillBdt) +
      nonNegativeBdt(input.shopRentBdt),
  );
  const utilityTotal = roundBdt(dailyUtility + specificBillsTotal);
  const employTotal = nonNegativeBdt(input.employTotalBdt);
  const todaySavings = nonNegativeBdt(input.todaySavingsBdt);
  const totalExpenses = roundBdt(bazar + utilityTotal + employTotal);

  // Core cash drawer conservation equation:
  // Prev Cash + Today Sell = Cash In + Bazar + Daily Utility + Employ + Today Savings
  // Fixed bills (Pani + Current + Dokan Vara) are paid out of Total Savings separately.
  const todaySell = roundBdt(cashIn + bazar + dailyUtility + employTotal + todaySavings - prevCash);
  return {
    utilityTotalBdt: utilityTotal,
    specificBillsTotalBdt: specificBillsTotal,
    totalExpensesBdt: totalExpenses,
    todaySellBdt: todaySell,
    hasNegativeSellWarning: todaySell < 0,
  };
}

export function buildSettlementMonthLedger(params: {
  monthKey: string;
  rows: DailyMoneySettlementLike[];
  payouts?: StaffPayoutLike[];
  carryInFromPriorMonthBdt?: number;
  carryInSavingsBdt?: number;
}): ComputedSettlementMonth {
  const { monthKey, payouts = [], carryInFromPriorMonthBdt = 0, carryInSavingsBdt = 0 } = params;
  const sortedRows = [...params.rows]
    .filter((r) => r.month_key === monthKey || r.settlement_date.startsWith(`${monthKey}-`))
    .sort((a, b) => a.settlement_date.localeCompare(b.settlement_date));

  const payoutsByDate = new Map<string, StaffPayoutLike[]>();
  for (const payout of payouts) {
    const bucket = payoutsByDate.get(payout.payout_date) ?? [];
    bucket.push(payout);
    payoutsByDate.set(payout.payout_date, bucket);
  }

  let runningPrevCash = nonNegativeBdt(carryInFromPriorMonthBdt);
  const overrideDays: string[] = [];
  const days: ComputedSettlementDay[] = [];

  for (const row of sortedRows) {
    const hasCustomOpeningOverride = row.opening_cash_override_bdt !== null;
    const prevCashBdt = hasCustomOpeningOverride
      ? nonNegativeBdt(row.opening_cash_override_bdt)
      : runningPrevCash;

    if (hasCustomOpeningOverride) {
      overrideDays.push(row.settlement_date);
    }

    const dayPayouts = (payoutsByDate.get(row.settlement_date) ?? []).sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    );
    const payoutsSumFromRows = roundBdt(
      dayPayouts.reduce((acc, item) => acc + nonNegativeBdt(item.amount_bdt), 0),
    );
    const dbPayoutsTotal = nonNegativeBdt(row.employ_payouts_bdt);
    const employMiscBdt = nonNegativeBdt(row.employ_misc_bdt);
    // Keep shop total accurate even when Staff View passes only own itemized payouts for privacy
    const employPayoutsBdt = dbPayoutsTotal > 0 ? dbPayoutsTotal : payoutsSumFromRows;
    const employTotalBdt = roundBdt(employMiscBdt + employPayoutsBdt);

    const cashInBdt = nonNegativeBdt(row.cash_in_bdt);
    const bazarBdt = nonNegativeBdt(row.bazar_bdt);
    const dailyUtilityBdt = nonNegativeBdt(row.daily_utility_bdt);
    const waterBillBdt = nonNegativeBdt(row.water_bill_bdt);
    const electricityBillBdt = nonNegativeBdt(row.electricity_bill_bdt);
    const shopRentBdt = nonNegativeBdt(row.shop_rent_bdt);
    const todaySavingsBdt = nonNegativeBdt(row.today_savings_bdt);

    const calc = calculateTodaySell({
      prevCashBdt,
      cashInBdt,
      bazarBdt,
      dailyUtilityBdt,
      waterBillBdt,
      electricityBillBdt,
      shopRentBdt,
      employTotalBdt,
      todaySavingsBdt,
    });

    const dayRecord: ComputedSettlementDay = {
      id: row.id,
      settlementDate: row.settlement_date,
      monthKey,
      prevCashBdt,
      hasCustomOpeningOverride,
      openingCashOverrideBdt: hasCustomOpeningOverride
        ? nonNegativeBdt(row.opening_cash_override_bdt)
        : null,
      cashInBdt,
      todaySellBdt: calc.todaySellBdt,
      bazarBdt,
      dailyUtilityBdt,
      waterBillBdt,
      electricityBillBdt,
      shopRentBdt,
      specificBillsTotalBdt: calc.specificBillsTotalBdt,
      utilityTotalBdt: calc.utilityTotalBdt,
      employMiscBdt,
      employPayoutsBdt,
      employTotalBdt,
      todaySavingsBdt,
      netSavingsDeltaBdt: roundBdt(todaySavingsBdt - calc.specificBillsTotalBdt),
      totalExpensesBdt: calc.totalExpensesBdt,
      operatingSurplusBdt: roundBdt(calc.todaySellBdt - calc.totalExpensesBdt),
      hasNegativeSellWarning: calc.hasNegativeSellWarning,
      notes: row.notes ?? '',
      billNotes: row.bill_notes ?? '',
      enteredByRole: row.entered_by_role === 'staff' ? 'staff' : 'admin',
      isAdminVerified: Boolean(row.is_admin_verified),
      verifiedAt: row.verified_at,
      updatedAt: row.updated_at,
      payouts: dayPayouts,
    };

    days.push(dayRecord);
    runningPrevCash = cashInBdt;
  }

  let totalSell = 0;
  let totalBazar = 0;
  let totalDailyUtility = 0;
  let totalWaterBill = 0;
  let totalElectricityBill = 0;
  let totalShopRent = 0;
  let totalUtility = 0;
  let totalEmploy = 0;
  let totalSavings = 0;
  let totalExpenses = 0;
  let negativeSellDaysCount = 0;
  let verifiedDaysCount = 0;
  let staffEnteredDaysCount = 0;

  for (const d of days) {
    totalSell += d.todaySellBdt;
    totalBazar += d.bazarBdt;
    totalDailyUtility += d.dailyUtilityBdt;
    totalWaterBill += d.waterBillBdt;
    totalElectricityBill += d.electricityBillBdt;
    totalShopRent += d.shopRentBdt;
    totalUtility += d.utilityTotalBdt;
    totalEmploy += d.employTotalBdt;
    totalSavings += d.todaySavingsBdt;
    totalExpenses += d.totalExpensesBdt;
    if (d.hasNegativeSellWarning) negativeSellDaysCount += 1;
    if (d.isAdminVerified) verifiedDaysCount += 1;
    if (d.enteredByRole === 'staff') staffEnteredDaysCount += 1;
  }

  const openingCashBdt =
    days.length > 0 ? days[0]!.prevCashBdt : nonNegativeBdt(carryInFromPriorMonthBdt);
  const closingCashInBdt =
    days.length > 0 ? days[days.length - 1]!.cashInBdt : nonNegativeBdt(carryInFromPriorMonthBdt);
  const roundedSell = roundBdt(totalSell);
  const roundedExpenses = roundBdt(totalExpenses);
  const operatingNetProfitBdt = roundBdt(roundedSell - roundedExpenses);
  const roundedWater = roundBdt(totalWaterBill);
  const roundedElectric = roundBdt(totalElectricityBill);
  const roundedRent = roundBdt(totalShopRent);
  const totalSpecificBillsBdt = roundBdt(roundedWater + roundedElectric + roundedRent);
  const grossTodaySavingsBdt = roundBdt(totalSavings);
  const monthNetSavingsBdt = roundBdt(grossTodaySavingsBdt - totalSpecificBillsBdt);
  const priorSavings = roundBdt(carryInSavingsBdt);
  const totalSavingsBdt = roundBdt(priorSavings + monthNetSavingsBdt);

  return {
    monthKey,
    monthLabel: formatMonthLabel(monthKey),
    carryInFromPriorMonthBdt: nonNegativeBdt(carryInFromPriorMonthBdt),
    carryInSavingsBdt: priorSavings,
    days,
    totals: {
      daysLogged: days.length,
      openingCashBdt,
      closingCashInBdt,
      totalSellBdt: roundedSell,
      totalBazarBdt: roundBdt(totalBazar),
      totalDailyUtilityBdt: roundBdt(totalDailyUtility),
      totalWaterBillBdt: roundedWater,
      totalElectricityBillBdt: roundedElectric,
      totalShopRentBdt: roundedRent,
      totalSpecificBillsBdt,
      totalUtilityBdt: roundBdt(totalUtility),
      totalEmployBdt: roundBdt(totalEmploy),
      grossTodaySavingsBdt,
      monthNetSavingsBdt,
      carryInSavingsBdt: priorSavings,
      totalSavingsBdt,
      totalExpensesBdt: roundedExpenses,
      operatingNetProfitBdt,
      operatingMarginPct:
        roundedSell > 0 ? roundBdt((operatingNetProfitBdt / roundedSell) * 100) : 0,
      averageDailySellBdt: days.length > 0 ? roundBdt(roundedSell / days.length) : 0,
      negativeSellDaysCount,
    },
    auditHealth: {
      verifiedDaysCount,
      pendingVerifyDaysCount: days.length - verifiedDaysCount,
      staffEnteredDaysCount,
      overrideDays,
      hasAnomalies: negativeSellDaysCount > 0 || overrideDays.length > 0,
    },
  };
}

export function buildMonthlyFoldersSummary(params: {
  year: number;
  rows: DailyMoneySettlementLike[];
  priorYearCarryInBdt?: number;
  priorYearCarryInSavingsBdt?: number;
}): MonthlyFolderSummary[] {
  const { year, rows, priorYearCarryInBdt = 0, priorYearCarryInSavingsBdt = 0 } = params;
  const rowsByMonth = new Map<string, DailyMoneySettlementLike[]>();
  for (const row of rows) {
    const key = row.month_key || row.settlement_date.slice(0, 7);
    if (!key.startsWith(`${year}-`)) continue;
    const bucket = rowsByMonth.get(key) ?? [];
    bucket.push(row);
    rowsByMonth.set(key, bucket);
  }

  let rollingCarryIn = nonNegativeBdt(priorYearCarryInBdt);
  let rollingSavings = roundBdt(priorYearCarryInSavingsBdt);
  const folders: MonthlyFolderSummary[] = [];

  for (let month = 1; month <= 12; month += 1) {
    const monthKey = `${year}-${String(month).padStart(2, '0')}`;
    const anchorDate = new Date(`${monthKey}-01T12:00:00+06:00`);
    const monthLedger = buildSettlementMonthLedger({
      monthKey,
      rows: rowsByMonth.get(monthKey) ?? [],
      carryInFromPriorMonthBdt: rollingCarryIn,
      carryInSavingsBdt: rollingSavings,
    });

    folders.push({
      monthKey,
      monthNumber: month,
      monthShort: formatInTimeZone(anchorDate, SHOP_TIMEZONE, 'MMM'),
      monthName: formatInTimeZone(anchorDate, SHOP_TIMEZONE, 'MMMM'),
      daysLogged: monthLedger.totals.daysLogged,
      totalSellBdt: monthLedger.totals.totalSellBdt,
      totalExpensesBdt: monthLedger.totals.totalExpensesBdt,
      totalBillsBdt: monthLedger.totals.totalSpecificBillsBdt,
      totalEmployBdt: monthLedger.totals.totalEmployBdt,
      monthNetSavingsBdt: monthLedger.totals.monthNetSavingsBdt,
      totalSavingsBdt: monthLedger.totals.monthNetSavingsBdt,
      closingSavingsBdt: monthLedger.totals.totalSavingsBdt,
      closingCashInBdt: monthLedger.totals.closingCashInBdt,
      verifiedDaysCount: monthLedger.auditHealth.verifiedDaysCount,
    });

    rollingCarryIn = monthLedger.totals.closingCashInBdt;
    rollingSavings = monthLedger.totals.totalSavingsBdt;
  }

  return folders;
}

function summarizeRecipientPayouts(baseSalaryRaw: number | string, rawList: StaffPayoutLike[]) {
  const list = [...rawList].sort((a, b) =>
    a.payout_date === b.payout_date
      ? a.created_at.localeCompare(b.created_at)
      : a.payout_date.localeCompare(b.payout_date),
  );
  let advancesAndAllowances = 0;
  let salaryPaid = 0;
  for (const p of list) {
    const amt = nonNegativeBdt(p.amount_bdt);
    if (p.payout_type === 'salary') {
      salaryPaid += amt;
    } else {
      advancesAndAllowances += amt;
    }
  }

  const baseSalary = nonNegativeBdt(baseSalaryRaw);
  const totalReceived = roundBdt(advancesAndAllowances + salaryPaid);
  const remainingSalaryDue = baseSalary > 0 ? Math.max(0, roundBdt(baseSalary - totalReceived)) : 0;
  const overpaid =
    baseSalary > 0 && totalReceived > baseSalary ? roundBdt(totalReceived - baseSalary) : 0;

  return {
    monthlyBaseSalaryBdt: baseSalary,
    advancesAndAllowancesBdt: roundBdt(advancesAndAllowances),
    salaryPaidBdt: roundBdt(salaryPaid),
    totalReceivedBdt: totalReceived,
    remainingSalaryDueBdt: remainingSalaryDue,
    overpaidBdt: overpaid,
    payouts: list,
  };
}

export function computeEmployeeAccountsForMonth(params: {
  employees: ShopEmployeeLike[];
  payoutsInMonth: StaffPayoutLike[];
}): ShopEmployeeAccountMonthlySummary[] {
  const payoutsByEmployee = new Map<string, StaffPayoutLike[]>();
  for (const payout of params.payoutsInMonth) {
    if (!payout.employee_id) continue;
    const list = payoutsByEmployee.get(payout.employee_id) ?? [];
    list.push(payout);
    payoutsByEmployee.set(payout.employee_id, list);
  }

  return params.employees
    .filter((e) => e.active || (payoutsByEmployee.get(e.id)?.length ?? 0) > 0)
    .map((e) => ({
      employeeId: e.id,
      employeeName: e.name,
      phone: e.phone,
      designation: e.designation,
      active: e.active,
      ...summarizeRecipientPayouts(e.monthly_base_salary_bdt, payoutsByEmployee.get(e.id) ?? []),
    }));
}

export function computeStaffAccountsForMonth(params: {
  staff: Array<{
    id: string;
    name: string;
    active: boolean;
    role: string;
    monthly_base_salary_bdt: number | string;
    can_enter_daily_settlement: boolean;
  }>;
  payoutsInMonth: StaffPayoutLike[];
}): StaffAccountMonthlySummary[] {
  const payoutsByStaff = new Map<string, StaffPayoutLike[]>();
  for (const payout of params.payoutsInMonth) {
    if (!payout.staff_id) continue;
    const list = payoutsByStaff.get(payout.staff_id) ?? [];
    list.push(payout);
    payoutsByStaff.set(payout.staff_id, list);
  }

  return params.staff
    .filter((u) => u.role === 'staff' || (payoutsByStaff.get(u.id)?.length ?? 0) > 0)
    .map((u) => ({
      staffId: u.id,
      staffName: u.name,
      active: u.active,
      canEnterDailySettlement: Boolean(u.can_enter_daily_settlement),
      ...summarizeRecipientPayouts(u.monthly_base_salary_bdt, payoutsByStaff.get(u.id) ?? []),
    }));
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function buildSettlementMonthCsv(monthLedger: ComputedSettlementMonth): string {
  const header = [
    'Date',
    'Prev Cash (BDT)',
    'Cash In (BDT)',
    'Today Sell (BDT)',
    'Bazar (BDT)',
    'Daily Utility (BDT)',
    'Pani Bill (BDT)',
    'Current Bill (BDT)',
    'Dokan Vara (BDT)',
    'Utility Total (BDT)',
    'Employ (BDT)',
    'Today Savings (BDT)',
    'Notes',
    'Bill Notes',
    'Entry Role',
    'Verified',
  ];

  const rows = monthLedger.days.map((d) => [
    d.settlementDate,
    d.prevCashBdt,
    d.cashInBdt,
    d.todaySellBdt,
    d.bazarBdt,
    d.dailyUtilityBdt,
    d.waterBillBdt,
    d.electricityBillBdt,
    d.shopRentBdt,
    d.utilityTotalBdt,
    d.employTotalBdt,
    d.todaySavingsBdt,
    d.notes,
    d.billNotes,
    d.enteredByRole,
    d.isAdminVerified ? 'Verified' : 'Pending',
  ]);

  rows.push([
    `TOTAL (${monthLedger.monthKey})`,
    monthLedger.totals.openingCashBdt,
    monthLedger.totals.closingCashInBdt,
    monthLedger.totals.totalSellBdt,
    monthLedger.totals.totalBazarBdt,
    monthLedger.totals.totalDailyUtilityBdt,
    monthLedger.totals.totalWaterBillBdt,
    monthLedger.totals.totalElectricityBillBdt,
    monthLedger.totals.totalShopRentBdt,
    monthLedger.totals.totalUtilityBdt,
    monthLedger.totals.totalEmployBdt,
    monthLedger.totals.totalSavingsBdt,
    `Saved ${monthLedger.totals.grossTodaySavingsBdt} - Bills ${monthLedger.totals.totalSpecificBillsBdt} | Margin ${monthLedger.totals.operatingMarginPct}%`,
    '',
    '',
    `${monthLedger.auditHealth.verifiedDaysCount}/${monthLedger.totals.daysLogged} verified`,
  ]);

  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}
