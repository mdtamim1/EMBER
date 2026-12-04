'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { usePerformance } from '@/components/three';
import { EmberLogo } from '@/components/ui/EmberLogo';
import { isNativeApp } from '@/lib/capacitor';
import { publicEnv } from '@/lib/env';
import { EMBER_EASE } from '@/lib/motion';

interface SplashScreenProps {
  forceOpen?: boolean;
  onFinish?: () => void;
}

const SESSION_KEY = 'ember_splash_seen_v1';

export function SplashScreen({ forceOpen = false, onFinish }: SplashScreenProps) {
  const { reducedMotion } = usePerformance();
  const [autoVisible, setAutoVisible] = useState(false);

  useEffect(() => {
    if (!forceOpen) return;
    const timer = window.setTimeout(
      () => {
        onFinish?.();
      },
      reducedMotion ? 700 : 1900,
    );
    return () => window.clearTimeout(timer);
  }, [forceOpen, onFinish, reducedMotion]);

  useEffect(() => {
    if (forceOpen || !publicEnv.NEXT_PUBLIC_ENABLE_SPLASH) return;
    if (typeof window === 'undefined') return;
    if (sessionStorage.getItem(SESSION_KEY) === '1') return;

    const showTimer = window.setTimeout(() => {
      setAutoVisible(true);
    }, 0);

    const duration = reducedMotion ? 450 : isNativeApp() ? 900 : 1650;
    const hideTimer = window.setTimeout(() => {
      sessionStorage.setItem(SESSION_KEY, '1');
      setAutoVisible(false);
      onFinish?.();
    }, duration);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [forceOpen, onFinish, reducedMotion]);

  const visible = forceOpen || autoVisible;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-label="Oida Oiday launching"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            scale: reducedMotion ? 1 : 1.03,
            transition: { duration: 0.45, ease: EMBER_EASE },
          }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-[#0A0706]"
        >
          {/* Ambient radial ignition bloom */}
          <motion.div
            aria-hidden="true"
            initial={{ scale: 0.25, opacity: 0 }}
            animate={{ scale: reducedMotion ? 1 : [0.3, 1.25, 1.05], opacity: [0, 0.9, 0.65] }}
            transition={{ duration: reducedMotion ? 0.3 : 1.25, ease: EMBER_EASE }}
            className="pointer-events-none absolute h-80 w-80 rounded-full bg-radial from-[#FF6A1A]/35 via-[#E5231B]/14 to-transparent blur-3xl"
          />

          {/* Expanding ignition shock ring */}
          {!reducedMotion && (
            <motion.div
              aria-hidden="true"
              initial={{ scale: 0.4, opacity: 0.85 }}
              animate={{ scale: 2.8, opacity: 0 }}
              transition={{ duration: 1.35, ease: EMBER_EASE, delay: 0.15 }}
              className="pointer-events-none absolute h-36 w-36 rounded-full border border-[#FFB347]/55"
            />
          )}

          {/* Core logo reveal */}
          <motion.div
            initial={{ scale: reducedMotion ? 1 : 0.72, opacity: 0, y: reducedMotion ? 0 : 14 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EMBER_EASE }}
            className="relative z-10 flex flex-col items-center gap-5 px-6 text-center"
          >
            <EmberLogo size="xl" showWordmark={false} animated={!reducedMotion} />

            <div className="space-y-2">
              <motion.h1
                initial={{ letterSpacing: reducedMotion ? '0.14em' : '0.28em', opacity: 0 }}
                animate={{ letterSpacing: '0.14em', opacity: 1 }}
                transition={{ duration: 0.7, ease: EMBER_EASE, delay: 0.18 }}
                className="font-display bg-gradient-to-r from-[#FFF7F2] via-[#FFD28A] to-[#FF6A1A] bg-clip-text text-3xl font-bold text-transparent sm:text-4xl"
              >
                Oida Oiday
              </motion.h1>
              <motion.p
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.38 }}
                className="text-xs font-medium tracking-[0.22em] text-[#A8948B] uppercase"
              >
                {publicEnv.NEXT_PUBLIC_SHOP_NAME} · {publicEnv.NEXT_PUBLIC_SHOP_TIMEZONE}
              </motion.p>
            </div>

            {/* Molten ignition progress line */}
            <div className="mt-2 h-1 w-40 overflow-hidden rounded-full bg-white/[0.08]">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: reducedMotion ? 0.3 : 1.35, ease: EMBER_EASE }}
                style={{ transformOrigin: 'left' }}
                className="h-full w-full rounded-full bg-gradient-to-r from-[#FFB347] via-[#FF6A1A] to-[#E5231B]"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
