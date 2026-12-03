'use client';

import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    { label, helperText, error, leftIcon, rightSlot, type = 'text', className, id, ...props },
    ref,
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const isPassword = type === 'password';
    const [revealed, setRevealed] = useState(false);
    const effectiveType = isPassword && revealed ? 'text' : type;

    return (
      <div className="flex w-full flex-col gap-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="text-xs font-medium tracking-wide text-[#D7C7BF] uppercase"
          >
            {label}
          </label>
        )}

        <div
          className={cn(
            'group relative flex items-center rounded-xl border bg-[#140F0D]/90 px-3.5 transition-all duration-200',
            error
              ? 'border-[#E5231B]/70 shadow-[0_0_0_3px_rgba(229,35,27,0.16)]'
              : 'border-[#FF8C50]/18 focus-within:border-[#FF6A1A]/80 focus-within:shadow-[0_0_0_3px_rgba(255,106,26,0.16),0_0_24px_-8px_rgba(255,106,26,0.45)]',
          )}
        >
          {leftIcon && (
            <span className="mr-2.5 inline-flex shrink-0 text-[#9B8A82] transition-colors group-focus-within:text-[#FFB347]">
              {leftIcon}
            </span>
          )}

          <input
            ref={ref}
            id={inputId}
            type={effectiveType}
            aria-invalid={Boolean(error)}
            className={cn(
              'h-11 w-full bg-transparent text-sm text-[#FFF7F2] placeholder:text-[#7D6C64] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
              className,
            )}
            {...props}
          />

          {isPassword && (
            <button
              type="button"
              onClick={() => setRevealed((prev) => !prev)}
              aria-label={revealed ? 'Hide secret' : 'Show secret'}
              className="ml-2 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#9B8A82] transition-colors hover:bg-white/10 hover:text-[#FFF7F2]"
            >
              {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}

          {!isPassword && rightSlot && <span className="ml-2 shrink-0">{rightSlot}</span>}
        </div>

        {(error || helperText) && (
          <p className={cn('text-xs', error ? 'text-[#FF6B6B]' : 'text-[#9B8A82]')}>
            {error ?? helperText}
          </p>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';
