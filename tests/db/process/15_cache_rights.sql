-- The browser keeps lists for one person with one set of rights. Another set of rights gives another context, so the copies are emptied.
create function t.ctx(who text) returns text language plpgsql as $$ begin perform t.as_person(who); return public.fn_cache_versions()->>'ctx'; end $$;
create temp table ctx as select 'before' as at, t.ctx('seller') as c;
grant all on ctx to public;
insert into ctx select 'same', t.ctx('seller');
insert into public.user_departments (user_id, department_id) select t.id('seller'), d.id from public.departments d
  where d.organization_id = t.id('NILE') and d.id not in (select department_id from public.user_departments where user_id = t.id('seller')) limit 1;
insert into ctx select 'department', t.ctx('seller');
insert into public.functions (id, organization_id, name) values (t.keep('f_rights', gen_random_uuid()), t.id('NILE'), 'Rights check');
select t.as_person('manager');
update public.users set function_ids = function_ids || t.id('f_rights') where id = t.id('seller');
insert into ctx select 'function', t.ctx('seller');
select t.ok('access', 'the browser context stays while nothing changes', (select count(distinct c) = 1 from ctx where at in ('before', 'same')));
select t.ok('access', 'another department or function gives another browser context', (select count(distinct c) = 3 from ctx));
