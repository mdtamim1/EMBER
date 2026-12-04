'use client';

import { useState, type FormEvent } from 'react';
import { GlowButton, Input, Modal, useToast } from '@/components/ui';
import type { GoogleSheetsSyncClientStatus } from '@/features/settlement';

interface SheetSyncResultItem {
  enabled: boolean;
  configured: boolean;
  synced: boolean;
  status: string;
  monthKey: string;
  sheetTitle?: string;
  message?: string;
}

export function GoogleSheetsSyncModal({
  open,
  onClose,
  syncStatus,
  selectedMonthKey,
  todayMonthKey,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  syncStatus: GoogleSheetsSyncClientStatus;
  selectedMonthKey: string;
  todayMonthKey: string;
  onSaved: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [spreadsheetInput, setSpreadsheetInput] = useState(
    syncStatus.spreadsheetUrl || syncStatus.spreadsheetId,
  );
  const [webhookUrl, setWebhookUrl] = useState(syncStatus.webhookUrl);
  const [enabled, setEnabled] = useState(syncStatus.enabled || Boolean(syncStatus.webhookUrl));
  const [regenerateSecret, setRegenerateSecret] = useState(false);
  const [serviceAccountJson, setServiceAccountJson] = useState('');
  const [clearServiceAccount, setClearServiceAccount] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncingOnly, setSyncingOnly] = useState(false);

  const targetMonths = Array.from(new Set([selectedMonthKey, todayMonthKey, '2026-11']));

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(syncStatus.appsScriptCode);
      pushToast({
        title: 'Apps Script Copied',
        description: 'Paste this into Extensions -> Apps Script in your Google Sheet.',
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Copy manually',
        description: 'Select the script text below and copy with Ctrl+C.',
        variant: 'warning',
      });
    }
  };

  const handleSaveAndSync = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'configure_google_sheets',
          spreadsheetInput: spreadsheetInput.trim(),
          webhookUrl: webhookUrl.trim(),
          serviceAccountJson: serviceAccountJson.trim() || undefined,
          clearServiceAccount,
          enabled,
          regenerateSecret,
          syncMonths: enabled ? targetMonths : [],
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        syncResults?: SheetSyncResultItem[];
      };
      if (!res.ok) throw new Error(data.error ?? 'Could not save Google Sheets sync config.');

      const failed = (data.syncResults ?? []).find((r) => !r.synced);
      const syncedCount = (data.syncResults ?? []).filter((r) => r.synced).length;

      if (failed) {
        pushToast({
          title: 'Settings Saved — Sync Needs Check',
          description: failed.message ?? 'Verify Apps Script deployment access is set to Anyone.',
          variant: 'warning',
        });
      } else if (enabled && syncedCount > 0) {
        pushToast({
          title: 'Google Sheets Auto-Sync Connected',
          description: `Synced ${syncedCount} monthly tab(s) cleanly. Every future Admin change will auto-update your sheet.`,
          variant: 'success',
        });
      } else {
        pushToast({
          title: 'Google Sheets Settings Saved',
          variant: 'success',
        });
      }

      setServiceAccountJson('');
      setClearServiceAccount(false);
      setRegenerateSecret(false);
      await onSaved();
      if (!failed) {
        onClose();
      }
    } catch (err) {
      pushToast({
        title: 'Configuration Failed',
        description: err instanceof Error ? err.message : 'Unable to save Google Sheets settings.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSyncMonthsOnly = async () => {
    setSyncingOnly(true);
    try {
      const res = await fetch('/api/settlement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync_google_sheet_month',
          monthKeys: targetMonths,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        syncResults?: SheetSyncResultItem[];
      };
      if (!res.ok) throw new Error(data.error ?? 'Could not sync Google Sheet.');

      const failed = (data.syncResults ?? []).find((r) => !r.synced);
      if (failed) {
        throw new Error(failed.message ?? 'Sync failed for one or more months.');
      }

      pushToast({
        title: 'Google Sheet Updated',
        description: `Pushed ${targetMonths.join(', ')} to your Google Spreadsheet.`,
        variant: 'success',
      });
      await onSaved();
    } catch (err) {
      pushToast({
        title: 'Google Sheet Sync Failed',
        description: err instanceof Error ? err.message : 'Unable to reach Google Sheet.',
        variant: 'error',
      });
    } finally {
      setSyncingOnly(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Google Spreadsheet Auto-Sync Setup"
      subtitle="Every Daily Hishab, Bill, and Employ Payout saved in Oida Oiday syncs automatically into monthly tabs."
    >
      <form onSubmit={handleSaveAndSync} className="space-y-4">
        <div className="rounded-xl border border-white/10 bg-[#0A0706]/70 p-3 text-xs text-[#D7C7BF] space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[#FFF7F2]">One-Time Bridge Setup (4 Steps)</span>
            {syncStatus.spreadsheetUrl && (
              <a
                href={syncStatus.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#FFB347] underline underline-offset-2 hover:text-[#FFF7F2]"
              >
                Open Friend Store Sheet
              </a>
            )}
          </div>
          <ol className="list-decimal space-y-1 pl-4 text-[11px] text-[#B8A59D]">
            <li>
              Open your Google Sheet above, click <strong>Extensions</strong> &rarr;{' '}
              <strong>Apps Script</strong>.
            </li>
            <li>
              Delete existing placeholder code, click <strong>Copy Apps Script</strong> below, paste
              it, and save.
            </li>
            <li>
              Click <strong>Deploy</strong> &rarr; <strong>New deployment</strong> &rarr; Type:{' '}
              <strong>Web app</strong> &rarr; Execute as: <strong>Me</strong> &rarr; Who has access:{' '}
              <strong>Anyone</strong> &rarr; Deploy &amp; Authorize.
            </li>
            <li>
              Paste the generated Web App URL below and click <strong>Save &amp; Sync Now</strong>.
            </li>
          </ol>
        </div>

        <Input
          label="Google Spreadsheet URL or ID"
          value={spreadsheetInput}
          onChange={(e) => setSpreadsheetInput(e.target.value)}
          placeholder="https://docs.google.com/spreadsheets/d/..."
          required
        />

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-medium text-[#D7C7BF]">
              Apps Script Code (Code.gs) — Pre-configured for Your Sheet
            </label>
            <button
              type="button"
              onClick={() => void handleCopyScript()}
              className="cursor-pointer rounded-lg border border-[#FF6A1A]/50 bg-[#FF6A1A]/15 px-2.5 py-1 text-[11px] font-semibold text-[#FFB347] hover:bg-[#FF6A1A]/25"
            >
              Copy Apps Script
            </button>
          </div>
          <textarea
            readOnly
            rows={6}
            value={syncStatus.appsScriptCode}
            onClick={(e) => e.currentTarget.select()}
            className="w-full rounded-xl border border-white/10 bg-[#0A0706]/85 p-2.5 font-mono text-[11px] text-[#D7C7BF] focus:border-[#FF6A1A]/60 focus:outline-none"
          />
        </div>

        <Input
          label="Apps Script Web App URL (from Deploy)"
          value={webhookUrl}
          onChange={(e) => {
            setWebhookUrl(e.target.value);
            if (e.target.value.trim().length > 10) setEnabled(true);
          }}
          placeholder="https://script.google.com/macros/s/.../exec"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#FFF7F2]">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#FF6A1A]"
            />
            <span>Enable real-time auto-sync on every save</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-[#9B8A82]">
            <input
              type="checkbox"
              checked={regenerateSecret}
              onChange={(e) => setRegenerateSecret(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#FF6A1A]"
            />
            <span>Rotate sync secret</span>
          </label>
        </div>

        {syncStatus.lastSyncStatus === 'error' && syncStatus.lastSyncError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
            Last sync error ({syncStatus.lastSyncedMonth || 'recent'}): {syncStatus.lastSyncError}
          </div>
        )}

        <details className="rounded-xl border border-white/[0.07] bg-[#0A0706]/45 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-[#D7C7BF]">
            Advanced: Google Service Account JSON (Optional Alternative)
          </summary>
          <div className="mt-2.5 space-y-2">
            {syncStatus.hasServiceAccount && (
              <p className="text-[11px] text-emerald-300">
                Connected Service Account: {syncStatus.serviceAccountEmail}
              </p>
            )}
            <textarea
              rows={3}
              value={serviceAccountJson}
              onChange={(e) => setServiceAccountJson(e.target.value)}
              placeholder="Paste Google Service Account JSON key here (optional if using Apps Script URL)"
              className="w-full rounded-xl border border-white/10 bg-[#0A0706]/85 p-2 font-mono text-[11px] text-[#FFF7F2] focus:border-[#FF6A1A]/60 focus:outline-none"
            />
            {syncStatus.hasServiceAccount && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-rose-300">
                <input
                  type="checkbox"
                  checked={clearServiceAccount}
                  onChange={(e) => setClearServiceAccount(e.target.checked)}
                  className="h-3.5 w-3.5 accent-rose-500"
                />
                <span>Remove saved Service Account key</span>
              </label>
            )}
          </div>
        </details>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <GlowButton type="button" variant="secondary" onClick={onClose}>
            Close
          </GlowButton>
          {syncStatus.configured && (
            <GlowButton
              type="button"
              variant="secondary"
              loading={syncingOnly}
              onClick={() => void handleSyncMonthsOnly()}
            >
              Push Nov &amp; Dec Now
            </GlowButton>
          )}
          <GlowButton type="submit" variant="primary" loading={saving}>
            Save &amp; Sync Now
          </GlowButton>
        </div>
      </form>
    </Modal>
  );
}
