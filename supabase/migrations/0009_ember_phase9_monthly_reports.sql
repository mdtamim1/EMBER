-- ============================================================================
-- EMBER Attendance — Phase 9 Reports, Monthly Accounting & Month Lock
-- ============================================================================

create table if not exists public.monthly_closures (
  month_key text primary key check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  is_locked boolean not null default true,
  locked_by uuid references public.users(id) on delete set null,
  locked_at timestamptz not null default now(),
  lock_reason text not null,
  unlocked_by uuid references public.users(id) on delete set null,
  unlocked_at timestamptz,
  unlock_reason text,
  snapshot_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists monthly_closures_locked_by_idx on public.monthly_closures (locked_by);
create index if not exists monthly_closures_unlocked_by_idx on public.monthly_closures (unlocked_by);

alter table public.monthly_closures enable row level security;

revoke all on public.monthly_closures from anon;
grant select, insert, update on public.monthly_closures to authenticated;

create policy monthly_closures_select_auth on public.monthly_closures
for select to authenticated
using (true);

create policy monthly_closures_admin_insert on public.monthly_closures
for insert to authenticated
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

create policy monthly_closures_admin_update on public.monthly_closures
for update to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'monthly_closures'
  ) then
    execute 'alter publication supabase_realtime add table public.monthly_closures';
  end if;
end $$;
