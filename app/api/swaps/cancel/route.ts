import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { cancelSwapRequestAction } from '@/server/swaps';

const cancelSwapSchema = z.object({
  swapId: z.string().uuid(),
  reason: z.string().trim().max(300).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (auth.session.role !== 'admin' && !hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        error:
          'Server setup incomplete: add SUPABASE_SERVICE_ROLE_KEY in .env.local to cancel cover requests and notify colleagues.',
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = cancelSwapSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid swapId is required.' }, { status: 400 });
  }

  const db = await getAdminOrSessionClient();
  const result = await cancelSwapRequestAction({
    db,
    swapId: parsed.data.swapId,
    actorId: auth.session.userId,
    actorRole: auth.session.role,
    reason: parsed.data.reason,
    now: new Date(),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    swapId: result.swapId,
  });
}
