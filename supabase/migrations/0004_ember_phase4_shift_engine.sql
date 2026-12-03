-- ============================================================================
-- EMBER Attendance — Phase 4 Shift State Machine, Handovers & Overlap Ledger
-- ============================================================================

-- 1. Add actual duty window timestamps & late flags on schedule
alter table public.schedule
  add column if not exists actual_start_at timestamptz,
  add column if not exists actual_end_at timestamptz,
  add column if not exists is_late boolean not null default false,
  add column if not exists late_minutes integer not null default 0,
  add column if not exists auto_closed_at timestamptz;

-- 2. Add outgoing schedule link & reminder telemetry on handovers
alter table public.handovers
  add column if not exists outgoing_schedule_id uuid references public.schedule(id) on delete set null,
  add column if not exists reminder_count integer not null default 0,
  add column if not exists last_reminded_at timestamptz;

create index if not exists handovers_outgoing_schedule_idx
  on public.handovers (outgoing_schedule_id);
