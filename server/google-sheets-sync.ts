import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { formatInTimeZone } from 'date-fns-tz';
import {
  buildAppsScriptTemplate,
  buildGoogleSheetMonthPayload,
  buildSettlementMonthLedger,
  buildSpreadsheetUrl,
  computeEmployeeAccountsForMonth,
  nonNegativeBdt,
  parseSpreadsheetId,
  type DailyMoneySettlementLike,
  type GoogleSheetSyncPayload,
  type GoogleSheetsSyncClientStatus,
  type ShopEmployeeLike,
  type StaffPayoutLike,
} from '@/features/settlement';
import { SHOP_TIMEZONE } from '@/lib/constants';
import { loadPriorSavingsBalanceBeforeDate } from '@/server/settlement';
import type { Database } from '@/types/database';

export interface SheetSyncAttemptResult {
  enabled: boolean;
  configured: boolean;
  synced: boolean;
  status: 'not_configured' | 'ready' | 'synced' | 'error';
  monthKey: string;
  sheetTitle?: string;
  message?: string;
}

interface RawSyncConfig {
  id: number;
  enabled: boolean;
  spreadsheetId: string;
  spreadsheetUrl: string;
  webhookUrl: string;
  syncSecret: string;
  serviceAccountJson: string;
  lastSyncedAt: string | null;
  lastSyncedMonth: string;
  lastSyncStatus: 'not_configured' | 'ready' | 'synced' | 'error';
  lastSyncError: string;
}

interface ParsedServiceAccount {
  clientEmail: string;
  privateKey: string;
}

const DEFAULT_SPREADSHEET_ID = '1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA';

function parseServiceAccount(rawJson: string): ParsedServiceAccount | null {
  const trimmed = rawJson.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as { client_email?: unknown; private_key?: unknown };
    if (
      typeof parsed.client_email === 'string' &&
      parsed.client_email.includes('@') &&
      typeof parsed.private_key === 'string' &&
      parsed.private_key.includes('BEGIN')
    ) {
      return {
        clientEmail: parsed.client_email.trim(),
        privateKey: parsed.private_key,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function getAuthMode(
  webhookUrl: string,
  serviceAccountJson: string,
): GoogleSheetsSyncClientStatus['authMode'] {
  const hasWebhook = Boolean(webhookUrl.trim());
  const hasSa = Boolean(parseServiceAccount(serviceAccountJson));
  if (hasWebhook && hasSa) return 'both';
  if (hasWebhook) return 'webhook';
  if (hasSa) return 'service_account';
  return 'none';
}

async function readRawSyncConfig(db: SupabaseClient<Database>): Promise<RawSyncConfig | null> {
  const { data, error } = await db
    .from('google_sheets_sync_config')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  const envWebhook = (process.env.GOOGLE_SHEETS_WEBHOOK_URL ?? '').trim();
  const envSecret = (process.env.GOOGLE_SHEETS_SYNC_SECRET ?? '').trim();
  const envServiceJson = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '').trim();
  const envSheetId = parseSpreadsheetId(process.env.GOOGLE_SPREADSHEET_ID ?? '') ?? '';

  if (error || !data) {
    if (!envWebhook && !envServiceJson) return null;
    const spreadsheetId = envSheetId || DEFAULT_SPREADSHEET_ID;
    return {
      id: 1,
      enabled: true,
      spreadsheetId,
      spreadsheetUrl: buildSpreadsheetUrl(spreadsheetId),
      webhookUrl: envWebhook,
      syncSecret: envSecret || 'oida-oiday-env-sync',
      serviceAccountJson: envServiceJson,
      lastSyncedAt: null,
      lastSyncedMonth: '',
      lastSyncStatus: 'ready',
      lastSyncError: '',
    };
  }

  const resolvedSpreadsheetId =
    parseSpreadsheetId(data.spreadsheet_id) || envSheetId || DEFAULT_SPREADSHEET_ID;
  const resolvedWebhook = (data.webhook_url || envWebhook).trim();
  const resolvedServiceJson = (data.service_account_json || envServiceJson).trim();
  const resolvedSecret = (data.sync_secret || envSecret || '').trim();
  const statusVal = data.last_sync_status;
  const normalizedStatus: RawSyncConfig['lastSyncStatus'] =
    statusVal === 'ready' || statusVal === 'synced' || statusVal === 'error'
      ? statusVal
      : 'not_configured';

  return {
    id: 1,
    enabled: Boolean(data.enabled || (envWebhook || envServiceJson ? true : false)),
    spreadsheetId: resolvedSpreadsheetId,
    spreadsheetUrl: data.spreadsheet_url || buildSpreadsheetUrl(resolvedSpreadsheetId),
    webhookUrl: resolvedWebhook,
    syncSecret: resolvedSecret,
    serviceAccountJson: resolvedServiceJson,
    lastSyncedAt: data.last_synced_at,
    lastSyncedMonth: data.last_synced_month ?? '',
    lastSyncStatus: normalizedStatus,
    lastSyncError: data.last_sync_error ?? '',
  };
}

export function serializeSyncConfigForAdmin(config: RawSyncConfig): GoogleSheetsSyncClientStatus {
  const sa = parseServiceAccount(config.serviceAccountJson);
  const authMode = getAuthMode(config.webhookUrl, config.serviceAccountJson);
  const configured = Boolean(config.spreadsheetId && authMode !== 'none');

  return {
    enabled: config.enabled,
    configured,
    authMode,
    spreadsheetId: config.spreadsheetId,
    spreadsheetUrl: config.spreadsheetUrl || buildSpreadsheetUrl(config.spreadsheetId),
    webhookUrl: config.webhookUrl,
    syncSecret: config.syncSecret,
    hasServiceAccount: Boolean(sa),
    serviceAccountEmail: sa?.clientEmail ?? null,
    lastSyncedAt: config.lastSyncedAt,
    lastSyncedMonth: config.lastSyncedMonth,
    lastSyncStatus:
      configured && config.lastSyncStatus === 'not_configured' ? 'ready' : config.lastSyncStatus,
    lastSyncError: config.lastSyncError,
    appsScriptCode: buildAppsScriptTemplate({
      spreadsheetId: config.spreadsheetId,
      syncSecret: config.syncSecret,
    }),
  };
}

export async function loadAdminGoogleSheetsSyncStatus(
  db: SupabaseClient<Database>,
): Promise<GoogleSheetsSyncClientStatus> {
  const cfg = await readRawSyncConfig(db);
  if (!cfg) {
    const spreadsheetId = DEFAULT_SPREADSHEET_ID;
    const defaultSecret = 'configure-in-admin-panel';
    return {
      enabled: false,
      configured: false,
      authMode: 'none',
      spreadsheetId,
      spreadsheetUrl: buildSpreadsheetUrl(spreadsheetId),
      webhookUrl: '',
      syncSecret: defaultSecret,
      hasServiceAccount: false,
      serviceAccountEmail: null,
      lastSyncedAt: null,
      lastSyncedMonth: '',
      lastSyncStatus: 'not_configured',
      lastSyncError: '',
      appsScriptCode: buildAppsScriptTemplate({ spreadsheetId, syncSecret: defaultSecret }),
    };
  }
  return serializeSyncConfigForAdmin(cfg);
}

async function buildMonthPayloadForSync(
  db: SupabaseClient<Database>,
  monthKey: string,
  spreadsheetId: string,
): Promise<GoogleSheetSyncPayload> {
  const monthStart = `${monthKey}-01`;

  const [
    monthRowsRes,
    priorLastRes,
    carryInSavingsBdt,
    payoutsRes,
    employeesRes,
    usersRes,
    profilesRes,
  ] = await Promise.all([
    db
      .from('daily_money_settlements')
      .select('*')
      .eq('month_key', monthKey)
      .order('settlement_date', { ascending: true }),
    db
      .from('daily_money_settlements')
      .select('cash_in_bdt')
      .lt('settlement_date', monthStart)
      .order('settlement_date', { ascending: false })
      .limit(1)
      .maybeSingle(),
    loadPriorSavingsBalanceBeforeDate(db, monthStart),
    db
      .from('money_staff_payouts')
      .select('*')
      .eq('month_key', monthKey)
      .order('payout_date', { ascending: true })
      .order('created_at', { ascending: true }),
    db
      .from('shop_employees')
      .select('*')
      .order('active', { ascending: false })
      .order('name', { ascending: true }),
    db.from('users').select('id, name'),
    db.from('staff_public_profiles').select('id, name'),
  ]);

  const monthRows = (monthRowsRes.data ?? []) as DailyMoneySettlementLike[];
  const employeesList = (employeesRes.data ?? []) as ShopEmployeeLike[];
  const staffNameById = new Map<string, string>();
  for (const p of profilesRes.data ?? []) staffNameById.set(p.id, p.name);
  for (const u of usersRes.data ?? []) staffNameById.set(u.id, u.name);

  const employeeNameById = new Map<string, string>();
  for (const e of employeesList) employeeNameById.set(e.id, e.name);

  const payouts: StaffPayoutLike[] = ((payoutsRes.data ?? []) as StaffPayoutLike[]).map((p) => {
    const empName = p.employee_id ? employeeNameById.get(p.employee_id) : undefined;
    const staffName = p.staff_id ? staffNameById.get(p.staff_id) : undefined;
    return {
      ...p,
      employee_name: empName,
      staff_name: empName ?? staffName ?? 'Shop Employee',
    };
  });

  const carryInFromPriorMonthBdt = priorLastRes.data
    ? nonNegativeBdt(priorLastRes.data.cash_in_bdt)
    : 0;

  const monthLedger = buildSettlementMonthLedger({
    monthKey,
    rows: monthRows,
    payouts,
    carryInFromPriorMonthBdt,
    carryInSavingsBdt,
  });

  const employeeAccounts = computeEmployeeAccountsForMonth({
    employees: employeesList,
    payoutsInMonth: payouts,
  });

  const syncedAtDhaka = formatInTimeZone(new Date(), SHOP_TIMEZONE, 'dd MMM yyyy hh:mm a');
  return buildGoogleSheetMonthPayload({
    spreadsheetId,
    monthLedger,
    employeeAccounts,
    syncedAtDhaka,
  });
}

async function pushViaAppsScriptWebhook(
  webhookUrl: string,
  syncSecret: string,
  payload: GoogleSheetSyncPayload,
): Promise<{ sheetTitle: string; message: string }> {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, secret: syncSecret }),
    redirect: 'follow',
    signal: AbortSignal.timeout(8500),
  });

  const text = await res.text();
  if (text.trim().startsWith('<!DOCTYPE') || text.includes('ServiceLogin')) {
    throw new Error(
      "Apps Script Web App returned a Google sign-in page. Deploy with Execute as: 'Me' and Who has access: 'Anyone'.",
    );
  }

  let parsed: { ok?: boolean; error?: string; sheetTitle?: string } = {};
  try {
    parsed = JSON.parse(text) as { ok?: boolean; error?: string; sheetTitle?: string };
  } catch {
    throw new Error(`Unexpected Apps Script response (HTTP ${res.status}): ${text.slice(0, 140)}`);
  }

  if (!res.ok || !parsed.ok) {
    throw new Error(parsed.error || `Apps Script sync failed with status ${res.status}.`);
  }

  return {
    sheetTitle: parsed.sheetTitle || payload.sheetTitle,
    message: `Synced ${payload.dailyRowCount} day(s) to Google Sheet tab "${parsed.sheetTitle || payload.sheetTitle}".`,
  };
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getGoogleServiceAccountAccessToken(sa: ParsedServiceAccount): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(
    JSON.stringify({
      iss: sa.clientEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      exp: nowSec + 3600,
      iat: nowSec,
    }),
  );

  const signingInput = `${header}.${claims}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64Url(signer.sign(sa.privateKey));
  const assertion = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(8000),
  });

  const tokenJson = (await tokenRes.json()) as {
    access_token?: string;
    error_description?: string;
    error?: string;
  };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description || tokenJson.error || 'Could not obtain Google OAuth token.',
    );
  }
  return tokenJson.access_token;
}

async function pushViaServiceAccountApi(
  sa: ParsedServiceAccount,
  payload: GoogleSheetSyncPayload,
): Promise<{ sheetTitle: string; message: string }> {
  const accessToken = await getGoogleServiceAccountAccessToken(sa);
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(payload.spreadsheetId)}`;
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  // 1. Check whether monthly sheet tab exists
  const metaRes = await fetch(`${baseUrl}?fields=sheets.properties(sheetId,title)`, {
    headers: authHeaders,
    signal: AbortSignal.timeout(8000),
  });
  const metaJson = (await metaRes.json()) as {
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
    error?: { message?: string };
  };
  if (!metaRes.ok) {
    throw new Error(
      metaJson.error?.message || `Google Sheets metadata read failed (${metaRes.status}).`,
    );
  }

  const existingTab = metaJson.sheets?.find((s) => s.properties?.title === payload.sheetTitle);
  if (!existingTab) {
    const createRes = await fetch(`${baseUrl}:batchUpdate`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        requests: [{ addSheet: { properties: { title: payload.sheetTitle } } }],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!createRes.ok) {
      const createErr = (await createRes.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      throw new Error(
        createErr.error?.message || `Could not create sheet tab "${payload.sheetTitle}".`,
      );
    }
  }

  // 2. Clear & write values
  const escapedTab = `'${payload.sheetTitle.replace(/'/g, "''")}'`;
  const clearRange = encodeURIComponent(`${escapedTab}!A1:N200`);
  await fetch(`${baseUrl}/values/${clearRange}:clear`, {
    method: 'POST',
    headers: authHeaders,
    signal: AbortSignal.timeout(8000),
  });

  const writeRange = encodeURIComponent(`${escapedTab}!A1:N${payload.values.length}`);
  const writeRes = await fetch(`${baseUrl}/values/${writeRange}?valueInputOption=USER_ENTERED`, {
    method: 'PUT',
    headers: authHeaders,
    body: JSON.stringify({
      range: `${escapedTab}!A1:N${payload.values.length}`,
      majorDimension: 'ROWS',
      values: payload.values,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!writeRes.ok) {
    const writeErr = (await writeRes.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(writeErr.error?.message || 'Could not update Google Sheet values.');
  }

  return {
    sheetTitle: payload.sheetTitle,
    message: `Synced ${payload.dailyRowCount} day(s) to Google Sheet tab "${payload.sheetTitle}".`,
  };
}

async function updateSyncStatusRecord(
  db: SupabaseClient<Database>,
  patch: {
    status: 'ready' | 'synced' | 'error';
    monthKey?: string;
    errorMessage?: string;
  },
): Promise<void> {
  const nowIso = new Date().toISOString();
  await db
    .from('google_sheets_sync_config')
    .update({
      last_sync_status: patch.status,
      ...(patch.status === 'synced' ? { last_synced_at: nowIso } : {}),
      ...(patch.monthKey ? { last_synced_month: patch.monthKey } : {}),
      last_sync_error: patch.errorMessage ?? '',
    })
    .eq('id', 1);
}

/**
 * Syncs a month ledger to the shop's Google Spreadsheet if configured and enabled.
 * Never throws so database settlement writes remain resilient during transient network issues.
 */
export async function syncSettlementMonthToGoogleSheet(
  db: SupabaseClient<Database>,
  monthKey: string,
  options?: { forceEvenIfDisabled?: boolean },
): Promise<SheetSyncAttemptResult> {
  const cfg = await readRawSyncConfig(db);
  if (!cfg) {
    return {
      enabled: false,
      configured: false,
      synced: false,
      status: 'not_configured',
      monthKey,
    };
  }

  const sa = parseServiceAccount(cfg.serviceAccountJson);
  const hasWebhook = Boolean(cfg.webhookUrl.trim());
  const configured = Boolean(cfg.spreadsheetId && (hasWebhook || sa));

  if (!configured) {
    return {
      enabled: cfg.enabled,
      configured: false,
      synced: false,
      status: 'not_configured',
      monthKey,
      message: 'Google Sheets Web App URL or Service Account is not configured yet.',
    };
  }

  if (!cfg.enabled && !options?.forceEvenIfDisabled) {
    return {
      enabled: false,
      configured: true,
      synced: false,
      status: 'ready',
      monthKey,
    };
  }

  try {
    const payload = await buildMonthPayloadForSync(db, monthKey, cfg.spreadsheetId);
    const result = hasWebhook
      ? await pushViaAppsScriptWebhook(cfg.webhookUrl.trim(), cfg.syncSecret, payload)
      : await pushViaServiceAccountApi(sa!, payload);

    await updateSyncStatusRecord(db, { status: 'synced', monthKey, errorMessage: '' });
    return {
      enabled: true,
      configured: true,
      synced: true,
      status: 'synced',
      monthKey,
      sheetTitle: result.sheetTitle,
      message: result.message,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google Sheets sync failed.';
    await updateSyncStatusRecord(db, { status: 'error', monthKey, errorMessage: msg }).catch(
      () => undefined,
    );
    return {
      enabled: cfg.enabled,
      configured: true,
      synced: false,
      status: 'error',
      monthKey,
      message: msg,
    };
  }
}
