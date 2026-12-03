import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hasSupabaseServiceKey } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireApiAuth } from '@/server/auth';
import { consumeRateLimit } from '@/server/security';
import { createSwapRequestAction } from '@/server/swaps';

const requestSwapSchema = z.object({
  scheduleId: z.string().uuid(),
  targetStaffIds: z.array(z.string().uuid()).max(20).default([]),
  reason: z.string().trim().min(3, 'Enter a reason (min 3 characters).').max(300),
});

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const limit = consumeRateLimit(`swap-request:${auth.session.userId}`, 20, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many swap requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } },
    );
  }

  if (!hasSupabaseServiceKey()) {
    return NextResponse.json(
      {
        error:
          'Server setup incomplete: add SUPABASE_SERVICE_ROLE_KEY in .env.local to send cover requests and colleague alerts.',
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

  const parsed = requestSwapSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid cover request payload.' },
      { status: 400 },
    );
  }

  const db = createAdminClient();
  const result = await createSwapRequestAction({
    db,
    requesterId: auth.session.userId,
    requesterName: auth.session.profile.name,
    scheduleId: parsed.data.scheduleId,
    targetStaffIds: parsed.data.targetStaffIds,
    reason: parsed.data.reason,
    now: new Date(),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    swap: result.swap,
  });
}
