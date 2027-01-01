-- The customs profile of an organization and the customs options of a shipment (docs/adr/0093).
set client_min_messages = warning;
reset role;
select coalesce((select from_day from ops.order_control where tenant_id = t.id('NILE'))::text, '') as was \gset
update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE');
create function t.prof_sql(kind text, code text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_customs_profile_save(%L)', jsonb_build_object('action', 'SAVE', 'kind', kind, 'code', code) || more) $$;
create function t.prof_row(k text, c text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_customs_profile() -> 'rows') x where x ->> 'kind' = k and x ->> 'code' = c order by x ->> 'state' = 'ENDED' limit 1 $$;
create function t.prof_end(k text, c text, why text) returns text language sql stable as $$ select format('select public.fn_customs_profile_save(%L)', jsonb_build_object('action', 'END', 'id', t.prof_row(k, c) ->> 'id', 'note', why)) $$;
create function t.option(ship text, word text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(public.fn_customs_options(t.id(ship)) -> 'options') x where x ->> 'regime' = word $$;
create function t.ask_sql(ship text, word text, why text default null) returns text language sql stable as $$ select format('select public.fn_customs_option_ask(%L)', jsonb_build_object('shipment', t.id(ship), 'regime', word, 'reason', why)) $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.k_order('PO', 'CO-1', jsonb_build_array(t.o_line(1, 'T-RAW', 400), t.o_line(2, 'T-RAW', 30)));
  perform t.keep('CO-2', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('CO-1', 2), 'qty', 30))))::uuid);
  perform t.keep('CO', t.go(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('CO-1', 1), 'qty', 400))))::uuid);
end $$;

-- what stands in the profile already
select t.ok('customs profile', 'the company, its regime and its capacities are read from where they are', public.fn_customs_profile() ->> 'side' is not null and public.fn_customs_profile() #>> '{regime,code}' is not null and jsonb_array_length(public.fn_customs_profile() -> 'programmes') = 10, public.fn_customs_profile()::text);
select t.ok('customs profile', 'a mainland company always has final release and export', public.fn_customs_profile() ->> 'side' <> 'MAINLAND' or public.fn_customs_profile() -> 'always' = '["FNL", "EXF"]', (public.fn_customs_profile() -> 'always')::text);
select t.ok('customs profile', 'names come in the language of the reader', public.fn_customs_profile('ar') #>> '{regime,name}' <> public.fn_customs_profile('en') #>> '{regime,name}');

-- a line of the profile
select t.refused('wrong input', 'a customs procedure that does not exist', t.prof_sql('PROCEDURE', 'XXX'), 'from the list');
select t.refused('wrong input', 'a registration without its number', t.prof_sql('REGISTRATION', 'GOEIC'), 'number of the registration');
select t.refused('customs profile', 'a last day before the first', t.prof_sql('PROCEDURE', 'TMP', '{"valid_from": "2026-05-01", "valid_until": "2026-04-01"}'), 'before the first day');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor changes the customs profile', t.prof_sql('PROCEDURE', 'TMP'), 'see this, not change it');
select t.refused('no right', 'an auditor ends a line of the customs profile', $$select public.fn_customs_profile_save('{"action": "END", "note": "x"}')$$, 'see this, not change it');
select t.as_person('manager');
select t.ok('customs options', 'temporary release is not in the profile yet', t.option('CO', 'TEMP_IMPORT') -> 'why' ? 'PROFILE' or t.option('CO', 'TEMP_IMPORT') -> 'why' ? 'MODULE', t.option('CO', 'TEMP_IMPORT')::text);
reset role;
select t.breaks('write a line of the customs profile', 'manager', t.prof_sql('PROCEDURE', 'BWH', jsonb_build_object('number', 'A-1', 'valid_until', current_date + 20)), 'cst.customs_authorization', '{cst.customs_authorization}') from t.as_person('manager');
set role authenticated;
select t.as_person('manager');
select t.ok('customs profile', 'the line stands there with its last day', t.prof_row('PROCEDURE', 'BWH') @> '{"number": "A-1", "state": "VALID"}', t.prof_row('PROCEDURE', 'BWH')::text);
select t.refused('again', 'a customs procedure is in the profile once', t.prof_sql('PROCEDURE', 'BWH'), 'in the customs profile already');
do $$ begin perform t.do(t.prof_sql('REGISTRATION', 'GOEIC', '{"number": "G-7"}')); perform t.do(t.prof_sql('REGISTRATION', 'GOEIC', '{"number": "G-8"}')); perform t.do(t.prof_sql('REGISTRATION', 'NFSA', jsonb_build_object('number', 'F-1', 'valid_until', current_date - 2))); perform t.do(t.prof_sql('PROGRAMME', 'COMESA')); end $$;
select t.ok('customs profile', 'an authority can give several registrations', (select count(*) from jsonb_array_elements(public.fn_customs_profile() -> 'rows') x where x ->> 'code' = 'GOEIC') = 2);
select t.ok('customs profile', 'a registration after its last day has expired', t.prof_row('REGISTRATION', 'NFSA') ->> 'state' = 'EXPIRED');
reset role;
select t.ok('customs profile', 'its last day is told like the others', exists (select 1 from cst.fn_paper_days(t.id('NILE')) d where d.kind = 'AUTHORIZATION' and d.what = 'BWH · A-1'));
set role authenticated;
do $$ declare r jsonb := t.prof_row('PROCEDURE', 'BWH'); begin perform public.fn_customs_profile_save(r || jsonb_build_object('action', 'SAVE', 'number', 'A-2')); end $$;
select t.ok('customs profile', 'a line can be corrected', t.prof_row('PROCEDURE', 'BWH') ->> 'number' = 'A-2');
select t.as_person('outsider');
select t.refused('customs profile', 'not for another organization', format('select public.fn_customs_profile_save(%L)', jsonb_build_object('action', 'END', 'id', gen_random_uuid(), 'note', 'x')), '');
select t.ok('customs profile', 'the rows of another organization stay hidden', not exists (select 1 from cst.customs_authorization a where a.tenant_id = t.id('NILE')));

-- the options of a shipment
select t.as_person('manager');
select t.ok('customs options', 'an import is offered the regimes of an import', jsonb_array_length(public.fn_customs_options(t.id('CO')) -> 'options') = 9 and t.option('CO', 'RE_EXPORT') is null, public.fn_customs_options(t.id('CO'))::text);
select t.ok('customs options', 'a regime of the profile fits', t.option('CO', 'BONDED') ->> 'state' = 'FITS', t.option('CO', 'BONDED')::text);
select t.ok('customs options', 'a free zone is not possible for a mainland company', t.option('CO', 'FREE_ZONE') ->> 'state' = 'OUT' and t.option('CO', 'FREE_ZONE') -> 'why' ? 'SIDE', t.option('CO', 'FREE_ZONE')::text);
select t.ok('customs options', 'goods that come back need the earlier export', t.option('CO', 'RE_IMPORT') -> 'why' ? 'EARLIER');
select t.ok('customs options', 'the app proposes one that fits', t.option('CO', public.fn_customs_options(t.id('CO')) ->> 'proposed') ->> 'state' = 'FITS', public.fn_customs_options(t.id('CO')) ->> 'proposed');
select t.ok('customs options', 'an expired registration is a warning', public.fn_customs_options(t.id('CO')) -> 'registers' @> '[{"code": "NFSA"}]' and not public.fn_customs_options(t.id('CO')) -> 'registers' @> '[{"code": "GOEIC"}]');
select t.refused('wrong input', 'Logistics asks for a regime that is not possible', t.ask_sql('CO', 'FREE_ZONE', 'x'), 'not possible');
select t.refused('customs options', 'a regime outside the profile without a reason', t.ask_sql('CO', 'TRANSIT'), 'Enter the reason');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor asks for a customs regime', t.ask_sql('CO', 'BONDED'), 'see this, not change it');
reset role;
select t.breaks('ask for a customs regime', 'manager', t.ask_sql('CO', 'TRANSIT', 'The customer changed'), 'cst.shipment_customs', '{cst.shipment_customs}') from t.as_person('manager');
set role authenticated;
select t.as_person('manager');
select t.keep('first_wish', md5((select h.asked_at::text from cst.shipment_customs h where h.shipment_id = t.id('CO')))::uuid);
do $$ begin perform t.do(t.ask_sql('CO', 'TRANSIT', 'The customer changed')); end $$;
select t.ok('again', 'the same regime asked for twice keeps its first moment', t.id('first_wish') = md5((select h.asked_at::text from cst.shipment_customs h where h.shipment_id = t.id('CO')))::uuid);
select t.ok('works', 'the shipment says what Logistics asked for, and why', public.fn_customs_options(t.id('CO')) -> 'asked' @> '{"regime": "TRANSIT", "why": "The customer changed"}');
select t.ok('customs options', 'the customs file shows it, and the goods that are left follow it', t.whole('CO') #>> '{asked,regime}' = 'TRANSIT' and t.whole('CO') #>> '{goods,0,regime}' = 'TRANSIT' and t.whole('CO') #>> '{goods,0,basis}' = 'ASKED', t.whole('CO')::text);
do $$ begin perform t.do(t.ask_sql('CO', null)); end $$;
select t.ok('customs options', 'it can be taken back', public.fn_customs_options(t.id('CO')) ->> 'asked' is null and t.whole('CO') #>> '{goods,0,basis}' = 'PLAIN');
select t.as_person('outsider');
select t.ok('customs options', 'not for another organization', public.fn_customs_options(t.id('CO')) is null);
select t.refused('customs options', 'nor can it ask', t.ask_sql('CO', 'BONDED'), '');

select t.as_person('manager');

-- the end of a line
select t.as_person('manager');
select t.refused('wrong input', 'a line of the customs profile ended without a reason', t.prof_end('PROCEDURE', 'BWH', ''), 'Enter the reason');
reset role;
select t.breaks('end a line of the customs profile', 'manager', t.prof_end('PROCEDURE', 'BWH', 'Not renewed'), 'cst.customs_authorization', '{cst.customs_authorization}') from t.as_person('manager');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.prof_end('PROCEDURE', 'BWH', 'Another reason')); end $$;
select t.ok('again', 'a line ended twice keeps its first reason', t.prof_row('PROCEDURE', 'BWH') ->> 'ended_why' = 'Not renewed');
select t.ok('works', 'an ended line no longer allows its regime', t.option('CO', 'BONDED') ->> 'state' = 'APPROVAL' and t.prof_row('PROCEDURE', 'BWH') ->> 'state' = 'ENDED');
select t.refused('customs profile', 'an ended line stays as it is', format('select public.fn_customs_profile_save(%L)', jsonb_build_object('action', 'SAVE', 'id', t.prof_row('PROCEDURE', 'BWH') ->> 'id')), 'has ended');
do $$ begin perform t.do(t.prof_sql('PROCEDURE', 'BWH', '{"number": "A-3"}')); end $$;
select t.ok('works', 'a new line can follow an ended one', t.prof_row('PROCEDURE', 'BWH') @> '{"number": "A-3", "state": "VALID"}');
-- after the declaration only Customs changes the regime
do $$ begin perform t.do(t.k_in('CO-D1', 'CO', jsonb_build_array(t.k_line('T-RAW', 400)))); end $$;
select t.refused('customs options', 'after the declaration Logistics no longer asks', t.ask_sql('CO', 'BONDED'), 'has a declaration already');
reset role;
update ops.order_control set from_day = nullif(:'was', '')::date where tenant_id = t.id('NILE');
