-- Release 39, V7.1 section 31: work roles. Customs, quality, stock, production and finance have people of their own; each sees, prepares or approves in some areas only,
-- nobody approves the own work, an auditor only looks, an external reviewer until a day, and an organization chooses how far a role goes.
set client_min_messages = warning;
insert into t.ids select k, md5('work role ' || k)::uuid from unnest('{w_specialist,w_customs,w_quality,w_stock,w_engineer,w_accountant,w_finance,w_auditor,w_reviewer,w_shipping}'::text[]) k;
insert into auth.users (id, email, aud, role) select id, k || '@example.com', 'authenticated', 'authenticated' from t.ids where k like 'w\_%';
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role) select id, t.id('NILE'), case k when 'w_reviewer' then 'VIEWER' else 'OPERATOR' end::public.tenant_role, k, k || '@example.com', k, 'stakeholder_user' from t.ids where k like 'w\_%';
create function t.give(who text, role text, more jsonb default '{}') returns text language sql stable as $$ select t.rpc('fn_work_role_give', jsonb_build_object('user_id', t.id(who), 'role', role) || more) $$;
create function t.grant_of(who text, role text) returns uuid language sql stable security definer as $$ select g.id from ops.work_role_grant g where g.user_id = t.id(who) and g.role_code = role order by g.created_at desc, g.id limit 1 $$;
create function t.take(who text, role text, why text) returns text language sql stable as $$ select format('select public.fn_work_role_end(%L, %L)', t.grant_of(who, role), why) $$;
create function t.right_sql(role text, area text, level text) returns text language sql stable as $$ select format('select public.fn_work_right_save(%L, %L, %L)', role, area, level) $$;
create function t.opens(sql text) returns boolean language plpgsql as $$ begin execute sql; return true; exception when insufficient_privilege then return false; when others then return true; end $$;
create function t.area_page(area text) returns text language sql immutable as $$ select 'select public.fn_' || case area when 'DUTY' then 'rcv_home()' when 'SETTLEMENTS' then 'stl_home()' when 'QUALITY' then 'rcv_rejections()' when 'ZONES' then 'zone_home()' when 'INDUSTRY' then 'ica_home()' when 'YEAR' then 'fyr_home()'
  when 'ORIGIN' then 'coo_home()' when 'COST' then 'lca_home()' when 'OVERVIEW' then 'tower_home()' end $$;
create function t.pages() returns text language sql as $$ select string_agg(a, ' ' order by n) from unnest('{DUTY,SETTLEMENTS,ZONES,INDUSTRY,YEAR,ORIGIN,COST,OVERVIEW}'::text[]) with ordinality x (a, n) where t.opens(t.area_page(a)) $$;
grant execute on all functions in schema t to public;

set role authenticated;
select t.as_person('w_specialist');
select t.ok('work roles', 'without a work role an internal user opens none of the customs pages', t.pages() is null and public.fn_my_work() = '{}', t.pages());
select t.refused('no right', 'an internal user gives a work role', t.give('w_specialist', 'CUSTOMS_MANAGER'), 'Only a manager');
select t.refused('no right', 'an internal user changes what a role opens', t.right_sql('CUSTOMS_SPECIALIST', 'COST', 'APPROVE'), 'Only a manager');
select t.refused('no right', 'an internal user reads who has which role', 'select public.fn_work_roles()', 'Only a manager');
select t.refused('work roles', 'nobody writes a role into the table', format('insert into ops.work_role_grant (tenant_id, user_id, role_code) values (%L, %L, ''CUSTOMS_MANAGER'')', t.id('NILE'), t.id('w_specialist')), 'permission denied');
select t.refused('custody', 'without a work role the page of customs custody stays closed', 'select public.fn_cmp_home(null)', 'Only a manager');
select t.refused('custody', 'and nobody takes goods out of custody', $q$select public.fn_cmp_release_save(null, '{"item_code": "C-MAT", "lot_no": "T-1/1", "qty": 1, "reason": "EXPORT"}')$q$, 'Only a manager');
select t.as_person('manager');
select t.refused('wrong input', 'a work role that does not exist', t.give('w_specialist', 'KING'), 'Choose a work role');
select t.refused('work roles', 'a manager needs none', t.give('manager', 'CUSTOMS_MANAGER'), 'Managers have every right already');
select t.refused('work roles', 'nor does a person of another organization get one', t.give('other_manager', 'CUSTOMS_MANAGER'), 'internal user of this organization');
select t.refused('work roles', 'nor from yesterday on', t.give('w_specialist', 'CUSTOMS_SPECIALIST', jsonb_build_object('first_day', current_date - 1)), 'in the past');
select t.refused('work roles', 'nor until before it begins', t.give('w_specialist', 'CUSTOMS_SPECIALIST', jsonb_build_object('first_day', current_date + 5, 'last_day', current_date + 4)), 'before the first day');
select t.refused('work roles', 'an external reviewer needs a last day', t.give('w_reviewer', 'EXTERNAL_REVIEWER'), 'until a last day');
select t.refused('work roles', 'and has one year at most', t.give('w_reviewer', 'EXTERNAL_REVIEWER', jsonb_build_object('last_day', current_date + 400)), 'one year at most');
reset role;
select t.breaks('give a work role', 'manager', t.give('w_specialist', 'CUSTOMS_SPECIALIST', '{"note": "Imports"}'), 'ops.work_role_grant', '{ops.work_role_grant}');
set role authenticated;
select t.refused('again', 'the same work role twice', t.give('w_specialist', 'CUSTOMS_SPECIALIST'), 'in these days already');
do $$ begin perform t.do(t.give('w_customs', 'CUSTOMS_MANAGER')); perform t.do(t.give('w_quality', 'QUALITY_MANAGER')); perform t.do(t.give('w_stock', 'WAREHOUSE_MANAGER')); perform t.do(t.give('w_engineer', 'MANUFACTURING_ENGINEER')); perform t.do(t.give('w_accountant', 'FINANCE_ACCOUNTANT'));
  perform t.do(t.give('w_finance', 'FINANCE_MANAGER')); perform t.do(t.give('w_auditor', 'INTERNAL_AUDITOR')); perform t.do(t.give('w_shipping', 'SHIPPING_COORDINATOR')); perform t.do(t.give('w_reviewer', 'EXTERNAL_REVIEWER', jsonb_build_object('last_day', current_date + 30))); end $$;
select t.ok('work roles', 'the person is told', t.told('You have a new work role', 'w_customs') = 1);
select t.ok('work roles', 'the page of the managers shows 12 roles, the people and who has what', jsonb_array_length(public.fn_work_roles() -> 'roles') = 12 and (select count(*) = 10 and bool_and(g ->> 'state' = 'NOW') from jsonb_array_elements(public.fn_work_roles() -> 'grants') g) and not exists (select 1 from jsonb_array_elements(public.fn_work_roles() -> 'people') p where p ->> 'name' = 'manager'));

-- least privilege: every role opens its own pages and no other
do $$ declare x record; seen text; begin
  for x in select * from (values ('w_specialist', 'DUTY SETTLEMENTS ZONES INDUSTRY YEAR ORIGIN OVERVIEW'), ('w_customs', 'DUTY SETTLEMENTS ZONES INDUSTRY YEAR ORIGIN COST OVERVIEW'), ('w_quality', 'DUTY ZONES INDUSTRY OVERVIEW'), ('w_stock', 'DUTY ZONES'), ('w_engineer', 'DUTY ZONES INDUSTRY YEAR ORIGIN'),
      ('w_accountant', 'DUTY SETTLEMENTS YEAR COST'), ('w_finance', 'DUTY SETTLEMENTS YEAR COST OVERVIEW'), ('w_auditor', 'DUTY SETTLEMENTS ZONES INDUSTRY YEAR ORIGIN COST OVERVIEW'), ('w_reviewer', 'DUTY SETTLEMENTS ZONES INDUSTRY YEAR ORIGIN COST OVERVIEW'), ('w_shipping', 'DUTY ZONES ORIGIN COST')) v (who, pages) loop
    perform t.as_person(x.who); seen := t.pages();
    perform t.ok('work roles', 'the pages of ' || x.who, seen = x.pages, seen);
  end loop; end $$;
select t.as_person('w_auditor');
select t.refused('work roles', 'an auditor changes nothing', t.gmove('L-C', 'USE', '{"amount": 1}'), 'see this, not change it');
select t.refused('work roles', 'an auditor approves nothing', t.decide('BILL', 'x', true, 'x'), 'stands in for one');
select t.ok('custody', 'an auditor reads customs custody without its buttons', (public.fn_cmp_home(null) ->> 'can_edit') = 'false');
select t.refused('custody', 'and takes nothing out of it', $q$select public.fn_cmp_release_save(null, '{"item_code": "C-MAT", "lot_no": "T-1/1", "qty": 1, "reason": "EXPORT"}')$q$, 'see this, not change it');
select t.as_person('w_reviewer');
select t.refused('work roles', 'nor does an external reviewer', t.rate_sql(48, current_date - 71), 'see this, not change it');
select t.as_person('w_stock');
select t.refused('work roles', 'stock does not touch the landed cost', t.rate_sql(48, current_date - 71), 'Only a manager');

-- maker and checker inside customs and finance
select t.as_person('w_specialist');
select t.ok('custody', 'a customs specialist works in customs custody', (public.fn_cmp_home(null) ->> 'can_edit') = 'true');
do $$ begin perform t.do(t.lg('W-LG', 1000)); perform t.do(t.gmove('W-LG', 'USE', jsonb_build_object('amount', 300, 'component', 'DUTY'))); perform t.do(t.gmove('W-LG', 'RELEASE', jsonb_build_object('amount', 100, 'component', 'DUTY', 'reference', 'W-R'))); end $$;
select t.refused('work roles', 'a customs specialist prepares a release and does not approve it', t.gstep('W-LG', 'APPROVE'), 'A person who may approve has to decide');
select t.ok('work roles', 'and sees on the page of approvals that it waits for somebody else', t.waits('GUARANTEE', (t.gwait('W-LG')).id::text) ->> 'why' = 'OWN' and (public.fn_approvals() ->> 'decides')::boolean);
select t.as_person('w_finance');
select t.ok('work roles', 'a finance manager does not see what only customs approves', t.waits('GUARANTEE', (t.gwait('W-LG')).id::text) is null);
select t.refused('work roles', 'nor decides about it', t.decide('GUARANTEE', (t.gwait('W-LG')).id::text, true), 'does not approve this');
select t.as_person('w_customs');
do $$ begin perform t.do(t.decide('GUARANTEE', (t.gwait('W-LG')).id::text, true, 'Letter read')); end $$;
select t.ok('work roles', 'the customs manager approves it, and it counts', (t.gua('W-LG') ->> 'used')::numeric = 200 and exists (select 1 from jsonb_array_elements(public.fn_approvals() -> 'decisions') d where d ->> 'by' = 'w_customs' and d ->> 'kind' = 'GUARANTEE'), t.gua('W-LG')::text);
do $$ begin perform t.do(t.gmove('W-LG', 'RELEASE', jsonb_build_object('amount', 50, 'component', 'DUTY', 'reference', 'W-R2'))); end $$;
select t.refused('work roles', 'the customs manager does not approve the own release', t.decide('GUARANTEE', (t.gwait('W-LG')).id::text, true), 'Another person');
do $$ begin perform t.do(t.gstep('W-LG', 'TAKE_BACK')); end $$;
-- the second person switched off: who may approve decides alone, who only prepares still does not
reset role;
update cst.compliance_setting set two_people = false where tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('w_specialist');
do $$ begin perform t.do(t.gmove('W-LG', 'RELEASE', jsonb_build_object('amount', 40, 'component', 'DUTY', 'reference', 'W-R3'))); end $$;
select t.ok('work roles', 'a release of a person who only prepares waits also without the second person', (t.gua('W-LG') ->> 'used')::numeric = 200 and (t.gwait('W-LG')).status = 'PROPOSED', t.gua('W-LG')::text);
do $$ begin perform t.do(t.gstep('W-LG', 'TAKE_BACK')); end $$;
select t.as_person('w_customs');
do $$ begin perform t.do(t.gmove('W-LG', 'RELEASE', jsonb_build_object('amount', 50, 'component', 'DUTY', 'reference', 'W-R4'))); end $$;
select t.ok('work roles', 'and the release of a person who may approve counts at once', (t.gua('W-LG') ->> 'used')::numeric = 150, t.gua('W-LG')::text);
reset role;
update cst.compliance_setting set two_people = true where tenant_id = t.id('NILE');
set role authenticated;
select t.as_person('w_accountant');
do $$ begin perform t.do(t.rate_sql(47.5, current_date - 71)); end $$;
select t.refused('work roles', 'an accountant writes a rate down and does not approve it', t.rate_step(47.5, 'APPROVE'), 'A person who may approve has to decide');
select t.as_person('w_customs');
select t.refused('work roles', 'the customs manager sees the cost and does not approve its rates', t.rate_step(47.5, 'APPROVE'), 'see this, not change it');
select t.as_person('w_finance');
do $$ begin perform t.do(t.decide('FX_RATE', (select w ->> 'item' from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = 'FX_RATE' and w ->> 'by' = 'w_accountant'), true, 'Central bank page')); end $$;
select t.ok('work roles', 'the finance manager approves it', exists (select 1 from jsonb_array_elements(public.fn_lca_home() -> 'rates') r where (r ->> 'rate')::numeric = 47.5 and r ->> 'status' = 'APPROVED'));
select t.as_person('manager');
select t.refused('work roles', 'while others can approve, the second person is not switched off', 'select public.fn_rcv_setting_save(false)', 'keeps its second person');

-- an organization chooses how far a role goes
select t.refused('wrong input', 'an area that does not exist', t.right_sql('CUSTOMS_SPECIALIST', 'MOON', 'SEE'), 'Choose the area');
select t.refused('work roles', 'an auditor never prepares, whatever an organization wants', t.right_sql('INTERNAL_AUDITOR', 'DUTY', 'PREPARE'), 'only looks');
reset role;
select t.breaks('choose what a work role opens', 'manager', t.right_sql('CUSTOMS_SPECIALIST', 'YEAR', 'NONE'), 'ops.work_right', '{ops.work_right}');
set role authenticated;
do $$ begin perform t.do(t.right_sql('CUSTOMS_SPECIALIST', 'YEAR', 'NONE')); end $$;
select t.ok('again', 'the same choice twice stays one', (select count(*) = 1 from ops.work_right w where w.tenant_id = t.id('NILE') and w.role_code = 'CUSTOMS_SPECIALIST'));
select t.as_person('w_specialist');
select t.ok('work roles', 'the page that was taken from the role is closed, the others stay', t.pages() = 'DUTY SETTLEMENTS ZONES INDUSTRY ORIGIN OVERVIEW', t.pages());
select t.as_person('manager');
do $$ begin perform t.do(t.right_sql('CUSTOMS_SPECIALIST', 'YEAR', 'PREPARE')); end $$;
select t.ok('work roles', 'the standard chosen again leaves no choice of the organization', not exists (select 1 from ops.work_right w where w.tenant_id = t.id('NILE')));
select t.as_person('other_manager');
select t.ok('work roles', 'another organization sees neither the people nor the choices', public.fn_work_roles() -> 'grants' = '[]' and not exists (select 1 from ops.work_role_grant));

-- the end of a role
select t.as_person('manager');
select t.refused('wrong input', 'a work role taken away without a reason', t.take('w_stock', 'WAREHOUSE_MANAGER', ' '), 'Enter the reason');
select t.as_person('purchaser');
select t.refused('no right', 'an internal user takes a work role away', t.take('w_stock', 'WAREHOUSE_MANAGER', 'x'), 'Only a manager');
reset role;
select t.breaks('take a work role away', 'manager', t.take('w_stock', 'WAREHOUSE_MANAGER', 'Other work'), 'ops.work_role_grant', '{ops.work_role_grant}');
set role authenticated;
select t.refused('again', 'a work role taken away twice', t.take('w_stock', 'WAREHOUSE_MANAGER', 'x'), 'ended already');
select t.as_person('w_stock');
select t.ok('work roles', 'from then on nothing opens', t.pages() is null);
select t.as_person('manager');
do $$ begin perform t.do(t.give('w_stock', 'WAREHOUSE_MANAGER', jsonb_build_object('first_day', current_date + 3))); end $$;
select t.as_person('w_stock');
select t.ok('work roles', 'a role that begins later opens nothing yet', t.pages() is null);
reset role;
update ops.work_role_grant set first_day = current_date - 9, last_day = current_date - 1 where id = t.grant_of('w_stock', 'WAREHOUSE_MANAGER');
set role authenticated;
select t.as_person('w_stock');
select t.ok('work roles', 'nor one that is over', t.pages() is null);

-- who approves in an area hears of what waits there
reset role;
select t.as_person('w_accountant');
set role authenticated;
do $$ begin perform t.do(t.rate_sql(46, current_date - 72)); end $$;
reset role;
update cst.fx_rate set created_at = now() - interval '4 days' where rate = 46;
select ops.fn_approval_tell(t.id('NILE'));
select t.ok('work roles', 'the finance manager is reminded of a rate that waits, and not of guarantees', (select count(*) = 1 and bool_and(n.message like '%46%') from public.workflow_notifications n where n.title = 'Approvals that wait' and n.user_ids = array[t.id('w_finance')]), (select string_agg(n.message, ' / ') from public.workflow_notifications n where t.id('w_finance') = any (n.user_ids)));
select ops.fn_approval_tell(t.id('NILE'));
select t.ok('work roles', 'and once', (select count(*) = 1 from public.workflow_notifications n where n.title = 'Approvals that wait' and n.user_ids = array[t.id('w_finance')]));
-- a paper is seen with its record
select t.ok('work roles', 'papers follow the area of their record', cst.fn_paper_area('NORM') = 'INDUSTRY' and cst.fn_paper_area('SETTLEMENT') = 'SETTLEMENTS' and cst.fn_paper_area('COST_ADJUSTMENT') = 'COST' and cst.fn_paper_area('GUARANTEE') = 'DUTY' and cst.fn_paper_area('ORDER_SHARE') = 'YEAR');
select t.as_person('w_accountant');
select t.ok('work roles', 'a file of industrial figures is not open to an accountant, one of a settlement is', (select bool_and(public.fn_paper_open(k.storage_path, 'SEE') = (cst.fn_paper_area(k.about) in ('DUTY', 'SETTLEMENTS', 'YEAR', 'COST'))) and count(distinct k.about) > 1 from cst.paper k where k.tenant_id = t.id('NILE') and k.removed_at is null));
