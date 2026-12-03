-- ============================================================================
-- EMBER Attendance — Remove Previously Seeded Demo Data (Safe Cleanup)
-- Run in Supabase SQL Editor if you previously ran the demo seed script.
-- Preserves all real Sign-Up accounts, core shifts (A/B/C), and shop_settings.
-- ============================================================================

do $$
declare
  v_demo_ids uuid[] := array[
    '11111111-1111-4111-8111-111111111101'::uuid,
    '11111111-1111-4111-8111-111111111102'::uuid,
    '11111111-1111-4111-8111-111111111103'::uuid,
    '11111111-1111-4111-8111-111111111104'::uuid
  ];
begin
  -- Remove seeded demo operational rows tied to demo accounts
  delete from public.handovers
  where outgoing_staff_id = any(v_demo_ids) or incoming_staff_id = any(v_demo_ids);

  delete from public.attendance
  where staff_id = any(v_demo_ids);

  delete from public.swap_requests
  where requester_id = any(v_demo_ids) or accepted_by_id = any(v_demo_ids);

  delete from public.ledger_entries
  where from_staff_id = any(v_demo_ids) or to_staff_id = any(v_demo_ids);

  delete from public.notifications
  where user_id = any(v_demo_ids);

  delete from public.team_activity_feed
  where actor_id = any(v_demo_ids);

  delete from public.schedule
  where assigned_staff_id = any(v_demo_ids)
     or original_staff_id = any(v_demo_ids)
     or note = 'Shop closed every Friday (Asia/Dhaka)';

  delete from public.audit_log
  where action = 'phase2_initial_seed' or actor_id = any(v_demo_ids);

  -- Delete demo auth users (cascades cleanly to auth.identities & public.users)
  delete from auth.users
  where id = any(v_demo_ids);
end $$;
