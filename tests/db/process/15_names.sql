-- public.fn_companies asked for a few organizations gives exactly the rows of the whole list, and nothing the person may not see.
create function t.names(p_who text) returns void language plpgsql as $$
declare v_all uuid[] := array(select organization_id from core.organizations);
begin
  perform t.as_person(p_who);
  perform t.ok('names', p_who || ': asked by id = the whole list', not exists (
    (select x::text from public.fn_companies() x except select x::text from public.fn_companies(v_all[1:500]) x)
    union all (select x::text from public.fn_companies(v_all[1:500]) x except select x::text from public.fn_companies() x)));
  perform t.ok('names', p_who || ': one at a time too', (select count(*) from unnest(v_all) i cross join lateral public.fn_companies(array[i]) c) = (select count(*) from public.fn_companies()));
  perform t.ok('names', p_who || ': only organizations the person may see', public.is_platform_admin() or not exists (
    select 1 from public.fn_companies(v_all[1:500]) c where c.id not in (select public.fn_visible_company_ids())));
end $$;
select t.ok('names', 'the test world has fewer than 500 organizations, so ids take the short way', (select count(*) from core.organizations) between 3 and 500);
select t.names(k) from unnest(array['platform', 'manager', 'purchaser', 'other_manager']) k;
select t.as_person('manager');
select t.ok('names', 'no ids = no rows', (select count(*) from public.fn_companies('{}')) = 0);
