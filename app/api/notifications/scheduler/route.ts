import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildPreShiftReminderCopy } from '@/features/notifications/scheduler';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireApiAuth } from '@/server/auth';
import { dispatchNotificationWithPush, runPreShiftReminderScheduler } from '@/server/notifications';
import { isAuthorizedCronRequest } from '@/server/security';
import { toDhakaDateKey } from '@/server/time';
import type { ShiftCode } from '@/types';

const schedulerBodySchema = z
  .object({
    testStaffId: z.string().uuid().optional(),
    testShiftCode: z.enum(['A', 'B', 'C']).optional(),
  })
  .optional();

export async function GET(request: Request) {
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      { error: 'Server setup incomplete: missing SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 503 },
    );
  }
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized cron request.' }, { status: 401 });
  }
  const db = createAdminClient();
  const runResult = await runPreShiftReminderScheduler(db, new Date());
  return NextResponse.json({ ok: true, mode: 'cron', ...runResult });
}

export async function POST(request: Request) {
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        error:
          'Server setup incomplete: add SUPABASE_SERVICE_ROLE_KEY in .env.local to run notification scheduler.',
      },
      { status: 503 },
    );
  }

  const isCron = isAuthorizedCronRequest(request);
  let adminUserId: string | null = null;
  if (!isCron) {
    const auth = await requireApiAuth('admin');
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    adminUserId = auth.session.userId;
  }

  let parsedBody: { testStaffId?: string; testShiftCode?: ShiftCode } | undefined;
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsed = schedulerBodySchema.safeParse(JSON.parse(raw));
      if (parsed.success) parsedBody = parsed.data;
    }
  } catch {
    parsedBody = undefined;
  }

  const db = createAdminClient();
  const now = new Date();

  if (parsedBody?.testStaffId && !isCron) {
    const [{ data: targetUser }, { data: settings }] = await Promise.all([
      db
        .from('users')
        .select('id, name, voice_alerts_enabled')
        .eq('id', parsedBody.testStaffId)
        .maybeSingle(),
      db
        .from('shop_settings')
        .select('shift_reminder_minutes, voice_reminder_text')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    if (!targetUser) {
      return NextResponse.json({ error: 'Selected target user not found.' }, { status: 404 });
    }

    const reminderMinutes = settings?.shift_reminder_minutes ?? 15;
    const voiceTemplate =
      settings?.voice_reminder_text ??
      'Apnar duty 15 minute por shuru hobe, dokane ashar jonno ready hon';
    const shiftCode: ShiftCode = parsedBody.testShiftCode ?? 'A';
    const todayDhaka = toDhakaDateKey(now);

    const copy = buildPreShiftReminderCopy({
      staffName: targetUser.name,
      shiftCode,
      shiftDate: todayDhaka,
      reminderMinutes,
      voiceTemplate,
    });

    const dispatched = await dispatchNotificationWithPush({
      db,
      userId: targetUser.id,
      type: 'shift_reminder',
      title: `[Test 15m Early] ${copy.title}`,
      body: copy.body,
      voiceText: copy.voiceText,
      url: '/staff',
      requireInteraction: true,
      payload: {
        shiftDate: todayDhaka,
        shiftCode,
        reminderMinutes,
        isTestTrigger: true,
        voiceEnabled: targetUser.voice_alerts_enabled ?? true,
      },
    });

    if (adminUserId) {
      await db.from('audit_log').insert({
        actor_id: adminUserId,
        action: 'test_shift_reminder_sent',
        entity_type: 'notifications',
        entity_id: dispatched.notificationId,
        details: { targetUserId: targetUser.id, shiftCode, pushSent: dispatched.pushSent },
      });
    }

    return NextResponse.json({
      ok: true,
      mode: 'test',
      dispatchedCount: 1,
      pushSent: dispatched.pushSent,
      pushFailed: dispatched.pushFailed,
    });
  }

  const runResult = await runPreShiftReminderScheduler(db, now);
  return NextResponse.json({
    ok: true,
    mode: 'scheduler',
    ...runResult,
  });
}
