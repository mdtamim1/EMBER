import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireApiAuth } from '@/server/auth';
import { consumeRateLimit } from '@/server/security';
import { respondToSwapRequestAction } from '@/server/swaps';

const respondSwapSchema = z.object({
  swapId: z.string().uuid(),
  decision: z.enum(['accept', 'reject']),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const limit = consumeRateLimit(`swap-respond:${auth.session.userId}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many cover responses. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        error:
          'Server setup incomplete: add SUPABASE_SERVICE_ROLE_KEY in .env.local to update schedules and swap ledger balances.',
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

  const parsed = respondSwapSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid swapId and decision are required.' }, { status: 400 });
  }

  const db = createAdminClient();
  const result = await respondToSwapRequestAction({
    db,
    swapId: parsed.data.swapId,
    responderId: auth.session.userId,
    responderName: auth.session.profile.name,
    decision: parsed.data.decision,
    now: new Date(),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    status: result.status,
    adjacentDoubleShift: result.adjacentDoubleShift ?? false,
    ledgerMinutes: result.ledgerMinutes,
  });
}
