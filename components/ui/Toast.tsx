'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Flame, Info, X, XCircle } from 'lucide-react';
import { EMBER_SPRING } from '@/lib/motion';
import { cn } from '@/lib/utils';
import type { ToastPayload, ToastVariant } from '@/types';

interface ToastContextValue {
  pushToast: (toast: Omit<ToastPayload, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_META: Record<ToastVariant, { icon: ReactNode; border: string; bar: string }> = {
  success: {
    icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
    border: 'border-emerald-400/35',
    bar: 'bg-emerald-400',
  },
  warning: {
    icon: <AlertTriangle className="h-4 w-4 text-amber-400" />,
    border: 'border-amber-400/35',
    bar: 'bg-amber-400',
  },
  error: {
    icon: <XCircle className="h-4 w-4 text-red-400" />,
    border: 'border-red-500/40',
    bar: 'bg-red-500',
  },
  info: {
    icon: <Info className="h-4 w-4 text-sky-400" />,
    border: 'border-sky-400/35',
    bar: 'bg-sky-400',
  },
  ember: {
    icon: <Flame className="h-4 w-4 text-[#FF6A1A]" />,
    border: 'border-[#FF6A1A]/45',
    bar: 'bg-[linear-gradient(90deg,#FFB347,#FF6A1A,#E5231B)]',
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastPayload[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    ({ title, description, variant, durationMs = 4200 }: Omit<ToastPayload, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ id, title, description, variant, durationMs }, ...prev].slice(0, 4));
      window.setTimeout(() => {
        dismissToast(id);
      }, durationMs);
    },
    [dismissToast],
  );

  const value = useMemo(() => ({ pushToast, dismissToast }), [pushToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom,var(--safe-area-inset-bottom,0px)))] left-4 z-[60] flex flex-col items-end gap-2.5 sm:top-5 sm:right-5 sm:bottom-auto sm:left-auto sm:w-96"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const meta = VARIANT_META[toast.variant];
            return (
              <motion.div
                key={toast.id}
                layout
                initial={{ opacity: 0, y: -14, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 24, scale: 0.94 }}
                transition={EMBER_SPRING}
                className={cn(
                  'ember-glass-elevated pointer-events-auto relative w-full overflow-hidden rounded-2xl border p-3.5',
                  meta.border,
                )}
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 shrink-0">{meta.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#FFF7F2]">{toast.title}</p>
                    {toast.description && (
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8948B]">
                        {toast.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissToast(toast.id)}
                    aria-label="Dismiss notification"
                    className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#9B8A82] transition-colors hover:bg-white/10 hover:text-[#FFF7F2]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Progress countdown bar */}
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: (toast.durationMs ?? 4200) / 1000, ease: 'linear' }}
                  style={{ transformOrigin: 'left center' }}
                  className={cn('mt-2.5 h-0.5 w-full rounded-full opacity-80', meta.bar)}
                />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
