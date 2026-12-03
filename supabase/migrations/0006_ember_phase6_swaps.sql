-- ============================================================================
-- EMBER Attendance — Phase 6 Duty Swap & Cover Requests
-- ============================================================================

-- 1. Extend swap_requests to support multi-colleague selection, declines, and admin audit
alter table public.swap_requests
  add column if not exists target_staff_ids uuid[] not null default '{}'::uuid[],
  add column if not exists declined_by_ids uuid[] not null default '{}'::uuid[],
  add column if not exists resolved_by uuid references public.users(id) on delete set null,
  add column if not exists admin_action_reason text;

create index if not exists swap_requests_status_expires_idx
  on public.swap_requests (status, expires_at);
create index if not exists swap_requests_resolved_by_idx
  on public.swap_requests (resolved_by);

-- 2. Configurable swap expiration window before shift start (default 0 = at shift start)
alter table public.shop_settings
  add column if not exists swap_expiry_minutes_before_shift integer not null default 0
    check (swap_expiry_minutes_before_shift >= 0 and swap_expiry_minutes_before_shift <= 240);

-- 3. Update swap_requests RLS policies so multi-colleague targets see/respond properly
drop policy if exists swap_requests_select_scoped on public.swap_requests;
create policy swap_requests_select_scoped on public.swap_requests
for select to authenticated
using (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or (select auth.uid()) = any(target_staff_ids)
  or (target_staff_id is null and cardinality(target_staff_ids) = 0 and status = 'pending')
  or accepted_by_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

drop policy if exists swap_requests_update_involved_or_admin on public.swap_requests;
create policy swap_requests_update_involved_or_admin on public.swap_requests
for update to authenticated
using (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or (select auth.uid()) = any(target_staff_ids)
  or (target_staff_id is null and cardinality(target_staff_ids) = 0 and status = 'pending')
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
)
with check (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or (select auth.uid()) = any(target_staff_ids)
  or accepted_by_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ledger_entries'
  ) then
    execute 'alter publication supabase_realtime add table public.ledger_entries';
  end if;
end $$;
