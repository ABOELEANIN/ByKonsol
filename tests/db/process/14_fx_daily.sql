-- Daily exchange rates: off at first, only a portal admin turns it on, and a strange answer never spoils the list.
set session_replication_role = replica;
insert into md.cur (tenant_id, row_key, cur_code, cur_name, rate_to_egp, latest_fx_date, fx_source, fx_auto_update, active)
select 'a1000000-0000-0000-0000-000000000001', c, c, c, r, '2026-01-10', s, a, true
from (values ('XRA', 50, 'Old · Budget X', true), ('XRB', 0.003, null, true), ('XRC', 10, null, true), ('XRD', 7, 'By hand', false)) x(c, r, s, a);
reset session_replication_role;
create function t.fx_answer(status int, body text) returns void language sql as $$
  insert into net._http_response (id, status_code, content) select md.fn_fx_send(), status, body
$$;
create function t.rate(c text) returns numeric language sql as $$ select rate_to_egp from md.cur where cur_code = c $$;

select t.ok('rates', 'the daily update is off at first', md.fn_fx_tick() = 'off');
set role authenticated;
select t.as_person('manager');
select t.ok('rates', 'a client does not see the switch', public.fn_fx_schedule_get() is null);
select t.refused('rates', 'and cannot turn it on', 'select public.fn_fx_schedule_set(true)', 'Portal admins only');
select t.refused('rates', 'nobody runs the job by hand', 'select md.fn_fx_send()', 'permission denied');
select t.as_person('platform');
select t.ok('rates', 'a Portal Admin turns it on', (public.fn_fx_schedule_set(true) ->> 'enabled')::boolean);
reset role;

select t.ok('rates', 'the job asks', md.fn_fx_tick() = 'asked');
select t.ok('rates', 'for the file with the rates of EGP', (select url like 'https://%/egp.json' from net.http_request_queue order by id desc limit 1));
select t.ok('rates', 'without an answer nothing changes', md.fn_fx_collect() is null and t.rate('XRA') = 50);
insert into net._http_response (id, status_code, content) select req_id, 200,
  '{"date": "2026-01-12", "egp": {"xra": 0.0196078431, "xrb": 321.123456, "xrc": 0.2, "xrd": 0.1, "btc": 0.0000001}}' from md.fx_job;
select t.ok('rates', 'the job reads the answer', md.fn_fx_tick() = 'updated');
select t.ok('rates', 'rates with 6 digits, also small ones', t.rate('XRA') = 51 and t.rate('XRB') = 0.00311407);
select t.ok('rates', 'the date is new and the budget note stays', (select latest_fx_date = '2026-01-12' and fx_source like '%12-Jan-2026%· Budget X' from md.cur where cur_code = 'XRA'));
select t.ok('rates', 'a jump of more than half waits for a person', t.rate('XRC') = 10 and (select last_kept = array['XRC'] from md.fx_job));
select t.ok('rates', 'a currency kept by hand stays', t.rate('XRD') = 7);
select t.ok('rates', 'once a day is enough', md.fn_fx_tick() = 'done today');

select t.fx_answer(500, 'oops');
select t.ok('rates', 'an error changes nothing', md.fn_fx_collect() = 0 and t.rate('XRA') = 51);
select t.ok('rates', 'and is kept for the card', (select last_error is not null and req_id is null from md.fx_job));
select t.fx_answer(200, '<html>');
select t.ok('rates', 'something else than rates changes nothing', md.fn_fx_collect() = 0 and t.rate('XRA') = 51);
select t.fx_answer(200, '{"date": "2025-12-01", "egp": {"xra": 0.02}}');
select t.ok('rates', 'older rates change nothing', md.fn_fx_collect() = 0 and t.rate('XRA') = 51);
set role authenticated;
select t.as_person('platform');
select t.ok('rates', 'and turns it off again', not (public.fn_fx_schedule_set(false) ->> 'enabled')::boolean);
reset role;
select t.ok('rates', 'off means off', md.fn_fx_tick() = 'off');
