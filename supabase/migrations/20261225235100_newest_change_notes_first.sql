-- The nightly update of the in-app documentation gets a summary of what changed, cut at 24,000 characters. The change notes stood last
-- in it, the newest at the very end, so on a busy day the newest notes were the ones that were cut off. Now they come first.
CREATE OR REPLACE FUNCTION public.fn_app_doc_change_summary(p_old jsonb, p_new jsonb, p_last_mig text, p_last_note bigint)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
as $function$
declare
  s text := ''; x text;
  v_all constant int := 24000;    -- what one question to the AI may hold
  v_notes constant int := 20000;  -- of it for the notes; the lists of the database take what the notes leave
  v_long int; v_told text := '';
begin
  select string_agg(version || ' ' || name, '; ' order by version) into x
    from supabase_migrations.schema_migrations where p_last_mig is not null and version > p_last_mig;
  if x is not null then s := s || 'Database changes applied (migrations): ' || x || chr(10); end if;
  if p_old is not null then
    select string_agg(k, ', ') into x from jsonb_object_keys(p_new->'t') k where not (p_old->'t') ? k;
    if x is not null then s := s || 'New tables/views: ' || x || chr(10); end if;
    select string_agg(k, ', ') into x from jsonb_object_keys(p_old->'t') k where not (p_new->'t') ? k;
    if x is not null then s := s || 'Removed tables/views: ' || x || chr(10); end if;
    select string_agg(k || ' (+' || coalesce(a, '-') || ' / -' || coalesce(r, '-') || ')', '; ') into x from (
      select k,
        (select string_agg(c, ', ') from jsonb_array_elements_text(p_new->'t'->k) c where not (p_old->'t'->k) ? c) a,
        (select string_agg(c, ', ') from jsonb_array_elements_text(p_old->'t'->k) c where not (p_new->'t'->k) ? c) r
      from jsonb_object_keys(p_new->'t') k where (p_old->'t') ? k and (p_old->'t'->k) <> (p_new->'t'->k)) z;
    if x is not null then s := s || 'Changed columns (+added / -removed): ' || x || chr(10); end if;
    select string_agg(f, ', ') into x from jsonb_array_elements_text(p_new->'f') f where not (p_old->'f') ? f;
    if x is not null then s := s || 'New functions: ' || x || chr(10); end if;
    select string_agg(f, ', ') into x from jsonb_array_elements_text(p_old->'f') f where not (p_new->'f') ? f;
    if x is not null then s := s || 'Removed functions: ' || x || chr(10); end if;
  end if;
  -- The notes say what people see, so they come before the lists of the database and the newest come first.
  -- On a day with too many of them the long ones are shortened, all to the same length, and none is left out.
  select max(c) into v_long from generate_series(80, 4000, 20) c
   where (select sum(least(length(n.note), c) + length(n.area) + 16) from public.app_change_notes n where n.id > coalesce(p_last_note, 0)) <= v_notes;
  select string_agg(to_char(n.created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD') || ' [' || n.area || '] '
                    || case when length(n.note) > coalesce(v_long, 80) then left(n.note, coalesce(v_long, 80) - 1) || '…' else n.note end, chr(10) order by n.id desc) into x
    from public.app_change_notes n where n.id > coalesce(p_last_note, 0);
  if x is not null then v_told := 'App change notes, the newest first:' || chr(10) || x || chr(10); end if;
  return nullif(left(v_told || s, v_all), '');
end $function$;

select public.fn_app_change_note('Documentation', 'The nightly update of the in-app documentation reads the newest change notes first, so on a busy day no note is left out any more.');
