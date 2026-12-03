'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { EmberField, PerformanceProvider } from '@/components/three';
import { ToastProvider } from '@/components/ui/Toast';
import { useServiceWorkerRegistration } from '@/lib/pwa';
import { CapacitorBridge } from './CapacitorBridge';
import { SplashScreen } from './SplashScreen';

interface SplashContextValue {
  replaySplash: () => void;
}

const SplashContext = createContext<SplashContextValue>({
  replaySplash: () => undefined,
});

export function useSplash(): SplashContextValue {
  return useContext(SplashContext);
}

export function AppProviders({ children }: { children: ReactNode }) {
  useServiceWorkerRegistration();
  const [forceSplashOpen, setForceSplashOpen] = useState(false);

  const replaySplash = useCallback(() => {
    setForceSplashOpen(true);
  }, []);

  const handleFinish = useCallback(() => {
    setForceSplashOpen(false);
  }, []);

  const splashValue = useMemo(() => ({ replaySplash }), [replaySplash]);

  return (
    <PerformanceProvider>
      <ToastProvider>
        <CapacitorBridge />
        <SplashContext.Provider value={splashValue}>
          <div className="ember-grain relative min-h-dvh">
            <EmberField />
            <SplashScreen forceOpen={forceSplashOpen} onFinish={handleFinish} />
            <div className="relative z-10">{children}</div>
          </div>
        </SplashContext.Provider>
      </ToastProvider>
    </PerformanceProvider>
  );
}
