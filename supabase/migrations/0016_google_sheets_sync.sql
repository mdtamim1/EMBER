-- ============================================================================
-- Oida Oiday — Phase 16 Automatic Google Sheets Money Settlement Sync
-- Admin-only configuration for real-time Google Spreadsheet synchronization
-- ============================================================================

create table if not exists public.google_sheets_sync_config (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  spreadsheet_id text not null default '',
  spreadsheet_url text not null default '',
  webhook_url text not null default '',
  sync_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  service_account_json text not null default '',
  last_synced_at timestamptz,
  last_synced_month text not null default '',
  last_sync_status text not null default 'not_configured'
    check (last_sync_status in ('not_configured', 'ready', 'synced', 'error')),
  last_sync_error text not null default '',
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists google_sheets_sync_config_updated_by_idx
  on public.google_sheets_sync_config (updated_by);

create or replace function private.google_sheets_sync_config_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.google_sheets_sync_config_before_write()
  from public, anon, authenticated;

drop trigger if exists trg_google_sheets_sync_config_before_write
  on public.google_sheets_sync_config;
create trigger trg_google_sheets_sync_config_before_write
before insert or update on public.google_sheets_sync_config
for each row execute function private.google_sheets_sync_config_before_write();

alter table public.google_sheets_sync_config enable row level security;
revoke all on public.google_sheets_sync_config from anon;
grant select, insert, update on public.google_sheets_sync_config to authenticated;

drop policy if exists google_sheets_sync_config_admin_select on public.google_sheets_sync_config;
create policy google_sheets_sync_config_admin_select on public.google_sheets_sync_config
for select to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists google_sheets_sync_config_admin_insert on public.google_sheets_sync_config;
create policy google_sheets_sync_config_admin_insert on public.google_sheets_sync_config
for insert to authenticated
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists google_sheets_sync_config_admin_update on public.google_sheets_sync_config;
create policy google_sheets_sync_config_admin_update on public.google_sheets_sync_config
for update to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

insert into public.google_sheets_sync_config (
  id,
  enabled,
  spreadsheet_id,
  spreadsheet_url
)
values (
  1,
  false,
  '1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA',
  'https://docs.google.com/spreadsheets/d/1awFh_RXxt6iXvy-1OC6lY9jolJKamaGVHRf6_hx6meA/edit'
)
on conflict (id) do nothing;
