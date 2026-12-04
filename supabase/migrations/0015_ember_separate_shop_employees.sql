-- ============================================================================
-- Oida Oiday — Phase 15 Separate Salaried Shop Employees (Kormocari)
-- Separates non-app salaried shop workers from app-using Duty Staff Partners
-- ============================================================================

-- 1. Dedicated Shop Employees table (Dokaner Alada Kormocari)
create table if not exists public.shop_employees (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  designation text not null default 'Shop Worker',
  monthly_base_salary_bdt numeric(12, 2) not null default 0 check (monthly_base_salary_bdt >= 0),
  active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shop_employees_active_name_idx
  on public.shop_employees (active, name);
create index if not exists shop_employees_created_by_idx
  on public.shop_employees (created_by);

create or replace function private.shop_employees_before_write()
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

revoke all on function private.shop_employees_before_write() from public, anon, authenticated;

drop trigger if exists trg_shop_employees_before_write on public.shop_employees;
create trigger trg_shop_employees_before_write
before insert or update on public.shop_employees
for each row execute function private.shop_employees_before_write();

alter table public.shop_employees enable row level security;
revoke all on public.shop_employees from anon;
grant select, insert, update, delete on public.shop_employees to authenticated;

drop policy if exists shop_employees_select_auth on public.shop_employees;
create policy shop_employees_select_auth on public.shop_employees
for select to authenticated
using (
  exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.active = true
  )
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

drop policy if exists shop_employees_admin_insert on public.shop_employees;
create policy shop_employees_admin_insert on public.shop_employees
for insert to authenticated
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists shop_employees_admin_update on public.shop_employees;
create policy shop_employees_admin_update on public.shop_employees
for update to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists shop_employees_admin_delete on public.shop_employees;
create policy shop_employees_admin_delete on public.shop_employees
for delete to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

-- 2. Extend money_staff_payouts to link shop_employees cleanly
alter table public.money_staff_payouts
  alter column staff_id drop not null,
  add column if not exists employee_id uuid references public.shop_employees(id) on delete cascade;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'money_staff_payouts_recipient_chk'
  ) then
    alter table public.money_staff_payouts
      add constraint money_staff_payouts_recipient_chk
      check (employee_id is not null or staff_id is not null);
  end if;
end $$;

create index if not exists money_staff_payouts_employee_month_idx
  on public.money_staff_payouts (employee_id, month_key, payout_date desc);

-- Allow authenticated Duty Partners & Admin to view shop employee payouts in View Mode
drop policy if exists money_staff_payouts_select_own_or_admin on public.money_staff_payouts;
drop policy if exists money_staff_payouts_select_auth on public.money_staff_payouts;
create policy money_staff_payouts_select_auth on public.money_staff_payouts
for select to authenticated
using (
  exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.active = true
  )
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

-- 3. Add shop_employees to supabase_realtime publication
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'shop_employees'
  ) then
    execute 'alter publication supabase_realtime add table public.shop_employees';
  end if;
end $$;
