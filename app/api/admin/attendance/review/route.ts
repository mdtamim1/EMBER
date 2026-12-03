import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import { applyVerifiedCheckInShiftState } from '@/server/shifts';
import { toDhakaDateKey } from '@/server/time';

const reviewSchema = z.object({
  attendanceId: z.string().uuid(),
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(300).optional(),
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

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid review payload.' }, { status: 400 });
  }

  const { attendanceId, decision, note } = parsed.data;
  const db = await getAdminOrSessionClient();
  const nowIso = new Date().toISOString();

  const { data: existing, error: fetchErr } = await db
    .from('attendance')
    .select('*')
    .eq('id', attendanceId)
    .single();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: 'Attendance record not found.' }, { status: 404 });
  }

  const { error: updateErr } = await db
    .from('attendance')
    .update({
      status: decision,
      approved_by: auth.session.userId,
      approved_at: nowIso,
      notes: note?.trim() ? note.trim() : existing.notes,
    })
    .eq('id', attendanceId);

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  if (decision === 'approved') {
    const { data: targetSlot } = await db
      .from('schedule')
      .select('*')
      .eq('id', existing.schedule_id)
      .maybeSingle();

    if (targetSlot && targetSlot.status === 'scheduled') {
      const checkInDate = new Date(existing.check_in_time);
      const [{ data: todaySlots }, { data: staffProfile }] = await Promise.all([
        db.from('schedule').select('*').eq('shift_date', targetSlot.shift_date),
        db.from('staff_public_profiles').select('name').eq('id', existing.staff_id).maybeSingle(),
      ]);

      await applyVerifiedCheckInShiftState({
        db,
        staffId: existing.staff_id,
        staffName: staffProfile?.name ?? 'Staff',
        attendanceId,
        targetSchedule: targetSlot,
        allTodaySchedules: todaySlots ?? [],
        serverNow: checkInDate,
        matchScore: existing.match_score ?? 0,
      }).catch(async () => {
        await db
          .from('schedule')
          .update({
            status: 'on_duty',
            actual_start_at: existing.check_in_time,
            updated_at: nowIso,
          })
          .eq('id', existing.schedule_id);
      });

      // Ensure review decision remains marked as approved by this Admin
      await db
        .from('attendance')
        .update({
          status: 'approved',
          approved_by: auth.session.userId,
          approved_at: nowIso,
        })
        .eq('id', attendanceId);
    } else if (targetSlot && targetSlot.shift_date === toDhakaDateKey(new Date())) {
      await db.from('schedule').update({ updated_at: nowIso }).eq('id', existing.schedule_id);
    }
  }

  await db.from('audit_log').insert({
    actor_id: auth.session.userId,
    action: `attendance_${decision}`,
    entity_type: 'attendance',
    entity_id: attendanceId,
    details: { staffId: existing.staff_id, isManualReview: existing.is_manual_review, note },
  });

  await db.from('notifications').insert({
    user_id: existing.staff_id,
    type: `attendance_${decision}`,
    title: decision === 'approved' ? 'Attendance Approved' : 'Attendance Rejected',
    body:
      decision === 'approved'
        ? 'Your manual check-in photo was approved by the Shop Owner.'
        : note?.trim() || 'Your check-in photo was rejected. Contact the Shop Owner or rescan.',
  });

  return NextResponse.json({ ok: true, attendanceId, decision });
}
