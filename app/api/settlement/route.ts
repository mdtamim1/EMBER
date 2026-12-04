import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  buildSpreadsheetUrl,
  nonNegativeBdt,
  parseSpreadsheetId,
  roundBdt,
} from '@/features/settlement';
import { getAdminOrSessionClient } from '@/server/attendance-service';
import { requireApiAuth } from '@/server/auth';
import {
  loadAdminGoogleSheetsSyncStatus,
  syncSettlementMonthToGoogleSheet,
} from '@/server/google-sheets-sync';
import { loadMoneySettlementWorkspace } from '@/server/settlement';
import { toDhakaDateKey } from '@/server/time';
import type { Database, UserRole } from '@/types';

export const dynamic = 'force-dynamic';

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/, 'Use YYYY-MM-DD date format.');
const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM format.');
const nonNegMoney = z.number().finite().min(0).max(100_000_000);
const posMoney = z.number().finite().positive().max(100_000_000);
const payoutTypeSchema = z.enum(['advance', 'salary', 'daily_allowance', 'bonus', 'other']);

const inlinePayoutSchema = z
  .object({
    employeeId: z.string().uuid().optional(),
    staffId: z.string().uuid().optional(),
    amountBdt: posMoney,
    payoutType: payoutTypeSchema,
    notes: z.string().trim().max(240).default(''),
  })
  .refine((v) => Boolean(v.employeeId || v.staffId), {
    message: 'Select a shop employee.',
  });

const settlementActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upsert_daily'),
    settlementDate: dateKeySchema,
    cashInBdt: nonNegMoney,
    openingCashOverrideBdt: nonNegMoney.nullable().optional(),
    bazarBdt: nonNegMoney,
    dailyUtilityBdt: nonNegMoney,
    waterBillBdt: nonNegMoney,
    electricityBillBdt: nonNegMoney,
    shopRentBdt: nonNegMoney,
    employMiscBdt: nonNegMoney,
    todaySavingsBdt: nonNegMoney,
    notes: z.string().trim().max(500).default(''),
    billNotes: z.string().trim().max(300).default(''),
    markVerified: z.boolean().optional(),
    inlinePayout: inlinePayoutSchema.nullable().optional(),
  }),
  z.object({
    action: z.literal('update_utility_bill'),
    settlementDate: dateKeySchema,
    dailyUtilityBdt: nonNegMoney.optional(),
    waterBillBdt: nonNegMoney.optional(),
    electricityBillBdt: nonNegMoney.optional(),
    shopRentBdt: nonNegMoney.optional(),
    billNotes: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal('record_staff_payout'),
    payoutDate: dateKeySchema,
    employeeId: z.string().uuid().optional(),
    staffId: z.string().uuid().optional(),
    amountBdt: posMoney,
    payoutType: payoutTypeSchema,
    notes: z.string().trim().max(240).default(''),
  }),
  z.object({
    action: z.literal('create_shop_employee'),
    name: z.string().trim().min(2, 'Enter employee name.').max(80),
    phone: z.string().trim().max(30).default(''),
    designation: z
      .string()
      .trim()
      .min(2, 'Enter role or designation.')
      .max(60)
      .default('Shop Worker'),
    monthlyBaseSalaryBdt: nonNegMoney.default(0),
  }),
  z.object({
    action: z.literal('update_shop_employee'),
    employeeId: z.string().uuid(),
    name: z.string().trim().min(2).max(80).optional(),
    phone: z.string().trim().max(30).optional(),
    designation: z.string().trim().min(2).max(60).optional(),
    monthlyBaseSalaryBdt: nonNegMoney.optional(),
    active: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('update_staff_payout'),
    payoutId: z.string().uuid(),
    payoutDate: dateKeySchema.optional(),
    amountBdt: posMoney,
    payoutType: payoutTypeSchema,
    notes: z.string().trim().max(240).default(''),
  }),
  z.object({
    action: z.literal('delete_staff_payout'),
    payoutId: z.string().uuid(),
    reason: z.string().trim().min(2).max(240).default('Admin correction'),
  }),
  z.object({
    action: z.literal('verify_settlement_day'),
    settlementDate: dateKeySchema,
    verified: z.boolean(),
  }),
  z.object({
    action: z.literal('delete_settlement_day'),
    settlementDate: dateKeySchema,
    reason: z.string().trim().min(2).max(240).default('Removed erroneous row'),
  }),
  z.object({
    action: z.literal('set_staff_salary_and_access'),
    staffId: z.string().uuid(),
    monthlyBaseSalaryBdt: nonNegMoney.optional(),
    canEnterDailySettlement: z.boolean().optional(),
  }),
  z.object({
    action: z.literal('configure_google_sheets'),
    spreadsheetInput: z.string().trim().min(5, 'Paste Google Spreadsheet link or ID.').max(500),
    webhookUrl: z.string().trim().max(500).default(''),
    serviceAccountJson: z.string().trim().max(25_000).optional(),
    clearServiceAccount: z.boolean().optional(),
    enabled: z.boolean(),
    regenerateSecret: z.boolean().optional(),
    syncMonths: z.array(monthKeySchema).max(12).optional(),
  }),
  z.object({
    action: z.literal('sync_google_sheet_month'),
    monthKeys: z.array(monthKeySchema).min(1).max(12),
  }),
]);

function isStaffRegularAllowedPayoutType(payoutType: z.infer<typeof payoutTypeSchema>): boolean {
  return payoutType === 'advance' || payoutType === 'daily_allowance' || payoutType === 'other';
}

async function insertRecipientPayout(
  db: SupabaseClient<Database>,
  params: {
    actorId: string;
    actorRole: UserRole;
    payoutDate: string;
    settlementId?: string;
    employeeId?: string;
    staffId?: string;
    amountBdt: number;
    payoutType: z.infer<typeof payoutTypeSchema>;
    notes: string;
  },
): Promise<{ ok: true; payoutId: string } | { ok: false; status: number; error: string }> {
  let targetName = '';
  let notifyUserId: string | null = null;

  if (params.employeeId) {
    const { data: emp } = await db
      .from('shop_employees')
      .select('id, name')
      .eq('id', params.employeeId)
      .maybeSingle();
    if (!emp) {
      return { ok: false, status: 404, error: 'Selected shop employee was not found.' };
    }
    targetName = emp.name;
  } else if (params.staffId) {
    const { data: staff } = await db
      .from('staff_public_profiles')
      .select('id, name')
      .eq('id', params.staffId)
      .maybeSingle();
    if (!staff) {
      return { ok: false, status: 404, error: 'Selected recipient was not found.' };
    }
    targetName = staff.name;
    notifyUserId = staff.id;
  } else {
    return { ok: false, status: 400, error: 'Select a shop employee for this payout.' };
  }

  const amount = roundBdt(params.amountBdt);
  const { data: payoutRow, error: insertErr } = await db
    .from('money_staff_payouts')
    .insert({
      ...(params.settlementId ? { settlement_id: params.settlementId } : {}),
      payout_date: params.payoutDate,
      month_key: params.payoutDate.slice(0, 7),
      employee_id: params.employeeId ?? null,
      staff_id: params.staffId ?? null,
      amount_bdt: amount,
      payout_type: params.payoutType,
      notes: params.notes,
      created_by: params.actorId,
    })
    .select('*')
    .single();

  if (insertErr || !payoutRow) {
    return {
      ok: false,
      status: 500,
      error: insertErr?.message ?? 'Could not record payout.',
    };
  }

  const tasks: PromiseLike<unknown>[] = [
    db.from('audit_log').insert({
      actor_id: params.actorId,
      action: params.employeeId ? 'employee_payout_recorded' : 'staff_payout_recorded',
      entity_type: 'money_staff_payouts',
      entity_id: payoutRow.id,
      details: {
        employeeId: params.employeeId ?? null,
        staffId: params.staffId ?? null,
        recipientName: targetName,
        payoutDate: params.payoutDate,
        amountBdt: amount,
        payoutType: params.payoutType,
        notes: params.notes,
        actorRole: params.actorRole,
      },
    }),
  ];

  if (notifyUserId) {
    tasks.push(
      db.from('notifications').insert({
        user_id: notifyUserId,
        type: 'settlement_payout',
        title:
          params.payoutType === 'salary'
            ? 'Salary Payment Recorded'
            : `Shop Cash Recorded (${params.payoutType.replace(/_/g, ' ')})`,
        body: `৳${amount} added to your Oida Oiday account on ${params.payoutDate}${params.notes ? `: ${params.notes}` : '.'}`,
      }),
    );
  }

  await Promise.all(tasks);
  return { ok: true, payoutId: payoutRow.id };
}

function resolveRequestedMonthAndYear(
  url: URL,
  todayDhaka: string,
): { monthKey: string; year: number } {
  const rawMonth = url.searchParams.get('month');
  const rawYear = url.searchParams.get('year');
  const monthKey =
    rawMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : todayDhaka.slice(0, 7);
  const parsedYear = rawYear
    ? Number.parseInt(rawYear, 10)
    : Number.parseInt(monthKey.slice(0, 4), 10);
  const year =
    Number.isFinite(parsedYear) && parsedYear >= 2020 && parsedYear <= 2099
      ? parsedYear
      : Number.parseInt(todayDhaka.slice(0, 4), 10);
  return { monthKey, year };
}

export async function GET(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const todayDhaka = toDhakaDateKey(new Date());
  const { monthKey, year } = resolveRequestedMonthAndYear(new URL(request.url), todayDhaka);
  const db = await getAdminOrSessionClient();

  const workspace = await loadMoneySettlementWorkspace(db, {
    viewerId: auth.session.userId,
    viewerRole: auth.session.role,
    canEnterDailySettlement: Boolean(auth.session.profile.can_enter_daily_settlement),
    monthKey,
    year,
    todayDhaka,
  });

  return NextResponse.json({ ok: true, workspace });
}

export async function POST(request: Request) {
  const auth = await requireApiAuth();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = settlementActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid settlement request.' },
      { status: 400 },
    );
  }

  const payload = parsed.data;
  const db = await getAdminOrSessionClient();
  const isAdmin = auth.session.role === 'admin';
  const hasStaffDelegation = Boolean(auth.session.profile.can_enter_daily_settlement);
  const todayDhaka = toDhakaDateKey(new Date());

  const assertStaffCanWriteDate = async (
    targetDate: string,
    opts?: { allowBillEditOnly?: boolean },
  ): Promise<{ ok: true } | { ok: false; error: string; status: number }> => {
    if (isAdmin) return { ok: true };
    if (!hasStaffDelegation) {
      return {
        ok: false,
        status: 403,
        error:
          'Money Settlement is in read-only View Mode. Ask Shop Owner for daily entry permission.',
      };
    }
    if (targetDate !== todayDhaka) {
      return {
        ok: false,
        status: 403,
        error: `Staff access allows editing today (${todayDhaka}) only. Previous/other dates are locked.`,
      };
    }
    const { data: existingRow } = await db
      .from('daily_money_settlements')
      .select('id, is_admin_verified')
      .eq('settlement_date', targetDate)
      .maybeSingle();

    if (existingRow?.is_admin_verified) {
      return {
        ok: false,
        status: 403,
        error: opts?.allowBillEditOnly
          ? 'Today’s bills are already verified and locked by Shop Owner.'
          : 'Today’s settlement is already verified and locked by Shop Owner.',
      };
    }
    return { ok: true };
  };

  if (payload.action === 'upsert_daily') {
    const access = await assertStaffCanWriteDate(payload.settlementDate);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    if (!isAdmin) {
      if (payload.openingCashOverrideBdt !== undefined && payload.openingCashOverrideBdt !== null) {
        return NextResponse.json(
          { error: 'Only Shop Owner can override opening cash carry-over.' },
          { status: 403 },
        );
      }
      if (payload.markVerified) {
        return NextResponse.json(
          { error: 'Only Shop Owner can mark a settlement verified.' },
          { status: 403 },
        );
      }
      if (
        payload.inlinePayout &&
        !isStaffRegularAllowedPayoutType(payload.inlinePayout.payoutType)
      ) {
        return NextResponse.json(
          { error: 'Month-end salary or bonus payouts require Shop Owner access.' },
          { status: 403 },
        );
      }
    }

    const { data: existing } = await db
      .from('daily_money_settlements')
      .select('*')
      .eq('settlement_date', payload.settlementDate)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const recordValues = {
      settlement_date: payload.settlementDate,
      month_key: payload.settlementDate.slice(0, 7),
      cash_in_bdt: nonNegativeBdt(payload.cashInBdt),
      opening_cash_override_bdt:
        isAdmin && payload.openingCashOverrideBdt !== undefined
          ? payload.openingCashOverrideBdt === null
            ? null
            : nonNegativeBdt(payload.openingCashOverrideBdt)
          : (existing?.opening_cash_override_bdt ?? null),
      bazar_bdt: nonNegativeBdt(payload.bazarBdt),
      daily_utility_bdt: nonNegativeBdt(payload.dailyUtilityBdt),
      water_bill_bdt: nonNegativeBdt(payload.waterBillBdt),
      electricity_bill_bdt: nonNegativeBdt(payload.electricityBillBdt),
      shop_rent_bdt: nonNegativeBdt(payload.shopRentBdt),
      employ_misc_bdt: nonNegativeBdt(payload.employMiscBdt),
      today_savings_bdt: nonNegativeBdt(payload.todaySavingsBdt),
      notes: payload.notes,
      bill_notes: payload.billNotes,
      entered_by_role: isAdmin ? 'admin' : 'staff',
      is_admin_verified: isAdmin
        ? (payload.markVerified ?? existing?.is_admin_verified ?? false)
        : false,
      verified_by:
        isAdmin && (payload.markVerified ?? existing?.is_admin_verified)
          ? auth.session.userId
          : null,
      verified_at:
        isAdmin && (payload.markVerified ?? existing?.is_admin_verified)
          ? (existing?.verified_at ?? nowIso)
          : null,
      created_by: existing?.created_by ?? auth.session.userId,
      updated_by: auth.session.userId,
    };

    const { data: savedRow, error: upsertErr } = await db
      .from('daily_money_settlements')
      .upsert(recordValues, { onConflict: 'settlement_date' })
      .select('*')
      .single();

    if (upsertErr || !savedRow) {
      return NextResponse.json(
        { error: upsertErr?.message ?? 'Could not save daily settlement.' },
        { status: 500 },
      );
    }

    if (payload.inlinePayout) {
      const payoutRes = await insertRecipientPayout(db, {
        actorId: auth.session.userId,
        actorRole: auth.session.role,
        payoutDate: payload.settlementDate,
        settlementId: savedRow.id,
        employeeId: payload.inlinePayout.employeeId,
        staffId: payload.inlinePayout.staffId,
        amountBdt: payload.inlinePayout.amountBdt,
        payoutType: payload.inlinePayout.payoutType,
        notes: payload.inlinePayout.notes,
      });
      if (!payoutRes.ok) {
        return NextResponse.json({ error: payoutRes.error }, { status: payoutRes.status });
      }
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: existing ? 'settlement_day_updated' : 'settlement_day_created',
      entity_type: 'daily_money_settlements',
      entity_id: savedRow.id,
      details: {
        settlementDate: payload.settlementDate,
        actorRole: auth.session.role,
        before: existing
          ? {
              cashInBdt: existing.cash_in_bdt,
              bazarBdt: existing.bazar_bdt,
              utilityTotalBdt: existing.utility_total_bdt,
              employTotalBdt: existing.employ_total_bdt,
              todaySavingsBdt: existing.today_savings_bdt,
            }
          : null,
        after: {
          cashInBdt: savedRow.cash_in_bdt,
          bazarBdt: savedRow.bazar_bdt,
          dailyUtilityBdt: savedRow.daily_utility_bdt,
          waterBillBdt: savedRow.water_bill_bdt,
          electricityBillBdt: savedRow.electricity_bill_bdt,
          shopRentBdt: savedRow.shop_rent_bdt,
          employMiscBdt: savedRow.employ_misc_bdt,
          todaySavingsBdt: savedRow.today_savings_bdt,
        },
      },
    });

    const sheetSync = await syncSettlementMonthToGoogleSheet(db, savedRow.month_key);
    return NextResponse.json({ ok: true, settlementId: savedRow.id, sheetSync });
  }

  if (payload.action === 'update_utility_bill') {
    const access = await assertStaffCanWriteDate(payload.settlementDate, {
      allowBillEditOnly: true,
    });
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const { data: existing } = await db
      .from('daily_money_settlements')
      .select('*')
      .eq('settlement_date', payload.settlementDate)
      .maybeSingle();

    const nextRow = {
      settlement_date: payload.settlementDate,
      month_key: payload.settlementDate.slice(0, 7),
      daily_utility_bdt:
        payload.dailyUtilityBdt !== undefined
          ? nonNegativeBdt(payload.dailyUtilityBdt)
          : (existing?.daily_utility_bdt ?? 0),
      water_bill_bdt:
        payload.waterBillBdt !== undefined
          ? nonNegativeBdt(payload.waterBillBdt)
          : (existing?.water_bill_bdt ?? 0),
      electricity_bill_bdt:
        payload.electricityBillBdt !== undefined
          ? nonNegativeBdt(payload.electricityBillBdt)
          : (existing?.electricity_bill_bdt ?? 0),
      shop_rent_bdt:
        payload.shopRentBdt !== undefined
          ? nonNegativeBdt(payload.shopRentBdt)
          : (existing?.shop_rent_bdt ?? 0),
      bill_notes:
        payload.billNotes !== undefined ? payload.billNotes : (existing?.bill_notes ?? ''),
      entered_by_role: existing?.entered_by_role ?? (isAdmin ? 'admin' : 'staff'),
      created_by: existing?.created_by ?? auth.session.userId,
      updated_by: auth.session.userId,
    };

    const { data: savedRow, error: billErr } = await db
      .from('daily_money_settlements')
      .upsert(nextRow, { onConflict: 'settlement_date' })
      .select('*')
      .single();

    if (billErr || !savedRow) {
      return NextResponse.json(
        { error: billErr?.message ?? 'Could not save utility bills.' },
        { status: 500 },
      );
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'utility_bill_updated',
      entity_type: 'daily_money_settlements',
      entity_id: savedRow.id,
      details: {
        settlementDate: payload.settlementDate,
        waterBillBdt: savedRow.water_bill_bdt,
        electricityBillBdt: savedRow.electricity_bill_bdt,
        shopRentBdt: savedRow.shop_rent_bdt,
        dailyUtilityBdt: savedRow.daily_utility_bdt,
        billNotes: savedRow.bill_notes,
      },
    });

    const sheetSync = await syncSettlementMonthToGoogleSheet(db, savedRow.month_key);
    return NextResponse.json({ ok: true, settlementId: savedRow.id, sheetSync });
  }

  if (payload.action === 'record_staff_payout') {
    const access = await assertStaffCanWriteDate(payload.payoutDate);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }
    if (!isAdmin && !isStaffRegularAllowedPayoutType(payload.payoutType)) {
      return NextResponse.json(
        { error: 'Month-end salary & bonus payouts require Shop Owner access.' },
        { status: 403 },
      );
    }

    const payoutRes = await insertRecipientPayout(db, {
      actorId: auth.session.userId,
      actorRole: auth.session.role,
      payoutDate: payload.payoutDate,
      employeeId: payload.employeeId,
      staffId: payload.staffId,
      amountBdt: payload.amountBdt,
      payoutType: payload.payoutType,
      notes: payload.notes,
    });
    if (!payoutRes.ok) {
      return NextResponse.json({ error: payoutRes.error }, { status: payoutRes.status });
    }

    const sheetSync = await syncSettlementMonthToGoogleSheet(db, payload.payoutDate.slice(0, 7));
    return NextResponse.json({ ok: true, payoutId: payoutRes.payoutId, sheetSync });
  }

  // Remaining management actions are strictly Admin-only
  if (!isAdmin) {
    return NextResponse.json({ error: 'Shop Owner access required.' }, { status: 403 });
  }

  if (payload.action === 'create_shop_employee') {
    const { data: created, error: createErr } = await db
      .from('shop_employees')
      .insert({
        name: payload.name,
        phone: payload.phone,
        designation: payload.designation,
        monthly_base_salary_bdt: nonNegativeBdt(payload.monthlyBaseSalaryBdt),
        active: true,
        created_by: auth.session.userId,
      })
      .select('*')
      .single();

    if (createErr || !created) {
      return NextResponse.json(
        { error: createErr?.message ?? 'Could not add shop employee.' },
        { status: 500 },
      );
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'shop_employee_created',
      entity_type: 'shop_employees',
      entity_id: created.id,
      details: {
        name: created.name,
        designation: created.designation,
        monthlyBaseSalaryBdt: created.monthly_base_salary_bdt,
      },
    });

    const sheetSync = await syncSettlementMonthToGoogleSheet(db, todayDhaka.slice(0, 7));
    return NextResponse.json({ ok: true, employee: created, sheetSync });
  }

  if (payload.action === 'update_shop_employee') {
    const patch: {
      name?: string;
      phone?: string;
      designation?: string;
      monthly_base_salary_bdt?: number;
      active?: boolean;
    } = {};

    if (payload.name !== undefined) patch.name = payload.name;
    if (payload.phone !== undefined) patch.phone = payload.phone;
    if (payload.designation !== undefined) patch.designation = payload.designation;
    if (payload.monthlyBaseSalaryBdt !== undefined) {
      patch.monthly_base_salary_bdt = nonNegativeBdt(payload.monthlyBaseSalaryBdt);
    }
    if (payload.active !== undefined) patch.active = payload.active;

    if (Object.keys(patch).length === 0) {
      return NextResponse.json(
        { error: 'No employee fields provided to update.' },
        { status: 400 },
      );
    }

    const { data: updated, error: updErr } = await db
      .from('shop_employees')
      .update(patch)
      .eq('id', payload.employeeId)
      .select('*')
      .maybeSingle();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: updErr?.message ?? 'Shop employee not found.' },
        { status: updErr ? 500 : 404 },
      );
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'shop_employee_updated',
      entity_type: 'shop_employees',
      entity_id: updated.id,
      details: {
        name: updated.name,
        ...patch,
      },
    });

    const sheetSync = await syncSettlementMonthToGoogleSheet(db, todayDhaka.slice(0, 7));
    return NextResponse.json({ ok: true, employee: updated, sheetSync });
  }

  if (payload.action === 'update_staff_payout') {
    const { data: before } = await db
      .from('money_staff_payouts')
      .select('*')
      .eq('id', payload.payoutId)
      .maybeSingle();

    if (!before) {
      return NextResponse.json({ error: 'Payout entry not found.' }, { status: 404 });
    }

    const nextDate = payload.payoutDate ?? before.payout_date;
    const { data: updated, error: updateErr } = await db
      .from('money_staff_payouts')
      .update({
        payout_date: nextDate,
        month_key: nextDate.slice(0, 7),
        amount_bdt: roundBdt(payload.amountBdt),
        payout_type: payload.payoutType,
        notes: payload.notes,
      })
      .eq('id', payload.payoutId)
      .select('*')
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: updateErr?.message ?? 'Could not update payout.' },
        { status: 500 },
      );
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'staff_payout_updated',
      entity_type: 'money_staff_payouts',
      entity_id: updated.id,
      details: {
        before: {
          payoutDate: before.payout_date,
          amountBdt: before.amount_bdt,
          payoutType: before.payout_type,
        },
        after: {
          payoutDate: updated.payout_date,
          amountBdt: updated.amount_bdt,
          payoutType: updated.payout_type,
        },
      },
    });

    const affectedMonths = Array.from(new Set([before.month_key, updated.month_key]));
    const syncResults = await Promise.all(
      affectedMonths.map((mk) => syncSettlementMonthToGoogleSheet(db, mk)),
    );
    return NextResponse.json({ ok: true, sheetSync: syncResults[0] });
  }

  if (payload.action === 'delete_staff_payout') {
    const { data: before } = await db
      .from('money_staff_payouts')
      .select('*')
      .eq('id', payload.payoutId)
      .maybeSingle();

    if (!before) {
      return NextResponse.json({ error: 'Payout entry not found.' }, { status: 404 });
    }

    const { error: deleteErr } = await db
      .from('money_staff_payouts')
      .delete()
      .eq('id', payload.payoutId);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'staff_payout_deleted',
      entity_type: 'money_staff_payouts',
      entity_id: payload.payoutId,
      details: {
        staffId: before.staff_id,
        payoutDate: before.payout_date,
        amountBdt: before.amount_bdt,
        payoutType: before.payout_type,
        reason: payload.reason,
      },
    });

    const sheetSync = await syncSettlementMonthToGoogleSheet(db, before.month_key);
    return NextResponse.json({ ok: true, sheetSync });
  }

  if (payload.action === 'verify_settlement_day') {
    const { data: updated, error: verifyErr } = await db
      .from('daily_money_settlements')
      .update({
        is_admin_verified: payload.verified,
        verified_by: payload.verified ? auth.session.userId : null,
        verified_at: payload.verified ? new Date().toISOString() : null,
        updated_by: auth.session.userId,
      })
      .eq('settlement_date', payload.settlementDate)
      .select('id, settlement_date, is_admin_verified')
      .maybeSingle();

    if (verifyErr || !updated) {
      return NextResponse.json(
        { error: verifyErr?.message ?? 'Settlement entry not found for verification.' },
        { status: 404 },
      );
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: payload.verified ? 'settlement_day_verified' : 'settlement_day_unverified',
      entity_type: 'daily_money_settlements',
      entity_id: updated.id,
      details: {
        settlementDate: payload.settlementDate,
        verified: payload.verified,
      },
    });

    const sheetSync = await syncSettlementMonthToGoogleSheet(
      db,
      payload.settlementDate.slice(0, 7),
    );
    return NextResponse.json({ ok: true, sheetSync });
  }

  if (payload.action === 'delete_settlement_day') {
    const { data: before } = await db
      .from('daily_money_settlements')
      .select('*')
      .eq('settlement_date', payload.settlementDate)
      .maybeSingle();

    if (!before) {
      return NextResponse.json({ error: 'Settlement row not found.' }, { status: 404 });
    }

    const { error: deleteErr } = await db
      .from('daily_money_settlements')
      .delete()
      .eq('id', before.id);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'settlement_day_deleted',
      entity_type: 'daily_money_settlements',
      entity_id: before.id,
      details: {
        settlementDate: payload.settlementDate,
        reason: payload.reason,
        snapshot: {
          cashInBdt: before.cash_in_bdt,
          bazarBdt: before.bazar_bdt,
          utilityTotalBdt: before.utility_total_bdt,
          employTotalBdt: before.employ_total_bdt,
          todaySavingsBdt: before.today_savings_bdt,
        },
      },
    });

    const sheetSync = await syncSettlementMonthToGoogleSheet(db, before.month_key);
    return NextResponse.json({ ok: true, sheetSync });
  }

  if (payload.action === 'configure_google_sheets') {
    const spreadsheetId = parseSpreadsheetId(payload.spreadsheetInput);
    if (!spreadsheetId) {
      return NextResponse.json(
        { error: 'Enter a valid Google Sheets URL or Spreadsheet ID.' },
        { status: 400 },
      );
    }

    if (payload.webhookUrl) {
      try {
        const parsedUrl = new URL(payload.webhookUrl);
        if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
          return NextResponse.json(
            { error: 'Apps Script Web App URL must start with https://.' },
            { status: 400 },
          );
        }
      } catch {
        return NextResponse.json(
          { error: 'Apps Script Web App URL is not a valid URL.' },
          { status: 400 },
        );
      }
    }

    const { data: existingCfg } = await db
      .from('google_sheets_sync_config')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    let nextServiceAccount = existingCfg?.service_account_json ?? '';
    if (payload.clearServiceAccount) {
      nextServiceAccount = '';
    } else if (payload.serviceAccountJson && payload.serviceAccountJson.length > 0) {
      try {
        const saParsed = JSON.parse(payload.serviceAccountJson) as {
          client_email?: unknown;
          private_key?: unknown;
        };
        if (typeof saParsed.client_email !== 'string' || typeof saParsed.private_key !== 'string') {
          return NextResponse.json(
            { error: 'Service Account JSON must contain client_email and private_key.' },
            { status: 400 },
          );
        }
        nextServiceAccount = payload.serviceAccountJson;
      } catch {
        return NextResponse.json(
          { error: 'Invalid Google Service Account JSON.' },
          { status: 400 },
        );
      }
    }

    const nextWebhook = payload.webhookUrl.trim();
    const hasConnector = Boolean(nextWebhook || nextServiceAccount.trim());
    if (payload.enabled && !hasConnector) {
      return NextResponse.json(
        {
          error:
            'Paste your Apps Script Web App URL (or Service Account JSON) before turning auto-sync on.',
        },
        { status: 400 },
      );
    }

    const nextSecret =
      payload.regenerateSecret || !existingCfg?.sync_secret
        ? crypto.randomBytes(24).toString('hex')
        : existingCfg.sync_secret;

    const { error: cfgErr } = await db.from('google_sheets_sync_config').upsert(
      {
        id: 1,
        enabled: payload.enabled,
        spreadsheet_id: spreadsheetId,
        spreadsheet_url: buildSpreadsheetUrl(spreadsheetId),
        webhook_url: nextWebhook,
        sync_secret: nextSecret,
        service_account_json: nextServiceAccount,
        last_sync_status: hasConnector ? 'ready' : 'not_configured',
        last_sync_error: '',
        updated_by: auth.session.userId,
      },
      { onConflict: 'id' },
    );

    if (cfgErr) {
      return NextResponse.json({ error: cfgErr.message }, { status: 500 });
    }

    await db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'google_sheets_sync_configured',
      entity_type: 'google_sheets_sync_config',
      entity_id: null,
      details: {
        spreadsheetId,
        enabled: payload.enabled,
        hasWebhook: Boolean(nextWebhook),
        hasServiceAccount: Boolean(nextServiceAccount.trim()),
      },
    });

    const syncResults =
      payload.enabled && payload.syncMonths && payload.syncMonths.length > 0
        ? await Promise.all(
            payload.syncMonths.map((mk) => syncSettlementMonthToGoogleSheet(db, mk)),
          )
        : [];

    const googleSheetsSync = await loadAdminGoogleSheetsSyncStatus(db);
    return NextResponse.json({ ok: true, googleSheetsSync, syncResults });
  }

  if (payload.action === 'sync_google_sheet_month') {
    const syncResults = await Promise.all(
      payload.monthKeys.map((mk) =>
        syncSettlementMonthToGoogleSheet(db, mk, { forceEvenIfDisabled: true }),
      ),
    );
    const googleSheetsSync = await loadAdminGoogleSheetsSyncStatus(db);
    return NextResponse.json({ ok: true, googleSheetsSync, syncResults });
  }

  // set_staff_salary_and_access
  const { data: targetUser } = await db
    .from('users')
    .select('id, name, role, monthly_base_salary_bdt, can_enter_daily_settlement')
    .eq('id', payload.staffId)
    .maybeSingle();

  if (!targetUser) {
    return NextResponse.json({ error: 'Staff member not found.' }, { status: 404 });
  }

  const updateFields: {
    monthly_base_salary_bdt?: number;
    can_enter_daily_settlement?: boolean;
  } = {};

  if (payload.monthlyBaseSalaryBdt !== undefined) {
    updateFields.monthly_base_salary_bdt = nonNegativeBdt(payload.monthlyBaseSalaryBdt);
  }
  if (payload.canEnterDailySettlement !== undefined) {
    updateFields.can_enter_daily_settlement = payload.canEnterDailySettlement;
  }

  if (Object.keys(updateFields).length === 0) {
    return NextResponse.json(
      { error: 'No permission or salary change specified.' },
      { status: 400 },
    );
  }

  const { error: userErr } = await db.from('users').update(updateFields).eq('id', payload.staffId);
  if (userErr) {
    return NextResponse.json({ error: userErr.message }, { status: 500 });
  }

  const auditAndNotify: PromiseLike<unknown>[] = [
    db.from('audit_log').insert({
      actor_id: auth.session.userId,
      action: 'settlement_staff_config_updated',
      entity_type: 'settlement_permissions',
      entity_id: payload.staffId,
      details: {
        staffName: targetUser.name,
        previousBaseSalaryBdt: targetUser.monthly_base_salary_bdt,
        previousCanEnterDailySettlement: targetUser.can_enter_daily_settlement,
        ...updateFields,
      },
    }),
  ];

  if (
    payload.canEnterDailySettlement !== undefined &&
    payload.canEnterDailySettlement !== targetUser.can_enter_daily_settlement
  ) {
    auditAndNotify.push(
      db.from('notifications').insert({
        user_id: payload.staffId,
        type: 'settlement_access',
        title: payload.canEnterDailySettlement
          ? 'Daily Money Settlement Access Unlocked'
          : 'Daily Money Settlement Access Paused',
        body: payload.canEnterDailySettlement
          ? 'Shop Owner granted you temporary permission to record today’s shop cash & hishab in Staff Portal.'
          : 'Shop Owner returned your Money Settlement portal to view-only mode.',
      }),
    );
  }

  await Promise.all(auditAndNotify);
  return NextResponse.json({ ok: true });
}
