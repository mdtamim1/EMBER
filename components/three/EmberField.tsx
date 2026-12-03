'use client';

import dynamic from 'next/dynamic';
import { cn } from '@/lib/utils';
import { usePerformance } from './PerformanceContext';
import { WebGLErrorBoundary } from './WebGLErrorBoundary';

interface EmberFieldProps {
  className?: string;
  densityScale?: number;
  fixed?: boolean;
}

const LazyEmberFieldCanvas = dynamic(() => import('./EmberFieldCanvas'), {
  ssr: false,
});

function StaticEmberFallback({ className, fixed }: { className?: string; fixed?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none inset-0 overflow-hidden',
        fixed ? 'fixed z-0' : 'absolute z-0',
        className,
      )}
    >
      <div className="absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-[#FF6A1A]/12 blur-[110px]" />
      <div className="absolute right-8 bottom-10 h-64 w-64 rounded-full bg-[#E5231B]/10 blur-[100px]" />
    </div>
  );
}

export function EmberField({ className, densityScale = 1, fixed = true }: EmberFieldProps) {
  const { emberParticleCount, dpr, reducedMotion, webglSupported, isClient } = usePerformance();

  const count = Math.max(0, Math.round(emberParticleCount * densityScale));

  if (!isClient || reducedMotion || !webglSupported || count === 0) {
    return <StaticEmberFallback className={className} fixed={fixed} />;
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none inset-0 overflow-hidden',
        fixed ? 'fixed z-0' : 'absolute z-0',
        className,
      )}
    >
      <WebGLErrorBoundary fallback={<StaticEmberFallback className={className} fixed={fixed} />}>
        <LazyEmberFieldCanvas count={count} dpr={dpr} />
      </WebGLErrorBoundary>
    </div>
  );
}
