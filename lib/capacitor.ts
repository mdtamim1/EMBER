'use client';

import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { LocalNotifications, type ScheduleOptions } from '@capacitor/local-notifications';
import { SplashScreen } from '@capacitor/splash-screen';
import { playEmberAlarmRing } from '@/lib/alarm-sound';
import { resolveScheduleSlotWindow } from '@/lib/shift-windows';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];

export const EMBER_NOTIFICATION_CHANNEL_ID = 'ember_shift_alerts';
export const EMBER_ALARM_CHANNEL_ID = 'ember_shift_alarm_v2';
export const EMBER_ALARM_SOUND = 'ember_alarm.wav';

const SHIFT_REMINDER_ID_MIN = 200_000_000;
const SHIFT_REMINDER_ID_SPAN = 99_999_999;
const LIVE_ALERT_ID_MIN = 300_000_000;
const LIVE_ALERT_ID_SPAN = 99_999_999;
const NATIVE_NOTIF_PROMPT_KEY = 'ember_native_alarm_prompted_v1';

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

/** Ensures high-importance Android notification & alarm channels exist once per session. */
export async function ensureEmberNotificationChannel(): Promise<void> {
  if (!isNativeApp()) return;
  if (channelReadyPromise) return channelReadyPromise;

  channelReadyPromise = (async () => {
    try {
      if (Capacitor.getPlatform() === 'android') {
        await Promise.all([
          LocalNotifications.createChannel({
            id: EMBER_NOTIFICATION_CHANNEL_ID,
            name: 'Oida Oiday Shift & Handover Alerts',
            description: 'Live handover approvals, swaps, and shift updates',
            importance: 4,
            visibility: 1,
            lights: true,
            lightColor: '#FF6A1A',
            vibration: true,
          }),
          LocalNotifications.createChannel({
            id: EMBER_ALARM_CHANNEL_ID,
            name: 'Oida Oiday Duty Alarm (15m Before Shift)',
            description: 'Loud pre-shift duty alarm ringtone 15 minutes before duty starts',
            importance: 5,
            visibility: 1,
            sound: EMBER_ALARM_SOUND,
            lights: true,
            lightColor: '#FF6A1A',
            vibration: true,
          }),
        ]);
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

/** Prompts for Android notification permission automatically once per install if still 'prompt'. */
export async function requestNativeNotificationPermissionOnce(): Promise<
  'granted' | 'denied' | 'prompt'
> {
  if (!isNativeApp()) return 'prompt';
  const current = await getNativeNotificationPermission();
  if (current !== 'prompt') return current;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(NATIVE_NOTIF_PROMPT_KEY)) {
      return current;
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(NATIVE_NOTIF_PROMPT_KEY, '1');
    }
  } catch {
    // Ignore storage quota/privacy restrictions
  }
  return requestNativeNotificationPermission();
}

export async function getExactAlarmStatus(): Promise<'granted' | 'denied' | 'prompt'> {
  if (!isNativeApp() || Capacitor.getPlatform() !== 'android') return 'granted';
  try {
    const status = await LocalNotifications.checkExactNotificationSetting();
    if (status.exact_alarm === 'granted') return 'granted';
    if (status.exact_alarm === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestExactAlarmSetting(): Promise<'granted' | 'denied' | 'prompt'> {
  if (!isNativeApp() || Capacitor.getPlatform() !== 'android') return 'granted';
  try {
    const status = await LocalNotifications.changeExactNotificationSetting();
    if (status.exact_alarm === 'granted') return 'granted';
    if (status.exact_alarm === 'denied') return 'denied';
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
  alarm?: boolean;
}): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    const perm = await getNativeNotificationPermission();
    if (perm !== 'granted') return false;

    await ensureEmberNotificationChannel();
    const id = hashToPositiveInt(params.idKey, LIVE_ALERT_ID_MIN, LIVE_ALERT_ID_SPAN);
    const useAlarm = Boolean(params.alarm);
    const options: ScheduleOptions = {
      notifications: [
        {
          id,
          title: params.title,
          body: params.body,
          channelId: useAlarm ? EMBER_ALARM_CHANNEL_ID : EMBER_NOTIFICATION_CHANNEL_ID,
          sound: useAlarm ? EMBER_ALARM_SOUND : undefined,
          foreground: true,
          smallIcon: 'ic_stat_ember',
          iconColor: '#FF6A1A',
          isExactNotification: false,
          schedule: { at: new Date(Date.now() + 250) },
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

/** Plays the foreground duty alarm ringtone and fires a native alarm notification on Android. */
export async function triggerTestAlarmRing(leadMinutes = 15): Promise<boolean> {
  playEmberAlarmRing();
  if (!isNativeApp()) return true;
  return deliverImmediateNativeNotification({
    idKey: `alarm-test-${Date.now()}`,
    title: `Oida Oiday ${leadMinutes}m Duty Alarm Test`,
    body: 'Duty alarm ringtone active! Check-in reminder will ring before your shift.',
    route: '/staff',
    alarm: true,
  });
}

/**
 * Syncs local Android alarms `leadMinutes` (default 15m) + an urgent 5m backup before upcoming
 * assigned scheduled shifts so staff get loud exact alarms even when locked or offline.
 */
export async function syncShiftLocalReminders(
  schedule: ScheduleRow[],
  staffId: string,
  leadMinutes = 15,
): Promise<void> {
  if (!isNativeApp()) return;

  try {
    const perm = await getNativeNotificationPermission();
    if (perm !== 'granted') return;

    await ensureEmberNotificationChannel();
    const exactState = await getExactAlarmStatus();
    const exactAllowed = exactState === 'granted';
    const clampedLeadMinutes = Math.max(1, Math.min(120, Math.round(leadMinutes)));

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
        if (!Number.isFinite(startMs)) return [];

        const alarms: ScheduleOptions['notifications'] = [];
        const primaryTriggerMs = startMs - clampedLeadMinutes * 60 * 1000;

        if (primaryTriggerMs > nowMs + 10_000 && primaryTriggerMs <= horizonMs) {
          alarms.push({
            id: hashToPositiveInt(
              `${row.id}:${row.shift_date}:${row.shift_code}:${clampedLeadMinutes}`,
              SHIFT_REMINDER_ID_MIN,
              SHIFT_REMINDER_ID_SPAN,
            ),
            title: `Duty Alarm: ${win.label} in ${clampedLeadMinutes} min`,
            body: `${row.shift_date} · Starts ${win.startTime} BDT. Get ready for Face Check-In.`,
            channelId: EMBER_ALARM_CHANNEL_ID,
            sound: EMBER_ALARM_SOUND,
            foreground: true,
            smallIcon: 'ic_stat_ember',
            iconColor: '#FF6A1A',
            isExactNotification: exactAllowed,
            schedule: { at: new Date(primaryTriggerMs), allowWhileIdle: true },
            extra: { route: '/staff' },
          });
        }

        if (clampedLeadMinutes >= 8) {
          const urgentTriggerMs = startMs - 5 * 60 * 1000;
          if (urgentTriggerMs > nowMs + 10_000 && urgentTriggerMs <= horizonMs) {
            alarms.push({
              id: hashToPositiveInt(
                `${row.id}:${row.shift_date}:${row.shift_code}:urgent5`,
                SHIFT_REMINDER_ID_MIN,
                SHIFT_REMINDER_ID_SPAN,
              ),
              title: `Final Duty Call: ${win.label} in 5 min!`,
              body: `${row.shift_date} · Starts ${win.startTime} BDT. Open Oida Oiday to check in.`,
              channelId: EMBER_ALARM_CHANNEL_ID,
              sound: EMBER_ALARM_SOUND,
              foreground: true,
              smallIcon: 'ic_stat_ember',
              iconColor: '#FF6A1A',
              isExactNotification: exactAllowed,
              schedule: { at: new Date(urgentTriggerMs), allowWhileIdle: true },
              extra: { route: '/staff' },
            });
          }
        }

        return alarms;
      });

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // Ignore local scheduling errors gracefully
  }
}
