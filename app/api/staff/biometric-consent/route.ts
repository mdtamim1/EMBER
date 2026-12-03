import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';

const consentSchema = z.object({
  version: z.string().trim().min(2).max(24).default('v1.0'),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let version = 'v1.0';
  try {
    const raw = await request.text();
    if (raw.trim()) {
      const parsed = consentSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid consent payload.' }, { status: 400 });
      }
      version = parsed.data.version;
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const db = await getAdminOrSessionClient();
  const consentedAt = new Date().toISOString();

  const { error } = await db
    .from('users')
    .update({
      biometric_consent_at: consentedAt,
      biometric_consent_version: version,
      updated_at: consentedAt,
    })
    .eq('id', auth.session.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await db.from('audit_log').insert({
    actor_id: auth.session.userId,
    action: 'biometric_consent_granted',
    entity_type: 'users',
    entity_id: auth.session.userId,
    details: { version, consentedAt },
  });

  return NextResponse.json({
    ok: true,
    biometricConsentAt: consentedAt,
    version,
  });
}

export async function DELETE() {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = await getAdminOrSessionClient();
  const nowIso = new Date().toISOString();

  const { error } = await db
    .from('users')
    .update({
      biometric_consent_at: null,
      biometric_consent_version: null,
      updated_at: nowIso,
    })
    .eq('id', auth.session.userId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await db.from('audit_log').insert({
    actor_id: auth.session.userId,
    action: 'biometric_consent_withdrawn',
    entity_type: 'users',
    entity_id: auth.session.userId,
    details: { withdrawnAt: nowIso },
  });

  return NextResponse.json({
    ok: true,
    biometricConsentAt: null,
  });
}
