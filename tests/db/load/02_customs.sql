-- One factory and one year of customs work: imports of an economic zone, as many orders and as many exports, all through the functions of
-- the app. 500 of each, or as many as LOAD_ORDERS says (test-load.sh).
\if :{?orders}
\else
  \set orders 500
\endif
-- Uses the helpers and the product of the process tests (58_yearly_ways.sql). The yearly report is timed at the end.
-- the invented orders of the load were never approved: the rule for approved orders begins tomorrow in this database only
update ops.order_control set from_day = current_date + 1 where tenant_id = t.id('NILE');
set client_min_messages = warning;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.year_sql('2016', '2016-01-01', '2016-12-31')); end $$;
reset role;
-- 250 at a time, with fresh statistics after each part, as on a database that fills up day by day
create procedure t.load_imports(a int, b int) language plpgsql as $$ declare d date; begin
  for g in a..b loop d := date '2016-01-02' + g % 300;
    perform t.zone_import('LD-' || g, d, 1000, 10000 + g, case when g % 2 = 0 then '110100' else '110311' end); perform t.do(t.receive_no('LD-' || g));
  end loop;
end $$;
create procedure t.load_orders(a int, b int) language plpgsql as $$ declare d date; begin
  for g in a..b loop d := date '2016-02-20' + g % 300;
    perform t.zone_make('LOAD-' || g, 500, 501 + g % 60, 'LD-' || g || '/1', d); perform t.zone_export('LX-' || g, 400, 'LD-' || g || '/1', d + 2);
  end loop;
end $$;
grant execute on all procedures in schema t to authenticated;
select s from generate_series(1, :orders, 250) g, unnest(array['set role authenticated', format('call t.load_imports(%s, %s)', g, least(g + 249, :orders)), 'reset role', 'analyze']) with ordinality u(s, n) order by g, n
\gexec
reset role;
-- the bill of material and the figures of the authority also hold for this year
set session_replication_role = replica; -- an approved bill is never edited; only this throw-away copy moves its first day
update goods_services.recipe set effective_from = '2015-01-01' where item_code = 'Z-FG' and effective_from = '2019-01-01';
set session_replication_role = origin;
insert into cst.norm (tenant_id, layer, norm_no, item_code, uom, valid_from, valid_to, status, document_no, document_on, approved_at) values (t.id('NILE'), 'ACCEPTED', 'LD-ICA', 'Z-FG', 'KG', '2016-01-01', '2016-12-31', 'DRAFT', 'ICA-LD', '2016-01-01', now());
insert into cst.norm_line (norm_id, tenant_id, line_no, item_code, net_qty, gross_qty, uom) select id, tenant_id, 1, 'C-MAT', 1, 1.05, 'KG' from cst.norm where norm_no = 'LD-ICA';
update cst.norm set status = 'APPROVED' where norm_no = 'LD-ICA';
select s from generate_series(1, :orders, 250) g, unnest(array['set role authenticated', format('call t.load_orders(%s, %s)', g, least(g + 249, :orders)), 'reset role', 'analyze']) with ordinality u(s, n) order by g, n
\gexec
reset role;
analyze;
-- who opens the customs pages
alter table public.load_people add customs_ok boolean not null default false;
update public.load_people set customs_ok = true where tenant_id = t.id('NILE') and claims::jsonb ->> 'sub' in (select id::text from public.users where username in ('manager', 'approver'));
