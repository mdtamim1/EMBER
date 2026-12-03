import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireApiAuth } from '@/server/auth';
import { consumeRateLimit } from '@/server/security';
import { executeHandoverResolution } from '@/server/shifts';

const approveSchema = z.object({
  handoverId: z.string().uuid(),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const limit = consumeRateLimit(`handover-approve:${auth.session.userId}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many handover requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        error:
          'Server setup incomplete: add SUPABASE_SERVICE_ROLE_KEY in .env.local to finalize shift handovers and ledger entries.',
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

  const parsed = approveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Valid handoverId is required.' }, { status: 400 });
  }

  const db = createAdminClient();
  // Normal approval route enforces outgoing staff identity; Admin overrides go through /api/admin/handovers/override with a logged reason.
  const result = await executeHandoverResolution({
    db,
    handoverId: parsed.data.handoverId,
    actorId: auth.session.userId,
    actorRole: 'staff',
    now: new Date(),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    handoverId: result.handoverId,
    outgoingActualEndAt: result.outgoingActualEndAt,
    incomingActualStartAt: result.incomingActualStartAt,
    ledgerEntry: result.ledgerEntry,
  });
}
