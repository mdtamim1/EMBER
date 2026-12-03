import { NextResponse } from 'next/server';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireApiAuth } from '@/server/auth';
import { isAuthorizedCronRequest } from '@/server/security';
import { runAutoCloseExpiredShifts } from '@/server/shifts';
import { isShopOpen } from '@/server/time';

async function executeAutoClose() {
  const now = new Date();
  const db = createAdminClient();
  const result = await runAutoCloseExpiredShifts(db, now);

  return NextResponse.json({
    ok: true,
    shopOpenToday: isShopOpen(now),
    closedCount: result.closedCount,
    closedShiftIds: result.closedShiftIds,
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
  return executeAutoClose();
}

export async function POST(request: Request) {
  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        error:
          'Server setup incomplete: add SUPABASE_SERVICE_ROLE_KEY in .env.local to run shift auto-close.',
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

  return executeAutoClose();
}
