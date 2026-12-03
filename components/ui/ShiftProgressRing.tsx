'use client';

import { useId } from 'react';
import { motion } from 'framer-motion';
import { usePerformance } from '@/components/three';
import { cn } from '@/lib/utils';

interface ShiftProgressRingProps {
  /** Completion ratio in [0, 1]. */
  progress: number;
  /** Primary short text centered inside the ring (e.g. "62%"). */
  label: string;
  /** Secondary micro label centered below (e.g. "LEFT" or "PAST"). */
  sublabel?: string;
  /** Switches the ring gradient to amber/crimson when past scheduled boundary. */
  isOverdue?: boolean;
  size?: number;
  strokeWidth?: number;
  ariaLabel?: string;
  className?: string;
}

export function ShiftProgressRing({
  progress,
  label,
  sublabel,
  isOverdue = false,
  size = 76,
  strokeWidth = 6,
  ariaLabel = 'Shift time progress',
  className,
}: ShiftProgressRingProps) {
  const { reducedMotion } = usePerformance();
  const gradientId = useId();

  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const pct = Math.round(clamped * 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center select-none',
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isOverdue ? '#F59E0B' : '#FF6A1A'} />
            <stop offset="55%" stopColor={isOverdue ? '#EF4444' : '#FFB347'} />
            <stop offset="100%" stopColor={isOverdue ? '#FB7185' : '#FFE099'} />
          </linearGradient>
        </defs>

        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth={strokeWidth}
        />

        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={
            reducedMotion ? { strokeDashoffset: dashOffset } : { strokeDashoffset: circumference }
          }
          animate={{ strokeDashoffset: dashOffset }}
          transition={
            reducedMotion ? { duration: 0 } : { duration: 0.75, ease: [0.22, 1, 0.36, 1] }
          }
          style={{
            filter: isOverdue
              ? 'drop-shadow(0 0 6px rgba(239,68,68,0.45))'
              : 'drop-shadow(0 0 6px rgba(255,140,40,0.45))',
          }}
        />
      </svg>

      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={cn(
            'font-mono text-xs leading-none font-bold tabular-nums',
            isOverdue ? 'text-amber-300' : 'text-[#FFF7F2]',
          )}
        >
          {label}
        </span>
        {sublabel && (
          <span className="mt-0.5 text-[9px] leading-none tracking-wider text-[#AD9B92] uppercase">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}
