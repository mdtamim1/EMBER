import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticPattern = 'tap' | 'success' | 'warning' | 'celebrate';

const HAPTIC_PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 12,
  success: [18, 45, 28],
  warning: [30, 50, 30],
  celebrate: [20, 40, 25, 40, 45],
};

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Triggers mobile tactile feedback via Capacitor Haptics on native Android/iOS
 * and falls back to Web Vibration API in supported browsers.
 */
export function triggerHaptic(pattern: HapticPattern = 'tap'): void {
  if (typeof window === 'undefined' || prefersReducedMotion()) return;

  if (Capacitor.isNativePlatform()) {
    try {
      if (pattern === 'tap') {
        void Haptics.impact({ style: ImpactStyle.Light });
      } else if (pattern === 'warning') {
        void Haptics.notification({ type: NotificationType.Warning });
      } else if (pattern === 'celebrate') {
        void Haptics.notification({ type: NotificationType.Success });
        void Haptics.vibrate({ duration: 45 });
      } else {
        void Haptics.notification({ type: NotificationType.Success });
      }
      return;
    } catch {
      // Fall back to navigator.vibrate below if native bridge is unavailable
    }
  }

  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;

  try {
    navigator.vibrate(HAPTIC_PATTERNS[pattern]);
  } catch {
    // Some embedded WebViews deny vibrate before user gesture; ignore gracefully.
  }
}
