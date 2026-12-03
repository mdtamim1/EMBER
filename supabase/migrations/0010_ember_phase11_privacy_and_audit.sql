-- ============================================================================
-- EMBER Attendance — Phase 11 Privacy Consent, Audit Immutability & Hardening
-- ============================================================================

-- 1. Explicit biometric consent tracking on public.users
alter table public.users
  add column if not exists biometric_consent_at timestamptz,
  add column if not exists biometric_consent_version text;

create index if not exists users_biometric_consent_at_idx
  on public.users (biometric_consent_at)
  where biometric_consent_at is not null;

-- 2. Enforce append-only immutability on audit_log from client roles
revoke update, delete on public.audit_log from anon, authenticated;
