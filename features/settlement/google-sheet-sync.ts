import type { ComputedSettlementMonth, ShopEmployeeAccountMonthlySummary } from './calculations';

export interface GoogleSheetsSyncClientStatus {
  enabled: boolean;
  configured: boolean;
  authMode: 'none' | 'webhook' | 'service_account' | 'both';
  spreadsheetId: string;
  spreadsheetUrl: string;
  webhookUrl: string;
  syncSecret: string;
  hasServiceAccount: boolean;
  serviceAccountEmail: string | null;
  lastSyncedAt: string | null;
  lastSyncedMonth: string;
  lastSyncStatus: 'not_configured' | 'ready' | 'synced' | 'error';
  lastSyncError: string;
  appsScriptCode: string;
}

export interface GoogleSheetSyncPayload {
  spreadsheetId: string;
  monthKey: string;
  monthLabel: string;
  sheetTitle: string;
  syncedAtDhaka: string;
  dailyRowCount: number;
  employeeRowCount: number;
  totalsRowIndex: number;
  columnCount: number;
  values: Array<Array<string | number>>;
}

export function parseSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,})/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9_-]{15,120}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function buildSpreadsheetUrl(spreadsheetId: string): string {
  const cleanId = parseSpreadsheetId(spreadsheetId) ?? spreadsheetId.trim();
  return cleanId ? `https://docs.google.com/spreadsheets/d/${cleanId}/edit` : '';
}

function padRow(cells: Array<string | number>, totalCols: number): Array<string | number> {
  if (cells.length >= totalCols) return cells.slice(0, totalCols);
  return [...cells, ...Array<string>(totalCols - cells.length).fill('')];
}

/**
 * Converts a computed month ledger and shop employee summary into a rectangular
 * 2D spreadsheet grid ready for Google Sheets / Apps Script synchronization.
 */
export function buildGoogleSheetMonthPayload(params: {
  spreadsheetId: string;
  monthLedger: ComputedSettlementMonth;
  employeeAccounts: ShopEmployeeAccountMonthlySummary[];
  syncedAtDhaka: string;
}): GoogleSheetSyncPayload {
  const { spreadsheetId, monthLedger, employeeAccounts, syncedAtDhaka } = params;
  const { totals, auditHealth } = monthLedger;
  const COL_COUNT = 14;

  const rows: Array<Array<string | number>> = [];

  rows.push(
    padRow(
      [
        `Oida Oiday — ${monthLedger.monthLabel} Money Settlement & Audit`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        'Synced (Asia/Dhaka)',
        syncedAtDhaka,
      ],
      COL_COUNT,
    ),
  );

  rows.push(
    padRow(
      [
        'Total Sell (BDT)',
        'Closing Cash In (BDT)',
        'Total Bazar (BDT)',
        'Total Utility (BDT)',
        'Total Employ (BDT)',
        'Total Savings Remaining (BDT)',
        'Days Settled',
        'Opening Carry-In Cash (BDT)',
        'Operating Net Profit (BDT)',
        'Margin (%)',
      ],
      COL_COUNT,
    ),
  );

  rows.push(
    padRow(
      [
        totals.totalSellBdt,
        totals.closingCashInBdt,
        totals.totalBazarBdt,
        totals.totalUtilityBdt,
        totals.totalEmployBdt,
        totals.totalSavingsBdt,
        totals.daysLogged,
        monthLedger.carryInFromPriorMonthBdt,
        totals.operatingNetProfitBdt,
        `${totals.operatingMarginPct}%`,
      ],
      COL_COUNT,
    ),
  );

  rows.push(padRow([], COL_COUNT));

  rows.push(
    padRow(
      [
        'Date',
        'Cash In (BDT)',
        'Today Sell (BDT)',
        'Bazar (BDT)',
        'Utility Total (BDT)',
        'Employ Total (BDT)',
        'Today Savings (BDT)',
        'Pani Bill (BDT)',
        'Current Bill (BDT)',
        'Dokan Vara (BDT)',
        'Daily Misc Utility (BDT)',
        'Prev Cash (BDT)',
        'Verification',
        'Notes & Bill Ref',
      ],
      COL_COUNT,
    ),
  );

  for (const day of monthLedger.days) {
    const combinedNotes = [day.notes, day.billNotes ? `Bill: ${day.billNotes}` : '']
      .filter(Boolean)
      .join(' | ');
    const roleStatus = day.isAdminVerified
      ? 'Admin Verified'
      : day.enteredByRole === 'staff'
        ? 'Partner Entry'
        : 'Admin Entry';

    rows.push(
      padRow(
        [
          day.settlementDate,
          day.cashInBdt,
          day.todaySellBdt,
          day.bazarBdt,
          day.utilityTotalBdt,
          day.employTotalBdt,
          day.todaySavingsBdt,
          day.waterBillBdt,
          day.electricityBillBdt,
          day.shopRentBdt,
          day.dailyUtilityBdt,
          day.prevCashBdt,
          roleStatus,
          combinedNotes,
        ],
        COL_COUNT,
      ),
    );
  }

  const totalsRowIndex = rows.length + 1; // 1-based sheet row index
  rows.push(
    padRow(
      [
        `TOTAL (${monthLedger.monthKey})`,
        totals.closingCashInBdt,
        totals.totalSellBdt,
        totals.totalBazarBdt,
        totals.totalUtilityBdt,
        totals.totalEmployBdt,
        totals.totalSavingsBdt,
        totals.totalWaterBillBdt,
        totals.totalElectricityBillBdt,
        totals.totalShopRentBdt,
        totals.totalDailyUtilityBdt,
        totals.openingCashBdt,
        `${auditHealth.verifiedDaysCount}/${totals.daysLogged} Verified`,
        `Avg Sell/Day: ${totals.averageDailySellBdt} BDT`,
      ],
      COL_COUNT,
    ),
  );

  if (employeeAccounts.length > 0) {
    rows.push(padRow([], COL_COUNT));
    rows.push(
      padRow([`Shop Employees (Kormocari) Salary Account — ${monthLedger.monthLabel}`], COL_COUNT),
    );
    rows.push(
      padRow(
        [
          'Employee Name',
          'Designation',
          'Base Salary (BDT)',
          'Advances / Daily Cash (BDT)',
          'Salary Paid (BDT)',
          'Total Received (BDT)',
          'Remaining Due (BDT)',
          'Overpaid (BDT)',
          'Status',
        ],
        COL_COUNT,
      ),
    );

    for (const emp of employeeAccounts) {
      rows.push(
        padRow(
          [
            emp.employeeName,
            emp.designation,
            emp.monthlyBaseSalaryBdt,
            emp.advancesAndAllowancesBdt,
            emp.salaryPaidBdt,
            emp.totalReceivedBdt,
            emp.remainingSalaryDueBdt,
            emp.overpaidBdt,
            emp.active ? 'Active' : 'Archived',
          ],
          COL_COUNT,
        ),
      );
    }
  }

  return {
    spreadsheetId,
    monthKey: monthLedger.monthKey,
    monthLabel: monthLedger.monthLabel,
    sheetTitle: monthLedger.monthLabel,
    syncedAtDhaka,
    dailyRowCount: monthLedger.days.length,
    employeeRowCount: employeeAccounts.length,
    totalsRowIndex,
    columnCount: COL_COUNT,
    values: rows,
  };
}

/**
 * Generates a self-contained Google Apps Script Web App (`Code.gs`) bound to
 * the shop's Google Spreadsheet for instant zero-cost auto-sync.
 */
export function buildAppsScriptTemplate(params: {
  spreadsheetId: string;
  syncSecret: string;
}): string {
  const safeId = params.spreadsheetId.replace(/['\\\n\r]/g, '');
  const safeSecret = params.syncSecret.replace(/['\\\n\r]/g, '');

  return `// Oida Oiday — Automatic Google Sheets Sync (Web App)
// Paste into Extensions -> Apps Script -> Deploy -> New deployment -> Web app
// Execute as: Me | Who has access: Anyone

const SPREADSHEET_ID = '${safeId}';
const SYNC_SECRET = '${safeSecret}';

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'Oida Oiday Google Sheets Sync',
    spreadsheetId: SPREADSHEET_ID,
  });
}

function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(rawBody);

    if (!payload || payload.secret !== SYNC_SECRET) {
      return jsonResponse({ ok: false, error: 'Unauthorized sync secret' });
    }

    const targetId = payload.spreadsheetId || SPREADSHEET_ID;
    const ss = targetId ? SpreadsheetApp.openById(targetId) : SpreadsheetApp.getActiveSpreadsheet();
    const sheetTitle = String(payload.sheetTitle || payload.monthLabel || payload.monthKey || 'Oida Oiday Sync');

    let sheet = ss.getSheetByName(sheetTitle);
    if (!sheet) {
      sheet = ss.insertSheet(sheetTitle);
    }

    const rows = Array.isArray(payload.values) ? payload.values : [];
    const colCount = Number(payload.columnCount || (rows[0] ? rows[0].length : 14));
    const padded = rows.map(function (row) {
      const out = [];
      for (var c = 0; c < colCount; c++) {
        out.push(c < row.length && row[c] !== null && row[c] !== undefined ? row[c] : '');
      }
      return out;
    });

    sheet.clearContents();
    sheet.clearFormats();

    if (padded.length > 0 && colCount > 0) {
      const fullRange = sheet.getRange(1, 1, padded.length, colCount);
      fullRange.setValues(padded);
      fullRange.setFontFamily('Arial').setFontSize(10).setVerticalAlignment('MIDDLE');

      // Title row (Row 1)
      sheet.getRange(1, 1, 1, colCount)
        .setBackground('#1B110D')
        .setFontColor('#FFF7F2')
        .setFontWeight('bold')
        .setFontSize(11);

      // KPI label row (Row 2) & KPI values row (Row 3)
      sheet.getRange(2, 1, 1, 10)
        .setBackground('#FFF3EB')
        .setFontColor('#7A310E')
        .setFontWeight('bold');
      sheet.getRange(3, 1, 1, 9)
        .setFontWeight('bold')
        .setFontSize(11);
      sheet.getRange(3, 1, 1, 6).setNumberFormat('#,##0" ৳"');
      sheet.getRange(3, 8, 1, 2).setNumberFormat('#,##0" ৳"');

      // Daily ledger header row (Row 5)
      sheet.getRange(5, 1, 1, colCount)
        .setBackground('#FF6A1A')
        .setFontColor('#FFFFFF')
        .setFontWeight('bold');

      // Money format on columns B..L for daily rows + total row
      const totalsRow = Number(payload.totalsRowIndex || 0);
      if (totalsRow >= 6) {
        sheet.getRange(6, 2, totalsRow - 5, 11).setNumberFormat('#,##0" ৳"');
        sheet.getRange(totalsRow, 1, 1, colCount)
          .setBackground('#FFF3EB')
          .setFontWeight('bold');
      }

      sheet.setFrozenRows(5);
      for (var col = 1; col <= colCount; col++) {
        sheet.autoResizeColumn(col);
      }
    }

    return jsonResponse({
      ok: true,
      sheetTitle: sheet.getName(),
      rowsWritten: padded.length,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: String(err && err.message ? err.message : err),
    });
  }
}
`;
}
