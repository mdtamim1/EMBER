import { jsPDF } from 'jspdf';
import type {
  ComputedSettlementMonth,
  ShopEmployeeAccountMonthlySummary,
  StaffAccountMonthlySummary,
} from '@/features/settlement';

function pdfMoney(value: number): string {
  const abs = Math.abs(Math.round(value * 100) / 100);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(abs);
  return `${value < 0 ? '-' : ''}BDT ${formatted}`;
}

export function downloadSettlementMonthPdf(params: {
  ledger: ComputedSettlementMonth;
  employeeAccounts: ShopEmployeeAccountMonthlySummary[];
  staffAccounts?: StaffAccountMonthlySummary[];
  shopName?: string;
}) {
  const { ledger, employeeAccounts, staffAccounts = [], shopName = 'Oida Oiday' } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  doc.setFillColor(18, 12, 10);
  doc.rect(0, 0, 595, 92, 'F');
  doc.setTextColor(255, 179, 71);
  doc.setFontSize(18);
  doc.text('Oida Oiday · Money Settlement & Business Audit', 36, 40);
  doc.setTextColor(215, 199, 191);
  doc.setFontSize(10);
  doc.text(
    `${shopName} · Month Folder: ${ledger.monthLabel} (${ledger.monthKey}) · Days Logged: ${ledger.totals.daysLogged}`,
    36,
    62,
  );

  let y = 120;
  doc.setTextColor(25, 25, 25);
  doc.setFontSize(12);
  doc.text('Monthly Business Summary', 36, y);
  y += 16;

  const summaryPairs: Array<[string, string]> = [
    ['Total Sell (Auto-Calculated)', pdfMoney(ledger.totals.totalSellBdt)],
    ['Total Bazar Cost', pdfMoney(ledger.totals.totalBazarBdt)],
    ['Daily Misc Utility', pdfMoney(ledger.totals.totalDailyUtilityBdt)],
    ['Pani Bill (Water)', pdfMoney(ledger.totals.totalWaterBillBdt)],
    ['Current Bill (Electricity)', pdfMoney(ledger.totals.totalElectricityBillBdt)],
    ['Dokan Vara (Shop Rent)', pdfMoney(ledger.totals.totalShopRentBdt)],
    ['Total Utility (All Combined)', pdfMoney(ledger.totals.totalUtilityBdt)],
    ['Total Employ Payouts & Salaries', pdfMoney(ledger.totals.totalEmployBdt)],
    ['Today Savings Added (Gross)', pdfMoney(ledger.totals.grossTodaySavingsBdt)],
    [
      'Bills Deducted from Savings (Pani+Current+Vara)',
      pdfMoney(ledger.totals.totalSpecificBillsBdt),
    ],
    ['Total Savings Remaining', pdfMoney(ledger.totals.totalSavingsBdt)],
    [
      'Opening Cash / Closing Cash In',
      `${pdfMoney(ledger.totals.openingCashBdt)} / ${pdfMoney(ledger.totals.closingCashInBdt)}`,
    ],
    ['Operating Margin', `${ledger.totals.operatingMarginPct}%`],
  ];

  doc.setFontSize(9.5);
  for (const [label, value] of summaryPairs) {
    doc.setDrawColor(232, 224, 218);
    doc.line(36, y + 4, 559, y + 4);
    doc.setTextColor(80, 72, 68);
    doc.text(label, 36, y);
    doc.setTextColor(18, 12, 10);
    doc.text(value, 559, y, { align: 'right' });
    y += 18;
  }

  y += 12;
  doc.setFontSize(12);
  doc.text('Date-Wise Daily Sheet', 36, y);
  y += 14;

  doc.setFontSize(7.5);
  doc.setTextColor(110, 95, 88);
  doc.text('Date', 36, y);
  doc.text('Prev', 102, y, { align: 'right' });
  doc.text('Cash In', 158, y, { align: 'right' });
  doc.text('Sell', 218, y, { align: 'right' });
  doc.text('Bazar', 274, y, { align: 'right' });
  doc.text('Utility', 330, y, { align: 'right' });
  doc.text('Employ', 386, y, { align: 'right' });
  doc.text('Savings', 446, y, { align: 'right' });
  doc.text('Bills', 559, y, { align: 'right' });
  y += 6;
  doc.line(36, y, 559, y);
  y += 12;

  for (const day of ledger.days) {
    if (y > 760) {
      doc.addPage();
      y = 48;
    }
    const billsSum = day.waterBillBdt + day.electricityBillBdt + day.shopRentBdt;
    doc.setTextColor(30, 24, 20);
    doc.text(day.settlementDate, 36, y);
    doc.text(String(day.prevCashBdt), 102, y, { align: 'right' });
    doc.text(String(day.cashInBdt), 158, y, { align: 'right' });
    doc.text(String(day.todaySellBdt), 218, y, { align: 'right' });
    doc.text(String(day.bazarBdt), 274, y, { align: 'right' });
    doc.text(String(day.utilityTotalBdt), 330, y, { align: 'right' });
    doc.text(String(day.employTotalBdt), 386, y, { align: 'right' });
    doc.text(String(day.todaySavingsBdt), 446, y, { align: 'right' });
    doc.text(billsSum > 0 ? String(billsSum) : '-', 559, y, { align: 'right' });
    y += 14;
  }

  const salaryRows = [
    ...employeeAccounts.map((e) => ({
      label: `${e.employeeName} (${e.designation})`,
      base: e.monthlyBaseSalaryBdt,
      adv: e.advancesAndAllowancesBdt,
      sal: e.salaryPaidBdt,
      due: e.remainingSalaryDueBdt,
    })),
    ...staffAccounts
      .filter((s) => s.totalReceivedBdt > 0)
      .map((s) => ({
        label: s.staffName,
        base: s.monthlyBaseSalaryBdt,
        adv: s.advancesAndAllowancesBdt,
        sal: s.salaryPaidBdt,
        due: s.remainingSalaryDueBdt,
      })),
  ];

  if (salaryRows.length > 0) {
    if (y > 680) {
      doc.addPage();
      y = 48;
    } else {
      y += 18;
    }
    doc.setFontSize(12);
    doc.setTextColor(25, 25, 25);
    doc.text('Shop Employee (Kormocari) Salary & Payout Audit', 36, y);
    y += 16;

    doc.setFontSize(8.5);
    for (const s of salaryRows) {
      if (y > 770) {
        doc.addPage();
        y = 48;
      }
      doc.text(
        `${s.label}: Base ${pdfMoney(s.base)} | Advances ${pdfMoney(s.adv)} | Salary ${pdfMoney(s.sal)} | Due ${pdfMoney(s.due)}`,
        36,
        y,
      );
      y += 14;
    }
  }

  doc.save(`ember-money-audit-${ledger.monthKey}.pdf`);
}
