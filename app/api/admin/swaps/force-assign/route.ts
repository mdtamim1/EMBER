import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { adminForceAssignSwapAction } from '@/server/swaps';

const forceAssignSchema = z.object({
  scheduleId: z.string().uuid(),
  coverStaffId: z.string().uuid(),
  swapId: z.string().uuid().optional(),
  reason: z.string().trim().min(3, 'Provide a logged reason (min 3 characters).').max(400),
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

  const parsed = forceAssignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid force-assign payload.' },
      { status: 400 },
    );
  }

  const db = await getAdminOrSessionClient();
  const result = await adminForceAssignSwapAction({
    db,
    scheduleId: parsed.data.scheduleId,
    coverStaffId: parsed.data.coverStaffId,
    adminId: auth.session.userId,
    reason: parsed.data.reason,
    swapId: parsed.data.swapId,
    now: new Date(),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    scheduleId: result.scheduleId,
    swapId: result.swapId,
    coverStaffId: result.coverStaffId,
    ledgerMinutes: result.ledgerMinutes,
  });
}
