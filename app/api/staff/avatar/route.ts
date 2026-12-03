import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminOrSessionClient, uploadPrivateFaceCapture } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';

const avatarSchema = z.object({
  photoDataUrl: z.string().min(64).max(750_000),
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

  const parsed = avatarSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Please upload a smaller JPEG or PNG profile image.' },
      { status: 400 },
    );
  }

  const db = await getAdminOrSessionClient();
  let uploaded: { path: string; signedUrl: string | null };
  try {
    uploaded = await uploadPrivateFaceCapture(
      db,
      auth.session.userId,
      'avatar',
      parsed.data.photoDataUrl,
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to upload profile photo.' },
      { status: 400 },
    );
  }

  const { error: updateErr } = await db
    .from('users')
    .update({
      photo_url: uploaded.path,
      updated_at: new Date().toISOString(),
    })
    .eq('id', auth.session.userId);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    photoUrl: uploaded.path,
    photoSignedUrl: uploaded.signedUrl,
  });
}
