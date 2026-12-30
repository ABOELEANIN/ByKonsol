set local lock_timeout = '3s';
-- Every user sees dates and times in a time zone of their own choice (docs/adr/0081). Without a choice it is the zone of the
-- country of their organization (md.cnt.time_zone). Saved moments do not change: this is only how they are shown and typed.

alter table public.users add column if not exists time_zone text check (length(time_zone) between 1 and 64);
comment on column public.users.time_zone is 'IANA time zone in which this person sees dates and times. Empty = the time zone of the country of the organization.';

/* the choice of the signed-in person, never of the one as whom they act, and the zone that counts without a choice */
create or replace function public.fn_my_time_zone() returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('own', u.time_zone, 'country', c.zone)
    from public.users u
    left join core.organizations o on o.organization_id = u.tenant_id
    -- a country with several zones has the one of its capital; the few without a capital name two, and the first counts
    left join lateral (select nullif(btrim(split_part(m.time_zone, ',', 1)), '') as zone from md.cnt m where m.cnt_code = o.country_code) c on true
   where u.id = (select auth.uid())
$$;

create or replace function public.fn_my_time_zone_set(p_zone text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v uuid := auth.uid(); c jsonb := public.fn_ctx(); z text := nullif(btrim(coalesce(p_zone, '')), '');
begin
  if v is null then return jsonb_build_object('ok', false, 'reason', 'Not signed in'); end if;
  if (c ->> 'int_user') is not null or (c ->> 'ext') is not null then
    return jsonb_build_object('ok', false, 'reason', 'Stop acting as another user before changing your time zone'); end if;
  if z is not null and not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = z) then
    return jsonb_build_object('ok', false, 'reason', 'This time zone is not known'); end if;
  update public.users set time_zone = z where id = v and is_active and removed_at is null;
  if not found then return jsonb_build_object('ok', false, 'reason', 'This account is switched off'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.fn_my_time_zone(), public.fn_my_time_zone_set(text) from public, anon;
grant execute on function public.fn_my_time_zone(), public.fn_my_time_zone_set(text) to authenticated, service_role;

select public.fn_app_change_note('Settings', 'Every user can set a time zone of their own on ALL SETTINGS, card TIME ZONE SETTINGS. Without a choice the app uses the time zone of the country of the organization. All dates with an hour are shown and typed in that zone. Saved moments, free days, demurrage, detention and storage do not change, and a day without an hour is the same day for everybody.');
