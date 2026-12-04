'use client';

import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { LocalNotifications, type ScheduleOptions } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];

export const EMBER_NOTIFICATION_CHANNEL_ID = 'ember_shift_alerts';

const SHIFT_REMINDER_ID_MIN = 200_000_000;
const SHIFT_REMINDER_ID_SPAN = 99_999_999;
const LIVE_ALERT_ID_MIN = 300_000_000;
const LIVE_ALERT_ID_SPAN = 99_999_999;

let channelReadyPromise: Promise<void> | null = null;

/** Returns true when running inside a native Capacitor Android/iOS shell. */
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform();
}

export function getNativePlatform(): 'android' | 'ios' | 'web' {
  if (!isNativeApp()) return 'web';
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return platform;
  return 'web';
}

function hashToPositiveInt(input: string, base: number, span: number): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return base + (Math.abs(hash) % span);
}

/** Ensures the high-importance Android notification channel exists once per session. */
export async function ensureEmberNotificationChannel(): Promise<void> {
  if (!isNativeApp()) return;
  if (channelReadyPromise) return channelReadyPromise;

  channelReadyPromise = (async () => {
    try {
      if (Capacitor.getPlatform() === 'android') {
        await LocalNotifications.createChannel({
          id: EMBER_NOTIFICATION_CHANNEL_ID,
          name: 'Oida Oiday Shift & Handover Alerts',
          description: '15-minute early shift reminders, handover approvals, and duty swaps',
          importance: 4,
          visibility: 1,
          lights: true,
          lightColor: '#FF6A1A',
          vibration: true,
        });
      }
    } catch {
      // Ignore on unsupported webviews
    }
  })();

  return channelReadyPromise;
}

/** Configures EMBER dark status/nav bars and hides native splash cleanly after hydration. */
export async function configureNativeShell(): Promise<void> {
  if (!isNativeApp()) return;

  await Promise.allSettled([
    SystemBars.setStyle({ style: SystemBarsStyle.Dark }),
    SystemBars.show(),
    ensureEmberNotificationChannel(),
    SplashScreen.hide({ fadeOutDuration: 280 }),
  ]);
}

export async function getNativeNotificationPermission(): Promise<'granted' | 'denied' | 'prompt'> {
  if (!isNativeApp()) return 'prompt';
  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') return 'granted';
    if (status.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestNativeNotificationPermission(): Promise<
  'granted' | 'denied' | 'prompt'
> {
  if (!isNativeApp()) return 'prompt';
  try {
    await ensureEmberNotificationChannel();
    const status = await LocalNotifications.requestPermissions();
    if (status.display === 'granted') return 'granted';
    if (status.display === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

/** Fires an immediate Android/iOS local notification banner in the system tray. */
export async function deliverImmediateNativeNotification(params: {
  idKey: string;
  title: string;
  body: string;
  route?: string;
}): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const perm = await getNativeNotificationPermission();
    if (perm !== 'granted') return false;

    await ensureEmberNotificationChannel();
    const id = hashToPositiveInt(params.idKey, LIVE_ALERT_ID_MIN, LIVE_ALERT_ID_SPAN);
    const options: ScheduleOptions = {
      notifications: [
        {
          id,
          title: params.title,
          body: params.body,
          channelId: EMBER_NOTIFICATION_CHANNEL_ID,
          smallIcon: 'ic_stat_ember',
          iconColor: '#FF6A1A',
          schedule: { at: new Date(Date.now() + 150) },
          extra: { route: params.route ?? '/staff?tab=alerts' },
        },
      ],
    };
    await LocalNotifications.schedule(options);
    return true;
  } catch {
    return false;
  }
}

/**
 * Syncs local Android alarms 15 minutes before assigned upcoming scheduled shifts
 * so staff receive reliable shift reminders even if background Web Push is unavailable.
 */
export async function syncShiftLocalReminders(
  schedule: ScheduleRow[],
  staffId: string,
): Promise<void> {
  if (!isNativeApp()) return;

  try {
    const perm = await getNativeNotificationPermission();
    if (perm !== 'granted') return;

    await ensureEmberNotificationChannel();

    const pending = await LocalNotifications.getPending();
    const existingIds = pending.notifications
      .filter(
        (n) =>
          n.id >= SHIFT_REMINDER_ID_MIN && n.id < SHIFT_REMINDER_ID_MIN + SHIFT_REMINDER_ID_SPAN,
      )
      .map((n) => ({ id: n.id }));

    if (existingIds.length > 0) {
      await LocalNotifications.cancel({ notifications: existingIds });
    }

    const nowMs = Date.now();
    const horizonMs = nowMs + 7 * 24 * 60 * 60 * 1000;
    const notifications = schedule
      .filter(
        (row) =>
          row.assigned_staff_id === staffId &&
          !row.is_friday_closed &&
          row.status === 'scheduled' &&
          row.split_role !== 'absent_covered',
      )
      .flatMap((row) => {
        const win = resolveScheduleSlotWindow(row);
        const startMs = Date.parse(`${row.shift_date}T${win.startTime}:00+06:00`);
        const triggerMs = startMs - 15 * 60 * 1000;
        if (!Number.isFinite(triggerMs) || triggerMs <= nowMs + 15_000 || triggerMs > horizonMs) {
          return [];
        }

        return [
          {
            id: hashToPositiveInt(
              `${row.id}:${row.shift_date}:${row.shift_code}`,
              SHIFT_REMINDER_ID_MIN,
              SHIFT_REMINDER_ID_SPAN,
            ),
            title: `Oida Oiday: ${win.label} starts in 15 min`,
            body: `${row.shift_date} · Opens ${win.startTime} BDT. Open Oida Oiday for Face Check-In.`,
            channelId: EMBER_NOTIFICATION_CHANNEL_ID,
            smallIcon: 'ic_stat_ember',
            iconColor: '#FF6A1A',
            schedule: { at: new Date(triggerMs), allowWhileIdle: true },
            extra: { route: '/staff' },
          },
        ];
      });

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // Ignore local scheduling errors gracefully
  }
}
