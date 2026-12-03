import { jsPDF } from 'jspdf';
import type { MonthlyAccountingReport, StaffMonthlyAccountingRow } from '@/features/reports';
import { formatMinutesAsDuration } from '@/lib/utils';

function formatSignedMinutes(minutes: number): string {
  if (minutes === 0) return '0m';
  return `${minutes > 0 ? '+' : '-'}${formatMinutesAsDuration(Math.abs(minutes))}`;
}

export function downloadStaffMonthlyPdf(params: {
  reportMonth: string;
  row: StaffMonthlyAccountingRow;
  shopName?: string;
}) {
  const { reportMonth, row, shopName = 'EMBER Retail Operations' } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  doc.setFillColor(18, 12, 10);
  doc.rect(0, 0, 595, 96, 'F');
  doc.setTextColor(255, 179, 71);
  doc.setFontSize(20);
  doc.text('EMBER · Monthly Attendance & Duty Report', 40, 44);
  doc.setTextColor(215, 199, 191);
  doc.setFontSize(10);
  doc.text(`${shopName} · Asia/Dhaka (Fridays Excluded) · Month: ${reportMonth}`, 40, 66);

  doc.setTextColor(25, 25, 25);
  doc.setFontSize(15);
  doc.text(`Staff Member: ${row.staffName} (${row.role.toUpperCase()})`, 40, 132);

  const summaryRows: Array<[string, string]> = [
    ['Shifts Worked (Assigned / Worked)', `${row.shiftsAssigned} / ${row.shiftsWorked}`],
    [
      'Total Duty Hours',
      `${formatMinutesAsDuration(row.totalWorkedMinutes)} (${row.totalWorkedMinutes} min)`,
    ],
    ['Late Arrivals', `${row.lateCount} shift(s) · ${row.lateMinutes}m total late`],
    ['Overlap Covered (+ Owed to Me)', `${row.overlapCoveredMinutes}m`],
    ['Overlap Owed (- Owed by Me)', `${row.overlapOwedMinutes}m`],
    ['Swap Hours Covered (+ Owed to Me)', formatMinutesAsDuration(row.swapCoveredMinutes)],
    ['Swap Hours Covered by Others (-)', formatMinutesAsDuration(row.swapOwedMinutes)],
    ['Admin Adjustments / Settlements', formatSignedMinutes(row.adjustmentNetMinutes)],
    ['Final Net Balance', formatSignedMinutes(row.netBalanceMinutes)],
  ];

  let y = 165;
  doc.setFontSize(11);
  for (const [label, value] of summaryRows) {
    doc.setDrawColor(230, 224, 220);
    doc.line(40, y + 8, 555, y + 8);
    doc.setTextColor(95, 85, 80);
    doc.text(label, 42, y);
    doc.setTextColor(20, 20, 20);
    doc.text(value, 550, y, { align: 'right' });
    y += 28;
  }

  doc.setFontSize(9);
  doc.setTextColor(120, 110, 105);
  doc.text(
    `Generated from server-verified schedule & ledger records · EMBER Attendance`,
    40,
    y + 24,
  );

  doc.save(
    `ember-staff-report-${row.staffName.toLowerCase().replace(/\s+/g, '-')}-${reportMonth}.pdf`,
  );
}

export function downloadAdminMonthlyPdf(params: {
  report: MonthlyAccountingReport;
  isLocked: boolean;
  shopName?: string;
}) {
  const { report, isLocked, shopName = 'EMBER Retail Operations' } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  doc.setFillColor(18, 12, 10);
  doc.rect(0, 0, 595, 96, 'F');
  doc.setTextColor(255, 179, 71);
  doc.setFontSize(18);
  doc.text('EMBER · Shop Monthly Accounting Statement', 40, 42);
  doc.setTextColor(215, 199, 191);
  doc.setFontSize(10);
  doc.text(
    `${shopName} · Month: ${report.monthKey} · Status: ${isLocked ? 'CLOSED (LOCKED)' : 'OPEN'} · ${report.openDaysCount} Open Days (${report.fridayClosedCount} Fridays Off)`,
    40,
    66,
  );

  let y = 126;
  doc.setTextColor(30, 30, 30);
  doc.setFontSize(11);
  doc.text(
    `Shop Totals: ${report.totalShiftsWorked} shifts worked · ${formatMinutesAsDuration(report.totalWorkedMinutes)} total · ${report.totalLateCount} late · ${report.totalOverlapMinutes}m overlap · ${formatMinutesAsDuration(report.totalSwapMinutes)} swaps`,
    40,
    y,
  );

  y += 28;
  doc.setFillColor(245, 238, 234);
  doc.rect(40, y - 14, 515, 22, 'F');
  doc.setFontSize(9.5);
  doc.setTextColor(60, 45, 38);
  doc.text('Staff', 46, y);
  doc.text('Shifts', 195, y);
  doc.text('Hours', 250, y);
  doc.text('Late', 315, y);
  doc.text('Overlap (+/-)', 365, y);
  doc.text('Swap (+/-)', 440, y);
  doc.text('Net Balance', 548, y, { align: 'right' });

  y += 22;
  doc.setFontSize(9.5);
  for (const row of report.staffRows) {
    if (y > 760) {
      doc.addPage();
      y = 50;
    }
    doc.setTextColor(20, 20, 20);
    doc.text(row.staffName.slice(0, 24), 46, y);
    doc.text(`${row.shiftsWorked}/${row.shiftsAssigned}`, 195, y);
    doc.text(formatMinutesAsDuration(row.totalWorkedMinutes), 250, y);
    doc.text(`${row.lateCount} (${row.lateMinutes}m)`, 315, y);
    doc.text(`+${row.overlapCoveredMinutes}/-${row.overlapOwedMinutes}m`, 365, y);
    doc.text(
      `+${Math.round(row.swapCoveredMinutes / 60)}h/-${Math.round(row.swapOwedMinutes / 60)}h`,
      440,
      y,
    );
    doc.text(formatSignedMinutes(row.netBalanceMinutes), 548, y, { align: 'right' });

    doc.setDrawColor(235, 230, 226);
    doc.line(40, y + 6, 555, y + 6);
    y += 22;
  }

  doc.save(`ember-monthly-accounting-${report.monthKey}.pdf`);
}
