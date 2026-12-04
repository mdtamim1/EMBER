'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Badge, GlassCard } from '@/components/ui';
import {
  formatBdt,
  type ComputedSettlementDay,
  type ComputedSettlementMonth,
  type MonthlyFolderSummary,
} from '@/features/settlement';
import { cn } from '@/lib/utils';

export function DailyFormulaCalculatorBar({
  prevCashBdt,
  cashInBdt,
  bazarBdt,
  dailyUtilityBdt,
  waterBillBdt,
  electricityBillBdt,
  shopRentBdt,
  employTotalBdt,
  todaySavingsBdt,
  todaySellBdt,
}: {
  prevCashBdt: number;
  cashInBdt: number;
  bazarBdt: number;
  dailyUtilityBdt: number;
  waterBillBdt: number;
  electricityBillBdt: number;
  shopRentBdt: number;
  employTotalBdt: number;
  todaySavingsBdt: number;
  todaySellBdt: number;
}) {
  const specificBills = waterBillBdt + electricityBillBdt + shopRentBdt;
  const isNegative = todaySellBdt < 0;

  return (
    <div
      className={cn(
        'rounded-2xl border p-3.5 transition-colors',
        isNegative
          ? 'border-rose-500/45 bg-rose-500/10'
          : 'border-[#FF6A1A]/30 bg-gradient-to-r from-[#1A100C]/90 via-[#150E0B]/95 to-[#1D120B]/90',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#FFB347] uppercase">
            Live Auto-Calculated Today Sell
          </p>
          <p className="mt-0.5 text-[11px] text-[#B8A59D]">
            (Cash In + Bazar + Daily Utility + Employ + Today Savings) − Previous Day Cash In
          </p>
        </div>
        <div className="text-right">
          <p
            className={cn(
              'font-mono text-2xl font-bold tracking-tight',
              isNegative ? 'text-rose-300' : 'text-emerald-300',
            )}
          >
            {formatBdt(todaySellBdt)}
          </p>
          {isNegative && (
            <p className="text-[10px] font-medium text-rose-300">
              Check Prev Cash or expenses (negative sell)
            </p>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5 text-[11px] sm:grid-cols-6">
        <div className="rounded-lg border border-white/[0.06] bg-[#0A0706]/55 px-2.5 py-1.5">
          <span className="block text-[9px] text-[#9B8A82] uppercase">+ Cash In</span>
          <span className="font-mono font-semibold text-[#FFF7F2]">{formatBdt(cashInBdt)}</span>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-[#0A0706]/55 px-2.5 py-1.5">
          <span className="block text-[9px] text-[#9B8A82] uppercase">+ Bazar</span>
          <span className="font-mono font-semibold text-[#FFF7F2]">{formatBdt(bazarBdt)}</span>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-[#0A0706]/55 px-2.5 py-1.5">
          <span className="block text-[9px] text-[#9B8A82] uppercase">+ Daily Utility</span>
          <span className="font-mono font-semibold text-[#FFF7F2]">
            {formatBdt(dailyUtilityBdt)}
          </span>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-[#0A0706]/55 px-2.5 py-1.5">
          <span className="block text-[9px] text-[#9B8A82] uppercase">+ Employ</span>
          <span className="font-mono font-semibold text-[#FFF7F2]">
            {formatBdt(employTotalBdt)}
          </span>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-[#0A0706]/55 px-2.5 py-1.5">
          <span className="block text-[9px] text-[#9B8A82] uppercase">+ Savings</span>
          <span className="font-mono font-semibold text-emerald-300">
            {formatBdt(todaySavingsBdt)}
          </span>
        </div>
        <div className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5">
          <span className="block text-[9px] text-amber-200 uppercase">− Prev Cash</span>
          <span className="font-mono font-semibold text-amber-300">{formatBdt(prevCashBdt)}</span>
        </div>
      </div>

      {specificBills > 0 && (
        <p className="mt-2.5 rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200">
          Pani + Current + Dokan Vara Bills (
          <span className="font-mono font-semibold text-rose-300">−{formatBdt(specificBills)}</span>
          ) deduct automatically from Total Savings (excluded from Today Sell).
        </p>
      )}
    </div>
  );
}

export function MonthlyCalendarFoldersGrid({
  selectedYear,
  selectedMonthKey,
  folders,
  loading,
  onSelectYear,
  onSelectMonth,
}: {
  selectedYear: number;
  selectedMonthKey: string;
  folders: MonthlyFolderSummary[];
  loading?: boolean;
  onSelectYear: (year: number) => void;
  onSelectMonth: (monthKey: string) => void;
}) {
  return (
    <GlassCard variant="default" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
            Calendar Monthly Folders ({selectedYear})
          </h3>
          <p className="text-[11px] text-[#9B8A82]">
            Every calendar month opens its own dated spreadsheet, bills, salaries, and audit.
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0A0706]/70 px-2 py-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => onSelectYear(selectedYear - 1)}
            aria-label="Previous year"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#D7C7BF] transition hover:bg-white/[0.08] hover:text-[#FFF7F2] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 font-mono text-xs font-bold text-[#FFB347]">{selectedYear}</span>
          <button
            type="button"
            disabled={loading}
            onClick={() => onSelectYear(selectedYear + 1)}
            aria-label="Next year"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#D7C7BF] transition hover:bg-white/[0.08] hover:text-[#FFF7F2] disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {folders.map((folder) => {
          const isSelected = folder.monthKey === selectedMonthKey;
          const hasData = folder.daysLogged > 0;
          return (
            <button
              key={folder.monthKey}
              type="button"
              disabled={loading}
              onClick={() => onSelectMonth(folder.monthKey)}
              className={cn(
                'group cursor-pointer rounded-xl border p-2.5 text-left transition-all',
                isSelected
                  ? 'border-[#FF6A1A]/70 bg-gradient-to-br from-[#FF6A1A]/20 to-[#19100C]/95 shadow-[0_0_24px_-8px_rgba(255,106,26,0.65)]'
                  : hasData
                    ? 'border-white/12 bg-[#0A0706]/60 hover:border-[#FF6A1A]/40 hover:bg-[#17100D]/80'
                    : 'border-white/[0.06] bg-[#0A0706]/35 opacity-80 hover:border-white/15 hover:opacity-100',
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={cn(
                    'font-display text-xs font-bold',
                    isSelected ? 'text-[#FFB347]' : hasData ? 'text-[#FFF7F2]' : 'text-[#9B8A82]',
                  )}
                >
                  {folder.monthShort}
                </span>
                <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-[#D7C7BF]">
                  {folder.daysLogged}d
                </span>
              </div>

              <div className="mt-2 space-y-0.5 text-[10px]">
                <div className="flex items-center justify-between text-[#9B8A82]">
                  <span>Sell</span>
                  <span className="font-mono font-semibold text-[#FFF7F2]">
                    {hasData ? formatBdt(folder.totalSellBdt) : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#9B8A82]">
                  <span>Sav</span>
                  <span
                    className={cn(
                      'font-mono font-semibold',
                      folder.totalSavingsBdt < 0 ? 'text-rose-300' : 'text-emerald-300',
                    )}
                  >
                    {folder.totalSavingsBdt !== 0 ? formatBdt(folder.totalSavingsBdt) : '—'}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </GlassCard>
  );
}

export function SettlementDateWiseTable({
  ledger,
  viewerRole,
  canEnterToday,
  todayDhaka,
  showEmployeePayoutTags,
  onEditDay,
  onToggleVerifyDay,
  onDeleteDay,
  busyDate,
}: {
  ledger: ComputedSettlementMonth;
  viewerRole: 'admin' | 'staff';
  canEnterToday: boolean;
  todayDhaka: string;
  showEmployeePayoutTags: boolean;
  onEditDay?: (day: ComputedSettlementDay) => void;
  onToggleVerifyDay?: (day: ComputedSettlementDay) => void;
  onDeleteDay?: (day: ComputedSettlementDay) => void;
  busyDate?: string | null;
}) {
  if (ledger.days.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.07] bg-[#0A0706]/55 p-6 text-center">
        <p className="font-display text-sm font-semibold text-[#FFF7F2]">
          No settlement entries logged for {ledger.monthLabel} yet
        </p>
        <p className="mt-1 text-xs text-[#9B8A82]">
          Carried-in Cash from prior month:{' '}
          <span className="font-mono font-semibold text-[#FFB347]">
            {formatBdt(ledger.carryInFromPriorMonthBdt)}
          </span>
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0A0706]/70">
      <table className="min-w-[980px] w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-white/[0.08] bg-[#160F0C] text-[10px] font-semibold tracking-wider text-[#B8A59D] uppercase">
            <th className="px-3.5 py-3">Date</th>
            <th className="px-3 py-3 text-right">Prev Cash</th>
            <th className="px-3 py-3 text-right">Cash In</th>
            <th className="px-3 py-3 text-right text-emerald-300">Today Sell</th>
            <th className="px-3 py-3 text-right">Bazar</th>
            <th className="px-3 py-3 text-right">Utility &amp; Bills</th>
            <th className="px-3 py-3 text-right">Employ</th>
            <th className="px-3 py-3 text-right text-[#FFB347]">Savings (−Bills)</th>
            <th className="px-3 py-3">Status &amp; Notes</th>
            {(viewerRole === 'admin' || canEnterToday) && (
              <th className="px-3 py-3 text-right">Action</th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {ledger.days.map((day) => {
            const isToday = day.settlementDate === todayDhaka;
            const canStaffEditThis =
              viewerRole === 'staff' && canEnterToday && isToday && !day.isAdminVerified;
            const isEditable = viewerRole === 'admin' || canStaffEditThis;
            const hasBills =
              day.waterBillBdt > 0 || day.electricityBillBdt > 0 || day.shopRentBdt > 0;

            return (
              <tr
                key={day.id}
                className={cn(
                  'transition-colors hover:bg-white/[0.025]',
                  day.hasNegativeSellWarning && 'bg-rose-500/[0.06]',
                )}
              >
                <td className="px-3.5 py-3 align-top font-mono whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#FFF7F2]">{day.settlementDate}</span>
                    {isToday && <Badge variant="ember">Today</Badge>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {day.isAdminVerified ? (
                      <span className="text-[10px] font-medium text-emerald-300">Verified</span>
                    ) : (
                      <span className="text-[10px] text-[#9B8A82]">
                        {day.enteredByRole === 'staff' ? 'Staff Entry' : 'Open'}
                      </span>
                    )}
                    {day.hasCustomOpeningOverride && (
                      <span className="rounded bg-amber-500/15 px-1 text-[9px] text-amber-300">
                        Opening Adjusted
                      </span>
                    )}
                  </div>
                </td>

                <td className="px-3 py-3 text-right align-top font-mono text-[#A8948B]">
                  {formatBdt(day.prevCashBdt)}
                </td>

                <td className="px-3 py-3 text-right align-top font-mono font-semibold text-[#FFF7F2]">
                  {formatBdt(day.cashInBdt)}
                </td>

                <td
                  className={cn(
                    'px-3 py-3 text-right align-top font-mono font-bold',
                    day.hasNegativeSellWarning ? 'text-rose-300' : 'text-emerald-300',
                  )}
                >
                  {formatBdt(day.todaySellBdt)}
                </td>

                <td className="px-3 py-3 text-right align-top font-mono text-[#D7C7BF]">
                  {formatBdt(day.bazarBdt)}
                </td>

                <td className="px-3 py-3 text-right align-top font-mono">
                  <span className="font-semibold text-[#D7C7BF]">
                    {formatBdt(day.utilityTotalBdt)}
                  </span>
                  {(hasBills || day.dailyUtilityBdt > 0) && (
                    <div className="mt-1 flex flex-col items-end gap-0.5 text-[9px] text-[#9B8A82]">
                      {day.dailyUtilityBdt > 0 && (
                        <span>Daily {formatBdt(day.dailyUtilityBdt)}</span>
                      )}
                      {day.waterBillBdt > 0 && (
                        <span className="text-sky-300">Pani {formatBdt(day.waterBillBdt)}</span>
                      )}
                      {day.electricityBillBdt > 0 && (
                        <span className="text-amber-300">
                          Current {formatBdt(day.electricityBillBdt)}
                        </span>
                      )}
                      {day.shopRentBdt > 0 && (
                        <span className="text-orange-300">Vara {formatBdt(day.shopRentBdt)}</span>
                      )}
                    </div>
                  )}
                </td>

                <td className="px-3 py-3 text-right align-top font-mono">
                  <span className="font-semibold text-[#D7C7BF]">
                    {formatBdt(day.employTotalBdt)}
                  </span>
                  {showEmployeePayoutTags && day.payouts.length > 0 && (
                    <div className="mt-1 flex flex-col items-end gap-0.5 text-[9px]">
                      {day.payouts.map((p) => (
                        <span
                          key={p.id}
                          className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[#D7C7BF]"
                        >
                          {p.staff_name ?? 'Staff'}: {formatBdt(Number(p.amount_bdt))}
                        </span>
                      ))}
                    </div>
                  )}
                  {day.employMiscBdt > 0 && (
                    <span className="mt-0.5 block text-[9px] text-[#9B8A82]">
                      Misc {formatBdt(day.employMiscBdt)}
                    </span>
                  )}
                </td>

                <td className="px-3 py-3 text-right align-top font-mono font-semibold">
                  <span className="text-[#FFB347]">{formatBdt(day.todaySavingsBdt)}</span>
                  {day.specificBillsTotalBdt > 0 && (
                    <span className="mt-0.5 block text-[9px] text-rose-300">
                      −{formatBdt(day.specificBillsTotalBdt)} bills
                    </span>
                  )}
                </td>

                <td className="max-w-[200px] px-3 py-3 align-top text-[11px] text-[#B8A59D]">
                  {day.notes && <p className="truncate text-[#FFF7F2]">{day.notes}</p>}
                  {day.billNotes && (
                    <p className="mt-0.5 truncate text-[10px] text-amber-200/80">
                      Bill: {day.billNotes}
                    </p>
                  )}
                  {!day.notes && !day.billNotes && <span className="text-[#6F5F58]">—</span>}
                </td>

                {(viewerRole === 'admin' || canEnterToday) && (
                  <td className="px-3 py-3 text-right align-top whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {isEditable && onEditDay ? (
                        <button
                          type="button"
                          disabled={busyDate === day.settlementDate}
                          onClick={() => onEditDay(day)}
                          title="Edit settlement row"
                          className="inline-flex h-7 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-white/[0.05] px-2.5 text-[10px] font-medium text-[#FFF7F2] transition hover:border-[#FF6A1A]/50 disabled:opacity-40"
                        >
                          Edit
                        </button>
                      ) : (
                        <span className="inline-flex h-7 items-center justify-center rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 text-[10px] text-[#8E7D75]">
                          Locked
                        </span>
                      )}

                      {viewerRole === 'admin' && onToggleVerifyDay && (
                        <button
                          type="button"
                          disabled={busyDate === day.settlementDate}
                          onClick={() => onToggleVerifyDay(day)}
                          title={day.isAdminVerified ? 'Unlock verified row' : 'Verify & lock row'}
                          className={cn(
                            'inline-flex h-7 cursor-pointer items-center justify-center rounded-lg border px-2.5 text-[10px] font-medium transition disabled:opacity-40',
                            day.isAdminVerified
                              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                              : 'border-white/12 bg-white/[0.04] text-[#D7C7BF] hover:border-emerald-400/40',
                          )}
                        >
                          {day.isAdminVerified ? 'Verified' : 'Verify'}
                        </button>
                      )}

                      {viewerRole === 'admin' && onDeleteDay && (
                        <button
                          type="button"
                          disabled={busyDate === day.settlementDate}
                          onClick={() => onDeleteDay(day)}
                          title="Delete row"
                          className="inline-flex h-7 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-white/[0.04] px-2.5 text-[10px] font-medium text-rose-300 transition hover:border-rose-400/40 hover:bg-rose-500/15 disabled:opacity-40"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-[#FF6A1A]/35 bg-[#1B110D] font-mono text-xs font-bold text-[#FFF7F2]">
            <td className="px-3.5 py-3">TOTAL ({ledger.totals.daysLogged}d)</td>
            <td className="px-3 py-3 text-right text-[#A8948B]">
              {formatBdt(ledger.totals.openingCashBdt)}
            </td>
            <td className="px-3 py-3 text-right">{formatBdt(ledger.totals.closingCashInBdt)}</td>
            <td className="px-3 py-3 text-right text-emerald-300">
              {formatBdt(ledger.totals.totalSellBdt)}
            </td>
            <td className="px-3 py-3 text-right">{formatBdt(ledger.totals.totalBazarBdt)}</td>
            <td className="px-3 py-3 text-right">{formatBdt(ledger.totals.totalUtilityBdt)}</td>
            <td className="px-3 py-3 text-right">{formatBdt(ledger.totals.totalEmployBdt)}</td>
            <td
              className={cn(
                'px-3 py-3 text-right',
                ledger.totals.totalSavingsBdt < 0 ? 'text-rose-300' : 'text-[#FFB347]',
              )}
            >
              {formatBdt(ledger.totals.totalSavingsBdt)}
            </td>
            <td
              colSpan={viewerRole === 'admin' || canEnterToday ? 2 : 1}
              className="px-3 py-3 font-sans text-[11px] font-medium text-[#D7C7BF]"
            >
              Margin {ledger.totals.operatingMarginPct}% · Net Surplus{' '}
              <span className="font-mono text-emerald-300">
                {formatBdt(ledger.totals.operatingNetProfitBdt)}
              </span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function SettlementAuditChartsPanel({ ledger }: { ledger: ComputedSettlementMonth }) {
  const { totals, days, auditHealth } = ledger;
  const maxDayBar = Math.max(
    1,
    ...days.map((d) => Math.max(d.todaySellBdt, d.totalExpensesBdt + d.todaySavingsBdt)),
  );

  const positiveNetSavingsForBar = Math.max(0, totals.totalSavingsBdt);
  const totalOutflowAndSavings = Math.max(
    1,
    totals.totalBazarBdt +
      totals.totalUtilityBdt +
      totals.totalEmployBdt +
      positiveNetSavingsForBar,
  );

  const allocationBars = [
    {
      label: 'Bazar',
      amount: totals.totalBazarBdt,
      color: 'bg-orange-400',
      pct: Math.round((totals.totalBazarBdt / totalOutflowAndSavings) * 100),
    },
    {
      label: 'Utility & Bills',
      amount: totals.totalUtilityBdt,
      color: 'bg-sky-400',
      pct: Math.round((totals.totalUtilityBdt / totalOutflowAndSavings) * 100),
    },
    {
      label: 'Employ & Salary',
      amount: totals.totalEmployBdt,
      color: 'bg-amber-400',
      pct: Math.round((totals.totalEmployBdt / totalOutflowAndSavings) * 100),
    },
    {
      label: 'Total Savings (After Bills)',
      amount: totals.totalSavingsBdt,
      color: totals.totalSavingsBdt < 0 ? 'bg-rose-400' : 'bg-emerald-400',
      pct: Math.round((positiveNetSavingsForBar / totalOutflowAndSavings) * 100),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Audit Continuity Banner */}
      <GlassCard
        variant="default"
        className={cn(
          'flex flex-wrap items-center justify-between gap-3',
          auditHealth.hasAnomalies
            ? 'border-amber-400/35 bg-amber-500/10'
            : 'border-emerald-400/30 bg-emerald-500/5',
        )}
      >
        <div>
          <p className="font-display text-sm font-bold text-[#FFF7F2]">
            {auditHealth.hasAnomalies
              ? 'Audit Review Attention Suggested'
              : 'Cash Chain & Audit Integrity Verified'}
          </p>
          <p className="mt-0.5 text-xs text-[#D7C7BF]">
            {totals.daysLogged} settled day(s) · {auditHealth.verifiedDaysCount} Admin verified ·{' '}
            {auditHealth.staffEnteredDaysCount} entered by Staff · Opening Carry-In{' '}
            {formatBdt(ledger.carryInFromPriorMonthBdt)} → Closing{' '}
            {formatBdt(totals.closingCashInBdt)}
          </p>
          {auditHealth.overrideDays.length > 0 && (
            <p className="mt-1 text-[11px] text-amber-200">
              Manual opening cash adjustments on: {auditHealth.overrideDays.join(', ')}
            </p>
          )}
          {totals.negativeSellDaysCount > 0 && (
            <p className="mt-0.5 text-[11px] text-rose-300">
              {totals.negativeSellDaysCount} day(s) show negative Today Sell — review previous Cash
              In or missing entries.
            </p>
          )}
        </div>
        <Badge variant={auditHealth.hasAnomalies ? 'waiting' : 'approved'}>
          Margin {totals.operatingMarginPct}%
        </Badge>
      </GlassCard>

      {/* Utility Bills Named Breakdown */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard variant="default" className="space-y-1">
          <span className="text-xs font-medium text-[#9B8A82]">Daily Misc Utility</span>
          <p className="font-mono text-lg font-bold text-[#FFF7F2]">
            {formatBdt(totals.totalDailyUtilityBdt)}
          </p>
        </GlassCard>
        <GlassCard variant="default" className="space-y-1">
          <span className="text-xs font-medium text-sky-300">Pani Bill (Water)</span>
          <p className="font-mono text-lg font-bold text-sky-200">
            {formatBdt(totals.totalWaterBillBdt)}
          </p>
        </GlassCard>
        <GlassCard variant="default" className="space-y-1">
          <span className="text-xs font-medium text-amber-300">Current Bill (Electricity)</span>
          <p className="font-mono text-lg font-bold text-amber-200">
            {formatBdt(totals.totalElectricityBillBdt)}
          </p>
        </GlassCard>
        <GlassCard variant="default" className="space-y-1">
          <span className="text-xs font-medium text-orange-300">Dokan Vara (Rent)</span>
          <p className="font-mono text-lg font-bold text-orange-200">
            {formatBdt(totals.totalShopRentBdt)}
          </p>
        </GlassCard>
      </div>

      {/* Daily Performance Bars + Category Split */}
      <div className="grid gap-4 lg:grid-cols-3">
        <GlassCard variant="default" className="space-y-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h4 className="font-display text-sm font-bold text-[#FFF7F2]">
              Daily Sell vs Expenses &amp; Savings
            </h4>
            <div className="flex items-center gap-3 text-[10px] text-[#9B8A82]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Today Sell
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#FF6A1A]" /> Expenses
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-300" /> Savings
              </span>
            </div>
          </div>

          {days.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#9B8A82]">
              Add daily entries to see visual financial analytics.
            </p>
          ) : (
            <div className="space-y-2 max-h-[290px] overflow-y-auto pr-1">
              {days.map((d) => {
                const sellW = Math.max(
                  0,
                  Math.round((Math.max(0, d.todaySellBdt) / maxDayBar) * 100),
                );
                const expW = Math.max(0, Math.round((d.totalExpensesBdt / maxDayBar) * 100));
                const savW = Math.max(0, Math.round((d.todaySavingsBdt / maxDayBar) * 100));
                return (
                  <div key={d.id} className="space-y-1 rounded-lg bg-white/[0.025] px-2.5 py-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono text-[#D7C7BF]">{d.settlementDate.slice(5)}</span>
                      <span className="font-mono text-[#FFF7F2]">
                        Sell{' '}
                        <strong className="text-emerald-300">{formatBdt(d.todaySellBdt)}</strong> ·
                        Exp {formatBdt(d.totalExpensesBdt)} · Sav{' '}
                        <span className="text-[#FFB347]">{formatBdt(d.todaySavingsBdt)}</span>
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-emerald-400"
                          style={{ width: `${sellW}%` }}
                        />
                      </div>
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div className="h-full bg-[#FF6A1A]" style={{ width: `${expW}%` }} />
                        <div className="h-full bg-amber-300" style={{ width: `${savW}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>

        <GlassCard variant="default" className="space-y-3">
          <h4 className="font-display text-sm font-bold text-[#FFF7F2]">Cash Outflow Split</h4>

          <div className="space-y-3">
            {allocationBars.map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#D7C7BF]">{bar.label}</span>
                  <span className="font-mono text-[#FFF7F2]">
                    {formatBdt(bar.amount)} ({bar.pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className={cn('h-full rounded-full', bar.color)}
                    style={{ width: `${bar.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-3 text-xs">
            <div className="flex justify-between text-[#9B8A82]">
              <span>Avg Daily Sell</span>
              <span className="font-mono font-semibold text-[#FFF7F2]">
                {formatBdt(totals.averageDailySellBdt)}
              </span>
            </div>
            <div className="mt-1.5 flex justify-between text-[#9B8A82]">
              <span>Month Cash Growth</span>
              <span className="font-mono font-semibold text-[#FFB347]">
                {formatBdt(totals.closingCashInBdt - totals.openingCashBdt)}
              </span>
            </div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
