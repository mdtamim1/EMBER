export type PerformanceTier = 'high' | 'balanced' | 'low';

export type FlameOrbMode = 'idle' | 'scanning' | 'on_duty' | 'alert';

export type AvatarRingStatus = 'on_duty' | 'waiting' | 'idle' | 'admin';

export type BadgeVariant =
  | 'on_duty'
  | 'waiting'
  | 'late'
  | 'swapped'
  | 'closed'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'ember'
  | 'gold'
  | 'neutral';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'hero';

export type ToastVariant = 'success' | 'warning' | 'error' | 'info' | 'ember';

export interface ToastPayload {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  durationMs?: number;
}
