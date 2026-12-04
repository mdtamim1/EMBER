import type { SupabaseClient } from '@supabase/supabase-js';
import { sendNotification, setVapidDetails } from 'web-push';
import {
  buildPreShiftReminderCopy,
  findDuePreShiftReminders,
} from '@/features/notifications/scheduler';
import { addDaysDhakaKey } from '@/features/admin/schedule-helpers';
import { getVapidServerConfig } from '@/lib/env';
import { toDhakaDateKey } from '@/server/time';
import type { ShiftCode } from '@/types';
import type { Database, Json } from '@/types/database';

function getEndpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return 'unknown-endpoint';
  }
}

export async function dispatchNotificationWithPush(params: {
  db: SupabaseClient<Database>;
  userId: string;
  type: string;
  title: string;
  body: string;
  voiceText?: string | null;
  url?: string;
  scheduleId?: string | null;
  reminderKey?: string | null;
  requireInteraction?: boolean;
  payload?: NonNullable<Json>;
}) {
  const {
    db,
    userId,
    type,
    title,
    body,
    voiceText = null,
    url = '/staff',
    scheduleId = null,
    reminderKey = null,
    requireInteraction = false,
    payload = {},
  } = params;

  const { data: notifRow } = await db
    .from('notifications')
    .insert({
      user_id: userId,
      type,
      title,
      body,
      voice_text: voiceText,
      payload,
    })
    .select('id')
    .single();

  const notificationId = notifRow?.id ?? null;

  await db.from('notification_deliveries').insert({
    notification_id: notificationId,
    user_id: userId,
    schedule_id: scheduleId,
    channel: 'in_app',
    event_type: type,
    status: 'sent',
    reminder_key: reminderKey,
  });

  const vapid = getVapidServerConfig();
  const { data: subs } = await db.from('push_subscriptions').select('*').eq('user_id', userId);

  if (!vapid) {
    await db.from('notification_deliveries').insert({
      notification_id: notificationId,
      user_id: userId,
      schedule_id: scheduleId,
      channel: 'web_push',
      event_type: type,
      status: 'skipped',
      error_message: 'VAPID keys not configured on server',
    });
    return { notificationId, pushSent: 0, pushFailed: 0 };
  }

  if (!subs || subs.length === 0) {
    await db.from('notification_deliveries').insert({
      notification_id: notificationId,
      user_id: userId,
      schedule_id: scheduleId,
      channel: 'web_push',
      event_type: type,
      status: 'skipped',
      error_message: 'No push subscription registered for user',
    });
    return { notificationId, pushSent: 0, pushFailed: 0 };
  }

  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const pushPayload = JSON.stringify({
    title,
    body,
    url,
    tag: `ember-${type}`,
    voiceText: voiceText ?? '',
    type,
    requireInteraction,
  });

  let pushSent = 0;
  let pushFailed = 0;

  for (const sub of subs) {
    const host = getEndpointHost(sub.endpoint);
    try {
      await sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth_key,
          },
        },
        pushPayload,
      );
      pushSent += 1;
      await db.from('notification_deliveries').insert({
        notification_id: notificationId,
        user_id: userId,
        schedule_id: scheduleId,
        channel: 'web_push',
        event_type: type,
        status: 'sent',
        endpoint_host: host,
      });
    } catch (err) {
      pushFailed += 1;
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await db.from('push_subscriptions').delete().eq('id', sub.id);
      }
      await db.from('notification_deliveries').insert({
        notification_id: notificationId,
        user_id: userId,
        schedule_id: scheduleId,
        channel: 'web_push',
        event_type: type,
        status: 'failed',
        endpoint_host: host,
        error_message: err instanceof Error ? err.message : 'Push delivery failed',
      });
    }
  }

  return { notificationId, pushSent, pushFailed };
}

export async function runPreShiftReminderScheduler(
  db: SupabaseClient<Database>,
  now: Date = new Date(),
) {
  const todayDhaka = toDhakaDateKey(now);
  const tomorrowDhaka = addDaysDhakaKey(todayDhaka, 1);

  const [settingsRes, slotsRes, deliveriesRes] = await Promise.all([
    db
      .from('shop_settings')
      .select('shift_reminder_minutes, voice_reminder_text')
      .eq('id', 1)
      .maybeSingle(),
    db
      .from('schedule')
      .select(
        'id, shift_date, shift_code, assigned_staff_id, status, is_friday_closed, custom_start_time, custom_end_time, split_role',
      )
      .gte('shift_date', todayDhaka)
      .lte('shift_date', tomorrowDhaka)
      .eq('status', 'scheduled')
      .eq('is_friday_closed', false),
    db
      .from('notification_deliveries')
      .select('reminder_key')
      .not('reminder_key', 'is', null)
      .gte('created_at', new Date(now.getTime() - 36 * 3600_000).toISOString()),
  ]);

  const reminderMinutes = settingsRes.data?.shift_reminder_minutes ?? 15;
  const voiceTemplate =
    settingsRes.data?.voice_reminder_text ??
    'Apnar duty 15 minute por shuru hobe, dokane ashar jonno ready hon';

  const existingKeys = new Set(
    (deliveriesRes.data ?? []).map((d) => d.reminder_key).filter((k): k is string => Boolean(k)),
  );

  const dueReminders = findDuePreShiftReminders({
    slots: (slotsRes.data ?? []).map((s) => ({
      id: s.id,
      shiftDate: s.shift_date,
      shiftCode: s.shift_code as ShiftCode,
      assignedStaffId: s.assigned_staff_id,
      status: s.status,
      isFridayClosed: s.is_friday_closed,
      customStartTime: s.custom_start_time,
      customEndTime: s.custom_end_time,
      splitRole: s.split_role,
    })),
    existingReminderKeys: existingKeys,
    reminderMinutes,
    now,
  });

  if (dueReminders.length === 0) {
    return { dispatchedCount: 0, reminderMinutes, results: [] };
  }

  const staffIds = Array.from(new Set(dueReminders.map((r) => r.staffId)));
  const { data: usersData } = await db
    .from('users')
    .select('id, name, voice_alerts_enabled')
    .in('id', staffIds);
  const userMap = new Map((usersData ?? []).map((u) => [u.id, u]));

  const results: Array<{
    scheduleId: string;
    staffId: string;
    shiftCode: ShiftCode;
    notificationId: string | null;
    pushSent: number;
  }> = [];

  for (const reminder of dueReminders) {
    const user = userMap.get(reminder.staffId);
    const copy = buildPreShiftReminderCopy({
      staffName: user?.name ?? 'Staff',
      shiftCode: reminder.shiftCode,
      shiftDate: reminder.shiftDate,
      reminderMinutes,
      voiceTemplate,
      customStartTime: reminder.customStartTime,
      customEndTime: reminder.customEndTime,
    });

    const dispatched = await dispatchNotificationWithPush({
      db,
      userId: reminder.staffId,
      type: 'shift_reminder',
      title: copy.title,
      body: copy.body,
      voiceText: copy.voiceText,
      url: '/staff',
      scheduleId: reminder.scheduleId,
      reminderKey: reminder.reminderKey,
      requireInteraction: true,
      payload: {
        shiftDate: reminder.shiftDate,
        shiftCode: reminder.shiftCode,
        shiftStartAt: reminder.shiftStartAt.toISOString(),
        reminderMinutes,
        voiceEnabled: user?.voice_alerts_enabled ?? true,
      },
    });

    results.push({
      scheduleId: reminder.scheduleId,
      staffId: reminder.staffId,
      shiftCode: reminder.shiftCode,
      notificationId: dispatched.notificationId,
      pushSent: dispatched.pushSent,
    });
  }

  return {
    dispatchedCount: results.length,
    reminderMinutes,
    results,
  };
}
