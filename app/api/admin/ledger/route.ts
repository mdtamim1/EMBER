import { NextResponse } from 'next/server';
import { z } from 'zod';
import { computeShopPairBalances } from '@/features/admin/schedule-helpers';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { assertDatesUnlocked } from '@/server/reports';
import { toDhakaDateKey } from '@/server/time';

const ledgerActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('settle_pair'),
    staffAId: z.string().uuid(),
    staffBId: z.string().uuid(),
    reason: z.string().trim().min(3, 'Provide a clear settlement note.').max(300),
  }),
  z.object({
    action: z.literal('adjust'),
    fromStaffId: z.string().uuid(),
    toStaffId: z.string().uuid(),
    minutes: z.number().int().min(1).max(1440),
    entryDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    reason: z.string().trim().min(3, 'Provide an adjustment reason.').max(300),
  }),
]);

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

  const parsed = ledgerActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid ledger command.' },
      { status: 400 },
    );
  }

  const db = await getAdminOrSessionClient();
  const payload = parsed.data;
  const todayDhaka = toDhakaDateKey(new Date());

  if (payload.action === 'settle_pair') {
    if (payload.staffAId === payload.staffBId) {
      return NextResponse.json({ error: 'Select two distinct staff members.' }, { status: 400 });
    }

    const pairFilter = `and(from_staff_id.eq.${payload.staffAId},to_staff_id.eq.${payload.staffBId}),and(from_staff_id.eq.${payload.staffBId},to_staff_id.eq.${payload.staffAId})`;
    const { data: rows } = await db.from('ledger_entries').select('*').or(pairFilter);

    const balances = computeShopPairBalances(rows ?? []);
    const pair = balances[0];
    if (!pair) {
      return NextResponse.json(
        { error: 'No open balance exists between these colleagues.' },
        { status: 400 },
      );
    }

    const lockCheck = await assertDatesUnlocked(db, [todayDhaka]);
    if (!lockCheck.ok) {
      return NextResponse.json({ error: lockCheck.error }, { status: lockCheck.status });
    }

    await db.from('ledger_entries').update({ settled: true }).or(pairFilter).eq('settled', false);

    if (pair.absMinutes > 0) {
      // Credit balancing settlement entry so mathematical pair sum returns strictly to 0
      await db.from('ledger_entries').insert({
        from_staff_id: pair.creditorId,
        to_staff_id: pair.debtorId,
        minutes: pair.absMinutes,
        entry_date: todayDhaka,
        reason: `Admin settled balance (${payload.reason})`,
        source: 'settlement',
        settled: true,
        created_by: auth.session.userId,
      });
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'ledger_pair_settled',
      entity_type: 'ledger_entries',
      entity_id: `${pair.debtorId}:${pair.creditorId}`,
      details: {
        debtorId: pair.debtorId,
        creditorId: pair.creditorId,
        settledMinutes: pair.absMinutes,
        reason: payload.reason,
      },
    });

    await db.from('notifications').insert([
      {
        user_id: pair.debtorId,
        type: 'ledger_settled',
        title: 'Colleague Ledger Balance Settled',
        body: `Shop Owner marked your balance (${pair.absMinutes}m) as paid back / settled: ${payload.reason}.`,
      },
      {
        user_id: pair.creditorId,
        type: 'ledger_settled',
        title: 'Colleague Ledger Balance Settled',
        body: `Shop Owner settled your balance (${pair.absMinutes}m): ${payload.reason}.`,
      },
    ]);

    return NextResponse.json({ ok: true, settledMinutes: pair.absMinutes });
  }

  if (payload.fromStaffId === payload.toStaffId) {
    return NextResponse.json({ error: 'From and To staff must differ.' }, { status: 400 });
  }

  const targetEntryDate = payload.entryDate ?? todayDhaka;
  const adjLockCheck = await assertDatesUnlocked(db, [targetEntryDate]);
  if (!adjLockCheck.ok) {
    return NextResponse.json({ error: adjLockCheck.error }, { status: adjLockCheck.status });
  }

  const { error: insertErr } = await db.from('ledger_entries').insert({
    from_staff_id: payload.fromStaffId,
    to_staff_id: payload.toStaffId,
    minutes: payload.minutes,
    entry_date: targetEntryDate,
    reason: payload.reason,
    source: 'adjustment',
    created_by: auth.session.userId,
  });

  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  await db.from('audit_log').insert({
    actor_id: auth.session.userId,
    action: 'ledger_adjusted',
    entity_type: 'ledger_entries',
    entity_id: `${payload.fromStaffId}:${payload.toStaffId}`,
    details: {
      fromStaffId: payload.fromStaffId,
      toStaffId: payload.toStaffId,
      minutes: payload.minutes,
      reason: payload.reason,
    },
  });

  await db.from('notifications').insert([
    {
      user_id: payload.fromStaffId,
      type: 'ledger_adjusted',
      title: 'Ledger Adjustment Logged',
      body: `Shop Owner logged ${payload.minutes}m owed (${payload.reason}).`,
    },
    {
      user_id: payload.toStaffId,
      type: 'ledger_adjusted',
      title: 'Ledger Adjustment Logged',
      body: `Shop Owner credited ${payload.minutes}m (${payload.reason}).`,
    },
  ]);

  return NextResponse.json({ ok: true, adjustedMinutes: payload.minutes });
}
