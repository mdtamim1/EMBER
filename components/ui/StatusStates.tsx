import type { ReactNode } from 'react';
import { AlertTriangle, Flame, RefreshCw } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { GlowButton } from './GlowButton';
import { SkeletonCard, SkeletonRow } from './Skeleton';
import { cn } from '@/lib/utils';

export function LoadingState({
  label = 'Synchronizing Oida Oiday live status…',
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn('space-y-4', className)} aria-busy="true" aria-label={label}>
      <div className="flex items-center gap-2 text-xs font-medium text-[#FFB347]">
        <Flame className="h-3.5 w-3.5 animate-pulse" />
        <span>{label}</span>
      </div>
      <SkeletonCard />
      <div className="space-y-2.5">
        <SkeletonRow />
        <SkeletonRow />
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <GlassCard
      variant="default"
      className={cn('flex flex-col items-center justify-center py-10 text-center', className)}
    >
      <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#FF6A1A]/30 bg-[#FF6A1A]/10 text-[#FFB347]">
        {icon ?? <Flame className="h-5 w-5" />}
      </div>
      <h4 className="font-display text-base font-semibold text-[#FFF7F2]">{title}</h4>
      <p className="mt-1 max-w-sm text-sm text-[#A8948B]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </GlassCard>
  );
}

export function ErrorState({
  title = 'Signal interrupted',
  description = 'Could not reach the Oida Oiday server. Please verify your connection and retry.',
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <GlassCard
      variant="elevated"
      className={cn(
        'flex flex-col items-center justify-center border-red-500/35 py-10 text-center',
        className,
      )}
    >
      <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/40 bg-red-500/15 text-red-400">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h4 className="font-display text-base font-semibold text-[#FFF7F2]">{title}</h4>
      <p className="mt-1 max-w-sm text-sm text-[#D7C7BF]/80">{description}</p>
      {onRetry && (
        <div className="mt-5">
          <GlowButton
            variant="secondary"
            size="sm"
            onClick={onRetry}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Try Again
          </GlowButton>
        </div>
      )}
    </GlassCard>
  );
}
