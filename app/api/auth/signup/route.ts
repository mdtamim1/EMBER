import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizePhoneE164 } from '@/lib/utils';
import { consumeRateLimit } from '@/server/security';

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required (min 2 characters).').max(120),
  email: z.string().trim().email('Enter a valid email address.').max(160),
  phone: z.string().trim().min(8, 'Enter a valid mobile number.').max(20),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(72),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid sign-up details.' },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase();
  const limit = consumeRateLimit(`signup:${email}`, 10, 10 * 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many sign-up attempts. Please wait a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  const e164Phone = normalizePhoneE164(parsed.data.phone);
  if (!/^\+\d{10,15}$/.test(e164Phone)) {
    return NextResponse.json(
      { error: 'Enter a valid phone number (e.g. +8801712441104 or 01712441104).' },
      { status: 400 },
    );
  }

  // If service role key is not yet configured in .env.local, fall back cleanly to client supabase.auth.signUp
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json({
      ok: true,
      instantReady: false,
      useClientSignUp: true,
      normalizedPhone: e164Phone,
    });
  }

  const adminDb = createAdminClient();
  const { data: existingPhone } = await adminDb
    .from('users')
    .select('id')
    .eq('phone', e164Phone)
    .maybeSingle();

  if (existingPhone) {
    return NextResponse.json(
      { error: 'An account with this phone number already exists. Please Sign In instead.' },
      { status: 409 },
    );
  }

  const { data: createdAuth, error: authErr } = await adminDb.auth.admin.createUser({
    email,
    password: parsed.data.password,
    phone: e164Phone,
    email_confirm: true,
    phone_confirm: true,
    app_metadata: { role: 'staff' },
    user_metadata: { name: parsed.data.name, phone: e164Phone },
  });

  if (authErr || !createdAuth.user) {
    const msg = authErr?.message ?? 'Could not create account.';
    const isDuplicate = /already.*registered|already.*exists/i.test(msg);
    return NextResponse.json(
      { error: isDuplicate ? 'Account already exists with this email. Please Sign In.' : msg },
      { status: isDuplicate ? 409 : 400 },
    );
  }

  const nowIso = new Date().toISOString();
  const { error: profileErr } = await adminDb.from('users').upsert(
    {
      id: createdAuth.user.id,
      role: 'staff',
      name: parsed.data.name,
      phone: e164Phone,
      active: true,
      created_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'id' },
  );

  if (profileErr) {
    return NextResponse.json({ error: profileErr.message }, { status: 500 });
  }

  await adminDb.from('audit_log').insert({
    actor_id: createdAuth.user.id,
    action: 'staff_signed_up',
    entity_type: 'users',
    entity_id: createdAuth.user.id,
    details: { name: parsed.data.name, email, phone: e164Phone },
  });

  return NextResponse.json({
    ok: true,
    instantReady: true,
    useClientSignUp: false,
    userId: createdAuth.user.id,
  });
}
