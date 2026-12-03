import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { executeHandoverResolution } from '@/server/shifts';

const overrideSchema = z.object({
  handoverId: z.string().uuid(),
  reason: z
    .string()
    .trim()
    .min(3, 'Provide a clear override reason (at least 3 characters).')
    .max(400),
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

  const parsed = overrideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Valid handoverId and reason are required.' },
      { status: 400 },
    );
  }

  const db = await getAdminOrSessionClient();
  const result = await executeHandoverResolution({
    db,
    handoverId: parsed.data.handoverId,
    actorId: auth.session.userId,
    actorRole: 'admin',
    overrideReason: parsed.data.reason,
    now: new Date(),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    overridden: true,
    handoverId: result.handoverId,
    outgoingActualEndAt: result.outgoingActualEndAt,
    incomingActualStartAt: result.incomingActualStartAt,
    ledgerEntry: result.ledgerEntry,
  });
}
