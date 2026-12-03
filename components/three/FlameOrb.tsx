'use client';

import dynamic from 'next/dynamic';
import { cn } from '@/lib/utils';
import type { FlameOrbMode } from '@/types';
import { ORB_MODE_PALETTE } from './FlameOrbCanvas';
import { usePerformance } from './PerformanceContext';
import { WebGLErrorBoundary } from './WebGLErrorBoundary';

interface FlameOrbProps {
  mode?: FlameOrbMode;
  size?: 'sm' | 'md' | 'lg';
  interactive?: boolean;
  className?: string;
}

const LazyFlameOrbCanvas = dynamic(() => import('./FlameOrbCanvas'), {
  ssr: false,
});

function OrbFallback({ mode, sizeClass }: { mode: FlameOrbMode; sizeClass: string }) {
  const palette = ORB_MODE_PALETTE[mode];
  return (
    <div className={cn('relative flex items-center justify-center', sizeClass)}>
      <div
        className="h-3/4 w-3/4 rounded-full blur-2xl"
        style={{
          background: `radial-gradient(circle, ${palette.core}55 0%, ${palette.mid}33 48%, transparent 72%)`,
        }}
      />
      <div
        className="absolute h-1/2 w-1/2 rounded-full border border-white/20 shadow-[0_0_50px_rgba(255,106,26,0.55)]"
        style={{
          background: `radial-gradient(circle at 35% 30%, ${palette.core}, ${palette.mid} 55%, ${palette.rim})`,
        }}
      />
    </div>
  );
}

const SIZE_CLASSES = {
  sm: 'h-36 w-36',
  md: 'h-56 w-56 sm:h-64 sm:w-64',
  lg: 'h-72 w-72 sm:h-88 sm:w-88',
} as const;

export function FlameOrb({
  mode = 'idle',
  size = 'md',
  interactive = true,
  className,
}: FlameOrbProps) {
  const { dpr, reducedMotion, webglSupported, isClient } = usePerformance();

  const sizeClass = SIZE_CLASSES[size];

  if (!isClient || reducedMotion || !webglSupported) {
    return (
      <div className={cn('relative flex items-center justify-center', sizeClass, className)}>
        <OrbFallback mode={mode} sizeClass={sizeClass} />
      </div>
    );
  }

  return (
    <div
      className={cn('relative flex items-center justify-center select-none', sizeClass, className)}
      aria-hidden="true"
    >
      {/* Back-glow atmospheric aura */}
      <div
        className="pointer-events-none absolute inset-4 rounded-full opacity-55 blur-3xl transition-colors duration-700"
        style={{
          background: `radial-gradient(circle, ${ORB_MODE_PALETTE[mode].mid}45 0%, transparent 70%)`,
        }}
      />

      <WebGLErrorBoundary fallback={<OrbFallback mode={mode} sizeClass={sizeClass} />}>
        <LazyFlameOrbCanvas mode={mode} interactive={interactive} dpr={dpr} />
      </WebGLErrorBoundary>
    </div>
  );
}
