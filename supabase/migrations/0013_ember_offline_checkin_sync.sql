-- ============================================================================
-- EMBER Attendance — Offline Capture Queue & Tamper-Resistant Time Sync
-- Tracks offline-captured check-ins synced once internet returns, storing
-- authoritative capture timestamp vs. upload sync timestamp & idempotency ID.
-- ============================================================================

alter table public.attendance
  add column if not exists is_offline_sync boolean not null default false,
  add column if not exists offline_captured_at timestamptz,
  add column if not exists offline_synced_at timestamptz,
  add column if not exists offline_time_source text
    check (
      offline_time_source is null
      or offline_time_source in (
        'monotonic_sync',
        'anchor_monotonic',
        'gps_time',
        'client_wall',
        'suspect_mismatch'
      )
    ),
  add column if not exists offline_time_verified boolean not null default true,
  add column if not exists client_queue_id text;

create unique index if not exists idx_attendance_client_queue_id
  on public.attendance (staff_id, client_queue_id)
  where client_queue_id is not null;

create index if not exists idx_attendance_offline_sync
  on public.attendance (staff_id, offline_captured_at desc)
  where is_offline_sync = true;
