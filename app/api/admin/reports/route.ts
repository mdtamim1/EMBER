import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isValidMonthKey } from '@/features/reports/monthly';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import {
  loadMonthlyAccountingSnapshot,
  lockOrUnlockMonthAction,
  publishMonthlySummaryNotificationsAction,
} from '@/server/reports';
import { toDhakaDateKey } from '@/server/time';

const reportPostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('lock'),
    monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    reason: z.string().trim().min(3, 'Provide a closing reason (min 3 characters).').max(300),
  }),
  z.object({
    action: z.literal('unlock'),
    monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    reason: z.string().trim().min(3, 'Provide an audit unlock reason (min 3 characters).').max(300),
  }),
  z.object({
    action: z.literal('publish_summaries'),
    monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  }),
]);

export async function GET(request: Request) {
  const auth = await requireApiAuth('admin');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(request.url);
  const requestedMonth = searchParams.get('month') ?? toDhakaDateKey(new Date()).slice(0, 7);
  if (!isValidMonthKey(requestedMonth)) {
    return NextResponse.json(
      { error: 'Invalid month query parameter (YYYY-MM).' },
      { status: 400 },
    );
  }

  const db = await getAdminOrSessionClient();
  const data = await loadMonthlyAccountingSnapshot(db, requestedMonth, new Date());

  return NextResponse.json({
    ok: true,
    monthKey: requestedMonth,
    report: data.report,
    closure: data.closure,
  });
}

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

  const parsed = reportPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid report action payload.' },
      { status: 400 },
    );
  }

  const db = await getAdminOrSessionClient();
  const payload = parsed.data;

  if (payload.action === 'publish_summaries') {
    const res = await publishMonthlySummaryNotificationsAction({
      db,
      monthKey: payload.monthKey,
      adminId: auth.session.userId,
      now: new Date(),
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({
      ok: true,
      action: 'publish_summaries',
      notifiedCount: res.notifiedCount,
      report: res.report,
    });
  }

  const res = await lockOrUnlockMonthAction({
    db,
    monthKey: payload.monthKey,
    action: payload.action,
    adminId: auth.session.userId,
    reason: payload.reason,
    now: new Date(),
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  return NextResponse.json({
    ok: true,
    action: payload.action,
    closure: res.closure,
    report: res.report,
  });
}
