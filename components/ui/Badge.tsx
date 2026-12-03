import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { BadgeVariant } from '@/types';

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  pulse?: boolean;
  icon?: ReactNode;
  className?: string;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  on_duty: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
  waiting: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
  late: 'bg-red-500/15 text-red-300 border-red-400/35',
  swapped: 'bg-sky-500/15 text-sky-300 border-sky-400/35',
  closed: 'bg-zinc-800/80 text-[#A8948B] border-white/10',
  pending: 'bg-amber-500/15 text-amber-200 border-amber-400/30',
  approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35',
  rejected: 'bg-red-500/15 text-red-300 border-red-400/35',
  ember: 'bg-[#FF6A1A]/18 text-[#FFB347] border-[#FF6A1A]/45',
  gold: 'bg-[#FFB347]/15 text-[#FFE0A3] border-[#FFB347]/40',
  neutral: 'bg-white/[0.06] text-[#D7C7BF] border-white/12',
};

const DOT_COLORS: Partial<Record<BadgeVariant, string>> = {
  on_duty: 'bg-emerald-400',
  waiting: 'bg-amber-400',
  late: 'bg-red-400',
  ember: 'bg-[#FF6A1A]',
  gold: 'bg-[#FFB347]',
};

export function Badge({
  children,
  variant = 'neutral',
  pulse = false,
  icon,
  className,
}: BadgeProps) {
  const dotClass = DOT_COLORS[variant] ?? 'bg-[#FF6A1A]';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide whitespace-nowrap',
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      {pulse && (
        <span className="relative flex h-2 w-2">
          <span
            className={cn(
              'absolute inline-flex h-full w-full animate-ping rounded-full opacity-75',
              dotClass,
            )}
          />
          <span className={cn('relative inline-flex h-2 w-2 rounded-full', dotClass)} />
        </span>
      )}
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}
