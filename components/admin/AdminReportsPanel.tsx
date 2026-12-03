'use client';

import { useMemo, useState } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Lock,
  LockOpen,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { TiltCard } from '@/components/three';
import {
  AnimatedCounter,
  Badge,
  EmptyState,
  GlassCard,
  GlowButton,
  useToast,
} from '@/components/ui';
import { buildMonthlyReportCsv, type MonthlyAccountingReport } from '@/features/reports';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { downloadAdminMonthlyPdf } from '@/lib/pdf/monthly-report-pdf';
import { cn, formatMinutesAsDuration } from '@/lib/utils';
import type { Database } from '@/types/database';

type ClosureRow = Database['public']['Tables']['monthly_closures']['Row'];

interface AdminReportsPanelProps {
  initialReport: MonthlyAccountingReport;
  initialClosure: ClosureRow | null;
  onRefresh: () => void;
}

export function AdminReportsPanel({
  initialReport,
  initialClosure,
  onRefresh,
}: AdminReportsPanelProps) {
  const { pushToast } = useToast();
  const [selectedMonth, setSelectedMonth] = useState(initialReport.monthKey);
  const [report, setReport] = useState<MonthlyAccountingReport>(initialReport);
  const [closure, setClosure] = useState<ClosureRow | null>(initialClosure);
  const [loadingMonth, setLoadingMonth] = useState(false);

  const [chartMetric, setChartMetric] = useState<'hours' | 'shifts' | 'net'>('hours');
  const [lockReasonDraft, setLockReasonDraft] = useState('');
  const [busyAction, setBusyAction] = useState<'lock' | 'unlock' | 'publish' | null>(null);

  const isLocked = Boolean(closure?.is_locked);

  const handleLoadMonth = async (monthKey: string) => {
    setSelectedMonth(monthKey);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return;

    setLoadingMonth(true);
    try {
      const res = await fetch(`/api/admin/reports?month=${encodeURIComponent(monthKey)}`);
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Could not load monthly report.');
      setReport(payload.report);
      setClosure(payload.closure ?? null);
    } catch (err) {
      pushToast({
        title: 'Failed to load month report',
        description: err instanceof Error ? err.message : 'Unable to fetch report.',
        variant: 'error',
      });
    } finally {
      setLoadingMonth(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildMonthlyReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ember-monthly-accounting-${report.monthKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    pushToast({
      title: 'CSV Export Downloaded',
      description: `Saved ember-monthly-accounting-${report.monthKey}.csv`,
      variant: 'success',
    });
  };

  const handleDownloadPdf = () => {
    downloadAdminMonthlyPdf({ report, isLocked });
    pushToast({
      title: 'PDF Statement Downloaded',
      description: `Saved ember-monthly-accounting-${report.monthKey}.pdf`,
      variant: 'success',
    });
  };

  const handleLockOrUnlock = async (action: 'lock' | 'unlock') => {
    const reason = lockReasonDraft.trim();
    if (reason.length < 3) {
      pushToast({
        title: 'Audit reason required',
        description: `Enter a short reason (min 3 chars) to ${action} ${report.monthKey}.`,
        variant: 'warning',
      });
      return;
    }

    setBusyAction(action);
    try {
      const res = await fetch('/api/admin/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, monthKey: report.monthKey, reason }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? `Failed to ${action} month.`);

      setClosure(payload.closure ?? null);
      if (payload.report) setReport(payload.report);
      setLockReasonDraft('');
      pushToast({
        title:
          action === 'lock'
            ? `Month ${report.monthKey} Locked`
            : `Month ${report.monthKey} Reopened`,
        description:
          action === 'lock'
            ? 'Snapshot frozen; changes blocked without an audit reopen entry.'
            : 'Logged in audit_log; month can be edited again.',
        variant: action === 'lock' ? 'success' : 'warning',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Month lock update failed',
        description: err instanceof Error ? err.message : 'Unable to update lock state.',
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishSummaries = async () => {
    setBusyAction('publish');
    try {
      const res = await fetch('/api/admin/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish_summaries', monthKey: report.monthKey }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? 'Failed to publish monthly summaries.');

      pushToast({
        title: `Sent ${report.monthKey} Summary Alerts`,
        description: `Notified ${payload.notifiedCount} active staff member(s) in-app & via push.`,
        variant: 'success',
      });
      onRefresh();
    } catch (err) {
      pushToast({
        title: 'Publish failed',
        description: err instanceof Error ? err.message : 'Unable to send monthly summaries.',
        variant: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const chartMax = useMemo(() => {
    if (report.staffRows.length === 0) return 1;
    if (chartMetric === 'hours') {
      return Math.max(60, ...report.staffRows.map((r) => r.totalWorkedMinutes));
    }
    if (chartMetric === 'shifts') {
      return Math.max(1, ...report.staffRows.map((r) => r.shiftsWorked));
    }
    return Math.max(30, ...report.staffRows.map((r) => Math.abs(r.netBalanceMinutes)));
  }, [report.staffRows, chartMetric]);

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <GlassCard variant="ember" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-[#FFB347]" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-[#FFF7F2]">
                  Monthly Accounting &amp; Payroll Close ({report.monthKey})
                </h2>
                <Badge
                  variant={isLocked ? 'approved' : 'waiting'}
                  icon={isLocked ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
                >
                  {isLocked ? 'Locked Closed' : 'Open Month'}
                </Badge>
              </div>
              <p className="text-xs text-[#D7C7BF]">
                Asia/Dhaka · {report.openDaysCount} open days ({report.fridayClosedCount} Fridays
                excluded automatically)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              aria-label="Report month"
              value={selectedMonth}
              disabled={loadingMonth}
              onChange={(e) => void handleLoadMonth(e.target.value)}
              className="h-9 rounded-xl border border-white/15 bg-[#0A0706]/85 px-3 text-xs text-[#FFF7F2]"
            />
            <GlowButton
              variant="secondary"
              size="sm"
              leftIcon={<FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />}
              onClick={handleExportCsv}
            >
              Export CSV
            </GlowButton>
            <GlowButton
              variant="secondary"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5 text-[#FFB347]" />}
              onClick={handleDownloadPdf}
            >
              Export PDF
            </GlowButton>
            <GlowButton
              variant="primary"
              size="sm"
              loading={busyAction === 'publish'}
              leftIcon={<Send className="h-3.5 w-3.5" />}
              onClick={handlePublishSummaries}
            >
              Send Staff Summaries
            </GlowButton>
          </div>
        </div>

        {/* Month Lock Bar */}
        <div className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-[#0A0706]/65 p-3.5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-xs">
            {isLocked && closure ? (
              <p className="text-emerald-200">
                <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 text-emerald-400" />
                Locked on{' '}
                {formatInTimeZone(new Date(closure.locked_at), SHOP_TIMEZONE, 'dd MMM HH:mm')} BDT ·{' '}
                <span className="text-[#D7C7BF]">{closure.lock_reason}</span>
              </p>
            ) : (
              <p className="text-[#D7C7BF]">
                Locking freezes this month&apos;s snapshot so numbers cannot change without an audit
                log entry.
              </p>
            )}
          </div>

          <input
            type="text"
            value={lockReasonDraft}
            onChange={(e) => setLockReasonDraft(e.target.value)}
            placeholder={
              isLocked ? 'Reason to reopen (audit logged)' : 'Close note (e.g. Verified)'
            }
            className="h-9 rounded-xl border border-white/12 bg-black/50 px-3 text-xs text-[#FFF7F2] placeholder:text-[#7D6C64]"
          />

          {isLocked ? (
            <GlowButton
              variant="danger"
              size="sm"
              loading={busyAction === 'unlock'}
              leftIcon={<LockOpen className="h-3.5 w-3.5" />}
              onClick={() => handleLockOrUnlock('unlock')}
            >
              Unlock Month
            </GlowButton>
          ) : (
            <GlowButton
              variant="primary"
              size="sm"
              loading={busyAction === 'lock'}
              leftIcon={<Lock className="h-3.5 w-3.5" />}
              onClick={() => handleLockOrUnlock('lock')}
            >
              Close &amp; Lock Month
            </GlowButton>
          )}
        </div>
      </GlassCard>

      {/* Shop Totals */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TiltCard variant="default">
          <div className="space-y-1">
            <p className="text-xs text-[#D7C7BF]">Shop Duty Worked</p>
            <p className="font-display text-2xl font-bold text-[#FFF7F2]">
              {formatMinutesAsDuration(report.totalWorkedMinutes)}
            </p>
            <p className="text-xs text-[#9B8A82]">
              {report.totalShiftsWorked} / {report.totalShiftsAssigned} shifts completed
            </p>
          </div>
        </TiltCard>

        <TiltCard variant="default">
          <div className="space-y-1">
            <p className="text-xs text-[#D7C7BF]">Open Days (Fridays Off)</p>
            <p className="font-display text-2xl font-bold text-emerald-300">
              <AnimatedCounter value={report.openDaysCount} />
            </p>
            <p className="text-xs text-[#9B8A82]">
              {report.fridayClosedCount} closed Fridays excluded
            </p>
          </div>
        </TiltCard>

        <TiltCard variant="default">
          <div className="space-y-1">
            <p className="text-xs text-[#D7C7BF]">Late Arrivals</p>
            <p className="font-display text-2xl font-bold text-amber-300">
              <AnimatedCounter value={report.totalLateCount} />
            </p>
            <p className="text-xs text-[#9B8A82]">{report.totalLateMinutes}m late minutes total</p>
          </div>
        </TiltCard>

        <TiltCard variant="default">
          <div className="space-y-1">
            <p className="text-xs text-[#D7C7BF]">Swap vs Overlap Volume</p>
            <p className="font-display text-2xl font-bold text-[#FFB347]">
              {formatMinutesAsDuration(report.totalSwapMinutes)} swaps
            </p>
            <p className="text-xs text-[#9B8A82]">
              {report.totalOverlapMinutes}m handover overlaps
            </p>
          </div>
        </TiltCard>
      </div>

      {/* Staff Comparison Bar Chart */}
      <GlassCard variant="default" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
            Staff Comparison Chart ({report.monthKey})
          </h3>
          <div className="flex gap-1.5">
            {(
              [
                { key: 'hours', label: 'Hours Worked' },
                { key: 'shifts', label: 'Shifts Worked' },
                { key: 'net', label: 'Net Ledger Balance' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setChartMetric(opt.key)}
                className={cn(
                  'cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition',
                  chartMetric === opt.key
                    ? 'border-[#FF6A1A] bg-[#FF6A1A]/20 text-[#FFF7F2]'
                    : 'border-white/10 bg-[#0A0706]/60 text-[#9B8A82]',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {report.staffRows.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title="No staff activity found for this month"
            description="Select another month above or assign shifts in Schedule."
          />
        ) : (
          <div className="space-y-3">
            {report.staffRows.map((row) => {
              const rawVal =
                chartMetric === 'hours'
                  ? row.totalWorkedMinutes
                  : chartMetric === 'shifts'
                    ? row.shiftsWorked
                    : Math.abs(row.netBalanceMinutes);
              const widthPct = Math.min(100, Math.round((rawVal / chartMax) * 100));
              const valueLabel =
                chartMetric === 'hours'
                  ? formatMinutesAsDuration(row.totalWorkedMinutes)
                  : chartMetric === 'shifts'
                    ? `${row.shiftsWorked} shifts`
                    : `${row.netBalanceMinutes > 0 ? '+' : row.netBalanceMinutes < 0 ? '-' : ''}${formatMinutesAsDuration(Math.abs(row.netBalanceMinutes))}`;

              return (
                <div key={row.staffId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#FFF7F2]">{row.staffName}</span>
                    <span className="font-mono text-[#FFB347]">{valueLabel}</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        chartMetric === 'net' && row.netBalanceMinutes < 0
                          ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                          : chartMetric === 'net' && row.netBalanceMinutes > 0
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                            : 'bg-gradient-to-r from-[#FF6A1A] to-[#FFE099]',
                      )}
                      style={{ width: `${Math.max(widthPct, rawVal > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Per-Staff Accounting Breakdown */}
      <GlassCard variant="default" className="space-y-3">
        <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
          Per-Staff Accounting Breakdown ({report.monthKey})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[10px] tracking-wider text-[#9B8A82] uppercase">
                <th className="py-2 pr-3">Staff</th>
                <th className="py-2 pr-3">Shifts</th>
                <th className="py-2 pr-3">Total Hours</th>
                <th className="py-2 pr-3">Late</th>
                <th className="py-2 pr-3">Overlap (+Given / -Owed)</th>
                <th className="py-2 pr-3">Swap (+Covered / -Received)</th>
                <th className="py-2 text-right">Net Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {report.staffRows.map((row) => (
                <tr key={row.staffId} className="text-[#D7C7BF]">
                  <td className="py-2.5 pr-3 font-semibold text-[#FFF7F2]">{row.staffName}</td>
                  <td className="py-2.5 pr-3 font-mono">
                    {row.shiftsWorked}/{row.shiftsAssigned}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[#FFF7F2]">
                    {formatMinutesAsDuration(row.totalWorkedMinutes)}
                  </td>
                  <td className="py-2.5 pr-3 font-mono">
                    {row.lateCount} ({row.lateMinutes}m)
                  </td>
                  <td className="py-2.5 pr-3 font-mono">
                    <span className="text-emerald-300">+{row.overlapCoveredMinutes}m</span> /{' '}
                    <span className="text-amber-300">-{row.overlapOwedMinutes}m</span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono">
                    <span className="text-emerald-300">
                      +{formatMinutesAsDuration(row.swapCoveredMinutes)}
                    </span>{' '}
                    /{' '}
                    <span className="text-amber-300">
                      -{formatMinutesAsDuration(row.swapOwedMinutes)}
                    </span>
                  </td>
                  <td
                    className={cn(
                      'py-2.5 text-right font-mono font-bold',
                      row.netBalanceMinutes > 0
                        ? 'text-emerald-300'
                        : row.netBalanceMinutes < 0
                          ? 'text-amber-300'
                          : 'text-[#9B8A82]',
                    )}
                  >
                    {row.netBalanceMinutes > 0 ? '+' : row.netBalanceMinutes < 0 ? '-' : ''}
                    {formatMinutesAsDuration(Math.abs(row.netBalanceMinutes))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
