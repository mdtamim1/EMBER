'use client';

import { useId } from 'react';
import { cn } from '@/lib/utils';

interface EmberLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  subtitle?: string;
  animated?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 28,
  md: 36,
  lg: 48,
  xl: 72,
} as const;

export function EmberLogo({
  size = 'md',
  showWordmark = true,
  subtitle,
  animated = true,
  className,
}: EmberLogoProps) {
  const uid = useId().replace(/:/g, '');
  const px = SIZE_MAP[size];

  return (
    <div className={cn('inline-flex items-center gap-3 select-none', className)}>
      <div
        className="relative flex items-center justify-center rounded-2xl"
        style={{ width: px, height: px }}
      >
        <div
          aria-hidden="true"
          className={cn(
            'absolute inset-0 rounded-2xl bg-gradient-to-br from-[#FFB347]/35 via-[#FF6A1A]/25 to-[#E5231B]/30 blur-md',
            animated && 'motion-safe:animate-pulse',
          )}
        />
        <svg
          width={px}
          height={px}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative z-10 drop-shadow-[0_4px_14px_rgba(255,106,26,0.48)]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id={`flame-outer-${uid}`}
              x1="18"
              y1="6"
              x2="48"
              y2="58"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFB347" />
              <stop offset="50%" stopColor="#FF6A1A" />
              <stop offset="100%" stopColor="#E5231B" />
            </linearGradient>
            <linearGradient
              id={`flame-core-${uid}`}
              x1="32"
              y1="24"
              x2="32"
              y2="52"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFF7F2" />
              <stop offset="55%" stopColor="#FFD28A" />
              <stop offset="100%" stopColor="#FF6A1A" />
            </linearGradient>
          </defs>

          <rect
            x="3"
            y="3"
            width="58"
            height="58"
            rx="16"
            fill="#140F0D"
            stroke={`url(#flame-outer-${uid})`}
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
          <path
            d="M33.6 11C33.6 11 45 20.5 45 33.4C45 43.1 39.2 51 32 51C24.8 51 19 43.8 19 34.8C19 28.1 22.8 22.4 25.5 19.6C25.5 19.6 25.9 25.2 28.9 26.8C28.1 20.4 30.8 14.3 33.6 11Z"
            fill={`url(#flame-outer-${uid})`}
          />
          <path
            d="M32.4 26.5C32.4 26.5 38.2 31.8 38.2 38.2C38.2 43.2 35.4 47.4 32 47.4C28.6 47.4 25.8 43.4 25.8 38.6C25.8 34.4 28.6 30.1 32.4 26.5Z"
            fill={`url(#flame-core-${uid})`}
          />
        </svg>
      </div>

      {showWordmark && (
        <div className="flex flex-col leading-none">
          <span
            className={cn(
              'font-display font-bold tracking-[0.06em] text-[#FFF7F2]',
              size === 'sm' && 'text-base',
              size === 'md' && 'text-lg',
              size === 'lg' && 'text-2xl',
              size === 'xl' && 'text-3xl',
            )}
          >
            Oida Oiday
          </span>
          {subtitle ? (
            <span className="mt-1 text-[11px] font-medium tracking-wider text-[#A8948B] uppercase">
              {subtitle}
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
