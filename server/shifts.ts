import type { SupabaseClient } from '@supabase/supabase-js';
import {
  evaluateAutoCloseAtClosing,
  evaluateIncomingCheckIn,
  processFirstShiftCheckIn,
  resolveAdminHandoverOverride,
  resolveHandoverApproval,
  type EngineScheduleSlot,
} from '@/features/shifts/engine';
import { formatInTimeZone } from 'date-fns-tz';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { dispatchNotificationWithPush } from '@/server/notifications';
import { assertDatesUnlocked } from '@/server/reports';
import type { ShiftCode, ShiftLifecycleStatus } from '@/types';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];

export function toEngineSlot(row: ScheduleRow): EngineScheduleSlot {
  return {
    id: row.id,
    shiftDate: row.shift_date,
    shiftCode: row.shift_code as ShiftCode,
    assignedStaffId: row.assigned_staff_id,
    status: row.status as ShiftLifecycleStatus | 'friday_closed',
    isFridayClosed: row.is_friday_closed,
    actualStartAt: row.actual_start_at ? new Date(row.actual_start_at) : null,
    actualEndAt: row.actual_end_at ? new Date(row.actual_end_at) : null,
  };
}

export async function executeHandoverResolution(params: {
  db: SupabaseClient<Database>;
  handoverId: string;
  actorId: string;
  actorRole: 'admin' | 'staff';
  overrideReason?: string;
  now?: Date;
}) {
  const { db, handoverId, actorId, actorRole, overrideReason } = params;
  const actionTime = params.now ?? new Date();
  const isOverride = Boolean(overrideReason && overrideReason.trim().length > 0);

  const { data: handover, error: hErr } = await db
    .from('handovers')
    .select('*')
    .eq('id', handoverId)
    .single();

  if (hErr || !handover) {
    return { ok: false as const, status: 404, error: 'Handover request not found.' };
  }
  if (handover.status !== 'pending') {
    return {
      ok: false as const,
      status: 400,
      error: `Handover already finalized (${handover.status}).`,
    };
  }
  if (actorRole !== 'admin' && handover.outgoing_staff_id !== actorId) {
    return {
      ok: false as const,
      status: 403,
      error: 'Only the outgoing staff member (or Admin override) can approve this handover.',
    };
  }

  const { data: incomingRow } = await db
    .from('schedule')
    .select('*')
    .eq('id', handover.schedule_id)
    .single();

  if (!incomingRow) {
    return { ok: false as const, status: 404, error: 'Incoming schedule slot not found.' };
  }

  const lockCheck = await assertDatesUnlocked(db, [incomingRow.shift_date]);
  if (!lockCheck.ok) {
    return { ok: false as const, status: lockCheck.status, error: lockCheck.error };
  }

  const prevShiftCode =
    incomingRow.shift_code === 'B' ? 'A' : incomingRow.shift_code === 'C' ? 'B' : null;
  let outgoingRow: ScheduleRow | null = null;

  if (handover.outgoing_schedule_id) {
    const { data } = await db
      .from('schedule')
      .select('*')
      .eq('id', handover.outgoing_schedule_id)
      .maybeSingle();
    outgoingRow = data;
  } else if (prevShiftCode) {
    const { data } = await db
      .from('schedule')
      .select('*')
      .eq('shift_date', incomingRow.shift_date)
      .eq('shift_code', prevShiftCode)
      .maybeSingle();
    outgoingRow = data;
  }

  if (!outgoingRow) {
    return { ok: false as const, status: 404, error: 'Outgoing shift slot not found.' };
  }

  let arrivalTime = new Date(handover.requested_at);
  if (handover.attendance_id) {
    const { data: attRow } = await db
      .from('attendance')
      .select('check_in_time')
      .eq('id', handover.attendance_id)
      .maybeSingle();
    if (attRow?.check_in_time) {
      arrivalTime = new Date(attRow.check_in_time);
    }
  }

  const resolution = isOverride
    ? resolveAdminHandoverOverride({
        outgoingSlot: toEngineSlot(outgoingRow),
        incomingSlot: toEngineSlot(incomingRow),
        arrivalTime,
        overrideTime: actionTime,
        reason: overrideReason!,
      })
    : resolveHandoverApproval({
        outgoingSlot: toEngineSlot(outgoingRow),
        incomingSlot: toEngineSlot(incomingRow),
        arrivalTime,
        approvalTime: actionTime,
      });

  if (!resolution.ok) {
    return { ok: false as const, status: 400, error: resolution.reason };
  }

  const nowIso = actionTime.toISOString();
  const endIso = resolution.outgoingActualEndAt.toISOString();
  const startIso = resolution.incomingActualStartAt.toISOString();

  await db
    .from('handovers')
    .update({
      status: isOverride ? 'overridden' : 'approved',
      approved_by: actorId,
      approved_at: endIso,
      override_reason: isOverride ? overrideReason!.trim() : null,
    })
    .eq('id', handoverId);

  if (handover.attendance_id) {
    await db
      .from('attendance')
      .update({
        status: 'approved',
        approved_by: actorId,
        approved_at: endIso,
      })
      .eq('id', handover.attendance_id);
  }

  await db
    .from('schedule')
    .update({
      status: resolution.outgoingStatus,
      actual_end_at: endIso,
      updated_at: nowIso,
    })
    .eq('id', outgoingRow.id);

  await db
    .from('schedule')
    .update({
      status: resolution.incomingStatus,
      actual_start_at: startIso,
      is_late: resolution.incomingLateMinutes > 0,
      late_minutes: resolution.incomingLateMinutes,
      updated_at: nowIso,
    })
    .eq('id', incomingRow.id);

  if (resolution.ledgerEntry) {
    await db.from('ledger_entries').insert({
      from_staff_id: resolution.ledgerEntry.fromStaffId,
      to_staff_id: resolution.ledgerEntry.toStaffId,
      minutes: resolution.ledgerEntry.minutes,
      entry_date: resolution.ledgerEntry.entryDate,
      reason: resolution.ledgerEntry.reason,
      source: resolution.ledgerEntry.source,
      schedule_id: resolution.ledgerEntry.scheduleId,
      created_by: actorId,
    });
  }

  const { data: profiles } = await db
    .from('staff_public_profiles')
    .select('id, name')
    .in('id', [handover.incoming_staff_id, handover.outgoing_staff_id]);

  const nameMap = new Map((profiles ?? []).map((p) => [p.id, p.name]));
  const incomingName = nameMap.get(handover.incoming_staff_id) ?? 'Incoming Staff';
  const outgoingName = nameMap.get(handover.outgoing_staff_id) ?? 'Outgoing Staff';
  const endClock = formatInTimeZone(resolution.outgoingActualEndAt, SHOP_TIMEZONE, 'HH:mm');

  await db.from('team_activity_feed').insert({
    actor_id: handover.incoming_staff_id,
    actor_name: incomingName,
    event_type: 'handover_approved',
    shift_date: incomingRow.shift_date,
    shift_code: incomingRow.shift_code,
    summary: isOverride
      ? `Admin override handover · Shift ${incomingRow.shift_code} started`
      : `Handover approved · Shift ${incomingRow.shift_code} on duty`,
    detail: resolution.ledgerEntry
      ? `${outgoingName.split(' ')[0]} → ${incomingName.split(' ')[0]} at ${endClock} BDT · ${resolution.ledgerEntry.minutes} min overlap logged`
      : `${outgoingName.split(' ')[0]} handed over to ${incomingName.split(' ')[0]} at ${endClock} BDT`,
    tone: 'on_duty',
  });

  await dispatchNotificationWithPush({
    db,
    userId: handover.incoming_staff_id,
    type: 'handover_approved',
    title: `Shift ${incomingRow.shift_code} Started`,
    body: isOverride
      ? `Admin approved your handover (${overrideReason!.trim()}). Your duty started at ${endClock} BDT.`
      : `${outgoingName} approved your handover at ${endClock} BDT. Your duty timer has started.`,
    scheduleId: incomingRow.id,
    url: '/staff',
  });

  if (isOverride) {
    await dispatchNotificationWithPush({
      db,
      userId: handover.outgoing_staff_id,
      type: 'handover_overridden',
      title: `Shift ${outgoingRow.shift_code} Handover Overridden`,
      body: `Admin closed your handover to ${incomingName} at ${endClock} BDT (${overrideReason!.trim()}).`,
      scheduleId: outgoingRow.id,
      url: '/staff',
    });

    await db.from('audit_log').insert({
      actor_id: actorId,
      action: 'handover_overridden',
      entity_type: 'handovers',
      entity_id: handoverId,
      details: {
        incomingStaffId: handover.incoming_staff_id,
        outgoingStaffId: handover.outgoing_staff_id,
        reason: overrideReason!.trim(),
        overlapMinutes: resolution.ledgerEntry?.minutes ?? 0,
      },
    });
  }

  return {
    ok: true as const,
    handoverId,
    outgoingActualEndAt: endIso,
    incomingActualStartAt: startIso,
    ledgerEntry: resolution.ledgerEntry,
  };
}

export async function runAutoCloseExpiredShifts(
  db: SupabaseClient<Database>,
  now: Date = new Date(),
): Promise<{ closedCount: number; closedShiftIds: string[] }> {
  const { data: openSlots } = await db
    .from('schedule')
    .select('*')
    .in('status', ['on_duty', 'arrived'])
    .eq('is_friday_closed', false);

  if (!openSlots || openSlots.length === 0) {
    return { closedCount: 0, closedShiftIds: [] };
  }

  const closedShiftIds: string[] = [];
  const staffIds = Array.from(
    new Set(openSlots.map((s) => s.assigned_staff_id).filter((id): id is string => Boolean(id))),
  );
  const { data: profiles } = staffIds.length
    ? await db.from('staff_public_profiles').select('id, name').in('id', staffIds)
    : { data: [] };
  const nameMap = new Map((profiles ?? []).map((p) => [p.id, p.name]));

  for (const row of openSlots) {
    const evalRes = evaluateAutoCloseAtClosing(toEngineSlot(row), now);
    if (!evalRes.shouldClose || !evalRes.closedAt) continue;

    const closedIso = evalRes.closedAt.toISOString();
    const nowIso = now.toISOString();

    await db
      .from('schedule')
      .update({
        status: 'closed',
        actual_end_at: closedIso,
        auto_closed_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', row.id);

    await db
      .from('handovers')
      .update({
        status: 'closed',
        approved_at: closedIso,
        override_reason: 'Auto-closed at 22:00 Asia/Dhaka shop closing time',
      })
      .or(`schedule_id.eq.${row.id},outgoing_schedule_id.eq.${row.id}`)
      .eq('status', 'pending');

    if (row.assigned_staff_id) {
      await db.from('team_activity_feed').insert({
        actor_id: row.assigned_staff_id,
        actor_name: nameMap.get(row.assigned_staff_id) ?? 'Staff',
        event_type: 'shift_closed',
        shift_date: row.shift_date,
        shift_code: row.shift_code,
        summary: `Shift ${row.shift_code} closed at 22:00 BDT`,
        detail:
          row.shift_code === 'C'
            ? 'Closing Ember ended automatically at shop close'
            : 'Unclosed shift clamped to 22:00 shop closing time',
        tone: 'on_duty',
      });
    }

    closedShiftIds.push(row.id);
  }

  return { closedCount: closedShiftIds.length, closedShiftIds };
}

export async function applyVerifiedCheckInShiftState(params: {
  db: SupabaseClient<Database>;
  staffId: string;
  staffName: string;
  attendanceId: string;
  targetSchedule: ScheduleRow;
  allTodaySchedules: ScheduleRow[];
  serverNow: Date;
  matchScore: number;
  isOfflineSync?: boolean;
}): Promise<{
  shiftStatus: 'on_duty' | 'arrived' | 'handed_over';
  attendanceStatus: 'approved' | 'pending';
  waitingForHandover: boolean;
  isLate: boolean;
  lateMinutes: number;
}> {
  const {
    db,
    staffId,
    staffName,
    attendanceId,
    targetSchedule,
    allTodaySchedules,
    serverNow,
    matchScore,
    isOfflineSync = false,
  } = params;

  const targetSlot = toEngineSlot(targetSchedule);
  const lockCheck = await assertDatesUnlocked(db, [targetSchedule.shift_date]);
  if (!lockCheck.ok) {
    throw new Error(lockCheck.error);
  }
  const shiftCode = targetSchedule.shift_code as ShiftCode;
  const nowIso = serverNow.toISOString();
  const scorePct = (matchScore * 100).toFixed(1);

  if (shiftCode === 'A') {
    const res = processFirstShiftCheckIn(targetSlot, serverNow);
    if (!res.ok) {
      throw new Error(res.reason);
    }

    const nextB = allTodaySchedules.find((r) => r.shift_code === 'B') ?? null;
    const nextBAlreadyStarted = Boolean(isOfflineSync && nextB?.actual_start_at);
    const closedEndIso =
      nextBAlreadyStarted &&
      nextB?.actual_start_at &&
      new Date(nextB.actual_start_at).getTime() >= res.actualStartAt.getTime()
        ? nextB.actual_start_at
        : null;

    await db
      .from('attendance')
      .update({
        status: 'approved',
        approved_by: staffId,
        approved_at: nowIso,
        notes: res.isLate
          ? `Face verified (${scorePct}%) · Late by ${res.lateMinutes} min`
          : `Face verified (${scorePct}%) · On-time Shift A`,
      })
      .eq('id', attendanceId);

    await db
      .from('schedule')
      .update({
        status: closedEndIso ? 'handed_over' : 'on_duty',
        actual_start_at: res.actualStartAt.toISOString(),
        ...(closedEndIso ? { actual_end_at: closedEndIso } : {}),
        is_late: res.isLate,
        late_minutes: res.lateMinutes,
        updated_at: nowIso,
      })
      .eq('id', targetSchedule.id);

    await db.from('team_activity_feed').insert({
      actor_id: staffId,
      actor_name: staffName,
      event_type: 'check_in',
      shift_date: targetSchedule.shift_date,
      shift_code: 'A',
      summary: res.isLate ? `Late Shift A check-in (+${res.lateMinutes}m)` : 'On duty · Shift A',
      detail: `Face match ${scorePct}% · Asia/Dhaka`,
      tone: res.isLate ? 'alert' : 'on_duty',
    });

    if (res.isLate) {
      const { data: admins } = await db
        .from('users')
        .select('id')
        .eq('role', 'admin')
        .eq('active', true);
      if (admins && admins.length > 0) {
        await Promise.all(
          admins.map((a) =>
            dispatchNotificationWithPush({
              db,
              userId: a.id,
              type: 'late_arrival',
              title: `Late Shift A Check-In · ${staffName}`,
              body: `${staffName} checked in ${res.lateMinutes} min after 07:00 BDT.`,
              scheduleId: targetSchedule.id,
              url: '/admin',
            }),
          ),
        );
      }
    }

    return {
      shiftStatus: closedEndIso ? 'handed_over' : 'on_duty',
      attendanceStatus: 'approved',
      waitingForHandover: false,
      isLate: res.isLate,
      lateMinutes: res.lateMinutes,
    };
  }

  // Shift B or Shift C
  const prevShiftCode = shiftCode === 'B' ? 'A' : 'B';
  const outgoingRow = allTodaySchedules.find((r) => r.shift_code === prevShiftCode) ?? null;
  const incomingEval = evaluateIncomingCheckIn(
    targetSlot,
    outgoingRow ? toEngineSlot(outgoingRow) : null,
    serverNow,
  );

  if (!incomingEval.ok) {
    throw new Error(incomingEval.reason);
  }

  // If outgoing shift was auto-closed at 22:00 only because incoming was syncing offline, trim outgoing end cleanly
  if (
    isOfflineSync &&
    outgoingRow &&
    outgoingRow.status === 'closed' &&
    outgoingRow.auto_closed_at &&
    outgoingRow.actual_start_at &&
    outgoingRow.actual_end_at &&
    new Date(outgoingRow.actual_start_at).getTime() <= incomingEval.arrivalTime.getTime() &&
    new Date(outgoingRow.actual_end_at).getTime() > incomingEval.arrivalTime.getTime()
  ) {
    await db
      .from('schedule')
      .update({
        status: 'handed_over',
        actual_end_at: incomingEval.arrivalTime.toISOString(),
        updated_at: nowIso,
      })
      .eq('id', outgoingRow.id);
  }

  if (incomingEval.requiresHandoverApproval && outgoingRow?.assigned_staff_id) {
    await db
      .from('attendance')
      .update({
        status: 'pending',
        notes: `Face verified (${scorePct}%) · Waiting for outgoing handover approval`,
      })
      .eq('id', attendanceId);

    await db
      .from('schedule')
      .update({
        status: 'arrived',
        is_late: incomingEval.isLate,
        late_minutes: incomingEval.lateMinutes,
        updated_at: nowIso,
      })
      .eq('id', targetSchedule.id);

    await db.from('handovers').insert({
      schedule_id: targetSchedule.id,
      outgoing_schedule_id: outgoingRow.id,
      attendance_id: attendanceId,
      outgoing_staff_id: outgoingRow.assigned_staff_id,
      incoming_staff_id: staffId,
      status: 'pending',
      requested_at: incomingEval.arrivalTime.toISOString(),
    });

    await dispatchNotificationWithPush({
      db,
      userId: outgoingRow.assigned_staff_id,
      type: 'handover_pending',
      title: 'Incoming Handover Pending',
      body: `${staffName} arrived for Shift ${shiftCode} at ${formatInTimeZone(incomingEval.arrivalTime, SHOP_TIMEZONE, 'HH:mm')} BDT. Tap Approve Handover to finish your duty.`,
      scheduleId: targetSchedule.id,
      requireInteraction: true,
      url: '/staff',
    });

    await db.from('team_activity_feed').insert({
      actor_id: staffId,
      actor_name: staffName,
      event_type: 'handover_pending',
      shift_date: targetSchedule.shift_date,
      shift_code: shiftCode,
      summary: `Waiting for approval · Shift ${shiftCode}`,
      detail: `Face match ${scorePct}% · Handover requested`,
      tone: 'waiting',
    });

    return {
      shiftStatus: 'arrived',
      attendanceStatus: 'pending',
      waitingForHandover: true,
      isLate: incomingEval.isLate,
      lateMinutes: incomingEval.lateMinutes,
    };
  }

  // Outgoing shift did not have an active on_duty session -> incoming starts directly
  await db
    .from('attendance')
    .update({
      status: 'approved',
      approved_by: staffId,
      approved_at: nowIso,
      notes: `Face verified (${scorePct}%) · Direct start (no active outgoing handover)`,
    })
    .eq('id', attendanceId);

  const nextShiftCode = shiftCode === 'B' ? 'C' : null;
  const nextRow = nextShiftCode
    ? (allTodaySchedules.find((r) => r.shift_code === nextShiftCode) ?? null)
    : null;
  const incomingStartIso = incomingEval.incomingActualStartAt?.toISOString() ?? nowIso;
  const nextShiftEndIso =
    isOfflineSync &&
    nextRow?.actual_start_at &&
    new Date(nextRow.actual_start_at).getTime() >= new Date(incomingStartIso).getTime()
      ? nextRow.actual_start_at
      : null;

  await db
    .from('schedule')
    .update({
      status: nextShiftEndIso ? 'handed_over' : 'on_duty',
      actual_start_at: incomingStartIso,
      ...(nextShiftEndIso ? { actual_end_at: nextShiftEndIso } : {}),
      is_late: incomingEval.isLate,
      late_minutes: incomingEval.lateMinutes,
      updated_at: nowIso,
    })
    .eq('id', targetSchedule.id);

  await db.from('team_activity_feed').insert({
    actor_id: staffId,
    actor_name: staffName,
    event_type: 'check_in',
    shift_date: targetSchedule.shift_date,
    shift_code: shiftCode,
    summary: `On duty · Shift ${shiftCode}`,
    detail: `Face match ${scorePct}% · Asia/Dhaka`,
    tone: incomingEval.isLate ? 'alert' : 'on_duty',
  });

  return {
    shiftStatus: nextShiftEndIso ? 'handed_over' : 'on_duty',
    attendanceStatus: 'approved',
    waitingForHandover: false,
    isLate: incomingEval.isLate,
    lateMinutes: incomingEval.lateMinutes,
  };
}
