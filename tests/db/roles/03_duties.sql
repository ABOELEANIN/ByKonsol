-- What the seven kinds of people may do with the daily work of one organization (NILE of tests/db/process/01_world.sql):
-- every operation is tried by everybody, through the same functions and tables that the screens use, and undone again.
-- `may` has one letter per person, in the order of t.who: y = allowed, n = refused. Loaded after process/01 to 03.
create table t.who (n int primary key, name text, k text);
insert into t.who values (1, 'super admin', 'super'), (2, 'logistics manager', 'manager'), (3, 'department manager', 'dept_manager'),
  (4, 'internal user', 'purchaser'), (5, 'external partner', 'delta_manager'), (6, 'inactive user', 'inactive'), (7, 'unassigned user', 'unassigned');
insert into t.ids select k, md5(k)::uuid from unnest(array['super', 'dept_manager', 'inactive', 'unassigned']) k;
insert into auth.users (id, email, aud, role) select t.id(k), k || '@example.com', 'authenticated', 'authenticated' from unnest(array['super', 'dept_manager', 'inactive', 'unassigned']) k;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role, is_active)
select t.id(k), t.id(org), r::public.tenant_role, k, k || '@example.com', k, pr::public.portal_role, active from (values
  ('super', 'BYK', 'ADMIN', 'super_admin', true), ('dept_manager', 'NILE', 'OPERATOR', 'stakeholder_user', true),
  ('inactive', 'NILE', 'ADMIN', 'logistics_manager', false), ('unassigned', 'NILE', 'OPERATOR', 'stakeholder_user', true)) v (k, org, r, pr, active);
-- The department manager leads Purchasing: the purchaser reports to this person
insert into public.user_departments (user_id, department_id) select t.id('dept_manager'), id from public.departments where organization_id = t.id('NILE') and name = 'Purchasing' on conflict do nothing;
update public.users set manager_id = t.id('dept_manager') where id = t.id('purchaser');
insert into public.modules (code, name, direction, scope, family) values ('CST', 'Customs', 'INBOUND', 'FOREIGN', 'COMPLIANCE') on conflict do nothing;

set role authenticated;
select t.as_person('manager');
select t.ship('DUTY');
select t.ship('DUTY-2');
select public.fn_set_my_step_status(t.ss('DUTY-2', 's_docs'), 'COMPLETED');
select public.fn_module_save('CST', true);
select t.keep('d_invoice', (public.fn_invoice_save(jsonb_build_object('invoice_no', 'D-1', 'seller_org_uid', t.org('DELTA'), 'currency', 'USD', 'lines', '[{"description": "x", "quantity": 1}]'::jsonb))->>'id')::uuid);
select t.keep('d_decl', (public.fn_cst_declaration_save('{"decl_type": "ICD", "lines": [{"hs_code": "110100", "quantity": 1, "customs_value": 10}]}')->>'id')::uuid);
reset role;
insert into public.app_error_log (message) values ('an error');
-- two ports for the journey of a shipment, in the shared list that everybody reads
set session_replication_role = replica;
insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code, active, seaport)
select 'a1000000-0000-0000-0000-000000000001', c, c, c, 'EG', true, true from (values ('EGAAA'), ('EGBBB')) v(c);
set session_replication_role = origin;
-- a plan the database keeps shows every table a function reads; without this a missing right is found only now and then
select set_config('plan_cache_mode', 'force_generic_plan', false);
select t.keep('dep', id) from public.departments where organization_id = t.id('NILE') and name = 'Purchasing';

create table t.duty (n int generated always as identity, area text, what text, may text, sql text);
-- One statement as one person, undone. A function must be called for its value (fn()::text): the planner skips "fn() is null or true". 'y' = it did something, 'n: why' = refused or it reached nothing.
create function t.can(sql text) returns text language plpgsql as $$
declare n bigint; msg text; code text; answer text;
begin
  begin
    if sql ~* '^select' then execute sql into answer; n := case when answer is null or answer in ('f', 'false', '0', '[]') then 0 else 1 end;
    else execute sql; get diagnostics n = row_count; end if;
    raise exception using errcode = 'ZZ999', message = n::text;
  exception when others then
    get stacked diagnostics msg = message_text, code = returned_sqlstate;
    return case when code = 'ZZ999' then case when msg = '0' then 'n: nothing reached' else 'y' end else 'n: ' || code || ' ' || msg end;
  end;
end $$;

create function pg_temp.save(kind text) returns text language sql as $$
  select format('select public.fn_save_orders(%L, %L, %L)', kind, jsonb_build_array(jsonb_build_object('order_no', 'DUTY-1', 'order_date', '2026-12-01', 'stakeholder_id', t.id('DELTA'),
    'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'X', 'description_en', 'X', 'uom', 'KG', 'qty', 1, 'unit_price', 1)))), t.id('NILE')) $$;
\i tests/db/roles/duties.sql

create table t.duty_result (duty int, who int, answer text);
grant select on t.duty, t.who to public;
grant insert on t.duty_result to public;
do $$
declare w record; d record;
begin
  for w in select * from t.who order by n loop
    set local role authenticated;
    perform t.as_person(w.k);
    for d in select * from t.duty order by n loop
      insert into t.duty_result values (d.n, w.n, t.can(d.sql));
    end loop;
    reset role;
  end loop;
end $$;
