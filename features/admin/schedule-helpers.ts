import type { ShiftCode } from '@/types';

export interface ScheduleSlotWritePlan {
  shiftDate: string;
  shiftCode: ShiftCode;
  assignedStaffId: string | null;
  isFridayClosed: boolean;
  status: 'scheduled' | 'friday_closed';
}

export interface BulkSchedulePlanResult {
  ok: boolean;
  reason?: string;
  slotsToUpsert: ScheduleSlotWritePlan[];
  skippedFridayDates: string[];
}

export interface CopyWeekSourceSlot {
  shiftDate: string;
  shiftCode: ShiftCode;
  assignedStaffId: string | null;
  isFridayClosed: boolean;
}

export interface ColleaguePairBalance {
  staffAId: string;
  staffBId: string;
  netAMinusBMinutes: number; // > 0 => A is owed by B (B owes A); < 0 => A owes B
  debtorId: string;
  creditorId: string;
  absMinutes: number;
  unsettledCount: number;
}

export function isFridayDhakaDate(dateKey: string): boolean {
  return new Date(`${dateKey}T12:00:00+06:00`).getUTCDay() === 5;
}

export function addDaysDhakaKey(dateKey: string, deltaDays: number): string {
  const anchor = new Date(`${dateKey}T12:00:00+06:00`);
  anchor.setUTCDate(anchor.getUTCDate() + deltaDays);
  const year = anchor.getUTCFullYear();
  const month = String(anchor.getUTCMonth() + 1).padStart(2, '0');
  const day = String(anchor.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function enumerateDateKeys(startDate: string, endDate: string): string[] {
  const list: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate && list.length <= 62) {
    list.push(cursor);
    cursor = addDaysDhakaKey(cursor, 1);
  }
  return list;
}

export function planBulkScheduleAssignments(params: {
  startDate: string;
  endDate: string;
  shiftCodes: ShiftCode[];
  staffId: string | null;
}): BulkSchedulePlanResult {
  const { startDate, endDate, shiftCodes, staffId } = params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return {
      ok: false,
      reason: 'Invalid date format (expected YYYY-MM-DD).',
      slotsToUpsert: [],
      skippedFridayDates: [],
    };
  }
  if (endDate < startDate) {
    return {
      ok: false,
      reason: 'End date must be on or after start date.',
      slotsToUpsert: [],
      skippedFridayDates: [],
    };
  }
  const uniqueCodes = Array.from(new Set(shiftCodes));
  if (uniqueCodes.length === 0) {
    return {
      ok: false,
      reason: 'Select at least one shift (A, B, or C).',
      slotsToUpsert: [],
      skippedFridayDates: [],
    };
  }

  const dates = enumerateDateKeys(startDate, endDate);
  if (dates.length > 35) {
    return {
      ok: false,
      reason: 'Bulk assignment is limited to at most 35 days at once.',
      slotsToUpsert: [],
      skippedFridayDates: [],
    };
  }

  const slotsToUpsert: ScheduleSlotWritePlan[] = [];
  const skippedFridayDates: string[] = [];

  for (const dateKey of dates) {
    if (isFridayDhakaDate(dateKey)) {
      skippedFridayDates.push(dateKey);
      for (const code of ['A', 'B', 'C'] as const) {
        slotsToUpsert.push({
          shiftDate: dateKey,
          shiftCode: code,
          assignedStaffId: null,
          isFridayClosed: true,
          status: 'friday_closed',
        });
      }
      continue;
    }

    for (const code of uniqueCodes) {
      slotsToUpsert.push({
        shiftDate: dateKey,
        shiftCode: code,
        assignedStaffId: staffId,
        isFridayClosed: false,
        status: 'scheduled',
      });
    }
  }

  return { ok: true, slotsToUpsert, skippedFridayDates };
}

export function planCopyWeekSchedule(params: {
  sourceWeekStart: string;
  targetWeekStart: string;
  sourceSlots: CopyWeekSourceSlot[];
}): BulkSchedulePlanResult {
  const { sourceWeekStart, targetWeekStart, sourceSlots } = params;
  if (sourceWeekStart === targetWeekStart) {
    return {
      ok: false,
      reason: 'Target week must differ from source week.',
      slotsToUpsert: [],
      skippedFridayDates: [],
    };
  }

  const sourceMap = new Map<string, string | null>();
  for (const slot of sourceSlots) {
    if (!slot.isFridayClosed) {
      sourceMap.set(`${slot.shiftDate}|${slot.shiftCode}`, slot.assignedStaffId);
    }
  }

  const slotsToUpsert: ScheduleSlotWritePlan[] = [];
  const skippedFridayDates: string[] = [];

  for (let offset = 0; offset < 7; offset += 1) {
    const srcDate = addDaysDhakaKey(sourceWeekStart, offset);
    const dstDate = addDaysDhakaKey(targetWeekStart, offset);

    if (isFridayDhakaDate(dstDate)) {
      skippedFridayDates.push(dstDate);
      for (const code of ['A', 'B', 'C'] as const) {
        slotsToUpsert.push({
          shiftDate: dstDate,
          shiftCode: code,
          assignedStaffId: null,
          isFridayClosed: true,
          status: 'friday_closed',
        });
      }
      continue;
    }

    for (const code of ['A', 'B', 'C'] as const) {
      const assignedStaffId = sourceMap.get(`${srcDate}|${code}`) ?? null;
      slotsToUpsert.push({
        shiftDate: dstDate,
        shiftCode: code,
        assignedStaffId,
        isFridayClosed: false,
        status: 'scheduled',
      });
    }
  }

  return { ok: true, slotsToUpsert, skippedFridayDates };
}

export function computeShopPairBalances(
  entries: Array<{
    from_staff_id: string;
    to_staff_id: string;
    minutes: number;
    settled?: boolean;
  }>,
): ColleaguePairBalance[] {
  const pairMap = new Map<
    string,
    { staffAId: string; staffBId: string; netA: number; unsettledCount: number }
  >();

  for (const entry of entries) {
    if (entry.from_staff_id === entry.to_staff_id) continue;
    const [a, b] =
      entry.from_staff_id < entry.to_staff_id
        ? [entry.from_staff_id, entry.to_staff_id]
        : [entry.to_staff_id, entry.from_staff_id];
    const key = `${a}|${b}`;

    let bucket = pairMap.get(key);
    if (!bucket) {
      bucket = { staffAId: a, staffBId: b, netA: 0, unsettledCount: 0 };
      pairMap.set(key, bucket);
    }

    // If `to_staff_id === a`, b owes a (+minutes to A)
    bucket.netA += entry.to_staff_id === a ? entry.minutes : -entry.minutes;
    if (!entry.settled) {
      bucket.unsettledCount += 1;
    }
  }

  const out: ColleaguePairBalance[] = [];
  for (const bucket of pairMap.values()) {
    const absMinutes = Math.abs(bucket.netA);
    if (absMinutes === 0 && bucket.unsettledCount === 0) continue;
    const debtorId = bucket.netA > 0 ? bucket.staffBId : bucket.staffAId;
    const creditorId = bucket.netA > 0 ? bucket.staffAId : bucket.staffBId;
    out.push({
      staffAId: bucket.staffAId,
      staffBId: bucket.staffBId,
      netAMinusBMinutes: bucket.netA,
      debtorId,
      creditorId,
      absMinutes,
      unsettledCount: bucket.unsettledCount,
    });
  }

  out.sort((a, b) => b.absMinutes - a.absMinutes);
  return out;
}
