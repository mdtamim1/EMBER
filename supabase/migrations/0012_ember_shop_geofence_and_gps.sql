-- ============================================================================
-- EMBER Attendance — Shop Location Map Geofence & GPS Verification Lock
-- Restricts face check-ins & manual attendance reviews to the Admin's
-- pinned shop map boundary.
-- ============================================================================

-- 1. Add shop map location & geofence radius configuration to public.shop_settings
alter table public.shop_settings
  add column if not exists geofence_enabled boolean not null default false,
  add column if not exists shop_latitude double precision
    check (shop_latitude is null or (shop_latitude >= -90 and shop_latitude <= 90)),
  add column if not exists shop_longitude double precision
    check (shop_longitude is null or (shop_longitude >= -180 and shop_longitude <= 180)),
  add column if not exists shop_radius_meters integer not null default 50
    check (shop_radius_meters >= 10 and shop_radius_meters <= 1000),
  add column if not exists shop_location_label text not null default '';

-- 2. Record verified check-in GPS coordinates & distance from shop on attendance rows
alter table public.attendance
  add column if not exists checkin_latitude double precision,
  add column if not exists checkin_longitude double precision,
  add column if not exists checkin_accuracy_meters numeric(8, 2),
  add column if not exists checkin_distance_meters numeric(10, 2);

-- 3. Allow outside_geofence logging in face_scan_attempts.result
do $$
declare
  c_name text;
begin
  select con.conname
  into c_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'face_scan_attempts'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%result%';

  if c_name is not null then
    execute format('alter table public.face_scan_attempts drop constraint %I', c_name);
  end if;
end $$;

alter table public.face_scan_attempts
  add constraint face_scan_attempts_result_check
  check (
    result in (
      'matched',
      'mismatch',
      'liveness_failed',
      'rate_limited',
      'no_enrollment',
      'manual_review',
      'outside_geofence'
    )
  );
