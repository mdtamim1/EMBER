import { NextResponse } from 'next/server';
import { z } from 'zod';
import { evaluateWaitingHandoverStatus } from '@/features/shifts/engine';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireApiAuth } from '@/server/auth';

const remindSchema = z.object({
  handoverId: z.string().uuid(),
});

const REMINDER_COOLDOWN_MS = 3 * 60 * 1000;

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        error:
          'Server setup incomplete: add SUPABASE_SERVICE_ROLE_KEY in .env.local to send handover reminders.',
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = remindSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid handoverId is required.' }, { status: 400 });
  }

  const db = createAdminClient();
  const { data: handover, error: hErr } = await db
    .from('handovers')
    .select('*')
    .eq('id', parsed.data.handoverId)
    .single();

  if (hErr || !handover) {
    return NextResponse.json({ error: 'Handover request not found.' }, { status: 404 });
  }

  if (handover.status !== 'pending') {
    return NextResponse.json(
      { error: `Handover already finalized (${handover.status}).` },
      { status: 400 },
    );
  }

  if (handover.incoming_staff_id !== auth.session.userId) {
    return NextResponse.json(
      { error: 'Only the incoming staff member waiting on this handover can send a reminder.' },
      { status: 403 },
    );
  }

  const now = new Date();
  if (handover.last_reminded_at) {
    const elapsedSinceLast = now.getTime() - new Date(handover.last_reminded_at).getTime();
    if (elapsedSinceLast < REMINDER_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil((REMINDER_COOLDOWN_MS - elapsedSinceLast) / 1000);
      return NextResponse.json(
        {
          error: `Reminder sent recently. Please wait ${retryAfterSeconds}s before pinging again.`,
          retryAfterSeconds,
        },
        { status: 429 },
      );
    }
  }

  const { data: settingsRow } = await db
    .from('shop_settings')
    .select('handover_timeout_minutes')
    .eq('id', 1)
    .maybeSingle();

  const timeoutMinutes = settingsRow?.handover_timeout_minutes ?? 15;
  const waitingEval = evaluateWaitingHandoverStatus(
    new Date(handover.requested_at),
    now,
    timeoutMinutes,
  );

  const nextCount = (handover.reminder_count ?? 0) + 1;
  const nowIso = now.toISOString();

  await db
    .from('handovers')
    .update({
      reminder_count: nextCount,
      last_reminded_at: nowIso,
    })
    .eq('id', handover.id);

  const incomingFirstName = auth.session.profile.name.split(' ')[0] ?? 'Incoming staff';
  await db.from('notifications').insert({
    user_id: handover.outgoing_staff_id,
    type: 'handover_reminder',
    title: 'Handover Reminder: Staff Waiting',
    body: `${incomingFirstName} has been waiting ${waitingEval.elapsedMinutes} min for your handover approval.`,
  });

  if (waitingEval.isOverdue) {
    const { data: admins } = await db.from('users').select('id').eq('role', 'admin');
    for (const admin of admins ?? []) {
      await db.from('notifications').insert({
        user_id: admin.id,
        type: 'handover_overdue',
        title: 'Overdue Handover Escalation',
        body: `${incomingFirstName} has been waiting ${waitingEval.elapsedMinutes} min (> ${timeoutMinutes}m timeout). You can approve via Admin Override.`,
      });
    }
  }

  return NextResponse.json({
    ok: true,
    handoverId: handover.id,
    reminderCount: nextCount,
    lastRemindedAt: nowIso,
    isOverdue: waitingEval.isOverdue,
  });
}
