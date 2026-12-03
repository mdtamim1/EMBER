'use client';

import { useEffect, useRef, useState } from 'react';
import { usePerformance } from '@/components/three';
import { cn } from '@/lib/utils';

interface AnimatedCounterProps {
  value: number;
  suffix?: string;
  prefix?: string;
  decimals?: number;
  durationSec?: number;
  className?: string;
}

/** Smooth cubic ease-out number ticker without external animation library weight. */
export function AnimatedCounter({
  value,
  suffix = '',
  prefix = '',
  decimals = 0,
  durationSec = 0.85,
  className,
}: AnimatedCounterProps) {
  const { reducedMotion } = usePerformance();
  const [display, setDisplay] = useState(value);
  const currentRef = useRef(value);

  useEffect(() => {
    if (reducedMotion) {
      currentRef.current = value;
      return;
    }

    const startValue = currentRef.current;
    const delta = value - startValue;
    if (Math.abs(delta) < 0.0001) return;

    const durationMs = Math.max(120, durationSec * 1000);
    let rafId = 0;
    let startTs: number | null = null;

    const step = (ts: number) => {
      if (startTs === null) startTs = ts;
      const elapsed = ts - startTs;
      const t = Math.min(1, elapsed / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startValue + delta * eased;
      currentRef.current = next;
      setDisplay(next);

      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        currentRef.current = value;
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [value, durationSec, reducedMotion]);

  const effectiveValue = reducedMotion ? value : display;
  const formatted =
    decimals > 0 ? effectiveValue.toFixed(decimals) : Math.round(effectiveValue).toString();

  return (
    <span className={cn('font-mono tabular-nums', className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
