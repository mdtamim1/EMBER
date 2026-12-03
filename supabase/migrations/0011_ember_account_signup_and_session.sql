-- ============================================================================
-- EMBER Attendance — Email/Password Account Sign-Up & Self-Provisioning
-- Removes OTP requirement and guarantees auth.users <-> public.users sync.
-- ============================================================================

-- 1. Stamp default role='staff' in raw_app_meta_data for newly signed-up accounts
create or replace function private.ensure_auth_user_app_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  v_role := coalesce(new.raw_app_meta_data ->> 'role', '');
  if v_role not in ('admin', 'staff') then
    new.raw_app_meta_data :=
      coalesce(new.raw_app_meta_data, '{}'::jsonb) ||
      jsonb_build_object('role', 'staff');
  end if;
  return new;
end;
$$;

revoke all on function private.ensure_auth_user_app_role() from public, anon, authenticated;

drop trigger if exists trg_ember_auth_role_before_insert on auth.users;
create trigger trg_ember_auth_role_before_insert
before insert on auth.users
for each row execute function private.ensure_auth_user_app_role();

-- 2. Auto-provision public.users row when a user signs up cleanly via Supabase Auth
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_name text;
  v_phone text;
begin
  v_role := case
    when (new.raw_app_meta_data ->> 'role') = 'admin' then 'admin'
    else 'staff'
  end;

  v_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'name', '')), '');
  if v_name is null then
    v_name := coalesce(nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'Shop Staff');
  end if;

  v_phone := nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', new.phone, '')), '');
  if v_phone is null then
    v_phone := 'acct-' || replace(new.id::text, '-', '');
  end if;

  insert into public.users (id, role, name, phone, active)
  values (new.id, v_role, v_name, v_phone, true)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists trg_ember_auth_user_after_insert on auth.users;
create trigger trg_ember_auth_user_after_insert
after insert on auth.users
for each row execute function private.handle_new_auth_user();

-- 3. Allow authenticated self-healing insert only for own row as role='staff'
drop policy if exists users_insert_self_staff on public.users;
create policy users_insert_self_staff on public.users
for insert to authenticated
with check (
  id = (select auth.uid())
  and role = 'staff'
);

-- 4. Guarantee core shop shift catalog (A/B/C) exists cleanly without dummy users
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
