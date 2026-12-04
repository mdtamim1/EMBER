import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizePhoneE164 } from '@/lib/utils';
import { requireApiAuth } from '@/server/auth';
import { hashStaffPin } from '@/server/security';

const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Name is required.').max(120),
  email: z.string().trim().email('Valid email required.').max(160).optional().or(z.literal('')),
  password: z
    .string()
    .min(6, 'Password must be at least 6 characters.')
    .max(72)
    .optional()
    .or(z.literal('')),
  phone: z.string().trim().min(8, 'Valid phone number required.').max(20),
  role: z.literal('staff').default('staff'),
  initialPin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, 'PIN must be 4 to 6 numeric digits.')
    .optional()
    .or(z.literal('')),
});

const patchStaffSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update_profile'),
    userId: z.string().uuid(),
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(8).max(20),
    role: z.literal('staff').default('staff'),
    active: z.boolean(),
  }),
  z.object({
    action: z.literal('reset_pin'),
    userId: z.string().uuid(),
    newPin: z
      .string()
      .trim()
      .regex(/^\d{4,6}$/, 'PIN must be 4 to 6 numeric digits.')
      .nullable(),
  }),
]);

export async function POST(request: Request) {
  const auth = await requireApiAuth('admin');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required in .env.local to create Auth staff users.' },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = createStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid staff details.' },
      { status: 400 },
    );
  }

  const e164Phone = normalizePhoneE164(parsed.data.phone);
  if (!/^\+\d{10,15}$/.test(e164Phone)) {
    return NextResponse.json(
      { error: 'Enter a valid E.164 phone number (e.g. +8801712441104).' },
      { status: 400 },
    );
  }

  const adminDb = createAdminClient();
  const cleanEmail = parsed.data.email?.trim().toLowerCase();
  const cleanPassword = parsed.data.password?.trim();

  const { data: createdAuth, error: authErr } = await adminDb.auth.admin.createUser({
    ...(cleanEmail ? { email: cleanEmail, email_confirm: true } : {}),
    ...(cleanPassword ? { password: cleanPassword } : {}),
    phone: e164Phone,
    phone_confirm: true,
    app_metadata: { role: parsed.data.role },
    user_metadata: { name: parsed.data.name, phone: e164Phone },
  });

  if (authErr || !createdAuth.user) {
    return NextResponse.json(
      { error: authErr?.message ?? 'Could not create Supabase Auth account.' },
      { status: 400 },
    );
  }

  const nowIso = new Date().toISOString();
  const cleanPin = parsed.data.initialPin?.trim();
  const pinHash = cleanPin ? hashStaffPin(cleanPin) : null;

  const { data: profile, error: profileErr } = await adminDb
    .from('users')
    .insert({
      id: createdAuth.user.id,
      name: parsed.data.name,
      phone: e164Phone,
      role: parsed.data.role,
      active: true,
      pin_hash: pinHash,
      pin_updated_at: pinHash ? nowIso : null,
      biometric_consent_at: nowIso,
      biometric_consent_version: 'v1.0',
      created_at: nowIso,
      updated_at: nowIso,
    })
    .select('id, name, phone, role, active')
    .single();

  if (profileErr) {
    return NextResponse.json({ error: profileErr.message }, { status: 500 });
  }

  await adminDb.from('audit_log').insert({
    actor_id: auth.session.userId,
    action: 'staff_created',
    entity_type: 'users',
    entity_id: createdAuth.user.id,
    details: { name: parsed.data.name, phone: e164Phone, role: parsed.data.role },
  });

  return NextResponse.json({ ok: true, user: profile });
}

export async function PATCH(request: Request) {
  const auth = await requireApiAuth('admin');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is required in .env.local to manage staff accounts.' },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = patchStaffSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid staff update payload.' },
      { status: 400 },
    );
  }

  const adminDb = createAdminClient();
  const nowIso = new Date().toISOString();

  const { data: targetUser } = await adminDb
    .from('users')
    .select('id, role')
    .eq('id', parsed.data.userId)
    .maybeSingle();

  if (!targetUser) {
    return NextResponse.json({ error: 'Staff account not found.' }, { status: 404 });
  }
  if (targetUser.role === 'admin') {
    return NextResponse.json(
      { error: 'Admin accounts stay in database only and cannot be altered from Staff Roster.' },
      { status: 400 },
    );
  }

  if (parsed.data.action === 'reset_pin') {
    const pinHash = parsed.data.newPin ? hashStaffPin(parsed.data.newPin) : null;
    const { error } = await adminDb
      .from('users')
      .update({
        pin_hash: pinHash,
        pin_updated_at: pinHash ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('id', parsed.data.userId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await adminDb.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'staff_pin_reset',
      entity_type: 'users',
      entity_id: parsed.data.userId,
      details: { cleared: !pinHash },
    });

    await adminDb.from('notifications').insert({
      user_id: parsed.data.userId,
      type: 'security_alert',
      title: 'Security PIN Updated by Shop Owner',
      body: pinHash
        ? 'Your security PIN was reset by the Shop Owner.'
        : 'Your security PIN was cleared; please set a new PIN in Profile.',
    });

    return NextResponse.json({ ok: true, action: 'reset_pin' });
  }

  const { userId, name, phone, role, active } = parsed.data;
  if (userId === auth.session.userId && !active) {
    return NextResponse.json(
      { error: 'You cannot deactivate your own active Admin account.' },
      { status: 400 },
    );
  }

  const e164Phone = normalizePhoneE164(phone);
  if (!/^\+\d{10,15}$/.test(e164Phone)) {
    return NextResponse.json({ error: 'Invalid E.164 phone number format.' }, { status: 400 });
  }

  const { error: authUpdateErr } = await adminDb.auth.admin.updateUserById(userId, {
    phone: e164Phone,
    app_metadata: { role },
    user_metadata: { name },
    ban_duration: active ? 'none' : '876000h',
  });

  if (authUpdateErr) {
    return NextResponse.json({ error: authUpdateErr.message }, { status: 400 });
  }

  const { error: dbErr } = await adminDb
    .from('users')
    .update({
      name,
      phone: e164Phone,
      role,
      active,
      updated_at: nowIso,
    })
    .eq('id', userId);

  if (dbErr) {
    return NextResponse.json({ error: dbErr.message }, { status: 500 });
  }

  await adminDb.from('audit_log').insert({
    actor_id: auth.session.userId,
    action: active ? 'staff_updated' : 'staff_deactivated',
    entity_type: 'users',
    entity_id: userId,
    details: { name, phone: e164Phone, role, active },
  });

  return NextResponse.json({ ok: true, action: 'update_profile' });
}
