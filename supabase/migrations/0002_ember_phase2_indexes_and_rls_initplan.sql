-- Add covering indexes for remaining foreign keys
create index if not exists handovers_approved_by_idx on public.handovers (approved_by);
create index if not exists ledger_entries_created_by_idx on public.ledger_entries (created_by);
create index if not exists ledger_entries_schedule_id_idx on public.ledger_entries (schedule_id);
create index if not exists ledger_entries_swap_request_id_idx on public.ledger_entries (swap_request_id);
create index if not exists schedule_shift_code_idx on public.schedule (shift_code);
create index if not exists swap_requests_shift_code_idx on public.swap_requests (shift_code);
create index if not exists team_activity_feed_actor_id_idx on public.team_activity_feed (actor_id);
create index if not exists team_activity_feed_shift_code_idx on public.team_activity_feed (shift_code);

-- Optimize RLS policies so (select auth.jwt()) is InitPlan-cached per query
alter policy users_select_own_or_admin on public.users
using (id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy users_insert_admin_only on public.users
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy users_update_own_or_admin on public.users
using (id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check (
  (id = (select auth.uid()) and role = (((select auth.jwt()) -> 'app_metadata' ->> 'role')))
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

alter policy staff_public_profiles_select_auth on public.staff_public_profiles
using (active = true or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy shifts_admin_write on public.shifts
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy schedule_admin_insert on public.schedule
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy schedule_admin_update on public.schedule
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy schedule_admin_delete on public.schedule
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy attendance_select_scoped on public.attendance
using (
  staff_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
  or exists (
    select 1 from public.handovers h
    where h.attendance_id = attendance.id
      and h.outgoing_staff_id = (select auth.uid())
  )
);

alter policy attendance_insert_own_or_admin on public.attendance
with check (staff_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy attendance_update_admin_only on public.attendance
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy handovers_select_involved_or_admin on public.handovers
using (
  outgoing_staff_id = (select auth.uid())
  or incoming_staff_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

alter policy handovers_update_outgoing_or_admin on public.handovers
using (outgoing_staff_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check (outgoing_staff_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy handovers_insert_admin on public.handovers
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy swap_requests_select_scoped on public.swap_requests
using (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or (target_staff_id is null and status = 'pending')
  or accepted_by_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

alter policy swap_requests_insert_own_or_admin on public.swap_requests
with check (requester_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy swap_requests_update_involved_or_admin on public.swap_requests
using (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or (target_staff_id is null and status = 'pending')
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
)
with check (
  requester_id = (select auth.uid())
  or target_staff_id = (select auth.uid())
  or accepted_by_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

alter policy ledger_select_involved_or_admin on public.ledger_entries
using (
  from_staff_id = (select auth.uid())
  or to_staff_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

alter policy ledger_admin_write on public.ledger_entries
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy notifications_select_own_or_admin on public.notifications
using (user_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy notifications_update_own_or_admin on public.notifications
using (user_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check (user_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy notifications_admin_insert on public.notifications
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy push_subscriptions_own_or_admin on public.push_subscriptions
using (user_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check (user_id = (select auth.uid()) or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy audit_log_admin_only on public.audit_log
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

alter policy team_activity_feed_admin_insert on public.team_activity_feed
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));
