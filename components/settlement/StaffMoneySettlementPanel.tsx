'use client';

import { useCallback, useState } from 'react';
import { Banknote, BarChart3, Eye, KeyRound, Lock, Plus, Users, Wallet } from 'lucide-react';
import { Badge, GlassCard, GlowButton, useToast } from '@/components/ui';
import { formatBdt, type ComputedSettlementDay } from '@/features/settlement';
import { useEmberRealtime } from '@/lib/supabase/realtime';
import { cn } from '@/lib/utils';
import type { MoneySettlementWorkspacePayload } from '@/server/settlement';
import { DailySettlementFormCard } from './DailySettlementFormCard';
import {
  MonthlyCalendarFoldersGrid,
  SettlementAuditChartsPanel,
  SettlementDateWiseTable,
} from './SettlementSharedViews';

type StaffSettlementSubTab = 'sheet' | 'employees' | 'audit';

export function StaffMoneySettlementPanel({
  initialWorkspace,
  onRefreshParent,
}: {
  initialWorkspace: MoneySettlementWorkspacePayload;
  onRefreshParent: () => void;
}) {
  const { pushToast } = useToast();
  const [fetchedWorkspace, setFetchedWorkspace] = useState<MoneySettlementWorkspacePayload | null>(
    null,
  );
  const workspace = fetchedWorkspace ?? initialWorkspace;
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [subTab, setSubTab] = useState<StaffSettlementSubTab>('sheet');
  const [showTodayEntryForm, setShowTodayEntryForm] = useState(
    initialWorkspace.viewerCanEnterDailySettlement,
  );
  const [editingToday, setEditingToday] = useState<ComputedSettlementDay | null>(null);

  const reloadWorkspace = useCallback(
    async (monthKey = workspace.selectedMonthKey, year = workspace.selectedYear) => {
      setLoadingFolder(true);
      try {
        const res = await fetch(
          `/api/settlement?month=${encodeURIComponent(monthKey)}&year=${year}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Could not load shop money hishab.');
        setFetchedWorkspace(data.workspace);
      } catch (err) {
        pushToast({
          title: 'Refresh failed',
          description: err instanceof Error ? err.message : 'Unable to refresh Money Settlement.',
          variant: 'error',
        });
      } finally {
        setLoadingFolder(false);
      }
    },
    [pushToast, workspace.selectedMonthKey, workspace.selectedYear],
  );

  useEmberRealtime({
    channelName: `ember-staff-settlement-${workspace.selectedMonthKey}`,
    tables: ['daily_money_settlements', 'money_staff_payouts', 'shop_employees'],
    onChange: () => {
      void reloadWorkspace(workspace.selectedMonthKey, workspace.selectedYear);
    },
  });

  const handleSelectYear = (nextYear: number) => {
    const nextMonthKey = `${nextYear}-${workspace.selectedMonthKey.slice(5, 7)}`;
    setEditingToday(null);
    void reloadWorkspace(nextMonthKey, nextYear);
  };

  const handleSelectMonth = (monthKey: string) => {
    const nextYear = Number.parseInt(monthKey.slice(0, 4), 10);
    setEditingToday(null);
    void reloadWorkspace(monthKey, nextYear);
  };

  const {
    monthLedger,
    employeeAccounts,
    employeeOptions,
    viewerCanEnterDailySettlement,
    todayDhaka,
  } = workspace;
  const todayExisting = monthLedger.days.find((d) => d.settlementDate === todayDhaka) ?? null;
  const isTodayLockedByAdmin = Boolean(todayExisting?.isAdminVerified);
  const canEditTodayNow = viewerCanEnterDailySettlement && !isTodayLockedByAdmin;
  const isViewingCurrentMonth = workspace.selectedMonthKey === todayDhaka.slice(0, 7);

  return (
    <div className="space-y-4">
      {/* Partner Access Mode Banner */}
      <GlassCard
        variant={viewerCanEnterDailySettlement ? 'ember' : 'default'}
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-start gap-2.5">
          <div
            className={cn(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
              viewerCanEnterDailySettlement
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/[0.06] text-[#FFB347]',
            )}
          >
            {viewerCanEnterDailySettlement ? (
              <KeyRound className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-[#FFF7F2]">
                Shop Hishab &amp; Business Audit
              </h2>
              <Badge variant={viewerCanEnterDailySettlement ? 'approved' : 'neutral'}>
                {viewerCanEnterDailySettlement
                  ? isTodayLockedByAdmin
                    ? 'Today Verified & Locked'
                    : `Daily Entry Unlocked (${todayDhaka})`
                  : 'View Mode Only'}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-[#B8A59D]">
              {viewerCanEnterDailySettlement
                ? isTodayLockedByAdmin
                  ? 'Today’s hishab has been audited and locked by Shop Owner.'
                  : `Shop Owner granted temporary Leave Mode access to enter today’s (${todayDhaka}) regular hishab only. Past dates remain locked.`
                : 'Partner View Mode: inspect monthly folders, daily sales, expenses, utility bills, and kormocari salaries.'}
            </p>
          </div>
        </div>

        {canEditTodayNow && isViewingCurrentMonth && (
          <GlowButton
            variant={showTodayEntryForm ? 'secondary' : 'primary'}
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => {
              setSubTab('sheet');
              setEditingToday(todayExisting);
              setShowTodayEntryForm((v) => !v);
            }}
          >
            {showTodayEntryForm ? 'Hide Today Form' : `Enter Today (${todayDhaka})`}
          </GlowButton>
        )}
      </GlassCard>

      {/* Month Headline Totals for Share Partners */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <GlassCard variant="default" className="space-y-0.5 p-3">
          <span className="text-[10px] text-[#9B8A82] uppercase">Month Sell</span>
          <p className="font-mono text-base font-bold text-emerald-300">
            {formatBdt(monthLedger.totals.totalSellBdt)}
          </p>
        </GlassCard>
        <GlassCard variant="default" className="space-y-0.5 p-3">
          <span className="text-[10px] text-[#9B8A82] uppercase">Expenses</span>
          <p className="font-mono text-base font-bold text-[#FFF7F2]">
            {formatBdt(monthLedger.totals.totalExpensesBdt)}
          </p>
        </GlassCard>
        <GlassCard variant="default" className="space-y-0.5 p-3">
          <span className="text-[10px] text-[#9B8A82] uppercase">Employ Paid</span>
          <p className="font-mono text-base font-bold text-amber-300">
            {formatBdt(monthLedger.totals.totalEmployBdt)}
          </p>
        </GlassCard>
        <GlassCard variant="default" className="space-y-0.5 p-3">
          <span className="text-[10px] text-[#9B8A82] uppercase">Savings</span>
          <p className="font-mono text-base font-bold text-[#FFB347]">
            {formatBdt(monthLedger.totals.totalSavingsBdt)}
          </p>
        </GlassCard>
      </div>

      {/* Calendar Monthly Folders */}
      <MonthlyCalendarFoldersGrid
        selectedYear={workspace.selectedYear}
        selectedMonthKey={workspace.selectedMonthKey}
        folders={workspace.monthlyFolders}
        loading={loadingFolder}
        onSelectYear={handleSelectYear}
        onSelectMonth={handleSelectMonth}
      />

      {/* Staff Partner Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-white/[0.08] bg-[#120C0A]/85 p-1.5">
        {(
          [
            { key: 'sheet', label: 'Daily Hishab', icon: Banknote },
            { key: 'employees', label: 'Employ (Kormocari)', icon: Users },
            { key: 'audit', label: 'Bills & Audit View', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key)}
              className={cn(
                'inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all',
                active
                  ? 'bg-gradient-to-r from-[#FF6A1A] to-[#E5231B] text-white'
                  : 'text-[#A8948B] hover:bg-white/[0.05] hover:text-[#FFF7F2]',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DAILY HISHAB VIEW (+ TODAY ENTRY IF DELEGATED) */}
      {subTab === 'sheet' && (
        <div className="space-y-4">
          {canEditTodayNow && showTodayEntryForm && isViewingCurrentMonth && (
            <DailySettlementFormCard
              key={`staff-${todayDhaka}-${todayExisting?.updatedAt ?? 'new'}`}
              mode="staff"
              todayDhaka={todayDhaka}
              selectedMonthKey={workspace.selectedMonthKey}
              carryInFromPriorMonthBdt={monthLedger.carryInFromPriorMonthBdt}
              existingDays={monthLedger.days}
              employeeOptions={employeeOptions}
              editingDay={editingToday ?? todayExisting}
              onClearEditing={() => setEditingToday(null)}
              onSaved={async () => {
                await reloadWorkspace();
                onRefreshParent();
              }}
            />
          )}

          {viewerCanEnterDailySettlement && !isViewingCurrentMonth && (
            <GlassCard variant="default" className="flex items-center justify-between gap-3 p-3.5">
              <div className="flex items-center gap-2 text-xs text-amber-200">
                <Lock className="h-4 w-4 shrink-0" />
                <span>
                  Viewing archived month ({monthLedger.monthLabel}) in read-only mode. Switch to{' '}
                  {todayDhaka.slice(0, 7)} to enter today&apos;s hishab.
                </span>
              </div>
              <GlowButton
                variant="secondary"
                size="sm"
                onClick={() => handleSelectMonth(todayDhaka.slice(0, 7))}
              >
                Jump to Today Month
              </GlowButton>
            </GlassCard>
          )}

          <SettlementDateWiseTable
            ledger={monthLedger}
            viewerRole="staff"
            canEnterToday={canEditTodayNow}
            todayDhaka={todayDhaka}
            showEmployeePayoutTags
            onEditDay={(day) => {
              if (day.settlementDate === todayDhaka && canEditTodayNow) {
                setEditingToday(day);
                setShowTodayEntryForm(true);
              }
            }}
          />
        </div>
      )}

      {/* TAB 2: READ-ONLY SHOP EMPLOYEES (KORMOCARI) SALARY REGISTER */}
      {subTab === 'employees' && (
        <GlassCard variant="default" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-[#FFB347]" />
              <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                Shop Employees (Kormocari) · {monthLedger.monthLabel}
              </h3>
            </div>
            <Badge variant="neutral">Read-Only View</Badge>
          </div>

          {employeeAccounts.length === 0 ? (
            <p className="py-4 text-xs text-[#9B8A82]">
              No shop employees added yet by Shop Owner.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {employeeAccounts.map((emp) => (
                <div
                  key={emp.employeeId}
                  className="space-y-2.5 rounded-2xl border border-white/[0.07] bg-[#0A0706]/55 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-[#FFF7F2]">
                        {emp.employeeName}
                      </p>
                      <p className="text-[11px] text-[#9B8A82]">
                        {emp.designation}
                        {emp.phone ? ` · ${emp.phone}` : ''}
                      </p>
                    </div>
                    <Badge variant={emp.active ? 'approved' : 'neutral'}>
                      {emp.active ? 'Active' : 'Archived'}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div className="rounded-lg bg-white/[0.03] p-2">
                      <span className="block text-[9px] text-[#9B8A82] uppercase">Base</span>
                      <span className="font-mono font-bold text-[#FFF7F2]">
                        {formatBdt(emp.monthlyBaseSalaryBdt)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] p-2">
                      <span className="block text-[9px] text-[#9B8A82] uppercase">Taken</span>
                      <span className="font-mono font-bold text-amber-300">
                        {formatBdt(emp.advancesAndAllowancesBdt)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-white/[0.03] p-2">
                      <span className="block text-[9px] text-[#9B8A82] uppercase">Salary Paid</span>
                      <span className="font-mono font-bold text-emerald-300">
                        {formatBdt(emp.salaryPaidBdt)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#FF6A1A]/10 p-2">
                      <span className="block text-[9px] text-[#FFB347] uppercase">Due</span>
                      <span className="font-mono font-bold text-[#FFB347]">
                        {formatBdt(emp.remainingSalaryDueBdt)}
                      </span>
                    </div>
                  </div>

                  {emp.payouts.length > 0 && (
                    <div className="space-y-1 border-t border-white/[0.06] pt-2 text-[11px]">
                      {emp.payouts.map((p) => (
                        <div key={p.id} className="flex items-center justify-between">
                          <span className="font-mono text-[#9B8A82]">
                            {p.payout_date} · {p.payout_type.replace(/_/g, ' ')}
                          </span>
                          <span className="font-mono font-semibold text-[#FFF7F2]">
                            {formatBdt(Number(p.amount_bdt))}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {/* TAB 3: READ-ONLY BILLS & AUDIT VIEW */}
      {subTab === 'audit' && <SettlementAuditChartsPanel ledger={monthLedger} />}
    </div>
  );
}
