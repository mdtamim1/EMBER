-- ============================================================================
-- EMBER Attendance — Phase 14 Money Settlement, Utility Bills, Salary & Audit
-- ============================================================================

-- 1. Staff salary baseline + Admin Leave Mode delegation flag on public.users
alter table public.users
  add column if not exists monthly_base_salary_bdt numeric(12, 2) not null default 0
    check (monthly_base_salary_bdt >= 0),
  add column if not exists can_enter_daily_settlement boolean not null default false;

create index if not exists users_can_enter_daily_settlement_idx
  on public.users (can_enter_daily_settlement)
  where can_enter_daily_settlement = true;

-- 2. Date-wise Shop Money Settlements (Cash In, Bazar, Utility + Bills, Employ, Savings)
create table if not exists public.daily_money_settlements (
  id uuid primary key default gen_random_uuid(),
  settlement_date date not null unique,
  month_key text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  cash_in_bdt numeric(12, 2) not null default 0 check (cash_in_bdt >= 0),
  opening_cash_override_bdt numeric(12, 2) check (opening_cash_override_bdt >= 0),
  bazar_bdt numeric(12, 2) not null default 0 check (bazar_bdt >= 0),
  daily_utility_bdt numeric(12, 2) not null default 0 check (daily_utility_bdt >= 0),
  water_bill_bdt numeric(12, 2) not null default 0 check (water_bill_bdt >= 0),
  electricity_bill_bdt numeric(12, 2) not null default 0 check (electricity_bill_bdt >= 0),
  shop_rent_bdt numeric(12, 2) not null default 0 check (shop_rent_bdt >= 0),
  utility_total_bdt numeric(12, 2) generated always as (
    daily_utility_bdt + water_bill_bdt + electricity_bill_bdt + shop_rent_bdt
  ) stored,
  employ_misc_bdt numeric(12, 2) not null default 0 check (employ_misc_bdt >= 0),
  employ_payouts_bdt numeric(12, 2) not null default 0 check (employ_payouts_bdt >= 0),
  employ_total_bdt numeric(12, 2) generated always as (
    employ_misc_bdt + employ_payouts_bdt
  ) stored,
  today_savings_bdt numeric(12, 2) not null default 0 check (today_savings_bdt >= 0),
  notes text not null default '',
  bill_notes text not null default '',
  entered_by_role text not null default 'admin' check (entered_by_role in ('admin', 'staff')),
  is_admin_verified boolean not null default false,
  verified_by uuid references public.users(id) on delete set null,
  verified_at timestamptz,
  created_by uuid references public.users(id) on delete set null,
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists daily_money_settlements_month_date_idx
  on public.daily_money_settlements (month_key, settlement_date desc);
create index if not exists daily_money_settlements_created_by_idx
  on public.daily_money_settlements (created_by);
create index if not exists daily_money_settlements_updated_by_idx
  on public.daily_money_settlements (updated_by);
create index if not exists daily_money_settlements_verified_by_idx
  on public.daily_money_settlements (verified_by);

-- 3. Individual Employee Payouts (Advances, Allowances, Month-End Salary, Bonus)
create table if not exists public.money_staff_payouts (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid references public.daily_money_settlements(id) on delete cascade,
  payout_date date not null,
  month_key text not null check (month_key ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  staff_id uuid not null references public.users(id) on delete cascade,
  amount_bdt numeric(12, 2) not null check (amount_bdt > 0),
  payout_type text not null check (
    payout_type in ('advance', 'salary', 'daily_allowance', 'bonus', 'other')
  ),
  notes text not null default '',
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists money_staff_payouts_month_date_idx
  on public.money_staff_payouts (month_key, payout_date desc);
create index if not exists money_staff_payouts_staff_month_idx
  on public.money_staff_payouts (staff_id, month_key, payout_date desc);
create index if not exists money_staff_payouts_settlement_id_idx
  on public.money_staff_payouts (settlement_id);
create index if not exists money_staff_payouts_created_by_idx
  on public.money_staff_payouts (created_by);

-- 4. Triggers: Keep month_key deterministic and keep employ_payouts_bdt in sync
create or replace function private.settlement_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.month_key :=
    lpad((extract(year from new.settlement_date)::int)::text, 4, '0')
    || '-'
    || lpad((extract(month from new.settlement_date)::int)::text, 2, '0');
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.settlement_before_write() from public, anon, authenticated;

drop trigger if exists trg_daily_money_settlements_before_write on public.daily_money_settlements;
create trigger trg_daily_money_settlements_before_write
before insert or update on public.daily_money_settlements
for each row execute function private.settlement_before_write();

create or replace function private.payout_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settlement_id uuid;
begin
  new.month_key :=
    lpad((extract(year from new.payout_date)::int)::text, 4, '0')
    || '-'
    || lpad((extract(month from new.payout_date)::int)::text, 2, '0');
  new.updated_at := now();

  insert into public.daily_money_settlements (
    settlement_date,
    month_key,
    entered_by_role,
    created_by,
    updated_by
  )
  values (
    new.payout_date,
    new.month_key,
    'admin',
    new.created_by,
    new.created_by
  )
  on conflict (settlement_date) do nothing;

  select id into v_settlement_id
  from public.daily_money_settlements
  where settlement_date = new.payout_date;

  new.settlement_id := v_settlement_id;
  return new;
end;
$$;

revoke all on function private.payout_before_write() from public, anon, authenticated;

drop trigger if exists trg_money_staff_payouts_before_write on public.money_staff_payouts;
create trigger trg_money_staff_payouts_before_write
before insert or update on public.money_staff_payouts
for each row execute function private.payout_before_write();

create or replace function private.recompute_settlement_employ_payouts(target_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if target_date is null then
    return;
  end if;

  update public.daily_money_settlements d
  set employ_payouts_bdt = coalesce(
    (
      select sum(p.amount_bdt)
      from public.money_staff_payouts p
      where p.payout_date = target_date
    ),
    0
  )
  where d.settlement_date = target_date;
end;
$$;

revoke all on function private.recompute_settlement_employ_payouts(date) from public, anon, authenticated;

create or replace function private.payout_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.recompute_settlement_employ_payouts(old.payout_date);
    return old;
  end if;

  if tg_op = 'UPDATE' and old.payout_date is distinct from new.payout_date then
    perform private.recompute_settlement_employ_payouts(old.payout_date);
  end if;

  perform private.recompute_settlement_employ_payouts(new.payout_date);
  return new;
end;
$$;

revoke all on function private.payout_after_change() from public, anon, authenticated;

drop trigger if exists trg_money_staff_payouts_after_change on public.money_staff_payouts;
create trigger trg_money_staff_payouts_after_change
after insert or update or delete on public.money_staff_payouts
for each row execute function private.payout_after_change();

-- 5. Strict Row-Level Security (All writes from staff leave-mode are gated server-side)
alter table public.daily_money_settlements enable row level security;
alter table public.money_staff_payouts enable row level security;

revoke all on public.daily_money_settlements from anon;
revoke all on public.money_staff_payouts from anon;

grant select, insert, update, delete on public.daily_money_settlements to authenticated;
grant select, insert, update, delete on public.money_staff_payouts to authenticated;

drop policy if exists daily_money_settlements_select_auth on public.daily_money_settlements;
create policy daily_money_settlements_select_auth on public.daily_money_settlements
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

drop policy if exists daily_money_settlements_admin_insert on public.daily_money_settlements;
create policy daily_money_settlements_admin_insert on public.daily_money_settlements
for insert to authenticated
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists daily_money_settlements_admin_update on public.daily_money_settlements;
create policy daily_money_settlements_admin_update on public.daily_money_settlements
for update to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists daily_money_settlements_admin_delete on public.daily_money_settlements;
create policy daily_money_settlements_admin_delete on public.daily_money_settlements
for delete to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists money_staff_payouts_select_own_or_admin on public.money_staff_payouts;
create policy money_staff_payouts_select_own_or_admin on public.money_staff_payouts
for select to authenticated
using (
  staff_id = (select auth.uid())
  or (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin')
);

drop policy if exists money_staff_payouts_admin_insert on public.money_staff_payouts;
create policy money_staff_payouts_admin_insert on public.money_staff_payouts
for insert to authenticated
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists money_staff_payouts_admin_update on public.money_staff_payouts;
create policy money_staff_payouts_admin_update on public.money_staff_payouts
for update to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'))
with check ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

drop policy if exists money_staff_payouts_admin_delete on public.money_staff_payouts;
create policy money_staff_payouts_admin_delete on public.money_staff_payouts
for delete to authenticated
using ((((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'));

-- 6. Publish Realtime events cleanly
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'daily_money_settlements'
  ) then
    execute 'alter publication supabase_realtime add table public.daily_money_settlements';
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'money_staff_payouts'
  ) then
    execute 'alter publication supabase_realtime add table public.money_staff_payouts';
  end if;
end $$;
