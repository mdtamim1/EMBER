import { NextResponse } from 'next/server';
import { z } from 'zod';
import { EMBEDDING_DIMENSION, FACE_ANGLES } from '@/features/attendance/biometrics';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { normalizePhoneE164 } from '@/lib/utils';
import { uploadPrivateFaceCapture } from '@/server/attendance-service';
import { serializeEnrollmentForStorage } from '@/server/biometrics';
import { consumeRateLimit } from '@/server/security';
import type { Json } from '@/types/database';

const faceSampleSchema = z.object({
  angle: z.enum(FACE_ANGLES),
  embedding: z.array(z.number().finite()).length(EMBEDDING_DIMENSION),
});

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required (min 2 characters).').max(120),
  email: z.string().trim().email('Enter a valid email address.').max(160),
  phone: z.string().trim().min(8, 'Enter a valid mobile number.').max(20),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(72),
  accountType: z.enum(['staff', 'admin']).optional().default('staff'),
  faceSamples: z.array(faceSampleSchema).length(FACE_ANGLES.length).optional(),
  photoDataUrl: z.string().optional(),
});

export async function GET() {
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json({ adminExists: true });
  }
  try {
    const adminDb = createAdminClient();
    const { count } = await adminDb
      .from('users')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin');
    return NextResponse.json(
      { adminExists: (count ?? 0) > 0 },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } },
    );
  } catch {
    return NextResponse.json({ adminExists: true });
  }
}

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

  if (!hasSupabaseServiceKey()) {
    return NextResponse.json({
      ok: true,
      instantReady: false,
      useClientSignUp: true,
      normalizedPhone: e164Phone,
    });
  }

  const adminDb = createAdminClient();

  const [{ data: existingPhone }, { count: existingAdmins }] = await Promise.all([
    adminDb.from('users').select('id').eq('phone', e164Phone).maybeSingle(),
    adminDb.from('users').select('id', { count: 'exact', head: true }).eq('role', 'admin'),
  ]);

  if (existingPhone) {
    return NextResponse.json(
      { error: 'An account with this phone number already exists. Please Sign In instead.' },
      { status: 409 },
    );
  }

  // Only allow creating the very first Admin when zero admins exist in the database
  const assignedRole: 'admin' | 'staff' =
    parsed.data.accountType === 'admin' && (existingAdmins ?? 0) === 0 ? 'admin' : 'staff';

  const faceSamples = parsed.data.faceSamples;
  if (assignedRole === 'staff' && (!faceSamples || faceSamples.length !== FACE_ANGLES.length)) {
    return NextResponse.json(
      { error: 'Complete 5-angle face verification setup to finish staff sign up.' },
      { status: 400 },
    );
  }

  const { data: createdAuth, error: authErr } = await adminDb.auth.admin.createUser({
    email,
    password: parsed.data.password,
    phone: e164Phone,
    email_confirm: true,
    phone_confirm: true,
    app_metadata: { role: assignedRole },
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
  const userId = createdAuth.user.id;
  let encodedEmbedding: Json | null = null;
  let photoPath: string | null = null;

  if (faceSamples && faceSamples.length === FACE_ANGLES.length) {
    encodedEmbedding = serializeEnrollmentForStorage(faceSamples) as Json;
    if (parsed.data.photoDataUrl) {
      try {
        const uploaded = await uploadPrivateFaceCapture(
          adminDb,
          userId,
          'enrolled',
          parsed.data.photoDataUrl,
        );
        photoPath = uploaded.path;
      } catch {
        // Embedding saved; avatar photo optional
      }
    }
  }

  const { error: profileErr } = await adminDb.from('users').upsert(
    {
      id: userId,
      role: assignedRole,
      name: parsed.data.name,
      phone: e164Phone,
      active: true,
      ...(encodedEmbedding
        ? {
            face_embedding: encodedEmbedding,
            face_enrolled_at: nowIso,
            face_enrolled_by: userId,
            face_sample_count: faceSamples!.length,
            biometric_consent_at: nowIso,
            biometric_consent_version: 'v1.0',
          }
        : {}),
      ...(photoPath ? { photo_url: photoPath } : {}),
      created_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'id' },
  );

  if (profileErr) {
    return NextResponse.json({ error: profileErr.message }, { status: 500 });
  }

  await adminDb.from('audit_log').insert({
    actor_id: userId,
    action: assignedRole === 'admin' ? 'owner_admin_signed_up' : 'staff_signed_up',
    entity_type: 'users',
    entity_id: userId,
    details: {
      name: parsed.data.name,
      email,
      phone: e164Phone,
      role: assignedRole,
      faceEnrolled: Boolean(encodedEmbedding),
    },
  });

  return NextResponse.json({
    ok: true,
    instantReady: true,
    useClientSignUp: false,
    userId,
    role: assignedRole,
    faceEnrolled: Boolean(encodedEmbedding),
  });
}
