import { isFridayDhakaDate } from '@/features/admin/schedule-helpers';
import {
  computeShiftWorkedMinutes,
  type DutyScheduleLike,
  type LedgerEntryLike,
} from '@/features/ledger/calculations';
import { formatMinutesAsDuration } from '@/lib/utils';

export interface MonthlyReportStaffUser {
  id: string;
  name: string;
  role: string;
  active: boolean;
}

export interface StaffMonthlyAccountingRow {
  staffId: string;
  staffName: string;
  role: string;
  active: boolean;
  shiftsAssigned: number;
  shiftsWorked: number;
  totalWorkedMinutes: number;
  overtimeMinutes: number;
  lateCount: number;
  lateMinutes: number;
  overlapCoveredMinutes: number;
  overlapOwedMinutes: number;
  swapCoveredMinutes: number;
  swapOwedMinutes: number;
  adjustmentNetMinutes: number;
  netBalanceMinutes: number;
}

export interface MonthlyAccountingReport {
  monthKey: string;
  openDaysCount: number;
  fridayClosedCount: number;
  totalShiftsAssigned: number;
  totalShiftsWorked: number;
  totalWorkedMinutes: number;
  totalOvertimeMinutes: number;
  totalLateCount: number;
  totalLateMinutes: number;
  totalOverlapMinutes: number;
  totalSwapMinutes: number;
  staffRows: StaffMonthlyAccountingRow[];
}

export function isValidMonthKey(monthKey: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey);
}

export function getMonthDateBounds(monthKey: string): {
  start: string;
  end: string;
  openDates: string[];
  fridayDates: string[];
} {
  const [yStr, mStr] = monthKey.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();

  const openDates: string[] = [];
  const fridayDates: string[] = [];

  for (let d = 1; d <= daysInMonth; d += 1) {
    const key = `${monthKey}-${String(d).padStart(2, '0')}`;
    if (isFridayDhakaDate(key)) {
      fridayDates.push(key);
    } else {
      openDates.push(key);
    }
  }

  return {
    start: `${monthKey}-01`,
    end: `${monthKey}-${String(daysInMonth).padStart(2, '0')}`,
    openDates,
    fridayDates,
  };
}

export function buildMonthlyAccountingReport(params: {
  monthKey: string;
  staffUsers: MonthlyReportStaffUser[];
  schedule: DutyScheduleLike[];
  ledgerEntries: LedgerEntryLike[];
  now?: Date;
}): MonthlyAccountingReport {
  const { monthKey, staffUsers, schedule, ledgerEntries, now = new Date() } = params;
  const nowMs = now.getTime();
  const bounds = getMonthDateBounds(monthKey);

  const metricsMap = new Map<string, StaffMonthlyAccountingRow>();
  const ensureRow = (staff: MonthlyReportStaffUser): StaffMonthlyAccountingRow => {
    const existing = metricsMap.get(staff.id);
    if (existing) return existing;
    const created: StaffMonthlyAccountingRow = {
      staffId: staff.id,
      staffName: staff.name,
      role: staff.role,
      active: staff.active,
      shiftsAssigned: 0,
      shiftsWorked: 0,
      totalWorkedMinutes: 0,
      overtimeMinutes: 0,
      lateCount: 0,
      lateMinutes: 0,
      overlapCoveredMinutes: 0,
      overlapOwedMinutes: 0,
      swapCoveredMinutes: 0,
      swapOwedMinutes: 0,
      adjustmentNetMinutes: 0,
      netBalanceMinutes: 0,
    };
    metricsMap.set(staff.id, created);
    return created;
  };

  for (const user of staffUsers) {
    if (user.role === 'staff' || schedule.some((s) => s.assigned_staff_id === user.id)) {
      ensureRow(user);
    }
  }

  // Accumulate schedule duty hours & lates strictly excluding Fridays
  for (const slot of schedule) {
    if (!slot.shift_date.startsWith(monthKey)) continue;
    if (slot.is_friday_closed || isFridayDhakaDate(slot.shift_date)) continue;
    if (!slot.assigned_staff_id) continue;

    const user = staffUsers.find((u) => u.id === slot.assigned_staff_id) ?? {
      id: slot.assigned_staff_id,
      name: 'Staff',
      role: 'staff',
      active: true,
    };
    const row = ensureRow(user);

    row.shiftsAssigned += 1;

    const isAbsentCovered = slot.split_role === 'absent_covered';
    const isWorkedStatus =
      !isAbsentCovered &&
      (slot.status === 'on_duty' || slot.status === 'handed_over' || slot.status === 'closed');
    if (isWorkedStatus) {
      row.shiftsWorked += 1;
      const { workedMinutes, overtimeMinutes } = computeShiftWorkedMinutes(slot, nowMs);
      row.totalWorkedMinutes += workedMinutes;
      row.overtimeMinutes += overtimeMinutes;
    }

    if (slot.is_late || slot.late_minutes > 0) {
      row.lateCount += 1;
      row.lateMinutes += slot.late_minutes;
    }
  }

  let totalOverlapMinutes = 0;
  let totalSwapMinutes = 0;

  // Accumulate exact monthly ledger entries (excluding Fridays if ever misdated)
  for (const entry of ledgerEntries) {
    if (!entry.entry_date.startsWith(monthKey)) continue;
    if (isFridayDhakaDate(entry.entry_date)) continue;
    if (entry.from_staff_id === entry.to_staff_id) continue;

    const fromUser = staffUsers.find((u) => u.id === entry.from_staff_id) ?? {
      id: entry.from_staff_id,
      name: 'Staff',
      role: 'staff',
      active: true,
    };
    const toUser = staffUsers.find((u) => u.id === entry.to_staff_id) ?? {
      id: entry.to_staff_id,
      name: 'Staff',
      role: 'staff',
      active: true,
    };

    const fromRow = ensureRow(fromUser);
    const toRow = ensureRow(toUser);

    if (entry.source === 'swap') {
      totalSwapMinutes += entry.minutes;
      fromRow.swapOwedMinutes += entry.minutes;
      toRow.swapCoveredMinutes += entry.minutes;
    } else if (entry.source === 'overlap') {
      totalOverlapMinutes += entry.minutes;
      fromRow.overlapOwedMinutes += entry.minutes;
      toRow.overlapCoveredMinutes += entry.minutes;
    } else {
      fromRow.adjustmentNetMinutes -= entry.minutes;
      toRow.adjustmentNetMinutes += entry.minutes;
    }
  }

  const staffRows = Array.from(metricsMap.values()).map((r) => ({
    ...r,
    netBalanceMinutes:
      r.overlapCoveredMinutes +
      r.swapCoveredMinutes -
      r.overlapOwedMinutes -
      r.swapOwedMinutes +
      r.adjustmentNetMinutes,
  }));

  staffRows.sort(
    (a, b) => b.totalWorkedMinutes - a.totalWorkedMinutes || a.staffName.localeCompare(b.staffName),
  );

  let totalShiftsAssigned = 0;
  let totalShiftsWorked = 0;
  let totalWorkedMinutes = 0;
  let totalOvertimeMinutes = 0;
  let totalLateCount = 0;
  let totalLateMinutes = 0;

  for (const r of staffRows) {
    totalShiftsAssigned += r.shiftsAssigned;
    totalShiftsWorked += r.shiftsWorked;
    totalWorkedMinutes += r.totalWorkedMinutes;
    totalOvertimeMinutes += r.overtimeMinutes;
    totalLateCount += r.lateCount;
    totalLateMinutes += r.lateMinutes;
  }

  return {
    monthKey,
    openDaysCount: bounds.openDates.length,
    fridayClosedCount: bounds.fridayDates.length,
    totalShiftsAssigned,
    totalShiftsWorked,
    totalWorkedMinutes,
    totalOvertimeMinutes,
    totalLateCount,
    totalLateMinutes,
    totalOverlapMinutes,
    totalSwapMinutes,
    staffRows,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildMonthlyReportCsv(report: MonthlyAccountingReport): string {
  const header = [
    'Month (Asia/Dhaka)',
    'Staff Name',
    'Role',
    'Shifts Assigned',
    'Shifts Worked',
    'Total Worked',
    'Worked Minutes',
    'Late Count',
    'Late Minutes',
    'Overlap Covered (+m)',
    'Overlap Owed (-m)',
    'Swap Covered (+m)',
    'Swap Owed (-m)',
    'Adjustments/Settlements (m)',
    'Net Balance (m)',
    'Net Balance Formatted',
  ];

  const lines = [header.map(escapeCsvCell).join(',')];

  for (const row of report.staffRows) {
    lines.push(
      [
        report.monthKey,
        row.staffName,
        row.role,
        row.shiftsAssigned,
        row.shiftsWorked,
        formatMinutesAsDuration(row.totalWorkedMinutes),
        row.totalWorkedMinutes,
        row.lateCount,
        row.lateMinutes,
        row.overlapCoveredMinutes,
        row.overlapOwedMinutes,
        row.swapCoveredMinutes,
        row.swapOwedMinutes,
        row.adjustmentNetMinutes,
        row.netBalanceMinutes,
        `${row.netBalanceMinutes >= 0 ? '+' : '-'}${formatMinutesAsDuration(Math.abs(row.netBalanceMinutes))}`,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  lines.push(
    [
      report.monthKey,
      `SHOP TOTAL (${report.openDaysCount} open days / ${report.fridayClosedCount} Fridays closed)`,
      'summary',
      report.totalShiftsAssigned,
      report.totalShiftsWorked,
      formatMinutesAsDuration(report.totalWorkedMinutes),
      report.totalWorkedMinutes,
      report.totalLateCount,
      report.totalLateMinutes,
      report.totalOverlapMinutes,
      report.totalOverlapMinutes,
      report.totalSwapMinutes,
      report.totalSwapMinutes,
      0,
      0,
      '0m',
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return lines.join('\r\n');
}
