-- ============================================================================
-- EMBER Attendance — Phase 18: Multi-Shift Automated 15m Alarm Scheduler
-- Uses Supabase pg_cron + pg_net so /api/notifications/scheduler fires every 2
-- minutes throughout open shop hours (06:00-22:59 Asia/Dhaka = 00:00-16:59 UTC),
-- covering Shift A (06:45), Shift B (11:45), Split Cover (14:45), & Shift C (16:45).
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.cron_runtime_config (
  id integer primary key default 1 check (id = 1),
  app_base_url text not null default 'https://ember-cyan-one.vercel.app',
  cron_secret text not null default '',
  updated_at timestamptz not null default now()
);

revoke all on table private.cron_runtime_config from public, anon, authenticated;

insert into private.cron_runtime_config (id, app_base_url)
values (1, 'https://ember-cyan-one.vercel.app')
on conflict (id) do nothing;

create or replace function private.invoke_ember_cron(endpoint_path text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  cfg record;
  req_id bigint;
begin
  select app_base_url, cron_secret
  into cfg
  from private.cron_runtime_config
  where id = 1;

  if cfg.app_base_url is null or cfg.cron_secret is null or cfg.cron_secret = '' then
    return null;
  end if;

  select net.http_get(
    url := rtrim(cfg.app_base_url, '/') || endpoint_path,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || cfg.cron_secret
    )
  )
  into req_id;

  return req_id;
end;
$$;

revoke all on function private.invoke_ember_cron(text) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'ember-shift-alarm-scheduler') then
    perform cron.unschedule('ember-shift-alarm-scheduler');
  end if;

  perform cron.schedule(
    'ember-shift-alarm-scheduler',
    '*/2 0-16 * * *',
    'select private.invoke_ember_cron(''/api/notifications/scheduler'');'
  );
end $$;
