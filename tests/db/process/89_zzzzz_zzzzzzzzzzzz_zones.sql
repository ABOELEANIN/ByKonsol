-- Free zones and economic zones, each with its own records (docs/adr/0104): entry permits, approvals, goods outside for a time, fees, and transfers between two zones. Every check runs for both kinds. Uses the helpers of 29_claims.sql, 30_zones.sql, 36_production.sql and 89_customs_file.sql.
set client_min_messages = warning;
reset role;
create function t.zs_regime(s text) returns text language sql immutable as $$ select case s when 'EZ' then 'ECONOMIC_ZONE' else 'FREE_ZONE' end $$;
create function t.zs_says(s text) returns text language sql immutable as $$ select case s when 'EZ' then 'economic zones: ' else 'free zones: ' end $$;
create function t.zs(s text, fn text, p jsonb) returns text language sql stable as $$ select format('select public.fn_%s_%s(%L)', lower(s), fn, p) $$;
create function t.zs_rows(s text, fn text, k text) returns setof jsonb language plpgsql stable as $$ declare j jsonb; begin execute format('select public.fn_%s_%s()', lower(s), fn) into j; return query select jsonb_array_elements(j -> k); end $$;
create function t.zs_row(s text, k text, is_like jsonb) returns jsonb language sql stable as $$ select x from t.zs_rows(s, 'register', k) x where x @> is_like limit 1 $$;
create function t.zs_entry(s text, no text, more jsonb default '{}') returns text language sql stable as $$ select t.zs(s, 'entry_save', jsonb_build_object('permit_no', no, 'authority', 'The zone', 'issued_on', current_date - 5, 'last_day', current_date + 15, 'goods', jsonb_build_array(jsonb_build_object('item_code', 'C-MAT', 'quantity', 100))) || more) $$;
create function t.zs_ok(s text, no text, more jsonb default '{}') returns text language sql stable as $$ select t.zs(s, 'approval_save', jsonb_build_object('kind', 'GOODS', 'approval_no', no, 'authority', 'The zone', 'item_code', 'C-BY', 'granted_on', current_date - 400, 'valid_until', current_date + 11) || more) $$;
create function t.zs_out(s text, more jsonb default '{}') returns text language sql stable as $$ select t.zs(s, 'outside_save', jsonb_build_object('action', 'OUT', 'item_code', 'C-MAT', 'lot_no', 'ZS-' || s || '/1', 'qty', 40, 'purpose', 'REPAIR', 'holder', 'The workshop', 'day', current_date - 2, 'last_day', current_date + 9, 'paper_no', 'OUT-' || s) || more) $$;
create function t.zs_then(s text, act text, more jsonb default '{}') returns text language sql stable as $$ select t.zs(s, 'outside_save', jsonb_build_object('id', t.zs_row(s, 'outside', jsonb_build_object('paper_no', 'OUT-' || s)) ->> 'id', 'action', act, 'paper_no', 'P-9') || more) $$;
create function t.zs_fee(s text, n text, more jsonb default '{}') returns text language sql stable as $$ select t.zs(s, 'fee_save', jsonb_build_object('name', n, 'direction', 'IN', 'basis', 'VALUE', 'rate', 1, 'currency', 'EGP', 'source_id', t.id('zone_src'), 'effective_from', current_date - 300) || more) $$;
create function t.zs_tables() returns text[] language sql immutable as $$ select '{cst.zone_entry,cst.zone_entry_goods,cst.zone_approval,cst.zone_outside,cst.zone_outside_move,cst.zone_fee,cst.ez_entry,cst.ez_entry_goods,cst.ez_approval,cst.ez_outside,cst.ez_outside_move,cst.ez_fee}'::text[] $$;
-- a declaration leaves DRAFT with only the rule of this file awake
create function t.zs_send(no text, ship text default null) returns void language plpgsql security definer as $$ begin
  alter table cst.declaration disable trigger user; alter table cst.declaration enable trigger trg_92_zone_goods;
  begin
    update cst.declaration set status = 'LODGED', file_id = t.cf(ship), lodged_at = now() where declaration_no = no; set constraints all immediate;
    set constraints all deferred; alter table cst.declaration enable trigger user;
  end; end $$;
create function t.zs_places(ship text, a text, b text) returns void language sql security definer as $$ update cst.customs_file set from_place = a, to_place = b where id = t.cf(ship) $$;
create function t.zs_licence(s text) returns void language plpgsql security definer as $$ begin
  execute format('delete from cst.%s_licence where tenant_id = %L', lower(s), t.id('NILE'));
  execute format('insert into cst.%s_licence (id, tenant_id, regime, licence_no, zone_name, activity, valid_from) values (%L, %L, %L, %L, ''Zone'', ''Milling'', current_date - 500)', lower(s), md5(s)::uuid, t.id('NILE'), t.zs_regime(s), 'ZSL-' || s);
  execute format('insert into cst.%s_licence_goods (tenant_id, licence_id, item_code) select %L, %L, x from unnest(array[''C-MAT'', ''C-OUT'', ''C-LOC'']) x', lower(s), t.id('NILE'), md5(s)::uuid); end $$;
grant execute on all functions in schema t to public;

-- ---------- the two sets say the same, in their own names ----------
-- A change is built twice on purpose. Where the two kinds of zone really differ, name the function here with the reason.
create table t.zs_apart (name text, why text);
insert into t.zs_apart values ('period_save', 'the page of free zones also keeps the periods of temporary admission and of bonded warehouses, and only there a shortage is accepted');
create function t.zs_plain(src text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(replace(replace(replace(replace(replace(src, 'component_certificate', 'zone_certificate'), 'component_line', 'zone_certificate_line'), 'component_tax', 'zone_certificate_tax'), 'cst.custody_', 'cst.zone_'), 'fn_certificate_', 'fn_zone_certificate_'),
    '\m(fn_)?ez_', '\1zone_', 'g'), 'ECONOMIC_ZONE|EZN|FZN|(?<='')TEMPORARY_ADMISSION'', ''BONDED|(?<=\()''FREE_ZONE'', ''TEMPORARY_ADMISSION'', ''BONDED''', 'FREE_ZONE', 'g') $$;
with pair as (select e.proname as ez, z.proname as zone, replace(t.zs_plain(e.prosrc), 'cst.valuation_rule', 'cst.zone_valuation_rule') as a, replace(t.zs_plain(z.prosrc), 'cst.valuation_rule', 'cst.zone_valuation_rule') as b
  from pg_proc e left join pg_proc z on z.pronamespace = e.pronamespace and z.proname in (replace(e.proname, 'fn_ez_', 'fn_zone_'), replace(e.proname, 'fn_ez_certificate_', 'fn_certificate_')) where e.proname like 'fn\_ez\_%')
select t.ok('zones apart', 'each function of the economic zones has its twin of the free zones, and both say the same', count(*) >= 30 and count(*) filter (where zone is null) = 0 and count(*) filter (where replace(replace(a, '''FREE_ZONE''', 'FREE_ZONE'), ' ', '') <> replace(replace(b, '''FREE_ZONE''', 'FREE_ZONE'), ' ', '')
    and not exists (select 1 from t.zs_apart x where ez = 'fn_ez_' || x.name)) = 0, count(*) || ', not the same: ' || coalesce(string_agg(ez, ', ') filter (where a is distinct from b), 'none')) from pair;
select t.ok('zones apart', 'no row of one kind of zone stands in the tables of the other', not exists (select 1 from cst.zone_order where regime <> 'FREE_ZONE') and not exists (select 1 from cst.ez_order where regime <> 'ECONOMIC_ZONE') and not exists (select 1 from cst.component_certificate where regime <> 'FREE_ZONE'));
select t.refused('zones apart', 'an order of an economic zone among those of free zones', format('insert into cst.zone_order (tenant_id, order_no, regime, item_code, uom, planned, started_on) values (%L, ''X'', ''ECONOMIC_ZONE'', ''C-OUT'', ''KG'', 1, current_date)', t.id('NILE')), 'regime_check');

set role authenticated;
select t.as_person('manager');
do $$ begin perform public.fn_module_save(c, true) from unnest(array['FZN', 'EZN']) c; end $$;
select public.fn_cmp_site_save(null, '{"site_code": "ZSF", "place": "UNL:EGZZP", "name_en": "Free zone store", "customs_regime": "FREE_ZONE"}') is not null;
do $$ begin perform t.import('ZS-ZONE', 100, 1000, '{"regime": "FREE_ZONE"}'); perform t.import('ZS-EZ', 100, 1000, '{"regime": "ECONOMIC_ZONE"}'); perform t.into_site('ZS-ZONE', 'ZSF'); perform t.into_site('ZS-EZ', 'EZ1'); end $$;

-- ---------- entry permits ----------
select t.refused('wrong input', t.zs_says(s) || 'an entry permit without goods', t.zs_entry(s, 'EP-1', '{"goods": []}'), 'goods of the permit') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'an entry permit without its number', t.zs_entry(s, ' '), 'number of the permit') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'an entry permit of tomorrow', t.zs_entry(s, 'EP-1', jsonb_build_object('issued_on', current_date + 1)), 'in the future') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'an entry permit that ends before it starts', t.zs_entry(s, 'EP-1', jsonb_build_object('last_day', current_date - 9)), 'before the first day') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'goods that are not in the list', t.zs_entry(s, 'EP-1', '{"goods": [{"item_code": "NOTHING", "quantity": 1}]}'), 'not in your list') from unnest(array['ZONE', 'EZ']) s;
select t.as_person('w_auditor');
select t.refused('no right', t.zs_says(s) || 'an auditor writes down an entry permit', t.zs_entry(s, 'EP-1'), 'see this, not change it') from unnest(array['ZONE', 'EZ']) s;
reset role;
select t.breaks('save an entry permit of a free zone', 'manager', t.zs_entry('ZONE', 'EP-1'), 'cst.zone_entry_goods', t.zs_tables());
select t.breaks('save an entry permit of an economic zone', 'manager', t.zs_entry('EZ', 'EP-1'), 'cst.ez_entry_goods', t.zs_tables());
set role authenticated;
select t.as_person('manager');
select t.ok('works', t.zs_says(s) || 'an entry permit stands with its goods, and nothing of it is used', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') -> 'goods' @> '[{"item_code": "C-MAT", "quantity": 100, "used": 0}]', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}')::text) from unnest(array['ZONE', 'EZ']) s;
select t.refused('again', t.zs_says(s) || 'the same entry permit twice', t.zs_entry(s, ' ep-1'), 'already have this permit') from unnest(array['ZONE', 'EZ']) s;
select t.ok('zones apart', t.zs_says(s) || 'its last day is told', t.day_of(case s when 'EZ' then 'EZ_ENTRY' else 'ZONE_ENTRY' end, 'EP-1') = 15) from unnest(array['ZONE', 'EZ']) s;

-- ---------- a licence, its goods and the approval ----------
reset role;
select t.zs_licence(s) from unnest(array['ZONE', 'EZ']) s;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.ship(k) from unnest(array['ZT-ZONE', 'ZT-EZ', 'ZT-X', 'ZT-Y']) k; end $$;
do $$ declare s text; begin foreach s in array array['ZONE', 'EZ'] loop
  perform t.import('ZD-' || s, 60, 100, jsonb_build_object('status', 'DRAFT', 'released_at', null, 'lodged_at', null, 'regime', t.zs_regime(s)));
  perform t.import('ZE-' || s, 60, 100, jsonb_build_object('status', 'DRAFT', 'released_at', null, 'lodged_at', null, 'regime', t.zs_regime(s)));
  perform t.import('ZN-' || s, 5, 100, jsonb_build_object('status', 'DRAFT', 'released_at', null, 'lodged_at', null, 'regime', t.zs_regime(s), 'lines', '[{"item_code": "C-BY", "hs_code": "110100", "quantity": 5, "uom": "KG", "customs_value": 10, "origin_country": "EG"}]'::jsonb)); end loop; end $$;
select t.refused('zones apart', t.zs_says(s) || 'goods that the licence does not cover are not declared', format('select t.zs_send(%L)', 'ZN-' || s), 'licence of the zone does not cover C-BY') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'nor come in from the country', t.zs(s, 'move_save', jsonb_build_object('regime', t.zs_regime(s), 'kind', 'LOCAL_IN', 'item_code', 'C-BY', 'qty', 5, 'moved_on', current_date, 'reference', 'INV')), 'licence of the zone does not cover C-BY') from unnest(array['ZONE', 'EZ']) s;
select t.refused('wrong input', t.zs_says(s) || 'an approval of goods without the goods', t.zs_ok(s, 'AP-1', '{"item_code": ""}'), 'Choose the goods') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'an approval without its number', t.zs_ok(s, ''), 'number of the approval') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'an approval of an unknown kind', t.zs_ok(s, 'AP-1', '{"kind": "LEAVE"}'), 'Choose what was approved') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'an approval for a shipment that is not there', t.zs_ok(s, 'AP-1', '{"shipment": "NOTHING"}'), 'No customs file') from unnest(array['ZONE', 'EZ']) s;
select t.as_person('w_auditor');
select t.refused('no right', t.zs_says(s) || 'an auditor writes down an approval', t.zs_ok(s, 'AP-1'), 'see this, not change it') from unnest(array['ZONE', 'EZ']) s;
reset role;
select t.breaks('save an approval of a free zone', 'manager', t.zs_ok('ZONE', 'AP-1'), 'cst.zone_approval', t.zs_tables());
select t.breaks('save an approval of an economic zone', 'manager', t.zs_ok('EZ', 'AP-1'), 'cst.ez_approval', t.zs_tables());
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.zs_send('ZN-' || s) from unnest(array['ZONE', 'EZ']) s; end $$;
select t.ok('works', t.zs_says(s) || 'with the approval the declaration goes out', (select status = 'LODGED' from cst.declaration where declaration_no = 'ZN-' || s)) from unnest(array['ZONE', 'EZ']) s;
select t.ok('zones apart', t.zs_says(s) || 'the last day of the approval is told', t.day_of(case s when 'EZ' then 'EZ_APPROVAL' else 'ZONE_APPROVAL' end, 'AP-1') = 11) from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'an approval is taken back with a reason', t.zs(s, 'approval_save', jsonb_build_object('id', t.zs_row(s, 'approvals', '{"approval_no": "AP-1"}') ->> 'id')), 'Enter the reason') from unnest(array['ZONE', 'EZ']) s;
create temp table zs_back as select s, t.zs(s, 'approval_save', jsonb_build_object('id', t.zs_row(s, 'approvals', '{"approval_no": "AP-1"}') ->> 'id', 'note', 'Wrong goods')) as q from unnest(array['ZONE', 'EZ']) s;
do $$ begin perform t.do(q) from zs_back; end $$;
select t.refused('again', t.zs_says(s) || 'an approval is taken back once', q, 'taken back already') from zs_back;

-- ---------- a declaration uses the quantity of the entry permit ----------
reset role;
select t.zs_places('ZT-' || s, 'OVERSEAS', t.zs_regime(s)) from unnest(array['ZONE', 'EZ']) s;
insert into cst.zone_permit (file_id, tenant_id, procedure_no, authority, permit_no, issued_on) select t.cf('ZT-' || s), t.id('NILE'), 1, 'The zone', 'ep-1', current_date - 3 from unnest(array['ZONE', 'EZ']) s on conflict (file_id) do update set permit_no = excluded.permit_no;
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.zs_send('ZD-' || s, 'ZT-' || s) from unnest(array['ZONE', 'EZ']) s; end $$;
select t.ok('zones apart', t.zs_says(s) || 'the declaration takes its goods off the entry permit', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') #> '{goods,0}' @> '{"used": 60}' and jsonb_array_length(t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') -> 'shipments') = 1, t.zs_row(s, 'entries', '{"permit_no": "EP-1"}')::text) from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'a second one cannot take more than is left', format('select t.zs_send(%L, %L)', 'ZE-' || s, 'ZT-' || s), 'only 40 of C-MAT left') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'a permit is not made smaller than what came in', t.zs_entry(s, 'EP-1', jsonb_build_object('id', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') ->> 'id', 'goods', '[{"item_code": "C-MAT", "quantity": 59}]'::jsonb)), 'More of C-MAT came in') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'nor gets another number', t.zs_entry(s, 'EP-2', jsonb_build_object('id', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') ->> 'id')), 'its number stays') from unnest(array['ZONE', 'EZ']) s;
do $$ begin perform t.do(t.zs_entry(s, 'EP-1', jsonb_build_object('id', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') ->> 'id', 'last_day', current_date - 1, 'goods', '[{"item_code": "C-MAT", "quantity": 200}]'::jsonb))) from unnest(array['ZONE', 'EZ']) s; end $$;
select t.refused('zones apart', t.zs_says(s) || 'after its last day a permit lets nothing in', format('select t.zs_send(%L, %L)', 'ZE-' || s, 'ZT-' || s), 'last day of the entry permit') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'a permit is ended with a reason', t.zs(s, 'entry_save', jsonb_build_object('id', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') ->> 'id', 'action', 'END')), 'Enter the reason') from unnest(array['ZONE', 'EZ']) s;
do $$ begin perform t.do(t.zs(s, 'entry_save', jsonb_build_object('id', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') ->> 'id', 'action', 'END', 'note', 'Used up'))) from unnest(array['ZONE', 'EZ']) s; end $$;
select t.refused('zones apart', t.zs_says(s) || 'an ended permit does not change', t.zs_entry(s, 'EP-1', jsonb_build_object('id', t.zs_row(s, 'entries', '{"permit_no": "EP-1"}') ->> 'id')), 'was ended') from unnest(array['ZONE', 'EZ']) s;

-- ---------- goods outside for a time ----------
select t.refused('wrong input', t.zs_says(s) || 'goods leave without their paper', t.zs_out(s, '{"paper_no": ""}'), 'number of the paper') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'goods leave without the day to be back', t.zs_out(s, '{"last_day": ""}'), 'have to be back') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'goods leave without a purpose', t.zs_out(s, '{"purpose": ""}'), 'why the goods leave') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'more leaves than is there', t.zs_out(s, '{"qty": 101}'), 'Only 100 of') from unnest(array['ZONE', 'EZ']) s;
select t.as_person('w_auditor');
select t.refused('no right', t.zs_says(s) || 'an auditor lets goods out', t.zs_out(s), 'see this, not change it') from unnest(array['ZONE', 'EZ']) s;
reset role;
select t.breaks('let goods out of a free zone for a time', 'manager', t.zs_out('ZONE'), 'cst.zone_outside', t.zs_tables());
select t.breaks('let goods out of an economic zone for a time', 'manager', t.zs_out('EZ'), 'cst.ez_outside', t.zs_tables());
set role authenticated;
select t.as_person('manager');
select t.ok('works', t.zs_says(s) || 'goods that are outside stay in the book of customs', t.balance('ZS-' || s) = 100 and t.zs_row(s, 'outside', jsonb_build_object('paper_no', 'OUT-' || s)) @> '{"left": 40}', t.zs_row(s, 'outside', jsonb_build_object('paper_no', 'OUT-' || s))::text) from unnest(array['ZONE', 'EZ']) s;
select t.refused('again', t.zs_says(s) || 'what is outside does not leave twice', t.zs_out(s, '{"qty": 61}'), 'Only 60 of') from unnest(array['ZONE', 'EZ']) s;
select t.ok('zones apart', t.zs_says(s) || 'the day to be back is told', t.day_of(case s when 'EZ' then 'EZ_OUTSIDE' else 'ZONE_OUTSIDE' end, 'C-MAT') = 9) from unnest(array['ZONE', 'EZ']) s;
select t.ok('zones apart', t.zs_says(s) || 'the module stays on while goods are outside', public.fn_module_save(case s when 'EZ' then 'EZN' else 'FZN' end, false) #>> '{open,work}' ~ 'workshop|ZS-', public.fn_module_save(case s when 'EZ' then 'EZN' else 'FZN' end, false)::text) from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'more comes back than is outside', t.zs_then(s, 'BACK', '{"qty": 41}'), 'Only 40 are still outside') from unnest(array['ZONE', 'EZ']) s;
do $$ begin perform t.do(t.zs_then(s, 'BACK', '{"qty": 30}')), t.do(t.zs_then(s, 'NEW_DAY', jsonb_build_object('last_day', current_date + 30))) from unnest(array['ZONE', 'EZ']) s; end $$;
select t.ok('zones apart', t.zs_says(s) || '30 are back, and the rest has a later day', t.zs_row(s, 'outside', jsonb_build_object('paper_no', 'OUT-' || s)) @> jsonb_build_object('left', 10, 'last_day', current_date + 30), t.zs_row(s, 'outside', jsonb_build_object('paper_no', 'OUT-' || s))::text) from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'goods whose return is written down are not taken back whole', t.zs_then(s, 'UNDO', '{"note": "x"}'), 'what came back after it') from unnest(array['ZONE', 'EZ']) s;
do $$ begin perform t.do(t.zs_then(s, 'UNDO', jsonb_build_object('note', 'Counted wrong', 'move', t.zs_row(s, 'outside', jsonb_build_object('paper_no', 'OUT-' || s)) #>> '{moves,1,id}'))) from unnest(array['ZONE', 'EZ']) s; end $$;
select t.ok('zones apart', t.zs_says(s) || 'a return that was taken back is outside again', t.zs_row(s, 'outside', jsonb_build_object('paper_no', 'OUT-' || s)) @> '{"left": 40}') from unnest(array['ZONE', 'EZ']) s;
do $$ begin perform t.do(t.zs_then(s, 'STAYED', '{"qty": 5}')) from unnest(array['ZONE', 'EZ']) s; end $$;

-- ---------- fees with their source ----------
select t.refused('no right', t.zs_says(s) || 'a manager writes a fee', t.zs_fee(s, 'Entry fee'), 'Only a portal admin') from unnest(array['ZONE', 'EZ']) s;
select t.as_person('platform');
select t.refused('wrong input', t.zs_says(s) || 'a fee without its legal source', t.zs_fee(s, 'Entry fee', '{"source_id": ""}'), 'Choose the legal source') from unnest(array['ZONE', 'EZ']) s;
select t.refused('zones apart', t.zs_says(s) || 'a fee of 101 %', t.zs_fee(s, 'Entry fee', '{"rate": 101}'), 'Check the direction') from unnest(array['ZONE', 'EZ']) s;
reset role;
select t.breaks('save a fee of free zones', 'platform', t.zs_fee('ZONE', 'Entry fee'), 'cst.zone_fee', t.zs_tables());
select t.breaks('save a fee of economic zones', 'platform', t.zs_fee('EZ', 'Entry fee'), 'cst.ez_fee', t.zs_tables());
set role authenticated;
select t.as_person('platform');
select t.refused('again', t.zs_says(s) || 'the same fee from the same day', t.zs_fee(s, 'Entry fee'), 'already a rule') from unnest(array['ZONE', 'EZ']) s;
do $$ begin perform t.do(t.zs_fee(s, 'Paper fee', '{"basis": "DECLARATION", "rate": 25}')), t.do(t.zs_fee(s, 'Weight fee', '{"basis": "UNIT", "uom": "KG", "rate": 0.5}')) from unnest(array['ZONE', 'EZ']) s; end $$;
select t.as_person('manager');
select t.ok('works', t.zs_says(s) || '1 % of 1,000 at 50, 25 for the paper and 0.5 for each of 100 KG', (select string_agg(x ->> 'amount', '/' order by x ->> 'fee') from t.zs_rows(s, 'register', 'due') x where x ->> 'declaration_no' = 'ZS-' || s) ~ '^500(\.00)?/25(\.00)?/50(\.00)?$',
  (select string_agg(x::text, ' ') from t.zs_rows(s, 'register', 'due') x where x ->> 'declaration_no' = 'ZS-' || s)) from unnest(array['ZONE', 'EZ']) s;

-- ---------- transfers between two zones ----------
reset role;
select t.zs_places(x, 'FREE_ZONE', 'ECONOMIC_ZONE') from unnest(array['ZT-X', 'ZT-Y']) x;
create function t.zt(zone text, what text, no text, more jsonb default '{}') returns text language sql stable as $$ select format('select public.fn_transfer_approve(%L)', jsonb_build_object('id', t.cf('ZT-X'), 'zone', zone, 'what', what, 'no', no, 'authority', 'The zone', 'granted_on', current_date) || more) $$;
grant execute on all functions in schema t to public;
set role authenticated;
select t.as_person('manager');
select t.ok('transfers', 'from a free to an economic zone each zone approves, the one that is left first', (select string_agg(x ->> 'zone' || ' ' || (x ->> 'what'), ', ') from jsonb_array_elements(t.cf_got('ZT-X') #> '{transfer,steps}') x) = 'FREE_ZONE LEAVE, ECONOMIC_ZONE ENTER', t.cf_got('ZT-X') ->> 'transfer');
select t.refused('transfers', 'the zone that the goods enter does not approve first', t.zt('ECONOMIC_ZONE', 'ENTER', 'TA-2'), 'approves first');
select t.refused('wrong input', 'an approval of a transfer without its number', t.zt('FREE_ZONE', 'LEAVE', ''), 'number of the approval');
select t.refused('transfers', 'an approval that this movement does not need', t.zt('FREE_ZONE', 'MOVE', 'TA-1'), 'does not need');
select t.refused('transfers', 'the declaration waits for the approvals', $$ select t.zs_send('ZE-EZ', 'ZT-X') $$, 'approval of each zone first');
select t.as_person('w_auditor');
select t.refused('no right', 'an auditor approves a transfer', t.zt('FREE_ZONE', 'LEAVE', 'TA-1'), 'see this, not change it');
reset role;
select t.breaks('approve a transfer between zones', 'manager', t.zt('FREE_ZONE', 'LEAVE', 'TA-1'), 'cst.customs_file_event', '{cst.zone_approval,cst.ez_approval,cst.customs_file_event}');
set role authenticated;
select t.as_person('manager');
do $$ begin perform t.do(t.zt('ECONOMIC_ZONE', 'ENTER', 'TA-2')); end $$;
select t.ok('works', 'both approvals stand in the customs file', (select bool_and(x ->> 'approval' is not null) from jsonb_array_elements(t.cf_got('ZT-X') #> '{transfer,steps}') x));
do $$ begin perform t.do(t.zt('FREE_ZONE', 'LEAVE', 'TA-3')); end $$;
select t.ok('again', 'a second approval of a transfer takes the place of the first', t.cf_got('ZT-X') #>> '{transfer,steps,0,approval,no}' = 'TA-3' and (select count(*) = 2 from cst.zone_approval where file_id = t.cf('ZT-X')));
do $$ begin perform t.zs_send('ZE-EZ', 'ZT-X'); end $$;
select t.refused('transfers', 'after the declaration was sent they stay', t.zt('FREE_ZONE', 'LEAVE', 'TA-4'), 'was sent already');
reset role;
select t.ok('transfers', 'the kinds of transfer', (select string_agg(coalesce(cst.fn_transfer_of(jsonb_populate_record(f, jsonb_build_object('from_place', a, 'to_place', b))) ->> 'kind', 'NONE'), ' ' order by n) from cst.customs_file f cross join (values (1, 'FREE_ZONE', 'FREE_ZONE'), (2, 'ECONOMIC_ZONE', 'ECONOMIC_ZONE'), (3, 'ECONOMIC_ZONE', 'FREE_ZONE'), (4, 'FREE_ZONE', 'MAINLAND')) v (n, a, b) where f.id = t.cf('ZT-X')) = 'INTER_ZONE AUTHORIZED ECONOMIC_TO_FREE NONE');

-- ---------- the other set of the older work: production, periods, licences, certificates and rules ----------
set role authenticated;
select t.as_person('manager');
do $$ begin
  perform t.do(t.zs('EZ', 'licence_save', jsonb_build_object('licence_no', 'ZSL-2', 'regime', 'ECONOMIC_ZONE', 'zone_name', 'Second zone', 'activity', 'Milling', 'valid_from', current_date - 10, 'valid_to', current_date + 20, 'goods', '["C-MAT"]'::jsonb)));
  perform t.do(t.zs('ZONE', 'order_save', jsonb_build_object('order_no', 'ZSO-1', 'regime', 'FREE_ZONE', 'item_code', 'C-OUT', 'planned', 50, 'started_on', current_date - 1)));
  perform t.do(t.zs('ZONE', 'move_save', jsonb_build_object('order_id', (select x ->> 'id' from t.zs_rows('ZONE', 'making', 'orders') x where x ->> 'order_no' = 'ZSO-1'), 'kind', 'ISSUE', 'item_code', 'C-MAT', 'lot_no', 'ZS-ZONE/1', 'qty', 50, 'moved_on', current_date)));
  perform t.do(t.zs('ZONE', 'order_part', jsonb_build_object('id', (select x ->> 'id' from t.zs_rows('ZONE', 'making', 'orders') x where x ->> 'order_no' = 'ZSO-1'), 'produced', 20, 'day', current_date, 'materials', '[{"item_code": "C-MAT", "lot_no": "ZS-ZONE/1", "qty": 20}]'::jsonb)));
  perform t.do(t.zs('ZONE', 'order_step', jsonb_build_object('id', (select x ->> 'id' from t.zs_rows('ZONE', 'making', 'orders') x where x ->> 'order_no' = 'ZSO-1'), 'action', 'FINISH', 'produced', 30, 'day', current_date)));
  perform t.do(t.zs('ZONE', 'move_save', '{"regime": "FREE_ZONE", "kind": "LOCAL_IN", "item_code": "C-LOC", "qty": 7, "reference": "INV-7"}'::jsonb || jsonb_build_object('moved_on', current_date)));
  perform t.do(format('select public.fn_zone_move_undo(%s, ''Typed wrong'')', (select x ->> 'id' from t.zs_rows('ZONE', 'making', 'outside') x where x ->> 'reference' = 'INV-7' limit 1)));
end $$;
select t.ok('zones apart', 'free zones: production has its own orders, and 65 minus 50 stay in the store', (select count(*) = 2 and bool_and(x ->> 'status' = 'FINISHED') from t.zs_rows('ZONE', 'making', 'orders') x where x ->> 'order_no' like 'ZSO-1%')
  and (select (x ->> 'in_products')::numeric = 50 from t.zs_rows('ZONE', 'making', 'lots') x where x ->> 'lot_no' = 'ZS-ZONE/1') and not exists (select 1 from t.zs_rows('EZ', 'making', 'orders') x where x ->> 'order_no' like 'ZSO-1%'), (select string_agg(x::text, ' ') from t.zs_rows('ZONE', 'making', 'lots') x where x ->> 'lot_no' = 'ZS-ZONE/1'));
select t.refused('zones apart', 'free zones: goods that are outside are not used in the zone', t.zs('ZONE', 'order_save', '{"regime": "ECONOMIC_ZONE"}'), 'Choose the zone');
select t.as_person('platform');
do $$ begin perform t.do(t.zs('ZONE', 'rule_save', jsonb_build_object('regime', 'FREE_ZONE', 'basis', 'FOREIGN_PARTS', 'source_id', t.id('zone_src'), 'effective_from', '2020-01-01'))); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.zs('ZONE', 'certificate_save', jsonb_build_object('certificate_no', 'ZC-1', 'regime', 'FREE_ZONE', 'item_code', 'C-OUT', 'quantity', 10, 'made_on', current_date, 'selling_price', 900, 'product_rate_pct', 20, 'taxes', jsonb_build_array(t.tax('VAT', 'WITH_DUTY', 10)),
  'lines', '[{"kind": "FOREIGN", "item_code": "C-MAT", "lot_no": "ZS-ZONE/1", "quantity": 10}]'::jsonb))); perform t.as_person('approver');
  perform t.do(t.zs('ZONE', 'certificate_step', jsonb_build_object('id', (select x ->> 'id' from t.zs_rows('ZONE', 'home', 'certificates') x where x ->> 'certificate_no' = 'ZC-1'), 'action', 'APPROVE', 'note', 'By letter'))); end $$;
select t.ok('zones apart', 'free zones: a certificate follows the rule of free zones, and stands only there', exists (select 1 from t.zs_rows('ZONE', 'home', 'certificates') x where x ->> 'certificate_no' = 'ZC-1' and x ->> 'status' = 'APPROVED') and not exists (select 1 from t.zs_rows('EZ', 'home', 'certificates') x where x ->> 'certificate_no' = 'ZC-1'));
select t.as_person('platform');
do $$ begin perform t.do(format('select public.fn_zone_rule_end(%L, current_date)', (select x ->> 'id' from t.zs_rows('ZONE', 'home', 'rules') x limit 1))); end $$;
reset role;
