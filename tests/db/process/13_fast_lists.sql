-- The lists a browser keeps (reference lists, ports, items, partners) and the counts in Master Data: the stored copy
-- gives the same answer as reading everything again, follows every change, and never shows one organization's rows to another.
set session_replication_role = replica;
insert into public.mdx_tables (id, code, title, key_cols, scope, access)
select v.id, v.code, v.code, array[v.code || '_CODE'], v.scope, v.access::jsonb from (values
  ('4ffba148-a789-40e6-8b2e-c2615162f482'::uuid, 'CUR', 'portal', '{"lm":"R","ext":"R","int":"R"}'),
  ('66d34180-eaae-4db9-a7d2-d28ded3902ad', 'PRT', 'company', '{"lm":"O","ext":"O","int":"R"}'),
  ('d1ee2fb5-c555-43f7-910a-48f62b800cfe', 'PDP', 'company', '{"lm":"O","ext":"O","int":"R"}')) v(id, code, scope, access)
where not exists (select 1 from public.mdx_tables m where m.id = v.id);
set session_replication_role = origin;
insert into md.cur (tenant_id, row_key, cur_code) select tenant_id, 'T' || g, 'T' || g from generate_series(1, 3) g, (select tenant_id from public.users where id = t.id('platform')) x;
insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code, active, seaport)
select tenant_id, v.c, v.c, v.c, 'EG', v.a, true from (select tenant_id from public.users where id = t.id('platform')) x, (values ('EGAAA', true), ('EGBBB', null), ('EGOFF', false)) v(c, a);
insert into md.pdp (tenant_id, row_key)
select l.tenant_id, cp.internal_code from core.organization_partners cp join core.org_tenant_link l on l.org_uid = cp.organization_uid where cp.internal_code is not null on conflict do nothing;

create function t.fast(p_who text) returns void language plpgsql as $$
declare v_co text; v_tid uuid; x text;
begin
  perform t.as_person(p_who);
  v_tid := public.current_tenant_id();
  foreach x in array array['CUR', 'PRT'] loop
    perform t.ok('fast lists', p_who || ': ' || x || ' is the same as read again', public.fn_cache_mdx(x) = public.fn_cache_mdx_build(x));
    perform t.ok('fast lists', p_who || ': ' || x || ' the second time too', public.fn_cache_mdx(x) = public.fn_cache_mdx_build(x));
  end loop;
  perform t.ok('fast lists', p_who || ': partners are the same as read again', public.fn_partner_list_v2(null) = public.fn_partner_list_v2_build(null));
  perform t.ok('fast lists', p_who || ': only partners of the own organization, unless Portal Admin',
    public.is_platform_admin() or not exists (select 1 from jsonb_array_elements(public.fn_partner_list_v2(null)) p where (p ->> 'tenant_id')::uuid <> v_tid));
  perform t.ok('fast lists', p_who || ': every portal account in the list follows core.portal_account', not exists (
    select 1 from jsonb_array_elements(public.fn_partner_list_v2(null)) p
     where (p ->> 'portal_company') is distinct from
           case when core.portal_account((p ->> 'stakeholder_id')::uuid) in ('customer', 'partner') then p ->> 'stakeholder_id' end));
  perform t.ok('fast lists', p_who || ': linked organizations follow the rule for one pair', not exists (
    select 1 from core.organizations o cross join lateral (select o.organization_id = v_tid or exists (
        select 1 from public.tenant_stakeholders ts where ts.tenant_id = v_tid and ts.organization_id = o.organization_id
           and (core.portal_account(o.organization_id) = 'partner' or public.fn_pair_approved(v_tid, o.organization_id))) or exists (
        select 1 from public.tenant_stakeholders ts where ts.organization_id = v_tid and ts.tenant_id = o.organization_id
           and (core.portal_account(v_tid) = 'partner' or public.fn_pair_approved(v_tid, o.organization_id))) as yes) r
     where r.yes is distinct from (o.organization_id = any(public.mdx_linked_tenants()))));
  perform t.ok('fast lists', p_who || ': the count of PDP hides what public.mdx_partner_hidden hides', not exists (
    select 1 from public.mdx_counts() c join public.mdx_tables m on m.id = c.table_id and m.code = 'PDP'
     where c.n <> (select count(*) from public.mdx_rows r where r.table_id = m.id
                      and (public.is_platform_admin() or not public.mdx_partner_hidden('PDP', r.tenant_id, r.data))
                      and (public.mdx_level(m) = 'F' or (public.mdx_level(m) = 'O' and r.tenant_id = v_tid)
                           or (public.mdx_level(m) = 'R' and r.tenant_id = any(public.mdx_linked_tenants()))))));
end $$;
-- every count and the search in the ports, against the rules of public.mdx_can_see and public.mdx_level read row by row
create function t.light(p_who text) returns void language plpgsql as $$
declare x text;
begin
  perform t.as_person(p_who);
  perform t.ok('fast lists', p_who || ': counts are given for exactly the lists this person may see',
    (select array_agg(c.table_id order by c.table_id) from public.mdx_counts() c)
      is not distinct from (select array_agg(m.id order by m.id) from public.mdx_tables m where public.mdx_can_see(m)));
  perform t.ok('fast lists', p_who || ': every count is the number of rows the list shows', not exists (
    select 1 from public.mdx_counts() c
     where c.n <> coalesce((select p.total from public.mdx_page(c.table_id, null, 0, 1) p limit 1), 0)));
  foreach x in array array['EGA', 'egb', 'EG', 'New', '%', 'nothing here'] loop
    perform t.ok('fast lists', p_who || ': port search for "' || x || '" finds what reading all rows finds',
      (select array_agg(p.row_key order by p.row_key) from public.mdx_page((select id from public.mdx_tables where code = 'UNL'), x, 0, 500) p)
        is not distinct from (select array_agg(r.row_key order by r.row_key) from public.mdx_rows r
          where r.table_id = (select id from public.mdx_tables m where code = 'UNL' and public.mdx_can_see(m))
            and (r.row_key ilike '%' || x || '%' or r.data::text ilike '%' || x || '%')));
  end loop;
end $$;

select t.fast(k) from unnest(array['platform', 'manager', 'purchaser', 'other_manager']) k;
select t.light(k) from unnest(array['platform', 'manager', 'purchaser', 'other_manager']) k;

select t.as_person('manager');
select t.ok('fast lists', 'the currencies are kept once for all organizations', (select count(*) from public.cache_mdx_blob where code = 'CUR') = 2, (select string_agg(ctx, ' ') from public.cache_mdx_blob where code = 'CUR'));
insert into md.cur (tenant_id, row_key, cur_code) select tenant_id, 'T9', 'T9' from public.users where id = t.id('platform');
select t.ok('fast lists', 'a new currency is there at once', public.fn_cache_mdx('CUR') -> 'rows' @> '[["T9"]]');
select t.ok('fast lists', 'ports: the active ones, one stored copy', (select jsonb_agg(p ->> 0) from jsonb_array_elements(public.fn_cache_ports()) p where p ->> 0 in ('EGAAA', 'EGBBB', 'EGOFF')) = '["EGAAA", "EGBBB"]');
select t.ok('fast lists', 'and one stored copy of them', (select count(*) from public.cache_mdx_blob where code = 'UNL') = 1);
update md.unl set unl_name = 'New name' where unl_code = 'EGAAA';
select t.ok('fast lists', 'a renamed port is there at once', public.fn_cache_ports() @> '[["New name"]]');

-- items: the stored copy, a change, and the job that has the new copy ready
insert into md.uom (tenant_id, row_key, uom_code) select tenant_id, 'EA', 'EA' from public.users where id = t.id('platform') on conflict do nothing;
insert into goods_services.goods_services_type (organization_uid, type_code, name_en, name_ar, kind) values (goods_services.screen_company(null), 'FASTL', 'Fast list', 'Fast list', 'RAW') on conflict do nothing;
insert into goods_services.goods_services (organization_uid, item_code, type_code, description, base_uom, name_i18n)
select goods_services.screen_company(null), 'FAST-' || g, 'FASTL', 'Item ' || g, 'EA', jsonb_build_object('en', 'Item ' || g) from generate_series(1, 3) g;
insert into goods_services.goods_services_names (organization_uid, block, names) values (goods_services.screen_company(null), 'FAST-1', '{"tr": {"FAST-1": "Bir"}}');
select t.ok('fast lists', 'a name kept apart is in the list of that language', public.fn_cache_items('tr')::text like '%"tr": "Bir"%');
select t.ok('fast lists', 'items are the same as read again', public.fn_cache_items('en') = public.fn_cache_items_build(goods_services.screen_company(null), 'en'));
select t.ok('fast lists', 'the manager''s organization has items in this test', jsonb_array_length(public.fn_cache_items('en') -> 'rows') > 0);
update goods_services.goods_services set description = 'Changed for the fast list' where (organization_uid, item_code) = (select organization_uid, item_code from goods_services.goods_services where organization_uid = goods_services.screen_company(null) order by item_code limit 1);
select t.ok('fast lists', 'the job waits for a quiet minute', public.fn_cache_prewarm() = 0);
update public.cache_versions set changed_at = now() - interval '2 minutes' where list_key like 'items:%';
select t.ok('fast lists', 'then it makes the new copy', public.fn_cache_prewarm() = 2 and public.fn_cache_prewarm() = 0);
select t.ok('fast lists', 'and that copy has the change', (select b.body = public.fn_cache_items('en') and b.body::text like '%Changed for the fast list%'
  from public.cache_goods_services_blob b where b.organization = goods_services.screen_company(null) and b.lang = 'en'));
-- a click on the name of a column sorts the whole list, not the page that is shown
set session_replication_role = replica; -- GRADE is no column that this organization has
update goods_services.goods_services set net_weight_kg = case item_code when 'FAST-1' then 10 when 'FAST-2' then 9.5 end, attrs = jsonb_build_object('GRADE', case item_code when 'FAST-1' then 'b' when 'FAST-2' then 'C' else 'a' end)
 where item_code like 'FAST-%' and organization_uid = goods_services.screen_company(null);
set session_replication_role = origin;
create function t.goods_by(p_sort text, p_down boolean, p_from int default 0, p_most int default 100) returns text language sql as $$
  select string_agg(right(r ->> 'item_code', 1), '' order by n) from jsonb_array_elements(public.fn_items_page_by(null, 'FAST-', null, null, p_from, p_most, p_sort, p_down) -> 'rows') with ordinality x(r, n) $$;
select t.ok('fast lists', 'goods by weight: as numbers, without a weight last, in both directions', t.goods_by('NET KG', false) = '213' and t.goods_by('NET KG', true) = '123', t.goods_by('NET KG', false) || ' ' || t.goods_by('NET KG', true));
select t.ok('fast lists', 'goods by code, down, one page after the other', t.goods_by('CODE', true, 0, 2) = '32' and t.goods_by('CODE', true, 2, 2) = '1');
select t.ok('fast lists', 'goods by a column of the organization, capitals do not count', t.goods_by('GRADE', false) = '312' and t.goods_by('GRADE', true) = '213');
select t.ok('fast lists', 'goods by a column that is not there: as without a sort', t.goods_by('x'' or true --', false) = t.goods_by(null, false)
  and public.fn_items_page(null, 'FAST-') = public.fn_items_page_by(null, 'FAST-'));
set session_replication_role = replica; -- the rates only, without the rules of a daily rate
update public.mdx_tables set cols = '[{"n": "CUR_CODE"}, {"n": "RATE_TO_EGP"}]' where code = 'CUR';
update md.cur set rate_to_egp = case cur_code when 'T1' then 100 when 'T2' then 9.5 end where cur_code in ('T1', 'T2', 'T3');
set session_replication_role = origin;
create function t.currencies_by(p_sort text, p_down boolean) returns text language sql as $$
  select string_agg(right(p.row_key, 1), '' order by n) from public.mdx_page_by((select id from public.mdx_tables where code = 'CUR'), null, 0, 500, null, p_sort, p_down)
    with ordinality p(tenant_id, row_key, data, updated_at, assigned_tenants, assigned_departments, total, n) where p.row_key in ('T1', 'T2', 'T3') $$;
select t.ok('fast lists', 'Master Data by code, up and down', t.currencies_by('CUR_CODE', false) = '123' and t.currencies_by('CUR_CODE', true) = '321', concat(t.currencies_by('CUR_CODE', false), ' ', t.currencies_by('CUR_CODE', true)));
select t.ok('fast lists', 'Master Data by rate: as numbers, without a rate last, in both directions', t.currencies_by('RATE_TO_EGP', false) = '213' and t.currencies_by('RATE_TO_EGP', true) = '123', concat(t.currencies_by('RATE_TO_EGP', false), ' ', t.currencies_by('RATE_TO_EGP', true)));
select t.ok('fast lists', 'Master Data by a column that is not there: as without a sort', t.currencies_by('x''; select 1 --', true) = t.currencies_by(null, false));
select t.ok('fast lists', 'a sorted page starts where the page before it ends', (select array_agg(row_key) from public.mdx_page_by((select id from public.mdx_tables where code = 'CUR'), null, 1, 2, null, 'CUR_CODE', true))
  = (select (array_agg(row_key))[2:3] from public.mdx_page_by((select id from public.mdx_tables where code = 'CUR'), null, 0, 3, null, 'CUR_CODE', true)));
select t.ok('fast lists', 'words, long codes and nothing are no numbers', public.fn_number_in('-12.50') = -12.5 and coalesce(public.fn_number_in('1e5'), public.fn_number_in('12345678901234567890'), public.fn_number_in('')) is null);

set role authenticated;
select t.refused('fast lists', 'nobody builds another organization''s items', 'select public.fn_cache_items_build(''EGX00000001'', ''en'')', 'permission denied');
select t.refused('fast lists', 'nobody starts the job', 'select public.fn_cache_prewarm()', 'permission denied');
select t.refused('fast lists', 'nobody reads the stored copies', 'select * from public.cache_mdx_blob', 'permission denied');
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);
select t.ok('fast lists', 'without a sign-in there are no ports', public.fn_cache_ports() is null);
reset role;
