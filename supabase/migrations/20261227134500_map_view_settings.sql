-- The Portal Super Admin sets for everyone from how far My MAP looks at things: at which level each kind of close-up opens, how near
-- a click on cargo goes, how far one press of + and - goes on the globe, and how high the globe stays over what was picked.
-- Only what differs from the standard is kept; the standard is in the app (src/features/my-map/lib/viewSettings.ts).
-- Undo: drop public.fn_map_view(), public.fn_map_view_save(jsonb) and the column public.workflow_settings.map_view.
set local lock_timeout = '3s';

alter table public.workflow_settings add column map_view jsonb not null default '{}' check (jsonb_typeof(map_view) = 'object');
comment on column public.workflow_settings.map_view is
  'My MAP: opening levels of the close-up, zoom steps and flight heights that differ from the standard, set by the Portal Super Admin';

create function public.fn_map_view() returns jsonb
 language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  select coalesce((select map_view from public.workflow_settings where id = 1), '{}')
$function$;
comment on function public.fn_map_view() is 'My MAP: the view settings that differ from the standard, for every signed-in person';

-- Takes the place of all earlier choices, so an empty object brings the standard back.
create function public.fn_map_view_save(p_view jsonb) returns jsonb
 language plpgsql security definer set search_path to 'public', 'pg_temp'
as $function$
declare wrong text;
begin
  if not coalesce(public.is_super_admin(), false) then
    raise exception 'Only the Portal Super Admin can change this' using errcode = '42501';
  end if;
  if jsonb_typeof(p_view) is distinct from 'object' then raise exception 'These are no settings of the map'; end if;
  select v.key into wrong
  from jsonb_each(p_view) v
  left join (values ('ship', 2, 25), ('plane', 2, 25), ('truck', 2, 25), ('port', 2, 25), ('airport', 2, 25), ('customs', 2, 25), ('site', 2, 25),
    ('cargo', 1.5, 10), ('zoom_in', 10, 90), ('zoom_out', 10, 300), ('way_km', 2, 20000), ('place_km', 2, 20000)) l (key, least, most) using (key)
  where l.key is null or jsonb_typeof(v.value) <> 'number'
    or case when jsonb_typeof(v.value) = 'number' then (v.value #>> '{}')::numeric not between l.least and l.most end
  limit 1;
  if wrong is not null then raise exception 'This number is not possible: %', wrong; end if;
  insert into public.workflow_settings (id, map_view) values (1, p_view)
  on conflict (id) do update set map_view = excluded.map_view, updated_at = now();
  return p_view;
end $function$;
comment on function public.fn_map_view_save(jsonb) is 'My MAP: keeps the view settings for everyone (Portal Super Admin only)';

revoke all on function public.fn_map_view(), public.fn_map_view_save(jsonb) from public, anon;
grant execute on function public.fn_map_view(), public.fn_map_view_save(jsonb) to authenticated, service_role;

select public.fn_app_change_note('My MAP', 'Settings, MY MAP SETTINGS: the Portal Super Admin sets for everyone how near the globe and the close-up look');
