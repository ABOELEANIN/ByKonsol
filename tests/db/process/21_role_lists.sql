-- The external organization lists of Master Data (vendors, embassies ...) read and change the organization itself, not a copy.
set client_min_messages = warning;
select t.as_person('platform');
set session_replication_role = replica;
-- the lists of the tests before this one have no table behind them
delete from public.mdx_tables where code <> all (array['PTY', 'VND', 'LSP', 'GOV', 'EMB']);
insert into public.mdx_tables (code, title, grp, cols, key_cols, core_sql)
select c, c, 'External organizations', format('[{"n":"%1$s_CODE","t":"text"},{"n":"PRT_CODE","t":"text"},{"n":"%1$s_NAME","t":"text"},{"n":"CNT_CODE","t":"text"},{"n":"PHONE","t":"text"},{"n":"RATE","t":"number"},{"n":"APPROVED","t":"yesno"},{"n":"ACTIVE","t":"yesno"}]', c)::jsonb,
       array[c || '_CODE'], '-' from unnest(array['VND', 'LSP', 'GOV', 'EMB']) c
 where not exists (select 1 from public.mdx_tables where code = c);
insert into public.mdx_tables (code, title, grp, cols, key_cols, core_sql)
select 'PTY', 'PTY', 'External organizations', '[{"n":"PTY_CODE","t":"text"},{"n":"PTY_NAME","t":"text"}]', array['PTY_CODE'],
       $q$select 'a1000000-0000-0000-0000-000000000001'::uuid tenant_id, code row_key, now() updated_at, null::uuid updated_by, '{}'::uuid[] assigned_tenants,
          '{}'::uuid[] assigned_departments, code pty_code, name_en pty_name, null::jsonb extra from core.org_type$q$
 where not exists (select 1 from public.mdx_tables where code = 'PTY');
reset session_replication_role;
update public.mdx_tables set core_sql = md.role_list_sql(code) where code in ('VND', 'LSP', 'GOV', 'EMB');
select md.rebuild_view();

create function t.list(p_code text) returns table (row_key text, data jsonb) language sql as $$
  select r.row_key, r.data from public.mdx_rows r join public.mdx_tables m on m.id = r.table_id where m.code = p_code and r.tenant_id = t.id('NILE') $$;
create function t.put(p_code text, p_key text, p_data jsonb) returns void language sql as $$
  select md.apply_upsert(m.id, t.id('NILE'), p_key, p_data, null, '{}', '{}') from public.mdx_tables m where m.code = p_code $$;
create function t.take(p_code text, p_key text) returns void language sql as $$
  select md.apply_delete(m.id, t.id('NILE'), p_key, '{}') from public.mdx_tables m where m.code = p_code $$;
create function t.ext(p_name text, p_role text, p_type text) returns text language plpgsql as $$
declare v uuid := public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'name', p_name, 'country', 'EG', 'roles', jsonb_build_array(p_role), 'org_type', p_type));
begin return (select internal_code from core.organization_partners where id = v); end $$;

insert into core.org_role_type (code, label_en, role_group) values ('GOV', 'Government', 'INSTITUTION'), ('LSP', 'Logistics service provider', 'SERVICE') on conflict do nothing;
select t.ext('List Vendor', 'VND', null) as vnd, t.ext('List Ministry', 'CUS', 'GOV') as gov, t.ext('List Embassy', 'CUS', 'FGE') as emb, t.ext('List Plain', 'CUS', null) as plain \gset
insert into core.organization_partner_roles (organization_uid, partner_uid, role_code, valid_from)
select organization_uid, partner_uid, 'GOV', current_date from core.organization_partners where organization_uid = core.tenant_org(t.id('NILE')) and internal_code in (:'gov', :'emb');

select t.ok('role lists', 'a vendor is in the list without any copy', (select data ->> 'VND_NAME' = 'List Vendor' and data ->> 'CNT_CODE' = 'EG' and data ->> 'ACTIVE' = 'Y' from t.list('VND') where row_key = :'vnd'));
update core.organization_partners set display_name = 'List Vendor New' where internal_code = :'vnd' and organization_uid = core.tenant_org(t.id('NILE'));
select t.ok('role lists', 'a new name shows at once', (select data ->> 'VND_NAME' = 'List Vendor New' from t.list('VND') where row_key = :'vnd'));
select t.ok('role lists', 'the ministry is governmental, the embassy foreign', exists (select 1 from t.list('GOV') where row_key = :'gov') and not exists (select 1 from t.list('GOV') where row_key = :'emb')
  and exists (select 1 from t.list('EMB') where row_key = :'emb') and not exists (select 1 from t.list('EMB') where row_key = :'gov'));

select t.put('VND', :'vnd', jsonb_build_object('VND_CODE', :'vnd', 'PRT_CODE', :'vnd', 'VND_NAME', 'List Vendor Saved', 'CNT_CODE', 'EG', 'PHONE', '123', 'RATE', '2.5', 'APPROVED', 'Y', 'ACTIVE', 'Y'));
select t.ok('role lists', 'saving changes the organization''s record', (select display_name = 'List Vendor Saved' and custom_fields ->> 'CNT_CODE' is null from core.organization_partners where internal_code = :'vnd' and organization_uid = core.tenant_org(t.id('NILE'))));
select t.ok('role lists', 'the list''s own columns are kept', (select data ->> 'PHONE' = '123' and (data ->> 'RATE')::numeric = 2.5 and data ->> 'APPROVED' = 'Y' from t.list('VND') where row_key = :'vnd'));
select t.ok('role lists', 'no second copy of name and country', (select not details ?| array['VND_NAME', 'CNT_CODE', 'PRT_CODE', 'ACTIVE'] from core.organization_partner_roles where id = md.role_row('VND', t.id('NILE'), :'vnd')));

select t.put('LSP', 'LSP-T1', jsonb_build_object('LSP_CODE', 'LSP-T1', 'PRT_CODE', :'plain', 'PHONE', '9'));
select t.ok('role lists', 'an external organization joins a list under its own code', (select data ->> 'PRT_CODE' = :'plain' and data ->> 'LSP_NAME' = 'List Plain' from t.list('LSP') where row_key = 'LSP-T1'));
select t.refused('role lists', 'a second code for the same one', format('select t.put(%L, %L, %L)', 'LSP', 'LSP-T2', jsonb_build_object('PRT_CODE', :'plain')), 'already has a LSP code');
select t.refused('role lists', 'an organization that does not exist', format('select t.put(%L, %L, %L)', 'VND', 'NO-SUCH', '{"PRT_CODE":"NO-SUCH"}'), 'not found');
select t.take('LSP', 'LSP-T1');
select t.ok('role lists', 'taken off the list, the organization stays', not exists (select 1 from t.list('LSP') where data ->> 'PRT_CODE' = :'plain')
  and (select is_active from core.organization_partners where internal_code = :'plain' and organization_uid = core.tenant_org(t.id('NILE'))));
select t.ok('role lists', 'another organization''s rows are not touched', md.role_row('VND', t.id('DELTA'), :'vnd') is null);

select t.put('PTY', 'BNK', '{"PTY_NAME":"Banks and lenders"}');
select t.ok('role lists', 'the types are the organization types', (select data ->> 'PTY_NAME' = 'Banks and lenders' from public.mdx_rows r join public.mdx_tables m on m.id = r.table_id where m.code = 'PTY' and r.row_key = 'BNK')
  and (select name_en = 'Banks and lenders' from core.org_type where code = 'BNK'));
select t.take('PTY', 'BNK');
select t.ok('role lists', 'a type is switched off, not removed', (select not is_active from core.org_type where code = 'BNK'));
