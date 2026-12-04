-- ============================================================================
-- EMBER Attendance — Phase 17: Automated Split-Shift Absent Cover (2-Staff Day)
-- Supports splitting a 15h open day (07:00-22:00) at a configurable handover
-- boundary (e.g. 15:00 -> 8h morning + 7h evening) and linking exact split
-- ledger entries so resetting/updating cleans up deterministically.
-- ============================================================================

alter table public.schedule
  add column if not exists custom_start_time text
    check (custom_start_time is null or custom_start_time ~ '^\d{2}:\d{2}$'),
  add column if not exists custom_end_time text
    check (custom_end_time is null or custom_end_time ~ '^\d{2}:\d{2}$'),
  add column if not exists split_role text
    check (split_role is null or split_role in ('morning_cover', 'absent_covered', 'evening_cover')),
  add column if not exists split_group_id uuid;

create index if not exists schedule_split_group_idx
  on public.schedule (split_group_id)
  where split_group_id is not null;

alter table public.ledger_entries
  add column if not exists split_group_id uuid;

create index if not exists ledger_split_group_idx
  on public.ledger_entries (split_group_id)
  where split_group_id is not null;
