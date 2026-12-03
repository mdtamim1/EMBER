-- ============================================================================
-- EMBER Attendance — Phase 7 Admin Control Center Settings & Ledger Index
-- ============================================================================

-- 1. Add shop operating hours fields to shop_settings
alter table public.shop_settings
  add column if not exists shop_open_time text not null default '07:00'
    check (shop_open_time ~ '^\d{2}:\d{2}$'),
  add column if not exists shop_close_time text not null default '22:00'
    check (shop_close_time ~ '^\d{2}:\d{2}$');

-- 2. Partial index for unsettled ledger balances
create index if not exists ledger_unsettled_idx
  on public.ledger_entries (from_staff_id, to_staff_id)
  where settled = false;
