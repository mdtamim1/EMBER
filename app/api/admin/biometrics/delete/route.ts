import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { purgeUserFaceStorageFolder } from '@/server/biometrics';

const deleteBiometricsSchema = z.object({
  staffId: z.string().uuid(),
  deletePhotos: z.boolean().default(true),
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

  const parsed = deleteBiometricsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid biometric deletion request.', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { staffId, deletePhotos } = parsed.data;
  const db = await getAdminOrSessionClient();

  const { data: targetUser, error: userErr } = await db
    .from('users')
    .select('id, name')
    .eq('id', staffId)
    .single();

  if (userErr || !targetUser) {
    return NextResponse.json({ error: 'Target staff member not found.' }, { status: 404 });
  }

  let purgedPhotoCount = 0;
  try {
    if (deletePhotos) {
      purgedPhotoCount = await purgeUserFaceStorageFolder(db, staffId);
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await db
      .from('users')
      .update({
        face_embedding: null,
        face_enrolled_at: null,
        face_enrolled_by: null,
        face_sample_count: 0,
        biometric_consent_at: null,
        biometric_consent_version: null,
        ...(deletePhotos ? { photo_url: null } : {}),
        updated_at: nowIso,
      })
      .eq('id', staffId);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    await db.from('face_scan_attempts').delete().eq('staff_id', staffId);

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'biometric_data_deleted',
      entity_type: 'users',
      entity_id: staffId,
      details: {
        staffName: targetUser.name,
        deletePhotos,
        purgedPhotoCount,
      },
    });

    return NextResponse.json({
      ok: true,
      staffId,
      staffName: targetUser.name,
      purgedPhotoCount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to purge biometric data.' },
      { status: 500 },
    );
  }
}
