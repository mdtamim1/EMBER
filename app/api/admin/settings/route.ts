import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminOrSessionClient, loadShopBiometricSettings } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';

const settingsPatchSchema = z.object({
  faceMatchThreshold: z.number().min(0.5).max(0.99),
  maxAttemptsPerWindow: z.number().int().min(1).max(20).optional(),
  rateLimitWindowMinutes: z.number().int().min(1).max(60).optional(),
  failedAttemptsBeforeManualReview: z.number().int().min(1).max(10).optional(),
  shiftReminderMinutes: z.number().int().min(1).max(120).optional(),
  handoverTimeoutMinutes: z.number().int().min(1).max(120).optional(),
  swapExpiryMinutesBeforeShift: z.number().int().min(0).max(240).optional(),
  voiceReminderText: z.string().trim().min(5).max(300).optional(),
  shopOpenTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Format HH:MM required')
    .optional(),
  shopCloseTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Format HH:MM required')
    .optional(),
});

export async function GET() {
  const auth = await requireApiAuth('admin');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = await getAdminOrSessionClient();
  const settings = await loadShopBiometricSettings(db);
  return NextResponse.json(settings);
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth('admin');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = settingsPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid settings update.' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const db = await getAdminOrSessionClient();
  const nowIso = new Date().toISOString();

  const updatePayload = {
    id: 1,
    face_match_threshold: Number(d.faceMatchThreshold.toFixed(3)),
    ...(d.maxAttemptsPerWindow !== undefined
      ? { max_face_attempts_per_window: d.maxAttemptsPerWindow }
      : {}),
    ...(d.rateLimitWindowMinutes !== undefined
      ? { face_rate_limit_window_minutes: d.rateLimitWindowMinutes }
      : {}),
    ...(d.failedAttemptsBeforeManualReview !== undefined
      ? { failed_attempts_before_manual_review: d.failedAttemptsBeforeManualReview }
      : {}),
    ...(d.shiftReminderMinutes !== undefined
      ? { shift_reminder_minutes: d.shiftReminderMinutes }
      : {}),
    ...(d.handoverTimeoutMinutes !== undefined
      ? { handover_timeout_minutes: d.handoverTimeoutMinutes }
      : {}),
    ...(d.swapExpiryMinutesBeforeShift !== undefined
      ? { swap_expiry_minutes_before_shift: d.swapExpiryMinutesBeforeShift }
      : {}),
    ...(d.voiceReminderText !== undefined ? { voice_reminder_text: d.voiceReminderText } : {}),
    ...(d.shopOpenTime !== undefined ? { shop_open_time: d.shopOpenTime } : {}),
    ...(d.shopCloseTime !== undefined ? { shop_close_time: d.shopCloseTime } : {}),
    updated_at: nowIso,
    updated_by: auth.session.userId,
  };

  const { error } = await db.from('shop_settings').upsert(updatePayload);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await db.from('audit_log').insert({
    actor_id: auth.session.userId,
    action: 'shop_settings_updated',
    entity_type: 'shop_settings',
    entity_id: '1',
    details: d,
  });

  const saved = await loadShopBiometricSettings(db);
  return NextResponse.json({ ok: true, ...saved });
}
