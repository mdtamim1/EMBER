import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type GlassCardVariant = 'default' | 'elevated' | 'ember' | 'interactive';
type GlassCardPadding = 'none' | 'sm' | 'md' | 'lg';

interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  variant?: GlassCardVariant;
  padding?: GlassCardPadding;
  animatedBorder?: boolean;
}

const VARIANT_CLASSES: Record<GlassCardVariant, string> = {
  default: 'ember-glass',
  elevated: 'ember-glass-elevated',
  ember:
    'ember-glass-elevated bg-[radial-gradient(circle_at_top_right,rgba(255,106,26,0.18),transparent_60%)]',
  interactive:
    'ember-glass transition-all duration-300 hover:border-[#FF6A1A]/40 hover:shadow-[0_24px_55px_-20px_rgba(255,106,26,0.32)]',
};

const PADDING_CLASSES: Record<GlassCardPadding, string> = {
  none: 'p-0',
  sm: 'p-3.5 sm:p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

export function GlassCard({
  children,
  variant = 'default',
  padding = 'md',
  animatedBorder = false,
  className,
  ...props
}: GlassCardProps) {
  return (
    <div
      className={cn(
        'relative rounded-2xl',
        VARIANT_CLASSES[variant],
        PADDING_CLASSES[padding],
        animatedBorder && 'ember-animated-border',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
