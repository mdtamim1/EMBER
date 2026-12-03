import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { requireApiAuth } from '@/server/auth';

const ackSchema = z.object({
  notificationId: z.string().uuid(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = ackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid notificationId is required.' }, { status: 400 });
  }

  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  await supabase
    .from('notifications')
    .update({ read_at: nowIso })
    .eq('id', parsed.data.notificationId)
    .eq('user_id', auth.session.userId);

  const db = hasSupabaseServiceKey() ? createAdminClient() : supabase;
  await db.from('notification_deliveries').insert({
    notification_id: parsed.data.notificationId,
    user_id: auth.session.userId,
    channel: 'voice_ack',
    event_type: 'shift_reminder_confirmed',
    status: 'acknowledged',
    acknowledged_at: nowIso,
  });

  return NextResponse.json({ ok: true, acknowledgedAt: nowIso });
}
