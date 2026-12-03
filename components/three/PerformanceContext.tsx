'use client';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { MotionConfig } from 'framer-motion';
import { publicEnv } from '@/lib/env';
import type { PerformanceTier } from '@/types';

interface PerformanceContextValue {
  tier: PerformanceTier;
  overrideTier: PerformanceTier | 'auto';
  setOverrideTier: (tier: PerformanceTier | 'auto') => void;
  reducedMotion: boolean;
  forceReducedMotion: boolean;
  setForceReducedMotion: (value: boolean) => void;
  emberParticleCount: number;
  dpr: [number, number];
  enableComplexShaders: boolean;
  webglSupported: boolean;
  isClient: boolean;
}

const PerformanceContext = createContext<PerformanceContextValue | null>(null);

const PARTICLE_BY_TIER: Record<PerformanceTier, number> = {
  high: 145,
  balanced: 75,
  low: 32,
};

function detectHardwareTier(): PerformanceTier {
  if (publicEnv.NEXT_PUBLIC_DEFAULT_PERFORMANCE_TIER !== 'auto') {
    return publicEnv.NEXT_PUBLIC_DEFAULT_PERFORMANCE_TIER;
  }
  if (typeof window === 'undefined') return 'balanced';

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;
  const isMobileViewport = window.innerWidth < 768;
  const isSlowNetwork =
    Boolean(nav.connection?.saveData) ||
    nav.connection?.effectiveType === 'slow-2g' ||
    nav.connection?.effectiveType === '2g';

  if (cores <= 2 || memory <= 2 || isSlowNetwork) return 'low';
  if (isMobileViewport || cores <= 4 || memory <= 4) return 'balanced';
  return 'high';
}

let cachedWebGLSupport: boolean | null = null;

function getWebGLSupportSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    const canvas = document.createElement('canvas');
    cachedWebGLSupport = Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl')),
    );
  } catch {
    cachedWebGLSupport = false;
  }
  return cachedWebGLSupport;
}

const noopSubscribe = () => () => {};

function subscribeReducedMotion(callback: () => void): () => void {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}

function getReducedMotionSnapshot(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PerformanceProvider({ children }: { children: ReactNode }) {
  const isClient = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const webglSupported = useSyncExternalStore(noopSubscribe, getWebGLSupportSnapshot, () => false);
  const systemReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false,
  );

  const [detectedTier, setDetectedTier] = useState<PerformanceTier>('balanced');
  const [overrideTier, setOverrideTier] = useState<PerformanceTier | 'auto'>('auto');
  const [forceReducedMotion, setForceReducedMotion] = useState(false);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      setDetectedTier(detectHardwareTier());
    });
    const onResize = () => setDetectedTier(detectHardwareTier());
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const value = useMemo<PerformanceContextValue>(() => {
    const tier: PerformanceTier = overrideTier === 'auto' ? detectedTier : overrideTier;
    const reducedMotion = systemReducedMotion || forceReducedMotion;

    return {
      tier,
      overrideTier,
      setOverrideTier,
      reducedMotion,
      forceReducedMotion,
      setForceReducedMotion,
      emberParticleCount: reducedMotion ? 0 : PARTICLE_BY_TIER[tier],
      dpr: tier === 'high' ? [1, 1.75] : tier === 'balanced' ? [1, 1.35] : [1, 1],
      enableComplexShaders: !reducedMotion && tier !== 'low',
      webglSupported,
      isClient,
    };
  }, [
    detectedTier,
    overrideTier,
    systemReducedMotion,
    forceReducedMotion,
    webglSupported,
    isClient,
  ]);

  return (
    <PerformanceContext.Provider value={value}>
      <MotionConfig reducedMotion={value.reducedMotion ? 'always' : 'user'}>
        {children}
      </MotionConfig>
    </PerformanceContext.Provider>
  );
}

export function usePerformance(): PerformanceContextValue {
  const ctx = useContext(PerformanceContext);
  if (!ctx) {
    return {
      tier: 'balanced',
      overrideTier: 'auto',
      setOverrideTier: () => undefined,
      reducedMotion: false,
      forceReducedMotion: false,
      setForceReducedMotion: () => undefined,
      emberParticleCount: 75,
      dpr: [1, 1.35],
      enableComplexShaders: true,
      webglSupported: false,
      isClient: false,
    };
  }
  return ctx;
}
