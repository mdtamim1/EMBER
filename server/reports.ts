import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildMonthlyAccountingReport,
  getMonthDateBounds,
  isValidMonthKey,
  type MonthlyAccountingReport,
} from '@/features/reports/monthly';
import { formatMinutesAsDuration } from '@/lib/utils';
import { dispatchNotificationWithPush } from '@/server/notifications';
import type { Database, Json } from '@/types/database';

type ClosureRow = Database['public']['Tables']['monthly_closures']['Row'];

export async function getMonthClosureState(
  db: SupabaseClient<Database>,
  monthKey: string,
): Promise<{ isLocked: boolean; closure: ClosureRow | null }> {
  if (!isValidMonthKey(monthKey)) {
    return { isLocked: false, closure: null };
  }

  const { data, error } = await db
    .from('monthly_closures')
    .select('*')
    .eq('month_key', monthKey)
    .maybeSingle();

  if (error || !data) {
    return { isLocked: false, closure: null };
  }

  return {
    isLocked: Boolean(data.is_locked),
    closure: data,
  };
}

export async function assertDatesUnlocked(
  db: SupabaseClient<Database>,
  dateKeys: string[],
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const uniqueMonths = Array.from(
    new Set(dateKeys.map((d) => d.slice(0, 7)).filter((m) => isValidMonthKey(m))),
  );
  if (uniqueMonths.length === 0) {
    return { ok: true };
  }

  const { data, error } = await db
    .from('monthly_closures')
    .select('month_key, is_locked')
    .in('month_key', uniqueMonths)
    .eq('is_locked', true);

  if (error || !data || data.length === 0) {
    return { ok: true };
  }

  const lockedMonth = data[0].month_key;
  return {
    ok: false,
    status: 423,
    error: `Month ${lockedMonth} is locked closed. Reopen it with a logged audit reason in Monthly Reports before modifying records.`,
  };
}

export async function loadMonthlyAccountingSnapshot(
  db: SupabaseClient<Database>,
  monthKey: string,
  now: Date = new Date(),
): Promise<{ report: MonthlyAccountingReport; closure: ClosureRow | null }> {
  const bounds = getMonthDateBounds(monthKey);

  const [usersRes, scheduleRes, ledgerRes, closureRes] = await Promise.all([
    db.from('users').select('id, name, role, active').order('name'),
    db
      .from('schedule')
      .select(
        'id, shift_date, shift_code, assigned_staff_id, status, is_friday_closed, actual_start_at, actual_end_at, is_late, late_minutes',
      )
      .gte('shift_date', bounds.start)
      .lte('shift_date', bounds.end)
      .order('shift_date', { ascending: true }),
    db
      .from('ledger_entries')
      .select('id, from_staff_id, to_staff_id, minutes, entry_date, reason, source, created_at')
      .gte('entry_date', bounds.start)
      .lte('entry_date', bounds.end)
      .order('entry_date', { ascending: true }),
    db.from('monthly_closures').select('*').eq('month_key', monthKey).maybeSingle(),
  ]);

  const report = buildMonthlyAccountingReport({
    monthKey,
    staffUsers: usersRes.data ?? [],
    schedule: scheduleRes.data ?? [],
    ledgerEntries: ledgerRes.data ?? [],
    now,
  });

  return {
    report,
    closure: closureRes.error ? null : (closureRes.data ?? null),
  };
}

export async function lockOrUnlockMonthAction(params: {
  db: SupabaseClient<Database>;
  monthKey: string;
  action: 'lock' | 'unlock';
  adminId: string;
  reason: string;
  now?: Date;
}) {
  const { db, monthKey, action, adminId, reason } = params;
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const trimmedReason = reason.trim();

  if (!isValidMonthKey(monthKey)) {
    return { ok: false as const, status: 400, error: 'Invalid monthKey (expected YYYY-MM).' };
  }
  if (trimmedReason.length < 3) {
    return {
      ok: false as const,
      status: 400,
      error: 'Provide a clear audit reason (min 3 characters).',
    };
  }

  const { report } = await loadMonthlyAccountingSnapshot(db, monthKey, now);

  if (action === 'lock') {
    const { data, error } = await db
      .from('monthly_closures')
      .upsert(
        {
          month_key: monthKey,
          is_locked: true,
          locked_by: adminId,
          locked_at: nowIso,
          lock_reason: trimmedReason,
          snapshot_json: report as unknown as NonNullable<Json>,
          updated_at: nowIso,
        },
        { onConflict: 'month_key' },
      )
      .select('*')
      .single();

    if (error) {
      return { ok: false as const, status: 500, error: error.message };
    }

    await db.from('audit_log').insert({
      actor_id: adminId,
      action: 'month_closed',
      entity_type: 'monthly_closures',
      entity_id: monthKey,
      details: {
        monthKey,
        reason: trimmedReason,
        totalShiftsWorked: report.totalShiftsWorked,
        totalWorkedMinutes: report.totalWorkedMinutes,
      },
    });

    return { ok: true as const, closure: data, report };
  }

  const { data: existing } = await db
    .from('monthly_closures')
    .select('lock_reason')
    .eq('month_key', monthKey)
    .maybeSingle();

  const { data, error } = await db
    .from('monthly_closures')
    .upsert(
      {
        month_key: monthKey,
        is_locked: false,
        lock_reason: existing?.lock_reason ?? 'Previously locked',
        unlocked_by: adminId,
        unlocked_at: nowIso,
        unlock_reason: trimmedReason,
        updated_at: nowIso,
      },
      { onConflict: 'month_key' },
    )
    .select('*')
    .single();

  if (error) {
    return { ok: false as const, status: 500, error: error.message };
  }

  await db.from('audit_log').insert({
    actor_id: adminId,
    action: 'month_reopened',
    entity_type: 'monthly_closures',
    entity_id: monthKey,
    details: { monthKey, reason: trimmedReason },
  });

  return { ok: true as const, closure: data, report };
}

export async function publishMonthlySummaryNotificationsAction(params: {
  db: SupabaseClient<Database>;
  monthKey: string;
  adminId: string;
  now?: Date;
}) {
  const { db, monthKey, adminId, now = new Date() } = params;
  if (!isValidMonthKey(monthKey)) {
    return { ok: false as const, status: 400, error: 'Invalid monthKey (expected YYYY-MM).' };
  }

  const { report } = await loadMonthlyAccountingSnapshot(db, monthKey, now);
  const activeStaffRows = report.staffRows.filter((r) => r.active && r.role === 'staff');

  await Promise.all(
    activeStaffRows.map((row) => {
      const netFormatted =
        row.netBalanceMinutes === 0
          ? 'Settled (0m)'
          : `${row.netBalanceMinutes > 0 ? '+' : '-'}${formatMinutesAsDuration(Math.abs(row.netBalanceMinutes))}`;

      return dispatchNotificationWithPush({
        db,
        userId: row.staffId,
        type: 'monthly_summary',
        title: `${monthKey} Monthly Accounting Summary Ready`,
        body: `${row.shiftsWorked} shifts · ${formatMinutesAsDuration(row.totalWorkedMinutes)} worked · ${row.lateCount} late · Net balance: ${netFormatted}. Download your PDF inside My Hours.`,
        url: '/staff',
        payload: {
          monthKey,
          shiftsWorked: row.shiftsWorked,
          totalWorkedMinutes: row.totalWorkedMinutes,
          netBalanceMinutes: row.netBalanceMinutes,
        },
      });
    }),
  );

  await db.from('audit_log').insert({
    actor_id: adminId,
    action: 'monthly_summaries_published',
    entity_type: 'monthly_closures',
    entity_id: monthKey,
    details: {
      monthKey,
      recipientsCount: activeStaffRows.length,
    },
  });

  return {
    ok: true as const,
    notifiedCount: activeStaffRows.length,
    report,
  };
}
