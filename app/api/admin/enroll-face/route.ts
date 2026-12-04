import { NextResponse } from 'next/server';
import { z } from 'zod';
import { EMBEDDING_DIMENSION, FACE_ANGLES } from '@/features/attendance/biometrics';
import { getAdminOrSessionClient, uploadPrivateFaceCapture } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { serializeEnrollmentForStorage } from '@/server/biometrics';
import type { Json } from '@/types/database';

const enrollSchema = z.object({
  staffId: z.string().uuid(),
  samples: z
    .array(
      z.object({
        angle: z.enum(FACE_ANGLES),
        embedding: z.array(z.number().finite()).length(EMBEDDING_DIMENSION),
      }),
    )
    .length(FACE_ANGLES.length),
  photoDataUrl: z.string().optional(),
});

export async function POST(request: Request) {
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

  const parsed = enrollSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid 5-angle face enrollment payload.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { staffId, samples, photoDataUrl } = parsed.data;

  try {
    const db = await getAdminOrSessionClient();
    const { data: targetUser, error: userErr } = await db
      .from('users')
      .select('id, name, active')
      .eq('id', staffId)
      .single();

    if (userErr || !targetUser) {
      return NextResponse.json({ error: 'Target staff user not found.' }, { status: 404 });
    }

    const encodedEmbedding = serializeEnrollmentForStorage(samples) as Json;
    let photoPath: string | undefined;

    if (photoDataUrl) {
      const uploaded = await uploadPrivateFaceCapture(db, staffId, 'enrolled', photoDataUrl);
      photoPath = uploaded.path;
    }

    const enrolledAt = new Date().toISOString();
    const { error: updateErr } = await db
      .from('users')
      .update({
        face_embedding: encodedEmbedding,
        face_enrolled_at: enrolledAt,
        face_enrolled_by: auth.session.userId,
        face_sample_count: samples.length,
        biometric_consent_at: enrolledAt,
        biometric_consent_version: 'v1.0',
        ...(photoPath ? { photo_url: photoPath } : {}),
        updated_at: enrolledAt,
      })
      .eq('id', staffId);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'face_enrolled',
      entity_type: 'users',
      entity_id: staffId,
      details: {
        staffName: targetUser.name,
        sampleCount: samples.length,
        angles: samples.map((s) => s.angle),
      },
    });

    return NextResponse.json({
      ok: true,
      staffId,
      staffName: targetUser.name,
      sampleCount: samples.length,
      enrolledAt,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Face enrollment failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
