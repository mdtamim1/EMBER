'use client';

import { Copy, Flame, Sparkles, Zap } from 'lucide-react';
import { useSplash } from '@/components/shell';
import { FlameOrb, usePerformance } from '@/components/three';
import { Badge, GlassCard, GlowButton, useToast } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { FlameOrbMode, PerformanceTier } from '@/types';

const COLOR_SWATCHES = [
  { name: 'Obsidian Base', token: '--ember-bg-obsidian', hex: '#0A0706' },
  { name: 'Volcanic Charcoal', token: '--ember-bg-charcoal', hex: '#140F0D' },
  { name: 'Elevated Surface', token: '--ember-bg-elevated', hex: '#1C1411' },
  { name: 'Ember Orange', token: '--ember-orange', hex: '#FF6A1A' },
  { name: 'Flame Red', token: '--ember-flame-red', hex: '#E5231B' },
  { name: 'Molten Gold', token: '--ember-gold', hex: '#FFB347' },
  { name: 'Soft White', token: '--ember-text-primary', hex: '#FFF7F2' },
  { name: 'Ash Muted', token: '--ember-text-muted', hex: '#9B8A82' },
] as const;

const ORB_MODES: { id: FlameOrbMode; label: string; hint: string }[] = [
  { id: 'idle', label: 'Idle Ember', hint: 'Calm volcanic standby' },
  { id: 'scanning', label: 'Face Scan', hint: 'Biometric liveness sweep' },
  { id: 'on_duty', label: 'On Duty', hint: 'Active shift verified' },
  { id: 'alert', label: 'Overdue Alert', hint: 'Handover / late warning' },
];

const PERF_TIERS: { id: PerformanceTier | 'auto'; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'high', label: 'High (145)' },
  { id: 'balanced', label: 'Balanced (75)' },
  { id: 'low', label: 'Low-End Phone (32)' },
];

interface DesignPreviewHeroAndTokensProps {
  orbMode: FlameOrbMode;
  onOrbModeChange: (mode: FlameOrbMode) => void;
}

export function DesignPreviewHeroAndTokens({
  orbMode,
  onOrbModeChange,
}: DesignPreviewHeroAndTokensProps) {
  const { pushToast } = useToast();
  const { replaySplash } = useSplash();
  const {
    tier,
    overrideTier,
    setOverrideTier,
    forceReducedMotion,
    setForceReducedMotion,
    emberParticleCount,
  } = usePerformance();

  const handleCopyHex = async (name: string, hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      pushToast({
        title: `Copied ${hex}`,
        description: `${name} token copied to clipboard.`,
        variant: 'ember',
        durationMs: 2500,
      });
    } catch {
      pushToast({
        title: hex,
        description: `${name} color token.`,
        variant: 'info',
        durationMs: 2500,
      });
    }
  };

  return (
    <div className="space-y-8">
      {/* 3D Interactive Lab */}
      <GlassCard variant="elevated" animatedBorder padding="lg" className="overflow-hidden">
        <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="ember" pulse icon={<Flame className="h-3 w-3" />}>
                Phase 1 · 3D & Design Language
              </Badge>
              <Badge variant="gold">
                Tier: {tier.toUpperCase()} ({emberParticleCount} embers)
              </Badge>
            </div>

            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#FFF7F2] sm:text-3xl">
                EMBER Interactive 3D & Motion Lab
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#D7C7BF]">
                Live Three.js GLSL molten shader orb paired with pointer-reactive orbital rings,
                ambient rising fire particles, and automatic low-end mobile throttling.
              </p>
            </div>

            {/* Orb state selector */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold tracking-wider text-[#9B8A82] uppercase">
                FlameOrb State
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {ORB_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onOrbModeChange(m.id)}
                    className={cn(
                      'cursor-pointer rounded-xl border px-3 py-2 text-left transition-all',
                      orbMode === m.id
                        ? 'border-[#FF6A1A]/60 bg-[#FF6A1A]/18 text-[#FFF7F2] shadow-[0_8px_22px_-10px_rgba(255,106,26,0.65)]'
                        : 'border-white/10 bg-white/[0.03] text-[#A8948B] hover:border-white/20 hover:text-[#FFF7F2]',
                    )}
                  >
                    <p className="font-display text-xs font-semibold">{m.label}</p>
                    <p className="mt-0.5 text-[10px] text-[#9B8A82]">{m.hint}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Performance & Reduced Motion Controls */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0A0706]/65 p-1">
                {PERF_TIERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOverrideTier(item.id)}
                    className={cn(
                      'cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors',
                      overrideTier === item.id
                        ? 'bg-[#FF6A1A] font-semibold text-[#0A0706]'
                        : 'text-[#A8948B] hover:text-[#FFF7F2]',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <GlowButton
                variant={forceReducedMotion ? 'gold' : 'secondary'}
                size="sm"
                onClick={() => setForceReducedMotion(!forceReducedMotion)}
                leftIcon={<Zap className="h-3.5 w-3.5" />}
              >
                {forceReducedMotion ? 'Reduced Motion: ON' : 'Simulate Reduced Motion'}
              </GlowButton>

              <GlowButton
                variant="secondary"
                size="sm"
                onClick={replaySplash}
                leftIcon={<Sparkles className="h-3.5 w-3.5 text-[#FFB347]" />}
              >
                Replay Splash Ignition
              </GlowButton>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center">
            <FlameOrb mode={orbMode} size="lg" />
            <p className="mt-2 text-center text-xs text-[#9B8A82]">
              Move pointer or tilt phone to steer orbital fire rings
            </p>
          </div>
        </div>
      </GlassCard>

      {/* Color Tokens & Typography */}
      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard variant="default" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-[#FFF7F2]">
                Color Tokens & Surfaces
              </h3>
              <p className="text-xs text-[#9B8A82]">Tap any swatch to copy its hex code</p>
            </div>
            <Badge variant="neutral">Fire Palette</Badge>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch.token}
                type="button"
                onClick={() => handleCopyHex(swatch.name, swatch.hex)}
                className="group cursor-pointer rounded-xl border border-white/10 bg-[#140F0D]/80 p-2.5 text-left transition-all hover:border-[#FF6A1A]/45"
              >
                <div
                  className="mb-2 h-11 w-full rounded-lg border border-white/10 shadow-inner"
                  style={{ backgroundColor: swatch.hex }}
                />
                <p className="truncate text-xs font-semibold text-[#FFF7F2]">{swatch.name}</p>
                <div className="mt-0.5 flex items-center justify-between font-mono text-[11px] text-[#9B8A82]">
                  <span>{swatch.hex}</span>
                  <Copy className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="ember-glass rounded-xl p-3">
              <p className="text-xs font-semibold text-[#FFF7F2]">Glass Surface</p>
              <p className="text-[11px] text-[#9B8A82]">Orange rim-light + subtle blur</p>
            </div>
            <div className="ember-glass-elevated ember-animated-border rounded-xl p-3">
              <p className="text-xs font-semibold text-[#FFB347]">Animated Gradient Border</p>
              <p className="text-[11px] text-[#9B8A82]">Conic ember spin</p>
            </div>
          </div>
        </GlassCard>

        <GlassCard variant="default" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-[#FFF7F2]">Typography Scale</h3>
              <p className="text-xs text-[#9B8A82]">Sora Display · Inter Body · JetBrains Mono</p>
            </div>
            <Badge variant="gold">Self-hosted Fonts</Badge>
          </div>

          <div className="space-y-3 rounded-xl border border-white/[0.07] bg-[#0A0706]/55 p-4">
            <div>
              <span className="font-mono text-[10px] text-[#FF6A1A] uppercase">
                Display / Hero · Sora
              </span>
              <p className="font-display text-2xl font-bold text-[#FFF7F2] sm:text-3xl">
                Shift B · Active Ignition
              </p>
            </div>
            <div>
              <span className="font-mono text-[10px] text-[#FF6A1A] uppercase">
                Heading / Section · Sora
              </span>
              <p className="font-display text-lg font-semibold text-[#FFF7F2]">
                Rafi owes Sabbir 38 min
              </p>
            </div>
            <div>
              <span className="font-mono text-[10px] text-[#FF6A1A] uppercase">Body · Inter</span>
              <p className="text-sm leading-relaxed text-[#D7C7BF]">
                Outgoing staff remains on duty until the incoming staff member completes face
                check-in and receives handover approval.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <div>
                <span className="block font-mono text-[10px] text-[#FF6A1A] uppercase">
                  Timer / Tabular · Mono
                </span>
                <span className="font-mono text-xl font-bold text-[#FFB347] tabular-nums">
                  04:42:19
                </span>
              </div>
              <div>
                <span className="block font-mono text-[10px] text-[#FF6A1A] uppercase">
                  Match Score
                </span>
                <span className="font-mono text-xl font-bold text-emerald-400 tabular-nums">
                  96.4%
                </span>
              </div>
            </div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
