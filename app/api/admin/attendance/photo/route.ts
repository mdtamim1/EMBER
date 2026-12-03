import { NextResponse } from 'next/server';
import { createPrivateFaceSignedUrl, getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';

const SAFE_PATH_PATTERN = /^[0-9a-f-]{36}\/[a-zA-Z0-9._-]+$/;

export async function GET(request: Request) {
  const auth = await requireApiAuth('admin');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(request.url);
  const path = searchParams.get('path') ?? '';

  if (!SAFE_PATH_PATTERN.test(path)) {
    return NextResponse.json({ error: 'Invalid photo storage path.' }, { status: 400 });
  }

  const client = await getAdminOrSessionClient();
  const signedUrl = await createPrivateFaceSignedUrl(client, path, 900);
  if (!signedUrl) {
    return NextResponse.json({ error: 'Unable to sign photo URL.' }, { status: 404 });
  }

  return NextResponse.json({ signedUrl });
}
