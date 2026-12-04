'use client';

import { formatInTimeZone } from 'date-fns-tz';
import { Award, Clock, Download, Flame, TrendingUp } from 'lucide-react';
import { TiltCard } from '@/components/three';
import {
  AnimatedCounter,
  Badge,
  EmptyState,
  GlassCard,
  GlowButton,
  useToast,
} from '@/components/ui';
import type { StaffDutyHoursSummary } from '@/features/ledger';
import type { StaffMonthlyAccountingRow } from '@/features/reports';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { downloadStaffMonthlyPdf } from '@/lib/pdf/monthly-report-pdf';
import { formatMinutesAsDuration } from '@/lib/utils';

interface StaffHoursPanelProps {
  summary: StaffDutyHoursSummary;
  monthlyRow?: StaffMonthlyAccountingRow | null;
}

export function StaffHoursPanel({ summary, monthlyRow }: StaffHoursPanelProps) {
  const { pushToast } = useToast();
  const onTimeRatePct =
    summary.shiftsCompletedMonth > 0
      ? Math.max(
          0,
          Math.round(
            ((summary.shiftsCompletedMonth - summary.lateCountMonth) /
              summary.shiftsCompletedMonth) *
              100,
          ),
        )
      : 100;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TiltCard variant="ember" animatedBorder>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#D7C7BF]">Today Worked</span>
              <Flame className="h-4 w-4 text-[#FFB347]" />
            </div>
            <p className="font-display text-2xl font-bold text-[#FFF7F2]">
              {formatMinutesAsDuration(summary.todayMinutes)}
            </p>
            <p className="font-mono text-[11px] text-[#9B8A82]">
              <AnimatedCounter value={summary.todayMinutes} /> mins logged
            </p>
          </div>
        </TiltCard>

        <TiltCard variant="default">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#D7C7BF]">This Week (Sat–Thu)</span>
              <Clock className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="font-display text-2xl font-bold text-emerald-300">
              {formatMinutesAsDuration(summary.weekMinutes)}
            </p>
            <p className="font-mono text-[11px] text-[#9B8A82]">
              {summary.weekRange.start.slice(5)} → {summary.weekRange.end.slice(5)}
            </p>
          </div>
        </TiltCard>

        <TiltCard variant="default">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#D7C7BF]">Month Total</span>
              <TrendingUp className="h-4 w-4 text-[#FFB347]" />
            </div>
            <p className="font-display text-2xl font-bold text-[#FFB347]">
              {formatMinutesAsDuration(summary.monthMinutes)}
            </p>
            <p className="font-mono text-[11px] text-[#9B8A82]">
              {summary.shiftsCompletedMonth} completed · {summary.monthPrefix}
            </p>
          </div>
        </TiltCard>
      </div>

      <GlassCard variant="default" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[#FFB347]" />
            <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
              Monthly Duty, Overtime &amp; Punctuality ({summary.monthPrefix})
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {monthlyRow && (
              <GlowButton
                variant="secondary"
                size="sm"
                leftIcon={<Download className="h-3.5 w-3.5 text-[#FFB347]" />}
                onClick={() => {
                  downloadStaffMonthlyPdf({ reportMonth: summary.monthPrefix, row: monthlyRow });
                  pushToast({
                    title: 'Monthly PDF Downloaded',
                    description: `Saved report for ${summary.monthPrefix}.`,
                    variant: 'success',
                  });
                }}
              >
                Download Monthly PDF
              </GlowButton>
            )}
            <Badge variant="on_duty">{onTimeRatePct}% On-Time</Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-3">
            <p className="text-[11px] text-[#9B8A82]">Scheduled Quota</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#FFF7F2]">
              {formatMinutesAsDuration(summary.monthScheduledMinutes)}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-3">
            <p className="text-[11px] text-[#9B8A82]">Overtime Stayed</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#FFB347]">
              +{formatMinutesAsDuration(summary.monthOvertimeMinutes)}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-3">
            <p className="text-[11px] text-[#9B8A82]">Covered / Owed Time</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-emerald-300">
              +{formatMinutesAsDuration(summary.monthCoveredMinutes)}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-3">
            <p className="text-[11px] text-[#9B8A82]">Late Arrivals</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-amber-300">
              {summary.lateCountMonth} ({summary.lateMinutesMonth}m)
            </p>
          </div>
        </div>

        {monthlyRow && (
          <div className="grid grid-cols-2 gap-2.5 border-t border-white/[0.07] pt-3 text-xs sm:grid-cols-3">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
              <p className="text-[10px] text-[#9B8A82]">Overlap Given / Owed</p>
              <p className="mt-0.5 font-mono font-bold text-[#D7C7BF]">
                <span className="text-emerald-300">+{monthlyRow.overlapCoveredMinutes}m</span> /{' '}
                <span className="text-amber-300">-{monthlyRow.overlapOwedMinutes}m</span>
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
              <p className="text-[10px] text-[#9B8A82]">Swap Hours Given / Received</p>
              <p className="mt-0.5 font-mono font-bold text-[#D7C7BF]">
                <span className="text-emerald-300">
                  +{formatMinutesAsDuration(monthlyRow.swapCoveredMinutes)}
                </span>{' '}
                /{' '}
                <span className="text-amber-300">
                  -{formatMinutesAsDuration(monthlyRow.swapOwedMinutes)}
                </span>
              </p>
            </div>
            <div className="col-span-2 rounded-xl border border-[#FF6A1A]/25 bg-[#FF6A1A]/10 px-3 py-2 sm:col-span-1">
              <p className="text-[10px] text-[#9B8A82]">Monthly Net Balance</p>
              <p
                className={`mt-0.5 font-mono font-bold ${
                  monthlyRow.netBalanceMinutes > 0
                    ? 'text-emerald-300'
                    : monthlyRow.netBalanceMinutes < 0
                      ? 'text-amber-300'
                      : 'text-[#FFF7F2]'
                }`}
              >
                {monthlyRow.netBalanceMinutes > 0
                  ? '+'
                  : monthlyRow.netBalanceMinutes < 0
                    ? '-'
                    : ''}
                {formatMinutesAsDuration(Math.abs(monthlyRow.netBalanceMinutes))}
              </p>
            </div>
          </div>
        )}
      </GlassCard>

      <GlassCard variant="default" className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold text-[#FFF7F2]">
            Shift Hours Log ({summary.monthPrefix})
          </h3>
          <Badge variant="neutral">{summary.monthLogs.length} shifts</Badge>
        </div>

        {summary.monthLogs.length === 0 ? (
          <EmptyState
            icon={<Clock className="h-5 w-5" />}
            title="No shifts logged this month yet"
            description="Your worked hours from checked-in, handed-over, and auto-closed shifts will appear here."
          />
        ) : (
          <div className="space-y-2">
            {summary.monthLogs.slice(0, 15).map((log) => (
              <div
                key={log.scheduleId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0A0706]/55 px-3.5 py-2.5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#FFB347]">
                      {log.shiftDate} · Shift {log.shiftCode}
                    </span>
                    <Badge
                      variant={
                        log.status === 'on_duty'
                          ? 'on_duty'
                          : log.status === 'handed_over' || log.status === 'closed'
                            ? 'approved'
                            : 'neutral'
                      }
                    >
                      {log.status.replace('_', ' ')}
                    </Badge>
                    {log.isLate && log.lateMinutes > 0 && (
                      <Badge variant="waiting">+{log.lateMinutes}m late</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-[#9B8A82]">
                    {log.isAbsentCovered
                      ? 'Split covered by colleagues'
                      : `${
                          log.actualStartAt
                            ? `${formatInTimeZone(new Date(log.actualStartAt), SHOP_TIMEZONE, 'HH:mm')} BDT`
                            : `Sched ${log.startTime}`
                        } → ${
                          log.actualEndAt
                            ? `${formatInTimeZone(new Date(log.actualEndAt), SHOP_TIMEZONE, 'HH:mm')} BDT`
                            : log.status === 'on_duty'
                              ? 'Live'
                              : log.endTime
                        }`}
                  </p>
                </div>

                <div className="text-right">
                  <p className="font-mono text-sm font-bold text-[#FFF7F2]">
                    {formatMinutesAsDuration(log.workedMinutes)}
                  </p>
                  {log.overtimeMinutes > 0 && (
                    <p className="font-mono text-[10px] text-[#FFB347]">
                      +{log.overtimeMinutes}m overtime
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
