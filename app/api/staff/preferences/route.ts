import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';

const preferencesSchema = z.object({
  voiceAlertsEnabled: z.boolean(),
});

export async function PATCH(request: Request) {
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

  const parsed = preferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid preferences payload.' }, { status: 400 });
  }

  const db = await getAdminOrSessionClient();
  const { error } = await db
    .from('users')
    .update({
      voice_alerts_enabled: parsed.data.voiceAlertsEnabled,
      updated_at: new Date().toISOString(),
    })
    .eq('id', auth.session.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    voiceAlertsEnabled: parsed.data.voiceAlertsEnabled,
  });
}
