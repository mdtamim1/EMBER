export type HapticPattern = 'tap' | 'success' | 'warning' | 'celebrate';

const HAPTIC_PATTERNS: Record<HapticPattern, number | number[]> = {
  tap: 12,
  success: [18, 45, 28],
  warning: [30, 50, 30],
  celebrate: [20, 40, 25, 40, 45],
};

/**
 * Triggers lightweight mobile tactile feedback when supported and permitted by
 * the user's reduced-motion preference. Safe no-op on desktop and SSR.
 */
export function triggerHaptic(pattern: HapticPattern = 'tap'): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;

  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    navigator.vibrate(HAPTIC_PATTERNS[pattern]);
  } catch {
    // Some embedded WebViews deny vibrate before user gesture; ignore gracefully.
  }
}
