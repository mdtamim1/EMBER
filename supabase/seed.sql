-- ============================================================================
-- EMBER Attendance — Production Reference Seed (Shifts & Shop Settings Only)
-- Zero demo accounts or dummy attendance/ledger rows are inserted.
-- Create real user accounts via /login (Sign Up) and promote owner in SQL.
-- ============================================================================

insert into public.shifts (code, label, start_time, end_time, requires_handover, sort_order)
values
  ('A', 'Morning Ignition', '07:00:00', '12:00:00', true, 1),
  ('B', 'Midday Blaze', '12:00:00', '17:00:00', true, 2),
  ('C', 'Closing Ember', '17:00:00', '22:00:00', false, 3)
on conflict (code) do update
set
  label = excluded.label,
  start_time = excluded.start_time,
  end_time = excluded.end_time,
  requires_handover = excluded.requires_handover,
  sort_order = excluded.sort_order;

insert into public.shop_settings (id)
values (1)
on conflict (id) do nothing;
