import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  addDaysDhakaKey,
  isFridayDhakaDate,
  planBulkScheduleAssignments,
  planCopyWeekSchedule,
} from '@/features/admin/schedule-helpers';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { dispatchNotificationWithPush } from '@/server/notifications';
import { assertDatesUnlocked } from '@/server/reports';
import type { ShiftCode } from '@/types';

const scheduleMutationSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('assign'),
    shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    shiftCode: z.enum(['A', 'B', 'C']),
    staffId: z.string().uuid().nullable(),
  }),
  z.object({
    mode: z.literal('bulk_assign'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    shiftCodes: z.array(z.enum(['A', 'B', 'C'])).min(1),
    staffId: z.string().uuid().nullable(),
  }),
  z.object({
    mode: z.literal('copy_week'),
    sourceWeekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    targetWeekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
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

  const parsed = scheduleMutationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid schedule command.' },
      { status: 400 },
    );
  }

  const db = await getAdminOrSessionClient();
  const nowIso = new Date().toISOString();
  const payload = parsed.data;

  if (payload.mode === 'assign') {
    if (isFridayDhakaDate(payload.shiftDate)) {
      return NextResponse.json(
        { error: 'Shop is closed on Fridays; schedule slots cannot be assigned.' },
        { status: 400 },
      );
    }

    const lockCheck = await assertDatesUnlocked(db, [payload.shiftDate]);
    if (!lockCheck.ok) {
      return NextResponse.json({ error: lockCheck.error }, { status: lockCheck.status });
    }

    const { data: existing } = await db
      .from('schedule')
      .select('id, status, original_staff_id')
      .eq('shift_date', payload.shiftDate)
      .eq('shift_code', payload.shiftCode)
      .maybeSingle();

    if (existing && existing.status !== 'scheduled') {
      return NextResponse.json(
        {
          error: `Shift ${payload.shiftCode} on ${payload.shiftDate} is already ${existing.status.replace('_', ' ')} and cannot be reassigned directly.`,
        },
        { status: 400 },
      );
    }

    const { error } = await db.from('schedule').upsert(
      {
        shift_date: payload.shiftDate,
        shift_code: payload.shiftCode,
        assigned_staff_id: payload.staffId,
        original_staff_id: existing?.original_staff_id ?? payload.staffId,
        is_friday_closed: false,
        status: 'scheduled',
        updated_at: nowIso,
      },
      { onConflict: 'shift_date,shift_code' },
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'schedule_slot_updated',
      entity_type: 'schedule',
      entity_id: `${payload.shiftDate}:${payload.shiftCode}`,
      details: {
        shiftDate: payload.shiftDate,
        shiftCode: payload.shiftCode,
        assignedStaffId: payload.staffId,
      },
    });

    if (payload.staffId) {
      await dispatchNotificationWithPush({
        db,
        userId: payload.staffId,
        type: 'schedule_changed',
        title: `Schedule Updated · ${payload.shiftDate} Shift ${payload.shiftCode}`,
        body: `Shop Owner assigned you to Shift ${payload.shiftCode} on ${payload.shiftDate}.`,
        url: '/staff',
      });
    }

    return NextResponse.json({ ok: true, mode: 'assign', updatedCount: 1 });
  }

  let plan = null;
  if (payload.mode === 'bulk_assign') {
    plan = planBulkScheduleAssignments({
      startDate: payload.startDate,
      endDate: payload.endDate,
      shiftCodes: payload.shiftCodes,
      staffId: payload.staffId,
    });
  } else {
    const sourceEnd = addDaysDhakaKey(payload.sourceWeekStart, 6);
    const { data: sourceRows } = await db
      .from('schedule')
      .select('shift_date, shift_code, assigned_staff_id, is_friday_closed')
      .gte('shift_date', payload.sourceWeekStart)
      .lte('shift_date', sourceEnd);

    plan = planCopyWeekSchedule({
      sourceWeekStart: payload.sourceWeekStart,
      targetWeekStart: payload.targetWeekStart,
      sourceSlots: (sourceRows ?? []).map((r) => ({
        shiftDate: r.shift_date,
        shiftCode: r.shift_code as ShiftCode,
        assignedStaffId: r.assigned_staff_id,
        isFridayClosed: r.is_friday_closed,
      })),
    });
  }

  if (!plan.ok) {
    return NextResponse.json(
      { error: plan.reason ?? 'Could not compute schedule plan.' },
      { status: 400 },
    );
  }

  const allDates = Array.from(new Set(plan.slotsToUpsert.map((s) => s.shiftDate)));
  const lockCheck = await assertDatesUnlocked(db, allDates);
  if (!lockCheck.ok) {
    return NextResponse.json({ error: lockCheck.error }, { status: lockCheck.status });
  }

  const { data: existingTargetSlots } = await db
    .from('schedule')
    .select('shift_date, shift_code, status')
    .in('shift_date', allDates);

  const lockedLiveKeys = new Set(
    (existingTargetSlots ?? [])
      .filter((s) => s.status !== 'scheduled' && s.status !== 'friday_closed')
      .map((s) => `${s.shift_date}|${s.shift_code}`),
  );

  const rowsToUpsert = plan.slotsToUpsert
    .filter((s) => !lockedLiveKeys.has(`${s.shiftDate}|${s.shiftCode}`))
    .map((s) => ({
      shift_date: s.shiftDate,
      shift_code: s.shiftCode,
      assigned_staff_id: s.assignedStaffId,
      original_staff_id: s.assignedStaffId,
      is_friday_closed: s.isFridayClosed,
      status: s.status,
      updated_at: nowIso,
    }));

  if (rowsToUpsert.length > 0) {
    const { error: upsertErr } = await db
      .from('schedule')
      .upsert(rowsToUpsert, { onConflict: 'shift_date,shift_code' });
    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }
  }

  await db.from('audit_log').insert({
    actor_id: auth.session.userId,
    action: payload.mode === 'bulk_assign' ? 'schedule_bulk_assigned' : 'schedule_week_copied',
    entity_type: 'schedule',
    entity_id:
      payload.mode === 'bulk_assign'
        ? `${payload.startDate}..${payload.endDate}`
        : payload.targetWeekStart,
    details: {
      mode: payload.mode,
      updatedCount: rowsToUpsert.length,
      skippedFridays: plan.skippedFridayDates,
    },
  });

  return NextResponse.json({
    ok: true,
    mode: payload.mode,
    updatedCount: rowsToUpsert.length,
    skippedFridays: plan.skippedFridayDates,
  });
}
