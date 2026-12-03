'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';
import { triggerHaptic, type HapticPattern } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { EMBER_SPRING } from '@/lib/motion';
import type { ButtonSize, ButtonVariant } from '@/types';

interface GlowButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'onAnimationStart' | 'onDragStart' | 'onDragEnd' | 'onDrag'
> {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
  haptic?: HapticPattern | false;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[linear-gradient(135deg,#FFB347_0%,#FF6A1A_46%,#E5231B_100%)] text-[#0A0706] font-semibold shadow-[0_12px_32px_-8px_rgba(255,106,26,0.52)] hover:shadow-[0_16px_40px_-6px_rgba(255,106,26,0.68)] border border-[#FFB347]/45',
  secondary:
    'ember-glass text-[#FFF7F2] font-medium border border-[#FF6A1A]/30 hover:border-[#FF6A1A]/65 hover:bg-[#261B16]/85',
  ghost:
    'bg-transparent text-[#D7C7BF] hover:text-[#FFF7F2] hover:bg-white/[0.06] border border-transparent hover:border-white/10',
  danger:
    'bg-[linear-gradient(135deg,#EF4444_0%,#B91C1C_100%)] text-white font-semibold shadow-[0_10px_28px_-8px_rgba(229,35,27,0.5)] border border-red-400/35',
  gold: 'bg-[linear-gradient(135deg,#FFE0A3_0%,#FFB347_52%,#FF6A1A_100%)] text-[#0A0706] font-semibold shadow-[0_12px_28px_-8px_rgba(255,179,71,0.45)] border border-[#FFE0A3]/55',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 text-xs rounded-xl gap-1.5',
  md: 'min-h-[44px] h-11 px-5 text-sm rounded-xl gap-2',
  lg: 'h-12 px-6 text-base rounded-2xl gap-2.5',
  hero: 'h-16 px-8 text-lg font-display tracking-tight rounded-2xl gap-3',
};

export function GlowButton({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  haptic = 'tap',
  disabled,
  className,
  onClick,
  type = 'button',
  ...props
}: GlowButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      whileHover={isDisabled ? undefined : { y: -1.5, scale: 1.01 }}
      whileTap={isDisabled ? undefined : { scale: 0.975 }}
      transition={EMBER_SPRING}
      onClick={(event) => {
        if (!isDisabled && haptic !== false) {
          triggerHaptic(haptic);
        }
        onClick?.(event);
      }}
      className={cn(
        'group relative inline-flex cursor-pointer items-center justify-center overflow-hidden select-none transition-colors focus-visible:ring-2 focus-visible:ring-[#FFB347] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0706] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-55',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {/* Subtle hover sheen sweep on fire buttons */}
      {(variant === 'primary' || variant === 'gold') && !isDisabled && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(105deg,transparent_25%,rgba(255,255,255,0.34)_50%,transparent_75%)] transition-transform duration-700 group-hover:translate-x-full"
        />
      )}

      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>
      )}
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
      {!loading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
    </motion.button>
  );
}
