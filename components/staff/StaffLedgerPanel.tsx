'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, Scale } from 'lucide-react';
import { TiltCard } from '@/components/three';
import { AvatarFireRing, Badge, EmptyState, GlassCard } from '@/components/ui';
import type { LedgerPortfolioTotals } from '@/features/ledger';
import { formatMinutesAsDuration, getInitials } from '@/lib/utils';

interface StaffLedgerPanelProps {
  portfolio: LedgerPortfolioTotals;
}

export function StaffLedgerPanel({ portfolio }: StaffLedgerPanelProps) {
  const [expandedColleagueId, setExpandedColleagueId] = useState<string | null>(
    portfolio.colleagues[0]?.colleagueId ?? null,
  );

  return (
    <div className="space-y-5">
      <GlassCard variant="ember" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[#FFB347]" />
            <h3 className="font-display text-base font-bold text-[#FFF7F2]">
              Duty Time Ledger (Per Colleague)
            </h3>
          </div>
          <Badge variant="gold">{portfolio.colleagues.length} colleague balance(s)</Badge>
        </div>

        <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-white/10 bg-[#0A0706]/60 p-3 text-center">
          <div>
            <p className="text-[11px] text-[#9B8A82]">I Owe Total</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-amber-300 sm:text-base">
              {formatMinutesAsDuration(portfolio.totalIOweMinutes)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#9B8A82]">Owed to Me</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-emerald-300 sm:text-base">
              {formatMinutesAsDuration(portfolio.totalOwedToMeMinutes)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#9B8A82]">Net Position</p>
            <p
              className={`mt-0.5 font-mono text-sm font-bold sm:text-base ${
                portfolio.netBalanceMinutes > 0
                  ? 'text-emerald-300'
                  : portfolio.netBalanceMinutes < 0
                    ? 'text-amber-300'
                    : 'text-[#FFF7F2]'
              }`}
            >
              {portfolio.netBalanceMinutes > 0 ? '+' : portfolio.netBalanceMinutes < 0 ? '-' : ''}
              {formatMinutesAsDuration(Math.abs(portfolio.netBalanceMinutes))}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="flex items-center justify-between rounded-xl border border-violet-500/25 bg-violet-950/25 px-3 py-2">
            <span className="text-[#D7C7BF]">Swap-Based Hours</span>
            <span className="font-mono font-bold text-violet-200">
              {portfolio.totalSwapNetMinutes > 0
                ? '+'
                : portfolio.totalSwapNetMinutes < 0
                  ? '-'
                  : ''}
              {formatMinutesAsDuration(Math.abs(portfolio.totalSwapNetMinutes))}
            </span>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-[#FF6A1A]/25 bg-[#FF6A1A]/10 px-3 py-2">
            <span className="text-[#D7C7BF]">Handover Overlaps</span>
            <span className="font-mono font-bold text-[#FFB347]">
              {portfolio.totalOverlapNetMinutes > 0
                ? '+'
                : portfolio.totalOverlapNetMinutes < 0
                  ? '-'
                  : ''}
              {formatMinutesAsDuration(Math.abs(portfolio.totalOverlapNetMinutes))}
            </span>
          </div>
        </div>
      </GlassCard>

      {portfolio.colleagues.length === 0 ? (
        <EmptyState
          icon={<Scale className="h-5 w-5" />}
          title="Clean slate — zero time owed"
          description="Handover overlaps and completed duty swaps with colleagues will calculate minute-for-minute here."
        />
      ) : (
        <div className="space-y-4">
          {portfolio.colleagues.map((col) => {
            const isExpanded = expandedColleagueId === col.colleagueId;
            const iOweNet = col.netMinutes < 0;
            const owedToMeNet = col.netMinutes > 0;
            const netAbs = Math.abs(col.netMinutes);

            return (
              <TiltCard
                key={col.colleagueId}
                variant={iOweNet ? 'ember' : 'default'}
                className="space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AvatarFireRing
                      name={col.colleagueName}
                      initials={getInitials(col.colleagueName)}
                      status={owedToMeNet ? 'on_duty' : iOweNet ? 'waiting' : 'idle'}
                      size="md"
                    />
                    <div>
                      <h4 className="font-display text-base font-bold text-[#FFF7F2]">
                        {col.colleagueName}
                      </h4>
                      <p className="text-xs text-[#9B8A82]">
                        {col.history.length} recorded event(s)
                      </p>
                    </div>
                  </div>

                  <Badge
                    variant={owedToMeNet ? 'approved' : iOweNet ? 'waiting' : 'neutral'}
                    pulse={iOweNet}
                  >
                    {owedToMeNet
                      ? `Owes me ${formatMinutesAsDuration(netAbs)}`
                      : iOweNet
                        ? `I owe ${formatMinutesAsDuration(netAbs)}`
                        : 'Settled (0m)'}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/[0.08] bg-[#0A0706]/55 p-3 text-xs sm:grid-cols-4">
                  <div>
                    <p className="text-[10px] text-[#9B8A82]">I Owe</p>
                    <p className="font-mono font-bold text-amber-300">
                      {formatMinutesAsDuration(col.iOweMinutes)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#9B8A82]">Owed to Me</p>
                    <p className="font-mono font-bold text-emerald-300">
                      {formatMinutesAsDuration(col.owedToMeMinutes)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#9B8A82]">Overlap Net</p>
                    <p className="font-mono font-semibold text-[#D7C7BF]">
                      {col.overlapNetMinutes > 0 ? '+' : col.overlapNetMinutes < 0 ? '-' : ''}
                      {formatMinutesAsDuration(Math.abs(col.overlapNetMinutes))}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#9B8A82]">Swap Net</p>
                    <p className="font-mono font-semibold text-[#FFB347]">
                      {col.swapNetMinutes > 0 ? '+' : col.swapNetMinutes < 0 ? '-' : ''}
                      {formatMinutesAsDuration(Math.abs(col.swapNetMinutes))}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedColleagueId(isExpanded ? null : col.colleagueId)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs font-semibold text-[#D7C7BF] transition hover:border-[#FF6A1A]/35 hover:text-[#FFF7F2]"
                >
                  <span>History behind this number ({col.history.length})</span>
                  {isExpanded ? (
                    <ChevronUp className="h-4 w-4 text-[#FFB347]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-[#FFB347]" />
                  )}
                </button>

                {isExpanded && (
                  <div className="space-y-2 pt-1">
                    {col.history.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0A0706]/70 px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-[#FFF7F2]">
                            {item.direction === 'i_owe'
                              ? `You owe ${col.colleagueName.split(' ')[0]} `
                              : `${col.colleagueName.split(' ')[0]} owes you `}
                            <span
                              className={
                                item.direction === 'i_owe'
                                  ? 'font-mono font-bold text-amber-300'
                                  : 'font-mono font-bold text-emerald-300'
                              }
                            >
                              {formatMinutesAsDuration(item.minutes)}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#9B8A82]">
                            {item.entryDate} · {item.reason}
                          </p>
                        </div>
                        <Badge variant={item.source === 'swap' ? 'swapped' : 'ember'}>
                          {item.source.replace('_', ' ')}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </TiltCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
