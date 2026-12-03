import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { consumeRateLimit, hashStaffPin, verifyStaffPin } from '@/server/security';

const pinSchema = z.object({
  currentPin: z.string().trim().optional(),
  newPin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, 'PIN must be 4 to 6 numeric digits.'),
  confirmPin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, 'Confirm PIN must be 4 to 6 numeric digits.'),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const limit = consumeRateLimit(`pin:${auth.session.userId}`, 6, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many PIN update attempts. Please try again in a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = pinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid PIN format.' },
      { status: 400 },
    );
  }

  const { currentPin, newPin, confirmPin } = parsed.data;
  if (newPin !== confirmPin) {
    return NextResponse.json({ error: 'New PIN and confirmation do not match.' }, { status: 400 });
  }

  const existingHash = auth.session.profile.pin_hash;
  if (existingHash) {
    if (!currentPin || !verifyStaffPin(currentPin, existingHash)) {
      return NextResponse.json({ error: 'Current PIN is incorrect.' }, { status: 403 });
    }
  }

  const nextHash = hashStaffPin(newPin);
  const nowIso = new Date().toISOString();
  const db = await getAdminOrSessionClient();

  const { error } = await db
    .from('users')
    .update({
      pin_hash: nextHash,
      pin_updated_at: nowIso,
      updated_at: nowIso,
    })
    .eq('id', auth.session.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (hasSupabaseServiceKey()) {
    await createAdminClient()
      .from('audit_log')
      .insert({
        actor_id: auth.session.userId,
        action: 'staff_pin_updated',
        entity_type: 'users',
        entity_id: auth.session.userId,
        details: { hadExistingPin: Boolean(existingHash) },
      });
  }

  return NextResponse.json({
    ok: true,
    pinUpdatedAt: nowIso,
  });
}
