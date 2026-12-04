'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import {
  Banknote,
  CheckCircle2,
  Droplets,
  Home,
  Plus,
  ShieldCheck,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import { Badge, GlassCard, GlowButton, Input, useToast } from '@/components/ui';
import {
  calculateTodaySell,
  formatBdt,
  nonNegativeBdt,
  type ComputedSettlementDay,
  type PayoutType,
} from '@/features/settlement';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { DailyFormulaCalculatorBar } from './SettlementSharedViews';

function numVal(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

export function DailySettlementFormCard({
  mode,
  todayDhaka,
  selectedMonthKey,
  carryInFromPriorMonthBdt,
  existingDays,
  employeeOptions,
  editingDay,
  onClearEditing,
  onSaved,
}: {
  mode: 'admin' | 'staff';
  todayDhaka: string;
  selectedMonthKey: string;
  carryInFromPriorMonthBdt: number;
  existingDays: ComputedSettlementDay[];
  employeeOptions: Array<{ id: string; name: string; designation: string }>;
  editingDay: ComputedSettlementDay | null;
  onClearEditing?: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const { pushToast } = useToast();
  const isStaff = mode === 'staff';
  const defaultDate = isStaff
    ? todayDhaka
    : todayDhaka.startsWith(`${selectedMonthKey}-`)
      ? todayDhaka
      : `${selectedMonthKey}-01`;

  const [settlementDate, setSettlementDate] = useState(editingDay?.settlementDate ?? defaultDate);
  const [cashIn, setCashIn] = useState(editingDay ? String(editingDay.cashInBdt) : '');
  const [bazar, setBazar] = useState(editingDay ? String(editingDay.bazarBdt) : '');
  const [dailyUtility, setDailyUtility] = useState(
    editingDay ? String(editingDay.dailyUtilityBdt) : '',
  );
  const [waterBill, setWaterBill] = useState(
    editingDay && editingDay.waterBillBdt > 0 ? String(editingDay.waterBillBdt) : '',
  );
  const [electricityBill, setElectricityBill] = useState(
    editingDay && editingDay.electricityBillBdt > 0 ? String(editingDay.electricityBillBdt) : '',
  );
  const [shopRent, setShopRent] = useState(
    editingDay && editingDay.shopRentBdt > 0 ? String(editingDay.shopRentBdt) : '',
  );
  const [employMisc, setEmployMisc] = useState(
    editingDay && editingDay.employMiscBdt > 0 ? String(editingDay.employMiscBdt) : '',
  );
  const [todaySavings, setTodaySavings] = useState(
    editingDay ? String(editingDay.todaySavingsBdt) : '',
  );
  const [openingOverride, setOpeningOverride] = useState(
    editingDay?.openingCashOverrideBdt !== null && editingDay?.openingCashOverrideBdt !== undefined
      ? String(editingDay.openingCashOverrideBdt)
      : '',
  );
  const [notes, setNotes] = useState(editingDay?.notes ?? '');
  const [billNotes, setBillNotes] = useState(editingDay?.billNotes ?? '');
  const [markVerified, setMarkVerified] = useState(editingDay?.isAdminVerified ?? false);

  // Optional inline cash given to a shop employee (kormocari) on this date
  const [payoutEmployeeId, setPayoutEmployeeId] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutType, setPayoutType] = useState<PayoutType>('advance');
  const [payoutNote, setPayoutNote] = useState('');
  const [saving, setSaving] = useState(false);

  const matchedExisting = useMemo(
    () => existingDays.find((d) => d.settlementDate === settlementDate) ?? null,
    [existingDays, settlementDate],
  );

  const handleDateChange = (nextDate: string) => {
    if (isStaff) return;
    setSettlementDate(nextDate);
    const found = existingDays.find((d) => d.settlementDate === nextDate);
    if (found) {
      setCashIn(String(found.cashInBdt));
      setBazar(String(found.bazarBdt));
      setDailyUtility(String(found.dailyUtilityBdt));
      setWaterBill(found.waterBillBdt > 0 ? String(found.waterBillBdt) : '');
      setElectricityBill(found.electricityBillBdt > 0 ? String(found.electricityBillBdt) : '');
      setShopRent(found.shopRentBdt > 0 ? String(found.shopRentBdt) : '');
      setEmployMisc(found.employMiscBdt > 0 ? String(found.employMiscBdt) : '');
      setTodaySavings(String(found.todaySavingsBdt));
      setOpeningOverride(
        found.openingCashOverrideBdt !== null ? String(found.openingCashOverrideBdt) : '',
      );
      setNotes(found.notes);
      setBillNotes(found.billNotes);
      setMarkVerified(found.isAdminVerified);
    } else {
      setCashIn('');
      setBazar('');
      setDailyUtility('');
      setWaterBill('');
      setElectricityBill('');
      setShopRent('');
      setEmployMisc('');
      setTodaySavings('');
      setOpeningOverride('');
      setNotes('');
      setBillNotes('');
      setMarkVerified(false);
    }
  };

  const resolvedPrevCash = useMemo(() => {
    if (!isStaff && openingOverride.trim().length > 0) {
      return numVal(openingOverride);
    }
    const priorRows = existingDays
      .filter((d) => d.settlementDate < settlementDate)
      .sort((a, b) => b.settlementDate.localeCompare(a.settlementDate));
    return priorRows[0] ? nonNegativeBdt(priorRows[0].cashInBdt) : carryInFromPriorMonthBdt;
  }, [carryInFromPriorMonthBdt, existingDays, isStaff, openingOverride, settlementDate]);

  const existingPayoutsTotal = matchedExisting?.employPayoutsBdt ?? 0;
  const pendingInlinePayout =
    payoutEmployeeId && numVal(payoutAmount) > 0 ? numVal(payoutAmount) : 0;
  const totalEmployPreview = existingPayoutsTotal + numVal(employMisc) + pendingInlinePayout;

  const liveCalc = calculateTodaySell({
    prevCashBdt: resolvedPrevCash,
    cashInBdt: numVal(cashIn),
    bazarBdt: numVal(bazar),
    dailyUtilityBdt: numVal(dailyUtility),
    waterBillBdt: numVal(waterBill),
    electricityBillBdt: numVal(electricityBill),
    shopRentBdt: numVal(shopRent),
    employTotalBdt: totalEmployPreview,
    todaySavingsBdt: numVal(todaySavings),
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isStaff && matchedExisting?.isAdminVerified) {
      pushToast({
        title: 'Locked by Shop Owner',
        description: 'Today’s hishab has already been verified and locked by Admin.',
        variant: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      const hasInlinePayout = Boolean(payoutEmployeeId && numVal(payoutAmount) > 0);
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_daily',
          settlementDate: isStaff ? todayDhaka : settlementDate,
          cashInBdt: numVal(cashIn),
          openingCashOverrideBdt:
            isStaff || openingOverride.trim().length === 0 ? null : numVal(openingOverride),
          bazarBdt: numVal(bazar),
          dailyUtilityBdt: numVal(dailyUtility),
          waterBillBdt: numVal(waterBill),
          electricityBillBdt: numVal(electricityBill),
          shopRentBdt: numVal(shopRent),
          employMiscBdt: numVal(employMisc),
          todaySavingsBdt: numVal(todaySavings),
          notes: notes.trim(),
          billNotes: billNotes.trim(),
          markVerified: isStaff ? undefined : markVerified,
          inlinePayout: hasInlinePayout
            ? {
                employeeId: payoutEmployeeId,
                amountBdt: numVal(payoutAmount),
                payoutType,
                notes: payoutNote.trim(),
              }
            : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Could not save daily settlement.');

      pushToast({
        title: matchedExisting ? 'Daily Hishab Updated' : 'Daily Hishab Saved',
        description: `${isStaff ? todayDhaka : settlementDate} · Today Sell auto-calculated as ${formatBdt(liveCalc.todaySellBdt)}`,
        variant: 'success',
      });

      setPayoutEmployeeId('');
      setPayoutAmount('');
      setPayoutNote('');
      onClearEditing?.();
      await onSaved();
    } catch (err) {
      pushToast({
        title: 'Settlement save failed',
        description: err instanceof Error ? err.message : 'Unable to save entry.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const formattedDateLabel = /^\d{4}-\d{2}-\d{2}$/.test(settlementDate)
    ? formatInTimeZone(
        new Date(`${settlementDate}T12:00:00+06:00`),
        SHOP_TIMEZONE,
        'EEE, dd MMM yyyy',
      )
    : settlementDate;

  return (
    <GlassCard variant="ember" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF6A1A]/20 text-[#FFB347]">
            <Banknote className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
              {editingDay
                ? `Editing Hishab (${editingDay.settlementDate})`
                : 'Daily Money Settlement Entry'}
            </h3>
            <p className="text-[11px] text-[#B8A59D]">
              {formattedDateLabel} · Prev Cash automatically links from previous day&apos;s Cash In
              (<span className="font-mono text-[#FFB347]">{formatBdt(resolvedPrevCash)}</span>)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {matchedExisting && (
            <Badge variant={matchedExisting.isAdminVerified ? 'approved' : 'waiting'}>
              {matchedExisting.isAdminVerified ? 'Verified Lock' : 'Existing Entry'}
            </Badge>
          )}
          {editingDay && onClearEditing && (
            <button
              type="button"
              onClick={onClearEditing}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-xs text-[#D7C7BF] hover:text-[#FFF7F2]"
            >
              <X className="h-3.5 w-3.5" /> Cancel Edit
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#D7C7BF]">
              Settlement Date {isStaff ? '(Locked to Today)' : ''}
            </label>
            <input
              type="date"
              value={isStaff ? todayDhaka : settlementDate}
              disabled={isStaff}
              onChange={(e) => handleDateChange(e.target.value)}
              className={cn(
                'h-11 w-full rounded-xl border border-white/10 bg-[#0A0706]/80 px-3 font-mono text-sm text-[#FFF7F2] focus:border-[#FF6A1A]/60 focus:outline-none',
                isStaff && 'cursor-not-allowed opacity-70',
              )}
              required
            />
          </div>

          <Input
            label="Cash In (Ending Drawer ৳)"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="0"
            value={cashIn}
            onChange={(e) => setCashIn(e.target.value)}
            required
          />

          <Input
            label="Bazar (৳)"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="0"
            value={bazar}
            onChange={(e) => setBazar(e.target.value)}
          />

          <Input
            label="Today Savings (৳)"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="0"
            value={todaySavings}
            onChange={(e) => setTodaySavings(e.target.value)}
          />
        </div>

        {/* Utility + Named Bills Breakdown */}
        <div className="rounded-2xl border border-white/[0.07] bg-[#0A0706]/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#FFF7F2]">
              Utility &amp; Specific Bills{' '}
              <span className="text-[#9B8A82]">(All combine into Utility column)</span>
            </p>
            <span className="font-mono text-xs font-bold text-[#FFB347]">
              Total Utility: {formatBdt(liveCalc.utilityTotalBdt)}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Daily Misc Utility (৳)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="0"
              leftIcon={<Zap className="h-3.5 w-3.5 text-[#FFB347]" />}
              value={dailyUtility}
              onChange={(e) => setDailyUtility(e.target.value)}
            />
            <Input
              label="Pani Bill (Water ৳)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="0"
              leftIcon={<Droplets className="h-3.5 w-3.5 text-sky-300" />}
              value={waterBill}
              onChange={(e) => setWaterBill(e.target.value)}
            />
            <Input
              label="Current Bill (Electricity ৳)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="0"
              leftIcon={<Zap className="h-3.5 w-3.5 text-amber-300" />}
              value={electricityBill}
              onChange={(e) => setElectricityBill(e.target.value)}
            />
            <Input
              label="Dokan Vara (Shop Rent ৳)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="0"
              leftIcon={<Home className="h-3.5 w-3.5 text-orange-300" />}
              value={shopRent}
              onChange={(e) => setShopRent(e.target.value)}
            />
          </div>
        </div>

        {/* Employ Cash + Instant Staff Payout Link */}
        <div className="rounded-2xl border border-white/[0.07] bg-[#0A0706]/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#FFF7F2]">
                Employ Expense &amp; Cash Given to Kormocari (Shop Employees)
              </p>
              <p className="text-[11px] text-[#9B8A82]">
                Select a shop employee below to credit their salary/advance account AND add into
                today&apos;s Employ column automatically.
              </p>
            </div>
            <div className="text-right font-mono text-xs">
              <span className="text-[#9B8A82]">Tagged: {formatBdt(existingPayoutsTotal)}</span>
              <span className="ml-2 font-bold text-[#FFB347]">
                Employ Total: {formatBdt(totalEmployPreview)}
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#D7C7BF]">
                Give Cash to Employ (Optional)
              </label>
              <select
                value={payoutEmployeeId}
                onChange={(e) => setPayoutEmployeeId(e.target.value)}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2] focus:border-[#FF6A1A]/60 focus:outline-none"
              >
                <option value="">
                  {employeeOptions.length === 0
                    ? 'No shop employees added yet'
                    : 'No specific employee payout'}
                </option>
                {employeeOptions.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.designation})
                  </option>
                ))}
              </select>
            </div>

            <Input
              label="Employ Cash Amount (৳)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="e.g. 1000"
              leftIcon={<UserPlus className="h-3.5 w-3.5 text-[#FFB347]" />}
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              disabled={!payoutEmployeeId}
            />

            <div>
              <label className="mb-1 block text-xs font-medium text-[#D7C7BF]">Payout Type</label>
              <select
                value={payoutType}
                onChange={(e) => setPayoutType(e.target.value as PayoutType)}
                disabled={!payoutEmployeeId}
                className="h-11 w-full rounded-xl border border-white/10 bg-[#0A0706]/80 px-3 text-xs text-[#FFF7F2] focus:border-[#FF6A1A]/60 focus:outline-none disabled:opacity-50"
              >
                <option value="advance">Advance</option>
                <option value="daily_allowance">Daily Allowance</option>
                {!isStaff && <option value="salary">Month-End Salary</option>}
                {!isStaff && <option value="bonus">Bonus</option>}
                <option value="other">Other</option>
              </select>
            </div>

            <Input
              label="Payout Note"
              placeholder="e.g. Mid-month cash"
              value={payoutNote}
              onChange={(e) => setPayoutNote(e.target.value)}
              disabled={!payoutEmployeeId}
            />

            <Input
              label="Other Employ Expense (৳)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="0"
              value={employMisc}
              onChange={(e) => setEmployMisc(e.target.value)}
            />
          </div>
        </div>

        {/* Notes + Admin Options */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            label="Daily Hishab Note"
            placeholder="Any note for today..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Input
            label="Bill Details Note (Optional)"
            placeholder="e.g. DESCO meter / Shop rent month"
            value={billNotes}
            onChange={(e) => setBillNotes(e.target.value)}
          />
          {!isStaff && (
            <Input
              label="Prev Cash Override (Optional ৳)"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder={`Auto (${resolvedPrevCash})`}
              value={openingOverride}
              onChange={(e) => setOpeningOverride(e.target.value)}
            />
          )}
        </div>

        <DailyFormulaCalculatorBar
          prevCashBdt={resolvedPrevCash}
          cashInBdt={numVal(cashIn)}
          bazarBdt={numVal(bazar)}
          dailyUtilityBdt={numVal(dailyUtility)}
          waterBillBdt={numVal(waterBill)}
          electricityBillBdt={numVal(electricityBill)}
          shopRentBdt={numVal(shopRent)}
          employTotalBdt={totalEmployPreview}
          todaySavingsBdt={numVal(todaySavings)}
          todaySellBdt={liveCalc.todaySellBdt}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          {!isStaff ? (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#D7C7BF]">
              <input
                type="checkbox"
                checked={markVerified}
                onChange={(e) => setMarkVerified(e.target.checked)}
                className="h-4 w-4 accent-[#FF6A1A]"
              />
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              <span>Verify &amp; lock row after saving (prevents Staff edits)</span>
            </label>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              <span>Saving Today ({todayDhaka}) only · Prior dates stay locked</span>
            </div>
          )}

          <GlowButton
            type="submit"
            variant="primary"
            loading={saving}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            {matchedExisting ? 'Update Daily Hishab' : 'Save Daily Hishab'}
          </GlowButton>
        </div>
      </form>
    </GlassCard>
  );
}
