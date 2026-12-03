import { NextResponse } from 'next/server';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireApiAuth } from '@/server/auth';
import { isAuthorizedCronRequest } from '@/server/security';
import { runAutoExpireSwapRequests } from '@/server/swaps';

async function executeSwapExpiry() {
  const db = createAdminClient();
  const result = await runAutoExpireSwapRequests(db, new Date());

  return NextResponse.json({
    ok: true,
    expiredCount: result.expiredCount,
    expiredIds: result.expiredIds,
  });
}

export async function GET(request: Request) {
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      { error: 'Server setup incomplete: missing SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 503 },
    );
  }
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized cron request.' }, { status: 401 });
  }
  return executeSwapExpiry();
}

export async function POST(request: Request) {
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        error:
          'Server setup incomplete: add SUPABASE_SERVICE_ROLE_KEY in .env.local to run swap expiry checks.',
      },
      { status: 503 },
    );
  }

  if (!isAuthorizedCronRequest(request)) {
    const auth = await requireApiAuth();
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
  }

  return executeSwapExpiry();
}
