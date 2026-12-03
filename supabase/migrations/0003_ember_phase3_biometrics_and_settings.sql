-- ============================================================================
-- EMBER Attendance — Phase 3 Biometrics, Configurable Thresholds & Scan Logs
-- ============================================================================

-- 1. Add enrollment metadata columns to public.users
alter table public.users
  add column if not exists face_enrolled_at timestamptz,
  add column if not exists face_enrolled_by uuid references public.users(id) on delete set null,
  add column if not exists face_sample_count integer not null default 0;

create index if not exists users_face_enrolled_by_idx on public.users (face_enrolled_by);

-- 2. Singleton shop settings (configurable match threshold, rate limits, voice reminder)
create table if not exists public.shop_settings (
  id integer primary key default 1 check (id = 1),
  face_match_threshold numeric(4, 3) not null default 0.820
    check (face_match_threshold >= 0.500 and face_match_threshold <= 0.990),
  max_face_attempts_per_window integer not null default 5
    check (max_face_attempts_per_window >= 1),
  face_rate_limit_window_minutes integer not null default 10
    check (face_rate_limit_window_minutes >= 1),
  failed_attempts_before_manual_review integer not null default 3
    check (failed_attempts_before_manual_review >= 1),
  shift_reminder_minutes integer not null default 15
    check (shift_reminder_minutes >= 1 and shift_reminder_minutes <= 120),
  handover_timeout_minutes integer not null default 15
    check (handover_timeout_minutes >= 1 and handover_timeout_minutes <= 120),
  voice_reminder_text text not null default 'Apnar duty 15 minute por shuru hobe, dokane ashar jonno ready hon',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);

create index if not exists shop_settings_updated_by_idx on public.shop_settings (updated_by);

insert into public.shop_settings (id)
values (1)
on conflict (id) do nothing;

alter table public.shop_settings enable row level security;

revoke all on public.shop_settings from anon;
grant select, insert, update on public.shop_settings to authenticated;

create policy shop_settings_select_auth on public.shop_settings
for select to authenticated
using (true);

create policy shop_settings_admin_insert on public.shop_settings
for insert to authenticated
with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

create policy shop_settings_admin_update on public.shop_settings
for update to authenticated
using (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
with check (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

-- 3. Biometric scan attempt log (rate-limiting & security telemetry)
create table if not exists public.face_scan_attempts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.users(id) on delete cascade,
  schedule_id uuid references public.schedule(id) on delete set null,
  match_score numeric(5, 4),
  liveness_passed boolean not null default false,
  liveness_reason text,
  result text not null
    check (result in ('matched', 'mismatch', 'liveness_failed', 'rate_limited', 'no_enrollment', 'manual_review')),
  photo_path text,
  client_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists face_scan_attempts_staff_created_idx
  on public.face_scan_attempts (staff_id, created_at desc);
create index if not exists face_scan_attempts_schedule_idx
  on public.face_scan_attempts (schedule_id);

alter table public.face_scan_attempts enable row level security;

revoke all on public.face_scan_attempts from anon;
grant select, insert on public.face_scan_attempts to authenticated;

create policy face_scan_attempts_select_own_or_admin on public.face_scan_attempts
for select to authenticated
using (
  staff_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

create policy face_scan_attempts_insert_own_or_admin on public.face_scan_attempts
for insert to authenticated
with check (
  staff_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

-- Enable realtime on new operational tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array['shop_settings', 'face_scan_attempts']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
