'use client';

import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import {
  Banknote,
  BarChart3,
  Download,
  Droplets,
  FileSpreadsheet,
  History,
  Home,
  KeyRound,
  Pencil,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import { Badge, GlassCard, GlowButton, Input, Modal, useToast } from '@/components/ui';
import {
  buildSettlementMonthCsv,
  formatBdt,
  type ComputedSettlementDay,
  type PayoutType,
  type StaffAccountMonthlySummary,
  type StaffPayoutLike,
} from '@/features/settlement';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { downloadSettlementMonthPdf } from '@/lib/pdf/settlement-report-pdf';
import { useEmberRealtime } from '@/lib/supabase/realtime';
import { cn } from '@/lib/utils';
import type { MoneySettlementWorkspacePayload } from '@/server/settlement';
import { DailySettlementFormCard } from './DailySettlementFormCard';
import {
  MonthlyCalendarFoldersGrid,
  SettlementAuditChartsPanel,
  SettlementDateWiseTable,
} from './SettlementSharedViews';

type SettlementSubTab = 'sheet' | 'bills' | 'staff' | 'audit';

export function AdminMoneySettlementPanel({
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
  const [subTab, setSubTab] = useState<SettlementSubTab>('sheet');
  const [showEntryForm, setShowEntryForm] = useState(true);
  const [editingDay, setEditingDay] = useState<ComputedSettlementDay | null>(null);
  const [busyDate, setBusyDate] = useState<string | null>(null);

  // Bill editor state
  const [billDate, setBillDate] = useState(initialWorkspace.todayDhaka);
  const [billWater, setBillWater] = useState('');
  const [billElectric, setBillElectric] = useState('');
  const [billRent, setBillRent] = useState('');
  const [billDaily, setBillDaily] = useState('');
  const [billNote, setBillNote] = useState('');
  const [savingBill, setSavingBill] = useState(false);

  // Staff salary / payout modal & inline salary map
  const [salaryDrafts, setSalaryDrafts] = useState<Record<string, string>>({});
  const [savingStaffId, setSavingStaffId] = useState<string | null>(null);
  const [payoutModalStaff, setPayoutModalStaff] = useState<StaffAccountMonthlySummary | null>(null);
  const [editingPayout, setEditingPayout] = useState<StaffPayoutLike | null>(null);
  const [modalPayoutDate, setModalPayoutDate] = useState(initialWorkspace.todayDhaka);
  const [modalPayoutAmount, setModalPayoutAmount] = useState('');
  const [modalPayoutType, setModalPayoutType] = useState<PayoutType>('salary');
  const [modalPayoutNote, setModalPayoutNote] = useState('');
  const [savingModalPayout, setSavingModalPayout] = useState(false);

  const reloadWorkspace = useCallback(
    async (monthKey = workspace.selectedMonthKey, year = workspace.selectedYear) => {
      setLoadingFolder(true);
      try {
        const res = await fetch(
          `/api/settlement?month=${encodeURIComponent(monthKey)}&year=${year}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Could not load Money Settlement workspace.');
        setFetchedWorkspace(data.workspace);
      } catch (err) {
        pushToast({
          title: 'Failed to refresh settlement folder',
          description: err instanceof Error ? err.message : 'Unable to fetch settlement data.',
          variant: 'error',
        });
      } finally {
        setLoadingFolder(false);
      }
    },
    [pushToast, workspace.selectedMonthKey, workspace.selectedYear],
  );

  useEmberRealtime({
    channelName: `ember-admin-settlement-${workspace.selectedMonthKey}`,
    tables: ['daily_money_settlements', 'money_staff_payouts'],
    onChange: () => {
      void reloadWorkspace(workspace.selectedMonthKey, workspace.selectedYear);
    },
  });

  const handleSelectYear = (nextYear: number) => {
    const monthPart = workspace.selectedMonthKey.slice(5, 7);
    const nextMonthKey = `${nextYear}-${monthPart}`;
    setEditingDay(null);
    setBillDate(
      workspace.todayDhaka.startsWith(`${nextMonthKey}-`)
        ? workspace.todayDhaka
        : `${nextMonthKey}-01`,
    );
    void reloadWorkspace(nextMonthKey, nextYear);
  };

  const handleSelectMonth = (monthKey: string) => {
    const nextYear = Number.parseInt(monthKey.slice(0, 4), 10);
    setEditingDay(null);
    setBillDate(
      workspace.todayDhaka.startsWith(`${monthKey}-`) ? workspace.todayDhaka : `${monthKey}-01`,
    );
    void reloadWorkspace(monthKey, nextYear);
  };

  const { monthLedger, staffAccounts, colleagueOptions, recentAuditLogs, todayDhaka } = workspace;

  const billDays = useMemo(
    () =>
      monthLedger.days.filter(
        (d) =>
          d.waterBillBdt > 0 ||
          d.electricityBillBdt > 0 ||
          d.shopRentBdt > 0 ||
          d.dailyUtilityBdt > 0 ||
          d.billNotes.length > 0,
      ),
    [monthLedger.days],
  );

  const loadBillDateFields = (targetDate: string) => {
    setBillDate(targetDate);
    const existing = monthLedger.days.find((d) => d.settlementDate === targetDate);
    if (existing) {
      setBillDaily(existing.dailyUtilityBdt > 0 ? String(existing.dailyUtilityBdt) : '');
      setBillWater(existing.waterBillBdt > 0 ? String(existing.waterBillBdt) : '');
      setBillElectric(existing.electricityBillBdt > 0 ? String(existing.electricityBillBdt) : '');
      setBillRent(existing.shopRentBdt > 0 ? String(existing.shopRentBdt) : '');
      setBillNote(existing.billNotes);
    } else {
      setBillDaily('');
      setBillWater('');
      setBillElectric('');
      setBillRent('');
      setBillNote('');
    }
  };

  const handleSaveUtilityBill = async (e: FormEvent) => {
    e.preventDefault();
    setSavingBill(true);
    try {
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_utility_bill',
          settlementDate: billDate,
          dailyUtilityBdt: Number(billDaily) || 0,
          waterBillBdt: Number(billWater) || 0,
          electricityBillBdt: Number(billElectric) || 0,
          shopRentBdt: Number(billRent) || 0,
          billNotes: billNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not save utility bills.');

      pushToast({
        title: 'Utility & Shop Bills Saved',
        description: `Updated bills for ${billDate} and synced Utility Total automatically.`,
        variant: 'success',
      });
      await reloadWorkspace();
      onRefreshParent();
    } catch (err) {
      pushToast({
        title: 'Bill update failed',
        description: err instanceof Error ? err.message : 'Unable to save bills.',
        variant: 'error',
      });
    } finally {
      setSavingBill(false);
    }
  };

  const handleToggleVerifyDay = async (day: ComputedSettlementDay) => {
    setBusyDate(day.settlementDate);
    try {
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_settlement_day',
          settlementDate: day.settlementDate,
          verified: !day.isAdminVerified,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not change verification status.');

      pushToast({
        title: !day.isAdminVerified ? 'Settlement Verified & Locked' : 'Settlement Unlocked',
        description: `${day.settlementDate} audit lock updated.`,
        variant: 'success',
      });
      await reloadWorkspace();
    } catch (err) {
      pushToast({
        title: 'Verification update failed',
        description: err instanceof Error ? err.message : 'Unable to verify row.',
        variant: 'error',
      });
    } finally {
      setBusyDate(null);
    }
  };

  const handleDeleteDay = async (day: ComputedSettlementDay) => {
    if (
      !window.confirm(
        `Delete settlement row for ${day.settlementDate}? Any linked staff payouts on this date will also be deleted.`,
      )
    ) {
      return;
    }
    setBusyDate(day.settlementDate);
    try {
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_settlement_day',
          settlementDate: day.settlementDate,
          reason: 'Removed by Shop Owner',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not delete settlement row.');
      pushToast({
        title: 'Settlement Row Deleted',
        description: `Removed ${day.settlementDate}. Subsequent Prev Cash updated cleanly.`,
        variant: 'info',
      });
      if (editingDay?.settlementDate === day.settlementDate) setEditingDay(null);
      await reloadWorkspace();
    } catch (err) {
      pushToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete row.',
        variant: 'error',
      });
    } finally {
      setBusyDate(null);
    }
  };

  const handleSaveStaffSalaryOrAccess = async (
    staff: StaffAccountMonthlySummary,
    updates: { monthlyBaseSalaryBdt?: number; canEnterDailySettlement?: boolean },
  ) => {
    setSavingStaffId(staff.staffId);
    try {
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_staff_salary_and_access',
          staffId: staff.staffId,
          ...updates,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not update staff settings.');
      pushToast({
        title: `${staff.staffName} Updated`,
        description:
          updates.canEnterDailySettlement !== undefined
            ? updates.canEnterDailySettlement
              ? 'Leave Mode enabled: Staff can enter today’s hishab only (past rows remain locked).'
              : 'Returned to View-Only mode.'
            : 'Monthly base salary saved.',
        variant: 'success',
      });
      await reloadWorkspace();
      onRefreshParent();
    } catch (err) {
      pushToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Unable to update staff config.',
        variant: 'error',
      });
    } finally {
      setSavingStaffId(null);
    }
  };

  const openPayoutModalFor = (staff: StaffAccountMonthlySummary, presetType: PayoutType) => {
    setEditingPayout(null);
    setPayoutModalStaff(staff);
    const defaultDate = todayDhaka.startsWith(`${workspace.selectedMonthKey}-`)
      ? todayDhaka
      : `${workspace.selectedMonthKey}-01`;
    setModalPayoutDate(defaultDate);
    setModalPayoutType(presetType);
    setModalPayoutAmount(
      presetType === 'salary' && staff.remainingSalaryDueBdt > 0
        ? String(staff.remainingSalaryDueBdt)
        : '',
    );
    setModalPayoutNote(
      presetType === 'salary' ? `${monthLedger.monthLabel} Salary Settlement` : '',
    );
  };

  const openEditPayoutModal = (staff: StaffAccountMonthlySummary, payout: StaffPayoutLike) => {
    setEditingPayout(payout);
    setPayoutModalStaff(staff);
    setModalPayoutDate(payout.payout_date);
    setModalPayoutAmount(String(payout.amount_bdt));
    setModalPayoutType((payout.payout_type as PayoutType) || 'advance');
    setModalPayoutNote(payout.notes);
  };

  const handleSubmitModalPayout = async (e: FormEvent) => {
    e.preventDefault();
    if (!payoutModalStaff) return;
    const amt = Number(modalPayoutAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      pushToast({ title: 'Enter a valid positive amount', variant: 'warning' });
      return;
    }

    setSavingModalPayout(true);
    try {
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingPayout
            ? {
                action: 'update_staff_payout',
                payoutId: editingPayout.id,
                payoutDate: modalPayoutDate,
                amountBdt: amt,
                payoutType: modalPayoutType,
                notes: modalPayoutNote.trim(),
              }
            : {
                action: 'record_staff_payout',
                payoutDate: modalPayoutDate,
                staffId: payoutModalStaff.staffId,
                amountBdt: amt,
                payoutType: modalPayoutType,
                notes: modalPayoutNote.trim(),
              },
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not save staff payout.');

      pushToast({
        title: editingPayout ? 'Payout Updated' : 'Payment Recorded & Added to Hishab',
        description: `${formatBdt(amt)} recorded for ${payoutModalStaff.staffName} on ${modalPayoutDate}.`,
        variant: 'success',
      });
      setPayoutModalStaff(null);
      setEditingPayout(null);
      await reloadWorkspace();
      onRefreshParent();
    } catch (err) {
      pushToast({
        title: 'Payout failed',
        description: err instanceof Error ? err.message : 'Unable to save payout.',
        variant: 'error',
      });
    } finally {
      setSavingModalPayout(false);
    }
  };

  const handleDeletePayout = async (payoutId: string) => {
    if (
      !window.confirm(
        'Delete this payout entry? That day’s Employ column will automatically recalculate.',
      )
    ) {
      return;
    }
    try {
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_staff_payout',
          payoutId,
          reason: 'Removed from Admin Staff Accounts',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not delete payout.');
      pushToast({ title: 'Payout Entry Removed', variant: 'info' });
      await reloadWorkspace();
    } catch (err) {
      pushToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Unable to delete payout.',
        variant: 'error',
      });
    }
  };

  const handleExportCsv = () => {
    const csv = buildSettlementMonthCsv(monthLedger);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ember-money-settlement-${monthLedger.monthKey}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    pushToast({
      title: 'CSV Sheet Exported',
      description: `Saved ember-money-settlement-${monthLedger.monthKey}.csv`,
      variant: 'success',
    });
  };

  const handleExportPdf = () => {
    downloadSettlementMonthPdf({ ledger: monthLedger, staffAccounts });
    pushToast({
      title: 'Audit PDF Downloaded',
      description: `Saved ember-money-audit-${monthLedger.monthKey}.pdf`,
      variant: 'success',
    });
  };

  const { totals } = monthLedger;

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <GlassCard variant="default" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FF6A1A]/18 text-[#FFB347]">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-[#FFF7F2]">
                Money Settlement &amp; Business Audit
              </h2>
              <Badge variant="gold">{monthLedger.monthLabel}</Badge>
            </div>
            <p className="text-xs text-[#9B8A82]">
              Date-wise Cash In, Auto Sell, Bazar, Utility &amp; Named Bills, Employee Salaries, and
              Audit Trail.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlowButton
            variant="secondary"
            size="sm"
            leftIcon={<FileSpreadsheet className="h-3.5 w-3.5" />}
            onClick={handleExportCsv}
          >
            Export CSV
          </GlowButton>
          <GlowButton
            variant="secondary"
            size="sm"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={handleExportPdf}
          >
            Audit PDF
          </GlowButton>
        </div>
      </GlassCard>

      {/* Calendar Monthly Folders */}
      <MonthlyCalendarFoldersGrid
        selectedYear={workspace.selectedYear}
        selectedMonthKey={workspace.selectedMonthKey}
        folders={workspace.monthlyFolders}
        loading={loadingFolder}
        onSelectYear={handleSelectYear}
        onSelectMonth={handleSelectMonth}
      />

      {/* Month Top KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <GlassCard variant="default" className="space-y-1">
          <span className="text-[10px] font-semibold text-[#9B8A82] uppercase">Total Sell</span>
          <p className="font-mono text-lg font-bold text-emerald-300">
            {formatBdt(totals.totalSellBdt)}
          </p>
          <span className="text-[10px] text-[#9B8A82]">Auto-calculated</span>
        </GlassCard>
        <GlassCard variant="default" className="space-y-1">
          <span className="text-[10px] font-semibold text-[#9B8A82] uppercase">
            Closing Cash In
          </span>
          <p className="font-mono text-lg font-bold text-[#FFF7F2]">
            {formatBdt(totals.closingCashInBdt)}
          </p>
          <span className="text-[10px] text-[#9B8A82]">
            Opening {formatBdt(totals.openingCashBdt)}
          </span>
        </GlassCard>
        <GlassCard variant="default" className="space-y-1">
          <span className="text-[10px] font-semibold text-[#9B8A82] uppercase">Total Bazar</span>
          <p className="font-mono text-lg font-bold text-[#FFF7F2]">
            {formatBdt(totals.totalBazarBdt)}
          </p>
          <span className="text-[10px] text-[#9B8A82]">Market expense</span>
        </GlassCard>
        <GlassCard variant="default" className="space-y-1">
          <span className="text-[10px] font-semibold text-[#9B8A82] uppercase">
            Utility &amp; Bills
          </span>
          <p className="font-mono text-lg font-bold text-sky-200">
            {formatBdt(totals.totalUtilityBdt)}
          </p>
          <span className="text-[10px] text-[#9B8A82]">Pani + Current + Vara</span>
        </GlassCard>
        <GlassCard variant="default" className="space-y-1">
          <span className="text-[10px] font-semibold text-[#9B8A82] uppercase">
            Employ &amp; Salary
          </span>
          <p className="font-mono text-lg font-bold text-amber-200">
            {formatBdt(totals.totalEmployBdt)}
          </p>
          <span className="text-[10px] text-[#9B8A82]">Staff payouts</span>
        </GlassCard>
        <GlassCard variant="default" className="space-y-1">
          <span className="text-[10px] font-semibold text-[#9B8A82] uppercase">Today Savings</span>
          <p className="font-mono text-lg font-bold text-[#FFB347]">
            {formatBdt(totals.totalSavingsBdt)}
          </p>
          <span className="text-[10px] text-[#9B8A82]">Margin {totals.operatingMarginPct}%</span>
        </GlassCard>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-white/[0.08] bg-[#120C0A]/85 p-1.5">
        {(
          [
            { key: 'sheet', label: 'Daily Hishab Sheet', icon: Banknote },
            { key: 'bills', label: 'Utility & Shop Bills', icon: Receipt },
            { key: 'staff', label: 'Staff Salary & Leave Access', icon: Users },
            { key: 'audit', label: 'Business Audit & Trail', icon: BarChart3 },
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
                'inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-all',
                active
                  ? 'bg-gradient-to-r from-[#FF6A1A] to-[#E5231B] text-white shadow-[0_0_20px_-6px_rgba(255,106,26,0.75)]'
                  : 'text-[#A8948B] hover:bg-white/[0.05] hover:text-[#FFF7F2]',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DAILY HISHAB SHEET */}
      {subTab === 'sheet' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
              {monthLedger.monthLabel} · Date-Wise Settlement Sheet
            </h3>
            <GlowButton
              variant={showEntryForm ? 'secondary' : 'primary'}
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => {
                setEditingDay(null);
                setShowEntryForm((v) => !v);
              }}
            >
              {showEntryForm ? 'Hide Entry Form' : 'Add / Edit Daily Hishab'}
            </GlowButton>
          </div>

          {(showEntryForm || editingDay) && (
            <DailySettlementFormCard
              key={editingDay ? editingDay.id : `admin-${workspace.selectedMonthKey}`}
              mode="admin"
              todayDhaka={todayDhaka}
              selectedMonthKey={workspace.selectedMonthKey}
              carryInFromPriorMonthBdt={monthLedger.carryInFromPriorMonthBdt}
              existingDays={monthLedger.days}
              colleagueOptions={colleagueOptions}
              editingDay={editingDay}
              onClearEditing={() => setEditingDay(null)}
              onSaved={async () => {
                await reloadWorkspace();
                onRefreshParent();
              }}
            />
          )}

          <SettlementDateWiseTable
            ledger={monthLedger}
            viewerRole="admin"
            canEnterToday
            todayDhaka={todayDhaka}
            showEmployeePayoutTags
            busyDate={busyDate}
            onEditDay={(day) => {
              setEditingDay(day);
              setShowEntryForm(true);
            }}
            onToggleVerifyDay={(day) => void handleToggleVerifyDay(day)}
            onDeleteDay={(day) => void handleDeleteDay(day)}
          />
        </div>
      )}

      {/* TAB 2: NAMED UTILITY & RENT BILLS */}
      {subTab === 'bills' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <GlassCard variant="default" className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-sky-300">
                <Droplets className="h-4 w-4" />
                <span>Pani Bill ({monthLedger.monthLabel})</span>
              </div>
              <p className="font-mono text-xl font-bold text-[#FFF7F2]">
                {formatBdt(totals.totalWaterBillBdt)}
              </p>
            </GlassCard>
            <GlassCard variant="default" className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-amber-300">
                <Zap className="h-4 w-4" />
                <span>Current Bill</span>
              </div>
              <p className="font-mono text-xl font-bold text-[#FFF7F2]">
                {formatBdt(totals.totalElectricityBillBdt)}
              </p>
            </GlassCard>
            <GlassCard variant="default" className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-orange-300">
                <Home className="h-4 w-4" />
                <span>Dokan Vara (Shop Rent)</span>
              </div>
              <p className="font-mono text-xl font-bold text-[#FFF7F2]">
                {formatBdt(totals.totalShopRentBdt)}
              </p>
            </GlassCard>
            <GlassCard variant="default" className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-[#D7C7BF]">
                <Receipt className="h-4 w-4 text-[#FFB347]" />
                <span>Daily Utility Misc</span>
              </div>
              <p className="font-mono text-xl font-bold text-[#FFF7F2]">
                {formatBdt(totals.totalDailyUtilityBdt)}
              </p>
            </GlassCard>
          </div>

          <GlassCard variant="ember" className="space-y-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
                Record or Edit Specific-Date Utility Bill (Pani / Current / Dokan Vara)
              </h3>
              <p className="text-xs text-[#B8A59D]">
                Saving a bill on any date keeps Cash In / Bazar unchanged and automatically updates
                that date&apos;s Utility Total &amp; Today Sell.
              </p>
            </div>

            <form onSubmit={handleSaveUtilityBill} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#D7C7BF]">Bill Date</label>
                  <input
                    type="date"
                    value={billDate}
                    onChange={(e) => loadBillDateFields(e.target.value)}
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#0A0706]/80 px-3 font-mono text-sm text-[#FFF7F2] focus:border-[#FF6A1A]/60 focus:outline-none"
                    required
                  />
                </div>
                <Input
                  label="Pani Bill (৳)"
                  type="number"
                  min="0"
                  step="0.01"
                  value={billWater}
                  onChange={(e) => setBillWater(e.target.value)}
                  placeholder="0"
                />
                <Input
                  label="Current Bill (৳)"
                  type="number"
                  min="0"
                  step="0.01"
                  value={billElectric}
                  onChange={(e) => setBillElectric(e.target.value)}
                  placeholder="0"
                />
                <Input
                  label="Dokan Vara (৳)"
                  type="number"
                  min="0"
                  step="0.01"
                  value={billRent}
                  onChange={(e) => setBillRent(e.target.value)}
                  placeholder="0"
                />
                <Input
                  label="Daily Utility (৳)"
                  type="number"
                  min="0"
                  step="0.01"
                  value={billDaily}
                  onChange={(e) => setBillDaily(e.target.value)}
                  placeholder="0"
                />
              </div>

              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-[240px] flex-1">
                  <Input
                    label="Bill Note / Meter Reference"
                    value={billNote}
                    onChange={(e) => setBillNote(e.target.value)}
                    placeholder="e.g. WASA December bill / DESCO / Shop Rent"
                  />
                </div>
                <GlowButton type="submit" variant="primary" loading={savingBill}>
                  Save / Update Bill on Date
                </GlowButton>
              </div>
            </form>
          </GlassCard>

          <GlassCard variant="default" className="space-y-3">
            <h4 className="font-display text-sm font-bold text-[#FFF7F2]">
              {monthLedger.monthLabel} · Specific Utility &amp; Rent Register
            </h4>
            {billDays.length === 0 ? (
              <p className="text-xs text-[#9B8A82]">No utility bills entered in this month yet.</p>
            ) : (
              <div className="space-y-2">
                {billDays.map((day) => (
                  <div
                    key={day.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0A0706]/55 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-mono font-bold text-[#FFF7F2]">{day.settlementDate}</p>
                      {day.billNotes && (
                        <p className="text-[11px] text-[#9B8A82]">{day.billNotes}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono">
                      {day.waterBillBdt > 0 && (
                        <Badge variant="neutral">Pani {formatBdt(day.waterBillBdt)}</Badge>
                      )}
                      {day.electricityBillBdt > 0 && (
                        <Badge variant="waiting">Current {formatBdt(day.electricityBillBdt)}</Badge>
                      )}
                      {day.shopRentBdt > 0 && (
                        <Badge variant="ember">Vara {formatBdt(day.shopRentBdt)}</Badge>
                      )}
                      {day.dailyUtilityBdt > 0 && (
                        <Badge variant="neutral">Daily {formatBdt(day.dailyUtilityBdt)}</Badge>
                      )}
                      <span className="font-bold text-[#FFB347]">
                        = {formatBdt(day.utilityTotalBdt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => loadBillDateFields(day.settlementDate)}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[10px] text-[#FFF7F2] hover:border-[#FF6A1A]/50"
                      >
                        <Pencil className="h-3 w-3 text-[#FFB347]" /> Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* TAB 3: STAFF SALARY ACCOUNTS & LEAVE MODE ACCESS */}
      {subTab === 'staff' && (
        <div className="space-y-4">
          {staffAccounts.length === 0 ? (
            <GlassCard variant="default" className="p-6 text-center text-xs text-[#9B8A82]">
              No active staff members registered yet. Once staff sign up, their monthly salary
              balances, advances, and daily entry access controls appear here.
            </GlassCard>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {staffAccounts.map((staff) => {
                const draftSalary =
                  salaryDrafts[staff.staffId] ?? String(staff.monthlyBaseSalaryBdt || '');
                const isBusy = savingStaffId === staff.staffId;

                return (
                  <GlassCard key={staff.staffId} variant="default" className="space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-display text-base font-bold text-[#FFF7F2]">
                            {staff.staffName}
                          </h4>
                          {!staff.active && <Badge variant="rejected">Inactive</Badge>}
                          <Badge variant={staff.canEnterDailySettlement ? 'approved' : 'neutral'}>
                            {staff.canEnterDailySettlement
                              ? 'Leave Mode: Can Enter Today'
                              : 'View-Only Mode'}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#9B8A82]">
                          {monthLedger.monthLabel} Financial Account
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleSaveStaffSalaryOrAccess(staff, {
                            canEnterDailySettlement: !staff.canEnterDailySettlement,
                          })
                        }
                        className={cn(
                          'inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40',
                          staff.canEnterDailySettlement
                            ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                            : 'border-white/10 bg-white/[0.04] text-[#D7C7BF] hover:border-[#FF6A1A]/50',
                        )}
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        {staff.canEnterDailySettlement
                          ? 'Revoke Today Access'
                          : 'Grant Today Entry Access'}
                      </button>
                    </div>

                    {/* Base Salary & Account Totals */}
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-xl border border-white/[0.06] bg-[#0A0706]/55 p-2.5">
                        <span className="block text-[9px] text-[#9B8A82] uppercase">
                          Base Salary
                        </span>
                        <span className="font-mono text-sm font-bold text-[#FFF7F2]">
                          {formatBdt(staff.monthlyBaseSalaryBdt)}
                        </span>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-[#0A0706]/55 p-2.5">
                        <span className="block text-[9px] text-[#9B8A82] uppercase">
                          Taken Mid-Month
                        </span>
                        <span className="font-mono text-sm font-bold text-amber-300">
                          {formatBdt(staff.advancesAndAllowancesBdt)}
                        </span>
                      </div>
                      <div className="rounded-xl border border-white/[0.06] bg-[#0A0706]/55 p-2.5">
                        <span className="block text-[9px] text-[#9B8A82] uppercase">
                          Salary Paid
                        </span>
                        <span className="font-mono text-sm font-bold text-emerald-300">
                          {formatBdt(staff.salaryPaidBdt)}
                        </span>
                      </div>
                      <div className="rounded-xl border border-[#FF6A1A]/25 bg-[#FF6A1A]/10 p-2.5">
                        <span className="block text-[9px] text-[#FFB347] uppercase">
                          Remaining Due
                        </span>
                        <span className="font-mono text-sm font-bold text-[#FFB347]">
                          {formatBdt(staff.remainingSalaryDueBdt)}
                        </span>
                      </div>
                    </div>

                    {/* Inline Base Salary Update + Action Buttons */}
                    <div className="flex flex-wrap items-end gap-2 border-t border-white/[0.06] pt-3">
                      <div className="min-w-[140px] flex-1">
                        <Input
                          label="Monthly Base Salary (৳)"
                          type="number"
                          min="0"
                          step="1"
                          placeholder="e.g. 12000"
                          value={draftSalary}
                          onChange={(e) =>
                            setSalaryDrafts((prev) => ({
                              ...prev,
                              [staff.staffId]: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <GlowButton
                        variant="secondary"
                        size="sm"
                        loading={isBusy}
                        onClick={() =>
                          void handleSaveStaffSalaryOrAccess(staff, {
                            monthlyBaseSalaryBdt: Number(draftSalary) || 0,
                          })
                        }
                      >
                        Save Salary
                      </GlowButton>
                      <GlowButton
                        variant="secondary"
                        size="sm"
                        onClick={() => openPayoutModalFor(staff, 'advance')}
                      >
                        + Advance Cash
                      </GlowButton>
                      <GlowButton
                        variant="primary"
                        size="sm"
                        onClick={() => openPayoutModalFor(staff, 'salary')}
                      >
                        Pay Month-End Salary
                      </GlowButton>
                    </div>

                    {/* Itemized Payout History for this Staff */}
                    {staff.payouts.length > 0 && (
                      <div className="space-y-1.5 border-t border-white/[0.06] pt-2.5">
                        <p className="text-[10px] font-semibold tracking-wider text-[#9B8A82] uppercase">
                          {monthLedger.monthLabel} Cash &amp; Salary Ledger ({staff.payouts.length})
                        </p>
                        {staff.payouts.map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#0A0706]/55 px-2.5 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-mono text-[#D7C7BF]">{p.payout_date}</span>
                              <span className="mx-1.5 text-[#6F5F58]">·</span>
                              <Badge variant={p.payout_type === 'salary' ? 'approved' : 'waiting'}>
                                {p.payout_type.replace(/_/g, ' ')}
                              </Badge>
                              {p.notes && (
                                <span className="ml-2 text-[11px] text-[#9B8A82]">{p.notes}</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 font-mono">
                              <span className="font-bold text-[#FFF7F2]">
                                {formatBdt(Number(p.amount_bdt))}
                              </span>
                              <button
                                type="button"
                                onClick={() => openEditPayoutModal(staff, p)}
                                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/10 text-[#D7C7BF] hover:text-[#FFF7F2]"
                                title="Edit payout"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeletePayout(p.id)}
                                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-white/10 text-rose-300 hover:bg-rose-500/15"
                                title="Delete payout"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </GlassCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BUSINESS AUDIT & TRAIL */}
      {subTab === 'audit' && (
        <div className="space-y-4">
          <SettlementAuditChartsPanel ledger={monthLedger} />

          <GlassCard variant="default" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#FFB347]" />
                <h4 className="font-display text-sm font-bold text-[#FFF7F2]">
                  Immutable Money Settlement Audit Trail ({recentAuditLogs.length})
                </h4>
              </div>
              <Badge variant="gold">
                <ShieldCheck className="mr-1 h-3 w-3" /> Append-Only Log
              </Badge>
            </div>

            {recentAuditLogs.length === 0 ? (
              <p className="text-xs text-[#9B8A82]">No settlement audit events logged yet.</p>
            ) : (
              <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                {recentAuditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0A0706]/55 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#FFF7F2]">{log.actor_name}</span>
                        <Badge variant="ember">{log.action.replace(/_/g, ' ')}</Badge>
                      </div>
                      <p className="mt-1 font-mono text-[11px] text-[#9B8A82]">
                        {JSON.stringify(log.details)}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-[#A8948B]">
                      {formatInTimeZone(
                        new Date(log.created_at),
                        SHOP_TIMEZONE,
                        'dd MMM yyyy HH:mm',
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* Pay / Edit Staff Cash or Month-End Salary Modal */}
      <Modal
        open={Boolean(payoutModalStaff)}
        onClose={() => {
          setPayoutModalStaff(null);
          setEditingPayout(null);
        }}
        title={
          editingPayout
            ? `Edit Payout · ${payoutModalStaff?.staffName ?? ''}`
            : `Pay Cash / Salary · ${payoutModalStaff?.staffName ?? ''}`
        }
        subtitle="Automatically credits this employee's account AND adds into that date's Employ column."
      >
        <form onSubmit={handleSubmitModalPayout} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#D7C7BF]">Payment Date</label>
              <input
                type="date"
                value={modalPayoutDate}
                onChange={(e) => setModalPayoutDate(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0A0706]/80 px-3 font-mono text-sm text-[#FFF7F2] focus:border-[#FF6A1A]/60 focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#D7C7BF]">Payment Type</label>
              <select
                value={modalPayoutType}
                onChange={(e) => setModalPayoutType(e.target.value as PayoutType)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2] focus:border-[#FF6A1A]/60 focus:outline-none"
              >
                <option value="salary">Month-End Salary</option>
                <option value="advance">Advance</option>
                <option value="daily_allowance">Daily Allowance</option>
                <option value="bonus">Bonus</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <Input
            label="Amount (BDT ৳)"
            type="number"
            min="1"
            step="0.01"
            value={modalPayoutAmount}
            onChange={(e) => setModalPayoutAmount(e.target.value)}
            placeholder="e.g. 1000"
            required
          />

          <Input
            label="Payment Note"
            value={modalPayoutNote}
            onChange={(e) => setModalPayoutNote(e.target.value)}
            placeholder="e.g. Mid-month advance from drawer"
          />

          <div className="flex justify-end gap-2 pt-2">
            <GlowButton
              type="button"
              variant="secondary"
              onClick={() => {
                setPayoutModalStaff(null);
                setEditingPayout(null);
              }}
            >
              Cancel
            </GlowButton>
            <GlowButton type="submit" variant="primary" loading={savingModalPayout}>
              {editingPayout ? 'Update Payout' : 'Confirm & Record'}
            </GlowButton>
          </div>
        </form>
      </Modal>
    </div>
  );
}
