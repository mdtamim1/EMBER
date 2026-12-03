'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Flame,
  LogIn,
  Palette,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { DhakaClockPill, useSplash } from '@/components/shell';
import { FlameOrb, PageTransition, TiltCard } from '@/components/three';
import {
  AnimatedCounter,
  AvatarFireRing,
  Badge,
  EmberLogo,
  GlassCard,
  GlowButton,
} from '@/components/ui';
import { SHIFT_WINDOWS } from '@/lib/constants';
import { publicEnv } from '@/lib/env';
import { cn, getDhakaClockSnapshot, type DhakaClockSnapshot } from '@/lib/utils';
import type { FlameOrbMode, UserRole } from '@/types';

export interface HomeLiveStaffBadge {
  id: string;
  name: string;
  initials: string;
  status: 'on_duty' | 'waiting' | 'idle' | 'admin';
}

interface HomePortalClientProps {
  liveStaff: HomeLiveStaffBadge[];
  signedInUser: {
    name: string;
    role: UserRole;
  } | null;
}

export function HomePortalClient({ liveStaff, signedInUser }: HomePortalClientProps) {
  const { replaySplash } = useSplash();
  const [orbMode, setOrbMode] = useState<FlameOrbMode>('idle');
  const [clock, setClock] = useState<DhakaClockSnapshot | null>(null);

  useEffect(() => {
    const syncClock = () => setClock(getDhakaClockSnapshot(new Date()));
    syncClock();
    const timer = window.setInterval(syncClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const staffOnlyCount = liveStaff.filter((s) => s.status !== 'admin').length;

  return (
    <div className="min-h-dvh text-[#FFF7F2]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#0A0706]/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <EmberLogo size="md" subtitle={publicEnv.NEXT_PUBLIC_SHOP_NAME} />

          <div className="flex items-center gap-2.5">
            <DhakaClockPill className="hidden sm:inline-flex" />
            <GlowButton
              variant="secondary"
              size="sm"
              onClick={replaySplash}
              leftIcon={<Sparkles className="h-3.5 w-3.5 text-[#FFB347]" />}
            >
              Replay Ignition
            </GlowButton>
          </div>
        </div>
      </header>

      <PageTransition>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
          {/* Hero */}
          <section className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge variant="ember" pulse icon={<Flame className="h-3 w-3" />}>
                  Live Production · Dhaka Command
                </Badge>
                {clock && (
                  <Badge variant={clock.isFridayClosed ? 'closed' : 'on_duty'}>
                    {clock.statusText}
                  </Badge>
                )}
                {signedInUser && <Badge variant="approved">Signed in · {signedInUser.name}</Badge>}
              </div>

              <div className="space-y-4">
                <h1 className="font-display text-4xl leading-[1.08] font-extrabold tracking-tight text-[#FFF7F2] sm:text-5xl lg:text-6xl">
                  Face Attendance,{' '}
                  <span className="bg-gradient-to-r from-[#FFE099] via-[#FF6A1A] to-[#E5231B] bg-clip-text text-transparent">
                    Forged in Ember.
                  </span>
                </h1>
                <p className="max-w-xl text-base leading-relaxed text-[#D7C7BF]">
                  Automated biometric check-in, zero-gap shift handovers, and minute-exact duty swap
                  accounting for single-shop operations in{' '}
                  <span className="font-medium text-[#FFB347]">Asia/Dhaka</span>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {signedInUser ? (
                  <Link href={signedInUser.role === 'admin' ? '/admin' : '/staff'}>
                    <GlowButton
                      variant="primary"
                      size="lg"
                      leftIcon={
                        signedInUser.role === 'admin' ? (
                          <ShieldCheck className="h-5 w-5" />
                        ) : (
                          <Smartphone className="h-5 w-5" />
                        )
                      }
                      rightIcon={<ArrowUpRight className="h-4 w-4" />}
                    >
                      Open {signedInUser.role === 'admin' ? 'Admin Panel' : 'Staff Portal'}
                    </GlowButton>
                  </Link>
                ) : (
                  <Link href="/login">
                    <GlowButton
                      variant="primary"
                      size="lg"
                      leftIcon={<LogIn className="h-5 w-5" />}
                      rightIcon={<ArrowUpRight className="h-4 w-4" />}
                    >
                      Sign In / Sign Up
                    </GlowButton>
                  </Link>
                )}

                <Link href="/staff">
                  <GlowButton
                    variant="secondary"
                    size="lg"
                    leftIcon={<Smartphone className="h-5 w-5 text-[#FF6A1A]" />}
                  >
                    Staff Portal
                  </GlowButton>
                </Link>
                <Link href="/admin">
                  <GlowButton
                    variant="secondary"
                    size="lg"
                    leftIcon={<ShieldCheck className="h-5 w-5 text-[#FFB347]" />}
                  >
                    Admin Panel
                  </GlowButton>
                </Link>
                <Link href="/design-preview">
                  <GlowButton
                    variant="ghost"
                    size="lg"
                    leftIcon={<Palette className="h-5 w-5 text-[#FFB347]" />}
                  >
                    UI Kit
                  </GlowButton>
                </Link>
              </div>

              {/* Quick orb state switcher */}
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <span className="text-[11px] font-semibold tracking-wider text-[#AD9B92] uppercase">
                  Orb Aura:
                </span>
                {(['idle', 'scanning', 'on_duty', 'alert'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setOrbMode(mode)}
                    className={cn(
                      'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors',
                      orbMode === mode
                        ? 'border-[#FF6A1A]/60 bg-[#FF6A1A]/20 text-[#FFF7F2]'
                        : 'border-white/10 bg-white/[0.03] text-[#A8948B] hover:text-[#FFF7F2]',
                    )}
                  >
                    {mode.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col items-center justify-center">
              <FlameOrb mode={orbMode} size="lg" />
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                {liveStaff.slice(0, 6).map((member) => (
                  <AvatarFireRing
                    key={member.id}
                    name={member.name}
                    initials={member.initials}
                    status={member.status}
                    size="sm"
                  />
                ))}
                <span className="text-xs text-[#AD9B92]">
                  {liveStaff.length > 0
                    ? `${staffOnlyCount} Active Staff · 3 Shifts · Fridays Closed`
                    : 'Sat–Thu · Shifts A, B, C · Fridays Closed'}
                </span>
              </div>
            </div>
          </section>

          {/* Portal cards + Shop Window Specs */}
          <section className="mt-12 grid gap-5 md:grid-cols-3">
            <Link href="/staff" className="block h-full">
              <TiltCard variant="ember" animatedBorder className="h-full">
                <div className="flex h-full flex-col justify-between gap-4">
                  <div className="flex items-center justify-between">
                    <Badge variant="on_duty" pulse>
                      Mobile-First Portal
                    </Badge>
                    <ArrowUpRight className="h-4 w-4 text-[#FFB347]" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#FFF7F2]">Staff Portal</h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#D7C7BF]">
                      Live camera liveness check-in, incoming handover approval, swap requests, and
                      personal duty balance ledger.
                    </p>
                  </div>
                  <p className="font-mono text-xs text-emerald-300">Shifts A · B · C (5h each)</p>
                </div>
              </TiltCard>
            </Link>

            <Link href="/admin" className="block h-full">
              <TiltCard variant="interactive" className="h-full">
                <div className="flex h-full flex-col justify-between gap-4">
                  <div className="flex items-center justify-between">
                    <Badge variant="gold">Owner Command</Badge>
                    <ArrowUpRight className="h-4 w-4 text-[#A8948B]" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#FFF7F2]">Admin Panel</h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#D7C7BF]">
                      5-angle biometric face enrollment, Sat–Thu roster builder, monthly CSV/PDF
                      closing, and staff biometric erasure.
                    </p>
                  </div>
                  <p className="font-mono text-xs text-[#FFB347]">07:00–22:00 BDT · Sat–Thu</p>
                </div>
              </TiltCard>
            </Link>

            <Link href="/design-preview" className="block h-full">
              <TiltCard variant="interactive" className="h-full">
                <div className="flex h-full flex-col justify-between gap-4">
                  <div className="flex items-center justify-between">
                    <Badge variant="ember">UI Showcase</Badge>
                    <ArrowUpRight className="h-4 w-4 text-[#A8948B]" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#FFF7F2]">Design System</h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#D7C7BF]">
                      Interactive obsidian &amp; fire design tokens, 3D TiltCard, FlameOrb modes,
                      and state skeletons.
                    </p>
                  </div>
                  <p className="font-mono text-xs text-[#FFB347]">
                    <AnimatedCounter value={11} /> UI Primitives · <AnimatedCounter value={4} /> 3D
                    Modules
                  </p>
                </div>
              </TiltCard>
            </Link>
          </section>

          {/* Shift timing strip */}
          <section className="mt-8">
            <GlassCard variant="default" padding="sm">
              <div className="grid gap-3 sm:grid-cols-3">
                {(['A', 'B', 'C'] as const).map((code) => {
                  const win = SHIFT_WINDOWS[code];
                  return (
                    <div
                      key={code}
                      className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0A0706]/55 px-4 py-3"
                    >
                      <div>
                        <p className="font-display text-sm font-bold text-[#FFF7F2]">
                          Shift {win.code} · {win.label}
                        </p>
                        <p className="text-[11px] text-[#AD9B92]">
                          {win.requiresHandover
                            ? 'Ends on outgoing handover approval'
                            : 'Closes automatically at 22:00'}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-semibold text-[#FFB347]">
                        {win.startTime}–{win.endTime}
                      </span>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          </section>
        </main>
      </PageTransition>
    </div>
  );
}
