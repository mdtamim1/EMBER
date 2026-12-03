'use client';

import { useState } from 'react';
import { ArrowRight, CalendarOff, Clock, Scale, Sparkles } from 'lucide-react';
import { TiltCard } from '@/components/three';
import {
  AnimatedCounter,
  AvatarFireRing,
  Badge,
  EmptyState,
  ErrorState,
  GlassCard,
  GlowButton,
  LoadingState,
  SkeletonCard,
  useToast,
} from '@/components/ui';
import { cn, formatMinutesAsDuration } from '@/lib/utils';

const PREVIEW_ACTIVITY_SAMPLES = [
  {
    id: 'sample-1',
    actorName: 'Shift A Staff',
    actorInitials: 'SA',
    action: 'On duty · Shift A',
    detail: 'Morning check-in verified live',
    timeLabel: '07:00 BDT',
    tone: 'on_duty' as const,
  },
  {
    id: 'sample-2',
    actorName: 'Shift B Staff',
    actorInitials: 'SB',
    action: 'Checked in · Waiting for approval',
    detail: 'Shift B (12:00–17:00) handover requested',
    timeLabel: '12:00 BDT',
    tone: 'waiting' as const,
  },
  {
    id: 'sample-3',
    actorName: 'Shift C Staff',
    actorInitials: 'SC',
    action: 'Accepted duty cover',
    detail: '+5h 00m credited to swap ledger',
    timeLabel: 'Yesterday',
    tone: 'swapped' as const,
  },
] as const;

type StatePreviewTab = 'live' | 'loading' | 'empty' | 'error';

export function DesignPreviewMotionStatesSection() {
  const { pushToast } = useToast();
  const [stateTab, setStateTab] = useState<StatePreviewTab>('live');

  return (
    <div className="space-y-8">
      {/* 3D Tilt Cards with Realistic Domain Data */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-[#FFF7F2]">
              3D Tilt Cards & Seeded Shop Previews
            </h3>
            <p className="text-xs text-[#9B8A82]">
              Hover or glide finger across any card for reactive perspective tilt & ember rim-light
            </p>
          </div>
          <Badge variant="gold" icon={<Sparkles className="h-3 w-3" />}>
            TiltCard + AnimatedCounter
          </Badge>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          <TiltCard variant="ember" animatedBorder className="h-full">
            <div className="flex h-full flex-col justify-between space-y-4">
              <div className="flex items-center justify-between">
                <Badge variant="on_duty" pulse>
                  Shift A · Active
                </Badge>
                <span className="font-mono text-xs text-[#FFB347]">07:00–12:00</span>
              </div>
              <div className="flex items-center gap-3">
                <AvatarFireRing name="Shift A Staff" initials="SA" status="on_duty" size="lg" />
                <div>
                  <p className="font-display text-base font-bold text-[#FFF7F2]">Shift A Staff</p>
                  <p className="text-xs text-[#D7C7BF]">Checked in at 06:57 BDT</p>
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-3">
                <div className="flex items-center justify-between text-xs text-[#9B8A82]">
                  <span>Duty Elapsed</span>
                  <span>Face Match</span>
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="font-mono text-lg font-bold text-[#FFF7F2]">
                    <AnimatedCounter value={4} />h <AnimatedCounter value={18} />m
                  </span>
                  <span className="font-mono text-sm font-semibold text-emerald-400">
                    <AnimatedCounter value={97.4} decimals={1} suffix="%" />
                  </span>
                </div>
              </div>
            </div>
          </TiltCard>

          <TiltCard variant="elevated" className="h-full">
            <div className="flex h-full flex-col justify-between space-y-4">
              <div className="flex items-center justify-between">
                <Badge variant="ember" icon={<Scale className="h-3 w-3" />}>
                  Overlap Ledger
                </Badge>
                <span className="text-xs text-[#9B8A82]">Sample Today</span>
              </div>
              <div>
                <p className="font-display text-lg font-bold text-[#FFF7F2]">
                  Shift A owes Shift B{' '}
                  <span className="text-[#FFB347]">
                    <AnimatedCounter value={38} suffix=" min" />
                  </span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#A8948B]">
                  Late Shift A arrival covered during handover window
                </p>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#FF6A1A]/20 bg-[#FF6A1A]/8 px-3 py-2.5 text-xs">
                <span className="text-[#D7C7BF]">Shift A Staff</span>
                <ArrowRight className="h-3.5 w-3.5 text-[#FF6A1A]" />
                <span className="font-semibold text-[#FFB347]">Shift B Staff</span>
              </div>
            </div>
          </TiltCard>

          <TiltCard variant="default" className="h-full">
            <div className="flex h-full flex-col justify-between space-y-4">
              <div className="flex items-center justify-between">
                <Badge variant="waiting" pulse>
                  Waiting Approval
                </Badge>
                <Clock className="h-4 w-4 text-amber-400" />
              </div>
              <div className="flex items-center gap-3">
                <AvatarFireRing name="Shift B Staff" initials="SB" status="waiting" size="lg" />
                <div>
                  <p className="font-display text-base font-bold text-[#FFF7F2]">Shift B Staff</p>
                  <p className="text-xs text-[#A8948B]">Arrived 11:58 · Shift B</p>
                </div>
              </div>
              <GlowButton
                variant="primary"
                size="sm"
                fullWidth
                onClick={() =>
                  pushToast({
                    title: 'Handover preview approved',
                    description: 'Shift A closed · Shift B officially started.',
                    variant: 'success',
                  })
                }
              >
                Approve Handover
              </GlowButton>
            </div>
          </TiltCard>
        </div>
      </div>

      {/* Loading / Empty / Error / Live State Switcher */}
      <GlassCard variant="default" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[#FFF7F2]">
              Screen State System (Live · Loading · Empty · Error)
            </h3>
            <p className="text-xs text-[#9B8A82]">
              Master Brief rule: every screen ships with premium loading, empty, and error states
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/10 bg-[#0A0706]/70 p-1">
            {(
              [
                { id: 'live', label: 'Live Feed' },
                { id: 'loading', label: 'Loading Skeleton' },
                { id: 'empty', label: 'Empty State' },
                { id: 'error', label: 'Error State' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStateTab(tab.id)}
                className={cn(
                  'cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                  stateTab === tab.id
                    ? 'bg-gradient-to-r from-[#FFB347] to-[#FF6A1A] font-semibold text-[#0A0706]'
                    : 'text-[#A8948B] hover:text-[#FFF7F2]',
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {stateTab === 'live' && (
          <div className="grid gap-3 md:grid-cols-3">
            {PREVIEW_ACTIVITY_SAMPLES.map((item) => (
              <div key={item.id} className="ember-glass flex items-start gap-3 rounded-2xl p-4">
                <AvatarFireRing
                  name={item.actorName}
                  initials={item.actorInitials}
                  status={
                    item.tone === 'on_duty'
                      ? 'on_duty'
                      : item.tone === 'waiting'
                        ? 'waiting'
                        : 'idle'
                  }
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-display text-xs font-semibold text-[#FFF7F2]">
                      {item.actorName}
                    </p>
                    <span className="font-mono text-[10px] text-[#9B8A82]">{item.timeLabel}</span>
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-[#FFB347]">{item.action}</p>
                  <p className="mt-0.5 text-[11px] text-[#A8948B]">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {stateTab === 'loading' && (
          <div className="grid gap-4 lg:grid-cols-2">
            <LoadingState />
            <SkeletonCard />
          </div>
        )}

        {stateTab === 'empty' && (
          <EmptyState
            icon={<CalendarOff className="h-6 w-6" />}
            title="Shop Closed Today (Friday)"
            description="No shifts, attendance scans, or handover calculations run on Fridays in Asia/Dhaka. Enjoy the rest day."
            action={
              <GlowButton
                variant="secondary"
                size="sm"
                onClick={() =>
                  pushToast({
                    title: 'Saturday preview loaded',
                    description: `Shift A starts at 07:00 (${formatMinutesAsDuration(300)} window).`,
                    variant: 'info',
                  })
                }
              >
                View Saturday Schedule
              </GlowButton>
            }
          />
        )}

        {stateTab === 'error' && (
          <ErrorState
            title="Camera or Network Interrupted"
            description="Could not upload your face check-in frame within 5 seconds. Retry or submit a manual photo review."
            onRetry={() =>
              pushToast({
                title: 'Reconnecting...',
                description: 'Restored connection to Asia/Dhaka attendance gateway.',
                variant: 'success',
              })
            }
          />
        )}
      </GlassCard>
    </div>
  );
}
