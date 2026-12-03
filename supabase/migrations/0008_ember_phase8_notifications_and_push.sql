-- ============================================================================
-- EMBER Attendance — Phase 8 Notifications, Web Push & Delivery Telemetry
-- ============================================================================

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid references public.notifications(id) on delete set null,
  user_id uuid not null references public.users(id) on delete cascade,
  schedule_id uuid references public.schedule(id) on delete set null,
  channel text not null check (channel in ('in_app', 'web_push', 'voice_ack')),
  event_type text not null,
  status text not null check (status in ('sent', 'failed', 'skipped', 'acknowledged')),
  endpoint_host text,
  error_message text,
  reminder_key text,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notification_deliveries_created_idx
  on public.notification_deliveries (created_at desc);
create index if not exists notification_deliveries_user_idx
  on public.notification_deliveries (user_id, created_at desc);
create index if not exists notification_deliveries_schedule_idx
  on public.notification_deliveries (schedule_id);
create unique index if not exists notification_deliveries_reminder_key_uidx
  on public.notification_deliveries (reminder_key)
  where reminder_key is not null;

alter table public.notification_deliveries enable row level security;

revoke all on public.notification_deliveries from anon;
grant select, insert, update on public.notification_deliveries to authenticated;

create policy notification_deliveries_select_own_or_admin on public.notification_deliveries
for select to authenticated
using (
  user_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

create policy notification_deliveries_insert_admin on public.notification_deliveries
for insert to authenticated
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

create policy notification_deliveries_update_own_or_admin on public.notification_deliveries
for update to authenticated
using (
  user_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
)
with check (
  user_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notification_deliveries'
  ) then
    execute 'alter publication supabase_realtime add table public.notification_deliveries';
  end if;
end $$;
