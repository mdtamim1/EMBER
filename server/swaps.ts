import type { SupabaseClient } from '@supabase/supabase-js';
import { formatInTimeZone } from 'date-fns-tz';
import {
  evaluateSwapAcceptance,
  evaluateSwapDecline,
  hasScheduleOverlapConflict,
  resolveEffectiveTargetList,
  shouldSwapAutoExpire,
  validateSwapCreation,
  type SwapRequestEntity,
  type SwapScheduleSlot,
} from '@/features/swaps/engine';
import { SHIFT_WINDOWS, SHOP_TIMEZONE } from '@/lib/constants';
import { dispatchNotificationWithPush } from '@/server/notifications';
import { assertDatesUnlocked } from '@/server/reports';
import type { ShiftCode, SwapStatus } from '@/types';
import type { Database } from '@/types/database';

type ScheduleRow = Database['public']['Tables']['schedule']['Row'];
type SwapRow = Database['public']['Tables']['swap_requests']['Row'];

export function toSwapScheduleSlot(row: ScheduleRow): SwapScheduleSlot {
  return {
    id: row.id,
    shiftDate: row.shift_date,
    shiftCode: row.shift_code as ShiftCode,
    assignedStaffId: row.assigned_staff_id,
    originalStaffId: row.original_staff_id,
    status: row.status,
    isFridayClosed: row.is_friday_closed,
    customStartTime: row.custom_start_time,
    customEndTime: row.custom_end_time,
    splitRole: row.split_role,
  };
}

export function toSwapRequestEntity(row: SwapRow): SwapRequestEntity {
  return {
    id: row.id,
    requesterId: row.requester_id,
    targetStaffId: row.target_staff_id,
    targetStaffIds: row.target_staff_ids ?? [],
    declinedByIds: row.declined_by_ids ?? [],
    acceptedById: row.accepted_by_id,
    scheduleId: row.schedule_id,
    shiftDate: row.shift_date,
    shiftCode: row.shift_code as ShiftCode,
    reason: row.reason,
    status: row.status as SwapStatus,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
  };
}

export async function runAutoExpireSwapRequests(
  db: SupabaseClient<Database>,
  now: Date = new Date(),
): Promise<{ expiredCount: number; expiredIds: string[] }> {
  const { data: pendingRows } = await db.from('swap_requests').select('*').eq('status', 'pending');

  if (!pendingRows || pendingRows.length === 0) {
    return { expiredCount: 0, expiredIds: [] };
  }

  const nowIso = now.toISOString();
  const expiredIds: string[] = [];

  for (const row of pendingRows) {
    if (!shouldSwapAutoExpire(toSwapRequestEntity(row), now)) {
      continue;
    }

    const { data: updated } = await db
      .from('swap_requests')
      .update({
        status: 'expired',
        responded_at: nowIso,
      })
      .eq('id', row.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (!updated) continue;

    expiredIds.push(row.id);
    await db.from('notifications').insert({
      user_id: row.requester_id,
      type: 'swap_expired',
      title: `Cover Request Expired · Shift ${row.shift_code}`,
      body: `Your cover request for ${row.shift_date} (Shift ${row.shift_code}) expired before shift start with no acceptance.`,
    });
  }

  return { expiredCount: expiredIds.length, expiredIds };
}

export async function createSwapRequestAction(params: {
  db: SupabaseClient<Database>;
  requesterId: string;
  requesterName: string;
  scheduleId: string;
  targetStaffIds: string[];
  reason: string;
  now?: Date;
}) {
  const { db, requesterId, requesterName, scheduleId, targetStaffIds, reason } = params;
  const now = params.now ?? new Date();

  const [slotRes, existingSwapRes, activeStaffRes, settingsRes] = await Promise.all([
    db.from('schedule').select('*').eq('id', scheduleId).maybeSingle(),
    db
      .from('swap_requests')
      .select('id')
      .eq('schedule_id', scheduleId)
      .eq('status', 'pending')
      .maybeSingle(),
    db.from('users').select('id, name').eq('active', true).eq('role', 'staff'),
    db.from('shop_settings').select('swap_expiry_minutes_before_shift').eq('id', 1).maybeSingle(),
  ]);

  if (!slotRes.data) {
    return { ok: false as const, status: 404, error: 'Target shift slot not found.' };
  }

  const lockCheck = await assertDatesUnlocked(db, [slotRes.data.shift_date]);
  if (!lockCheck.ok) {
    return { ok: false as const, status: lockCheck.status, error: lockCheck.error };
  }

  const activeStaff = activeStaffRes.data ?? [];
  const validation = validateSwapCreation({
    slot: toSwapScheduleSlot(slotRes.data),
    requesterId,
    targetStaffIds,
    activeStaffIds: activeStaff.map((u) => u.id),
    reason,
    hasExistingPendingSwap: Boolean(existingSwapRes.data),
    expiryMinutesBeforeShift: settingsRes.data?.swap_expiry_minutes_before_shift ?? 0,
    now,
  });

  if (!validation.ok || !validation.expiresAt) {
    return {
      ok: false as const,
      status: 400,
      error: validation.reason ?? 'Invalid cover request.',
    };
  }

  const trimmedReason = reason.trim();
  const { data: created, error: insertErr } = await db
    .from('swap_requests')
    .insert({
      requester_id: requesterId,
      target_staff_id: validation.normalizedTargetStaffId,
      target_staff_ids: validation.normalizedTargetStaffIds,
      schedule_id: slotRes.data.id,
      shift_date: slotRes.data.shift_date,
      shift_code: slotRes.data.shift_code,
      reason: trimmedReason,
      status: 'pending',
      expires_at: validation.expiresAt.toISOString(),
    })
    .select('*')
    .single();

  if (insertErr || !created) {
    return {
      ok: false as const,
      status: 500,
      error: insertErr?.message ?? 'Could not create cover request.',
    };
  }

  const recipientIds =
    validation.normalizedTargetStaffIds.length > 0
      ? validation.normalizedTargetStaffIds
      : activeStaff.map((u) => u.id).filter((id) => id !== requesterId);

  const shiftWin = SHIFT_WINDOWS[slotRes.data.shift_code as ShiftCode];
  const requesterFirst = requesterName.split(' ')[0] ?? 'A colleague';
  const dateLabel = formatInTimeZone(
    new Date(`${slotRes.data.shift_date}T12:00:00+06:00`),
    SHOP_TIMEZONE,
    'EEE dd MMM',
  );

  if (recipientIds.length > 0) {
    await Promise.all(
      recipientIds.map((uid) =>
        dispatchNotificationWithPush({
          db,
          userId: uid,
          type: 'swap_requested',
          title: `Cover Request · Shift ${slotRes.data!.shift_code} (${dateLabel})`,
          body: `${requesterFirst} asked for Shift ${slotRes.data!.shift_code} (${shiftWin.startTime}–${shiftWin.endTime}) cover: "${trimmedReason}".`,
          payload: { swapRequestId: created.id, scheduleId: slotRes.data!.id },
          requireInteraction: true,
          url: '/staff',
        }),
      ),
    );
  }

  return { ok: true as const, swap: created };
}

export async function respondToSwapRequestAction(params: {
  db: SupabaseClient<Database>;
  swapId: string;
  responderId: string;
  responderName: string;
  decision: 'accept' | 'reject';
  now?: Date;
}) {
  const { db, swapId, responderId, responderName, decision } = params;
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();

  const { data: swapRow } = await db
    .from('swap_requests')
    .select('*')
    .eq('id', swapId)
    .maybeSingle();

  if (!swapRow) {
    return { ok: false as const, status: 404, error: 'Cover request not found.' };
  }

  const swapEntity = toSwapRequestEntity(swapRow);

  if (decision === 'reject') {
    const declineEval = evaluateSwapDecline({ swap: swapEntity, responderId, now });
    if (!declineEval.ok || !declineEval.nextSwapStatus) {
      return {
        ok: false as const,
        status: 400,
        error: declineEval.reason ?? 'Could not decline cover request.',
      };
    }

    await db
      .from('swap_requests')
      .update({
        status: declineEval.nextSwapStatus,
        declined_by_ids: declineEval.nextDeclinedByIds,
        responded_at: declineEval.nextSwapStatus === 'rejected' ? nowIso : swapRow.responded_at,
      })
      .eq('id', swapRow.id)
      .eq('status', 'pending');

    if (declineEval.nextSwapStatus === 'rejected') {
      const responderFirst = responderName.split(' ')[0] ?? 'Colleague';
      await db.from('notifications').insert({
        user_id: swapRow.requester_id,
        type: 'swap_rejected',
        title: `Cover Declined · Shift ${swapRow.shift_code}`,
        body: `${responderFirst} declined your cover request for ${swapRow.shift_date} (Shift ${swapRow.shift_code}).`,
      });
    }

    return { ok: true as const, status: declineEval.nextSwapStatus, ledgerMinutes: 0 };
  }

  // Accept path
  const [slotRes, daySlotsRes, activeStaffRes] = await Promise.all([
    db.from('schedule').select('*').eq('id', swapRow.schedule_id).maybeSingle(),
    db.from('schedule').select('*').eq('shift_date', swapRow.shift_date),
    db.from('users').select('id, name').eq('active', true).eq('role', 'staff'),
  ]);

  if (!slotRes.data) {
    return { ok: false as const, status: 404, error: 'Schedule slot not found.' };
  }

  const acceptLockCheck = await assertDatesUnlocked(db, [slotRes.data.shift_date]);
  if (!acceptLockCheck.ok) {
    return { ok: false as const, status: acceptLockCheck.status, error: acceptLockCheck.error };
  }

  const activeStaff = activeStaffRes.data ?? [];
  const acceptEval = evaluateSwapAcceptance({
    swap: swapEntity,
    targetSlot: toSwapScheduleSlot(slotRes.data),
    daySlots: (daySlotsRes.data ?? []).map(toSwapScheduleSlot),
    responderId,
    activeStaffIds: activeStaff.map((u) => u.id),
    now,
  });

  if (!acceptEval.ok) {
    if (acceptEval.shouldMarkExpired) {
      await db
        .from('swap_requests')
        .update({ status: 'expired', responded_at: nowIso })
        .eq('id', swapRow.id)
        .eq('status', 'pending');
    }
    return {
      ok: false as const,
      status: 400,
      error: acceptEval.reason ?? 'Unable to accept cover request.',
    };
  }

  // Guard against simultaneous concurrent acceptance
  const { data: claimed } = await db
    .from('swap_requests')
    .update({
      status: 'accepted',
      accepted_by_id: responderId,
      resolved_by: responderId,
      responded_at: nowIso,
    })
    .eq('id', swapRow.id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();

  if (!claimed) {
    return {
      ok: false as const,
      status: 409,
      error: 'Another colleague just accepted or modified this request.',
    };
  }

  await db
    .from('schedule')
    .update({
      assigned_staff_id: acceptEval.nextAssignedStaffId,
      original_staff_id: acceptEval.nextOriginalStaffId,
      note: `Covered by ${responderName.split(' ')[0]} (${swapRow.reason})`,
      updated_at: nowIso,
    })
    .eq('id', slotRes.data.id);

  if (acceptEval.ledgerDraft) {
    await db.from('ledger_entries').insert({
      from_staff_id: acceptEval.ledgerDraft.fromStaffId,
      to_staff_id: acceptEval.ledgerDraft.toStaffId,
      minutes: acceptEval.ledgerDraft.minutes,
      entry_date: acceptEval.ledgerDraft.entryDate,
      reason: acceptEval.ledgerDraft.reason,
      source: acceptEval.ledgerDraft.source,
      schedule_id: slotRes.data.id,
      swap_request_id: swapRow.id,
      created_by: responderId,
    });
  }

  const [{ data: profiles }, { data: admins }] = await Promise.all([
    db
      .from('staff_public_profiles')
      .select('id, name')
      .in('id', [swapRow.requester_id, responderId]),
    db.from('users').select('id').eq('role', 'admin').eq('active', true),
  ]);

  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.name]));
  const requesterFirst = (nameById.get(swapRow.requester_id) ?? 'Requester').split(' ')[0];
  const responderFirst = (nameById.get(responderId) ?? responderName).split(' ')[0];
  const hoursCount = Math.round((acceptEval.ledgerDraft?.minutes ?? 300) / 60);

  await db.from('team_activity_feed').insert({
    actor_id: responderId,
    actor_name: nameById.get(responderId) ?? responderName,
    event_type: 'swap_accepted',
    shift_date: swapRow.shift_date,
    shift_code: swapRow.shift_code,
    summary: `${responderFirst} covered Shift ${swapRow.shift_code} for ${requesterFirst}`,
    detail: `${swapRow.shift_date} · +${hoursCount}h added to swap ledger`,
    tone: 'swapped',
  });

  await Promise.all([
    dispatchNotificationWithPush({
      db,
      userId: swapRow.requester_id,
      type: 'swap_accepted',
      title: `${responderFirst} Accepted Your Cover Request`,
      body: `${responderFirst} will cover Shift ${swapRow.shift_code} on ${swapRow.shift_date}. ${hoursCount}h credited to ${responderFirst}.`,
      url: '/staff',
    }),
    dispatchNotificationWithPush({
      db,
      userId: responderId,
      type: 'swap_confirmed',
      title: `You Covered Shift ${swapRow.shift_code} (${swapRow.shift_date})`,
      body: `Schedule updated. ${requesterFirst} owes you ${hoursCount}h on the swap ledger.`,
      url: '/staff',
    }),
    ...(admins ?? []).map((admin) =>
      dispatchNotificationWithPush({
        db,
        userId: admin.id,
        type: 'swap_accepted',
        title: `Shift Cover Confirmed · ${swapRow.shift_date} (Shift ${swapRow.shift_code})`,
        body: `${responderFirst} accepted ${requesterFirst}'s cover request (${hoursCount}h swap ledger entry recorded).`,
        url: '/admin',
      }),
    ),
  ]);

  return {
    ok: true as const,
    status: 'accepted' as const,
    adjacentDoubleShift: acceptEval.adjacentDoubleShift ?? false,
    ledgerMinutes: acceptEval.ledgerDraft?.minutes ?? 300,
  };
}

export async function cancelSwapRequestAction(params: {
  db: SupabaseClient<Database>;
  swapId: string;
  actorId: string;
  actorRole: 'admin' | 'staff';
  reason?: string;
  now?: Date;
}) {
  const { db, swapId, actorId, actorRole, reason } = params;
  const nowIso = (params.now ?? new Date()).toISOString();

  const { data: swapRow } = await db
    .from('swap_requests')
    .select('*')
    .eq('id', swapId)
    .maybeSingle();

  if (!swapRow) {
    return { ok: false as const, status: 404, error: 'Cover request not found.' };
  }
  if (swapRow.status !== 'pending') {
    return {
      ok: false as const,
      status: 400,
      error: `Cannot cancel cover request that is already ${swapRow.status}.`,
    };
  }
  if (actorRole !== 'admin' && swapRow.requester_id !== actorId) {
    return {
      ok: false as const,
      status: 403,
      error: 'Only the requester or Admin can cancel this cover request.',
    };
  }

  const trimmedReason = reason?.trim() || null;
  await db
    .from('swap_requests')
    .update({
      status: 'cancelled',
      responded_at: nowIso,
      resolved_by: actorId,
      admin_action_reason: actorRole === 'admin' ? (trimmedReason ?? 'Cancelled by Admin') : null,
    })
    .eq('id', swapRow.id);

  if (actorRole === 'admin') {
    await db.from('audit_log').insert({
      actor_id: actorId,
      action: 'swap_cancelled',
      entity_type: 'swap_requests',
      entity_id: swapRow.id,
      details: {
        requesterId: swapRow.requester_id,
        shiftDate: swapRow.shift_date,
        shiftCode: swapRow.shift_code,
        reason: trimmedReason ?? 'Cancelled by Admin',
      },
    });
  }

  const targets = resolveEffectiveTargetList(toSwapRequestEntity(swapRow));
  const notifyUsers = Array.from(new Set([swapRow.requester_id, ...targets])).filter(
    (uid) => uid !== actorId,
  );
  if (notifyUsers.length > 0) {
    await db.from('notifications').insert(
      notifyUsers.map((uid) => ({
        user_id: uid,
        type: 'swap_cancelled',
        title: `Cover Request Cancelled · Shift ${swapRow.shift_code}`,
        body:
          actorRole === 'admin'
            ? `Admin cancelled the cover request for ${swapRow.shift_date} (${trimmedReason ?? 'Cancelled'}).`
            : `Cover request for ${swapRow.shift_date} (Shift ${swapRow.shift_code}) was cancelled by the requester.`,
      })),
    );
  }

  return { ok: true as const, swapId: swapRow.id };
}

export async function adminForceAssignSwapAction(params: {
  db: SupabaseClient<Database>;
  scheduleId: string;
  coverStaffId: string;
  adminId: string;
  reason: string;
  swapId?: string;
  now?: Date;
}) {
  const { db, scheduleId, coverStaffId, adminId, reason, swapId } = params;
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const trimmedReason = reason.trim();

  if (trimmedReason.length < 3) {
    return {
      ok: false as const,
      status: 400,
      error: 'Provide a clear reason (at least 3 characters) to force-assign.',
    };
  }

  const { data: targetSlot } = await db
    .from('schedule')
    .select('*')
    .eq('id', scheduleId)
    .maybeSingle();

  if (!targetSlot) {
    return { ok: false as const, status: 404, error: 'Schedule slot not found.' };
  }

  const assignLockCheck = await assertDatesUnlocked(db, [targetSlot.shift_date]);
  if (!assignLockCheck.ok) {
    return { ok: false as const, status: assignLockCheck.status, error: assignLockCheck.error };
  }
  if (targetSlot.is_friday_closed) {
    return { ok: false as const, status: 400, error: 'Cannot assign staff on closed Fridays.' };
  }
  if (targetSlot.split_group_id) {
    return {
      ok: false as const,
      status: 400,
      error:
        'This slot is part of a Split Absent Cover. Edit or clear the Split Cover plan in Schedule first.',
    };
  }
  if (targetSlot.status !== 'scheduled') {
    return {
      ok: false as const,
      status: 400,
      error: `Only scheduled shifts can be reassigned (${targetSlot.status}).`,
    };
  }
  if (targetSlot.assigned_staff_id === coverStaffId) {
    return {
      ok: false as const,
      status: 400,
      error: 'Selected staff member is already assigned to this shift.',
    };
  }

  const [daySlotsRes, coverUserRes] = await Promise.all([
    db.from('schedule').select('*').eq('shift_date', targetSlot.shift_date),
    db.from('users').select('id, name, active').eq('id', coverStaffId).maybeSingle(),
  ]);

  if (!coverUserRes.data || !coverUserRes.data.active) {
    return {
      ok: false as const,
      status: 404,
      error: 'Covering staff member not found or inactive.',
    };
  }

  const conflict = hasScheduleOverlapConflict({
    candidateStaffId: coverStaffId,
    targetDate: targetSlot.shift_date,
    targetShiftCode: targetSlot.shift_code as ShiftCode,
    daySlots: (daySlotsRes.data ?? []).map(toSwapScheduleSlot),
  });
  if (conflict.hasConflict) {
    return {
      ok: false as const,
      status: 400,
      error: conflict.conflictReason ?? 'Schedule overlap conflict prevents force-assign.',
    };
  }

  const previousOwnerId = targetSlot.assigned_staff_id;
  const originalOwnerId = targetSlot.original_staff_id ?? previousOwnerId;
  const shiftMinutes = SHIFT_WINDOWS[targetSlot.shift_code as ShiftCode].durationHours * 60;

  let resolvedSwapId = swapId ?? null;
  if (resolvedSwapId) {
    await db
      .from('swap_requests')
      .update({
        status: 'accepted',
        accepted_by_id: coverStaffId,
        resolved_by: adminId,
        admin_action_reason: trimmedReason,
        responded_at: nowIso,
      })
      .eq('id', resolvedSwapId);
  } else if (previousOwnerId) {
    const { data: insertedSwap } = await db
      .from('swap_requests')
      .insert({
        requester_id: previousOwnerId,
        target_staff_id: coverStaffId,
        target_staff_ids: [coverStaffId],
        accepted_by_id: coverStaffId,
        resolved_by: adminId,
        admin_action_reason: trimmedReason,
        schedule_id: targetSlot.id,
        shift_date: targetSlot.shift_date,
        shift_code: targetSlot.shift_code,
        reason: trimmedReason,
        status: 'accepted',
        responded_at: nowIso,
      })
      .select('id')
      .single();
    resolvedSwapId = insertedSwap?.id ?? null;
  }

  // Cancel any remaining open pending requests on this same slot
  await db
    .from('swap_requests')
    .update({
      status: 'cancelled',
      resolved_by: adminId,
      admin_action_reason: `Superseded by Admin force-assign (${trimmedReason})`,
      responded_at: nowIso,
    })
    .eq('schedule_id', targetSlot.id)
    .eq('status', 'pending');

  await db
    .from('schedule')
    .update({
      assigned_staff_id: coverStaffId,
      original_staff_id: originalOwnerId,
      note: `Admin force-assigned ${coverUserRes.data.name.split(' ')[0]}: ${trimmedReason}`,
      updated_at: nowIso,
    })
    .eq('id', targetSlot.id);

  if (previousOwnerId && previousOwnerId !== coverStaffId) {
    await db.from('ledger_entries').insert({
      from_staff_id: previousOwnerId,
      to_staff_id: coverStaffId,
      minutes: shiftMinutes,
      entry_date: targetSlot.shift_date,
      reason: `Admin force-assign cover Shift ${targetSlot.shift_code} (${trimmedReason})`,
      source: 'swap',
      schedule_id: targetSlot.id,
      swap_request_id: resolvedSwapId,
      created_by: adminId,
    });
  }

  const coverFirst = coverUserRes.data.name.split(' ')[0];
  let prevFirst = 'Unassigned';
  if (previousOwnerId) {
    const { data: prevUser } = await db
      .from('staff_public_profiles')
      .select('name')
      .eq('id', previousOwnerId)
      .maybeSingle();
    prevFirst = prevUser?.name.split(' ')[0] ?? 'Colleague';
  }

  await db.from('team_activity_feed').insert({
    actor_id: coverStaffId,
    actor_name: coverUserRes.data.name,
    event_type: 'swap_accepted',
    shift_date: targetSlot.shift_date,
    shift_code: targetSlot.shift_code,
    summary: `Admin assigned ${coverFirst} to Shift ${targetSlot.shift_code}`,
    detail: previousOwnerId
      ? `Covering for ${prevFirst} (${Math.round(shiftMinutes / 60)}h swap · ${trimmedReason})`
      : trimmedReason,
    tone: 'swapped',
  });

  await db.from('audit_log').insert({
    actor_id: adminId,
    action: 'swap_force_assigned',
    entity_type: 'schedule',
    entity_id: targetSlot.id,
    details: {
      swapRequestId: resolvedSwapId,
      previousOwnerId,
      coverStaffId,
      shiftDate: targetSlot.shift_date,
      shiftCode: targetSlot.shift_code,
      reason: trimmedReason,
      minutes: shiftMinutes,
    },
  });

  const notificationsToSend = [
    {
      user_id: coverStaffId,
      type: 'swap_force_assigned',
      title: `Assigned Shift ${targetSlot.shift_code} (${targetSlot.shift_date})`,
      body: `Admin force-assigned you to cover ${targetSlot.shift_date} Shift ${targetSlot.shift_code} (${trimmedReason}).`,
    },
  ];
  if (previousOwnerId) {
    notificationsToSend.push({
      user_id: previousOwnerId,
      type: 'swap_force_assigned',
      title: `Shift ${targetSlot.shift_code} Reassigned by Admin`,
      body: `${coverFirst} was assigned to cover your ${targetSlot.shift_date} Shift ${targetSlot.shift_code} (${trimmedReason}).`,
    });
  }
  await db.from('notifications').insert(notificationsToSend);

  return {
    ok: true as const,
    scheduleId: targetSlot.id,
    swapId: resolvedSwapId,
    coverStaffId,
    ledgerMinutes: previousOwnerId ? shiftMinutes : 0,
  };
}
