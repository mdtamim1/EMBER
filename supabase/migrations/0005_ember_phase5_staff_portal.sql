-- ============================================================================
-- EMBER Attendance — Phase 5 Staff Portal (PIN Security & Voice Alert Prefs)
-- ============================================================================

alter table public.users
  add column if not exists voice_alerts_enabled boolean not null default true,
  add column if not exists pin_hash text,
  add column if not exists pin_updated_at timestamptz;
