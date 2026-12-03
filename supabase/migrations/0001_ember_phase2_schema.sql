-- ============================================================================
-- EMBER Attendance — Phase 2 Database Schema, RLS & Realtime Foundation
-- Timezone invariant: Asia/Dhaka · Fridays Closed · Shifts A/B/C (5h each)
-- ============================================================================

-- Private schema for security-sensitive triggers/helpers (never exposed via Data API)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 1. USERS (private profile + biometric embedding storage)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'staff')),
  name text not null,
  phone text not null unique,
  photo_url text,
  face_embedding jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists users_role_active_idx on public.users (role, active);

-- Safe public staff directory for shared team feed (never exposes phone or face_embedding)
create table if not exists public.staff_public_profiles (
  id uuid primary key references public.users(id) on delete cascade,
  role text not null check (role in ('admin', 'staff')),
  name text not null,
  photo_url text,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create or replace function private.sync_staff_public_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.staff_public_profiles (id, role, name, photo_url, active, updated_at)
  values (new.id, new.role, new.name, new.photo_url, new.active, now())
  on conflict (id) do update
  set
    role = excluded.role,
    name = excluded.name,
    photo_url = excluded.photo_url,
    active = excluded.active,
    updated_at = now();
  return new;
end;
$$;

revoke all on function private.sync_staff_public_profile() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_trigger where tgname = 'trg_sync_staff_public_profile'
  ) then
    create trigger trg_sync_staff_public_profile
    after insert or update on public.users
    for each row execute function private.sync_staff_public_profile();
  end if;
end $$;

-- 2. SHIFTS (fixed shop shifts A, B, C)
create table if not exists public.shifts (
  code text primary key check (code in ('A', 'B', 'C')),
  label text not null,
  start_time time not null,
  end_time time not null,
  requires_handover boolean not null,
  sort_order integer not null
);

-- 3. SCHEDULE (per date & shift assignment; Fridays marked closed)
create table if not exists public.schedule (
  id uuid primary key default gen_random_uuid(),
  shift_date date not null,
  shift_code text not null references public.shifts(code) on delete restrict,
  assigned_staff_id uuid references public.users(id) on delete set null,
  original_staff_id uuid references public.users(id) on delete set null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'arrived', 'on_duty', 'handed_over', 'closed', 'friday_closed')),
  is_friday_closed boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shift_date, shift_code)
);

create index if not exists schedule_date_idx on public.schedule (shift_date);
create index if not exists schedule_assigned_staff_idx on public.schedule (assigned_staff_id);
create index if not exists schedule_original_staff_idx on public.schedule (original_staff_id);

-- 4. ATTENDANCE (private photo & biometric score + approval tracking)
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.users(id) on delete cascade,
  schedule_id uuid not null references public.schedule(id) on delete cascade,
  check_in_time timestamptz not null default now(),
  photo_url text,
  match_score numeric(5, 4),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  approved_by uuid references public.users(id) on delete set null,
  approved_at timestamptz,
  is_manual_review boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists attendance_staff_id_idx on public.attendance (staff_id);
create index if not exists attendance_schedule_id_idx on public.attendance (schedule_id);
create index if not exists attendance_approved_by_idx on public.attendance (approved_by);
create index if not exists attendance_check_in_time_idx on public.attendance (check_in_time desc);

-- 5. HANDOVERS (outgoing staff approval of incoming staff)
create table if not exists public.handovers (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedule(id) on delete cascade,
  attendance_id uuid references public.attendance(id) on delete set null,
  outgoing_staff_id uuid not null references public.users(id) on delete cascade,
  incoming_staff_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'overridden', 'closed')),
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references public.users(id) on delete set null,
  override_reason text
);

create index if not exists handovers_schedule_idx on public.handovers (schedule_id);
create index if not exists handovers_attendance_idx on public.handovers (attendance_id);
create index if not exists handovers_outgoing_idx on public.handovers (outgoing_staff_id);
create index if not exists handovers_incoming_idx on public.handovers (incoming_staff_id);

-- 6. SWAP REQUESTS (duty cover requests)
create table if not exists public.swap_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.users(id) on delete cascade,
  target_staff_id uuid references public.users(id) on delete set null,
  accepted_by_id uuid references public.users(id) on delete set null,
  schedule_id uuid not null references public.schedule(id) on delete cascade,
  shift_date date not null,
  shift_code text not null references public.shifts(code) on delete restrict,
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
  expires_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists swap_requests_requester_idx on public.swap_requests (requester_id);
create index if not exists swap_requests_target_idx on public.swap_requests (target_staff_id);
create index if not exists swap_requests_accepted_by_idx on public.swap_requests (accepted_by_id);
create index if not exists swap_requests_schedule_idx on public.swap_requests (schedule_id);

-- 7. LEDGER ENTRIES (exact minute accounting: from_staff owes to_staff)
create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  from_staff_id uuid not null references public.users(id) on delete cascade,
  to_staff_id uuid not null references public.users(id) on delete cascade,
  minutes integer not null check (minutes > 0),
  entry_date date not null,
  reason text not null,
  source text not null check (source in ('overlap', 'swap', 'adjustment', 'settlement')),
  is_paid_favour boolean not null default false,
  settled boolean not null default false,
  schedule_id uuid references public.schedule(id) on delete set null,
  swap_request_id uuid references public.swap_requests(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_staff_id <> to_staff_id)
);

create index if not exists ledger_from_staff_idx on public.ledger_entries (from_staff_id);
create index if not exists ledger_to_staff_idx on public.ledger_entries (to_staff_id);
create index if not exists ledger_entry_date_idx on public.ledger_entries (entry_date desc);

-- 8. NOTIFICATIONS (personal inbox + voice reminder text)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  voice_text text,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

-- 9. PUSH SUBSCRIPTIONS (Web Push VAPID device endpoints)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- 10. AUDIT LOG (admin & security actions)
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_actor_idx on public.audit_log (actor_id);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);

-- 11. SHARED TEAM ACTIVITY FEED (safe public team events, no biometrics/phones)
create table if not exists public.team_activity_feed (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.users(id) on delete cascade,
  actor_name text not null,
  event_type text not null
    check (event_type in ('check_in', 'handover_pending', 'handover_approved', 'swap_accepted', 'shift_closed')),
  shift_date date not null,
  shift_code text references public.shifts(code) on delete set null,
  summary text not null,
  detail text,
  tone text not null default 'on_duty' check (tone in ('on_duty', 'waiting', 'swapped', 'alert')),
  created_at timestamptz not null default now()
);

create index if not exists team_activity_feed_created_idx
  on public.team_activity_feed (created_at desc);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Rule: Staff see own private data + shared team feed; Admin sees everything.
-- Role claim stored in auth.users.raw_app_meta_data->>'role' (never user_metadata).
-- ============================================================================

alter table public.users enable row level security;
alter table public.staff_public_profiles enable row level security;
alter table public.shifts enable row level security;
alter table public.schedule enable row level security;
alter table public.attendance enable row level security;
alter table public.handovers enable row level security;
alter table public.swap_requests enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.audit_log enable row level security;
alter table public.team_activity_feed enable row level security;

-- Explicit table grants for authenticated Data API access (anon gets none)
revoke all on all tables in schema public from anon;
grant select on public.users, public.staff_public_profiles, public.shifts, public.schedule,
  public.attendance, public.handovers, public.swap_requests, public.ledger_entries,
  public.notifications, public.push_subscriptions, public.audit_log, public.team_activity_feed
  to authenticated;
grant insert, update, delete on public.users, public.shifts, public.schedule,
  public.attendance, public.handovers, public.swap_requests, public.ledger_entries,
  public.notifications, public.push_subscriptions, public.audit_log, public.team_activity_feed
  to authenticated;

-- USERS policies
create policy users_select_own_or_admin on public.users
for select to authenticated
using (
  id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy users_insert_admin_only on public.users
for insert to authenticated
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

create policy users_update_own_or_admin on public.users
for update to authenticated
using (
  id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
)
with check (
  (
    id = (select auth.uid())
    and role = (select (auth.jwt() -> 'app_metadata' ->> 'role'))
  )
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

-- STAFF PUBLIC PROFILES policies (shared team directory without phone/embeddings)
create policy staff_public_profiles_select_auth on public.staff_public_profiles
for select to authenticated
using (
  active = true
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

-- SHIFTS policies
create policy shifts_select_auth on public.shifts
for select to authenticated
using (true);

create policy shifts_admin_write on public.shifts
for all to authenticated
using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin')
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

-- SCHEDULE policies (shared shop calendar visible to all active staff & admin)
create policy schedule_select_auth on public.schedule
for select to authenticated
using (true);

create policy schedule_admin_insert on public.schedule
for insert to authenticated
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

create policy schedule_admin_update on public.schedule
for update to authenticated
using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin')
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

create policy schedule_admin_delete on public.schedule
for delete to authenticated
using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

-- ATTENDANCE policies (private to owner, outgoing handover approver, or admin)
create policy attendance_select_scoped on public.attendance
for select to authenticated
using (
  staff_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
  or exists (
    select 1 from public.handovers h
    where h.attendance_id = attendance.id
      and h.outgoing_staff_id = (select auth.uid())
  )
);

create policy attendance_insert_own_or_admin on public.attendance
for insert to authenticated
with check (
  staff_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy attendance_update_admin_only on public.attendance
for update to authenticated
using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin')
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

-- HANDOVERS policies
create policy handovers_select_involved_or_admin on public.handovers
for select to authenticated
using (
  outgoing_staff_id = (select auth.uid())
  or incoming_staff_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy handovers_update_outgoing_or_admin on public.handovers
for update to authenticated
using (
  outgoing_staff_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
)
with check (
  outgoing_staff_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy handovers_insert_admin on public.handovers
for insert to authenticated
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

-- SWAP REQUESTS policies
create policy swap_requests_select_scoped on public.swap_requests
for select to authenticated
using (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or (target_staff_id is null and status = 'pending')
  or accepted_by_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy swap_requests_insert_own_or_admin on public.swap_requests
for insert to authenticated
with check (
  requester_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy swap_requests_update_involved_or_admin on public.swap_requests
for update to authenticated
using (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or (target_staff_id is null and status = 'pending')
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
)
with check (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or accepted_by_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

-- LEDGER ENTRIES policies (only participating staff or admin)
create policy ledger_select_involved_or_admin on public.ledger_entries
for select to authenticated
using (
  from_staff_id = (select auth.uid())
  or to_staff_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy ledger_admin_write on public.ledger_entries
for all to authenticated
using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin')
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

-- NOTIFICATIONS policies
create policy notifications_select_own_or_admin on public.notifications
for select to authenticated
using (
  user_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy notifications_update_own_or_admin on public.notifications
for update to authenticated
using (
  user_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
)
with check (
  user_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

create policy notifications_admin_insert on public.notifications
for insert to authenticated
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

-- PUSH SUBSCRIPTIONS policies
create policy push_subscriptions_own_or_admin on public.push_subscriptions
for all to authenticated
using (
  user_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
)
with check (
  user_id = (select auth.uid())
  or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
);

-- AUDIT LOG policies (Admin only)
create policy audit_log_admin_only on public.audit_log
for all to authenticated
using ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin')
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

-- TEAM ACTIVITY FEED policies (shared team feed readable by all authenticated staff)
create policy team_activity_feed_select_auth on public.team_activity_feed
for select to authenticated
using (true);

create policy team_activity_feed_admin_insert on public.team_activity_feed
for insert to authenticated
with check ((select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin');

-- ============================================================================
-- REALTIME PUBLICATION (attendance, schedule, notifications, team_activity_feed)
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array['attendance', 'schedule', 'notifications', 'team_activity_feed', 'handovers', 'swap_requests']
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

-- Private storage bucket for face check-in captures (Phase 3)
insert into storage.buckets (id, name, public)
values ('face-captures', 'face-captures', false)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'face_captures_select_own_or_admin'
  ) then
    create policy face_captures_select_own_or_admin on storage.objects
    for select to authenticated
    using (
      bucket_id = 'face-captures'
      and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
      )
    );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'face_captures_insert_own_or_admin'
  ) then
    create policy face_captures_insert_own_or_admin on storage.objects
    for insert to authenticated
    with check (
      bucket_id = 'face-captures'
      and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
      )
    );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'face_captures_update_own_or_admin'
  ) then
    create policy face_captures_update_own_or_admin on storage.objects
    for update to authenticated
    using (
      bucket_id = 'face-captures'
      and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
      )
    )
    with check (
      bucket_id = 'face-captures'
      and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
      )
    );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'face_captures_delete_admin'
  ) then
    create policy face_captures_delete_admin on storage.objects
    for delete to authenticated
    using (
      bucket_id = 'face-captures'
      and (select (auth.jwt() -> 'app_metadata' ->> 'role')) = 'admin'
    );
  end if;
end $$;
