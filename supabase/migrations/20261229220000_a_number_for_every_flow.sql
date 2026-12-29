-- STEP 4 by flow (owner, 29 December 2026; docs/adr/0065): goods from abroad have an ACID number, goods that leave Egypt a UCRD number, and goods that stay in the country a number the app gives.
-- At home the arrival at the facility has a date and an hour; the cut-offs are for foreign shipments only.
set local lock_timeout = '5s';

-- ---------- the number of a shipment at home: EZN-LCN-0001 ----------
create function ops.trg_shipment_local_no() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_start text; n bigint;
begin
  if not exists (select 1 from public.modules m where m.id = new.module_id and m.code::text in ('LIN', 'LOU')) then return null; end if;
  v_start := ops.fn_ref_prefix(new.tenant_id) || '-LCN-';
  -- two people at the same moment do not get the same number
  perform pg_advisory_xact_lock(hashtextextended('local consignment number ' || new.tenant_id, 0));
  select coalesce(max(substring(r.ref_value from '-LCN-([0-9]{4,9})$')::bigint), 0) + 1 into n from ops.shipment_reference r where r.tenant_id = new.tenant_id and r.ref_type = 'LCN';
  insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value, source) values (new.id, new.tenant_id, 'LCN', v_start || case when n < 10000 then lpad(n::text, 4, '0') else n::text end, 'APP') on conflict (shipment_id, ref_type) do nothing;
  return null;
end $$;
create trigger trg_shipment_local_no after insert on public.shipments for each row when (not new.is_request) execute function ops.trg_shipment_local_no();
-- the shipments that are here already, in the order they were made
insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value, source)
  select x.id, x.tenant_id, 'LCN', ops.fn_ref_prefix(x.tenant_id) || '-LCN-' || case when x.n < 10000 then lpad(x.n::text, 4, '0') else x.n::text end, 'APP'
  from (select s.id, s.tenant_id, row_number() over (partition by s.tenant_id order by s.created_at, s.reference, s.id) as n from public.shipments s join public.modules m on m.id = s.module_id where m.code::text in ('LIN', 'LOU') and not s.is_request) x
  on conflict (shipment_id, ref_type) do nothing;

-- ---------- the UCRD number of goods that leave Egypt ----------
create function ops.fn_booking_ucrd(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('no', coalesce((select r.ref_value from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'UCR' and r.ref_value ~ '^[0-9]{19}$'),
    (select d.ucr_no from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED' and d.ucr_no ~ '^[0-9]{19}$' order by d.created_at desc limit 1)))
  from public.shipments s join public.modules m on m.id = s.module_id join core.organizations t on t.organization_id = s.tenant_id
  where s.id = p_shipment and m.code::text = 'FOU' and coalesce(left(s.port_of_loading, 2), t.country_code::text) = 'EG'
$$;
create function public.fn_booking_ucrd_save(p_shipment uuid, p_no text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v jsonb := ops.fn_booking_ucrd(p_shipment); v_no text := regexp_replace(coalesce(p_no, ''), '\s', '', 'g');
begin
  if v is null then raise exception 'This shipment has no UCRD number' using errcode = 'BKORD'; end if;
  if v_no !~ '^[0-9]{19}$' then raise exception 'The UCRD number has 19 digits' using errcode = 'BKORD'; end if;
  if exists (select 1 from ops.shipment_reference r where r.tenant_id = s.tenant_id and r.ref_type = 'UCR' and r.ref_value = v_no and r.shipment_id <> s.id)
    or exists (select 1 from cst.declaration d where d.tenant_id = s.tenant_id and d.ucr_no = v_no and d.status <> 'CANCELLED' and d.shipment_id <> s.id) then raise exception 'This UCRD number belongs to another shipment' using errcode = 'BKORD'; end if;
  insert into ops.shipment_reference as r (shipment_id, tenant_id, ref_type, ref_value, source) values (s.id, s.tenant_id, 'UCR', v_no, 'MANUAL')
    on conflict (shipment_id, ref_type) do update set ref_value = excluded.ref_value, source = excluded.source, updated_at = now() where r.ref_value is distinct from excluded.ref_value;
  -- a declaration that was not sent to customs yet follows a corrected number
  update cst.declaration d set ucr_no = v_no where d.shipment_id = s.id and d.status = 'DRAFT' and d.ucr_no = v ->> 'no' and d.ucr_no <> v_no and public.fn_module_on(s.tenant_id, 'CST');
  return public.fn_shipment_booking(s.id);
end $$;

-- ---------- which details have an hour ----------
do $do$
declare
  -- function, what stands there, what comes instead
  r record; v text;
begin
  for r in select * from (values
    ('ops.fn_booking_fields(uuid)', $a$jsonb_build_object('mode', coalesce(x.mode, 'SEA'), 'home', x.home,$a$, $b$jsonb_build_object('mode', coalesce(x.mode, 'SEA'), 'home', x.home, 'hours', case when x.home then '["eta"]' else '["docs", "gate"]' end::jsonb,$b$),
    ('ops.fn_booking_write(uuid,jsonb,text)', $a$    if p ? k then v := v || jsonb_build_object(k, ops.fn_booking_day(v ->> k)); end if;$a$, $b$    if p ? k and not f -> 'hours' ? k then v := v || jsonb_build_object(k, ops.fn_booking_day(v ->> k)); end if;$b$),
    -- a day begins in world time and an hour is the hour of a place, so a truck that arrives soon after midnight still arrives on the day it left
    ('ops.fn_booking_write(uuid,jsonb,text)', $a$if ops.fn_booking_day(v ->> 'eta') < ops.fn_booking_day(v ->> 'etd') then$a$, $b$if (v ->> 'eta')::timestamptz < ops.fn_booking_day(v ->> 'etd') - interval '14 hours' then$b$),
    ('ops.fn_booking_papers(uuid)', $a$'acids', ops.fn_booking_acids(p_shipment),$a$, $b$'acids', ops.fn_booking_acids(p_shipment), 'ucrd', ops.fn_booking_ucrd(p_shipment), 'lcn', (select r.ref_value from ops.shipment_reference r where r.shipment_id = p_shipment and r.ref_type = 'LCN'),$b$),
    ('public.fn_booking_send(uuid,boolean,jsonb)', $a$  if p_blank then$a$, $b$  if ops.fn_booking_ucrd(s.id) @> '{"no": null}' then raise exception 'Fill in the UCRD number before the booking is requested' using errcode = 'BKORD'; end if;
  if p_blank then$b$),
    -- the owner's name for the number
    ('public.fn_cst_declaration_save(jsonb)', 'The UCR number has 19 digits', 'The UCRD number has 19 digits'),
    ('public.fn_cst_declaration_save(jsonb)', 'Enter the UCR number before', 'Enter the UCRD number before')) x (fn, a, b) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.a, '')) <> length(r.a) then raise exception '% was not as expected: %', r.fn, r.a; end if;
    execute replace(v, r.a, r.b);
  end loop;
end $do$;
update public.step_form_fields f set label = 'UCRD number' where f.field_key = 'ucr' and f.label = 'UCR number';
update ops.field_dictionary f set description = 'Egypt UCRD number (Nafeza)' where f.std_field = 'ucr';

revoke all on function ops.trg_shipment_local_no(), ops.fn_booking_ucrd(uuid), public.fn_booking_ucrd_save(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_booking_ucrd_save(uuid, text) to authenticated;

select public.fn_app_change_note('Shipments', 'STEP 4, THE JOURNEY, follows the flow. FIN: the ACID number before the booking. FOU: the UCRD number (Unique Consignment Reference Document, 19 digits) before the booking. LIN and LOU: the app gives each shipment a local consignment number such as EZN-LCN-0001, the arrival at the facility has a date and an hour, and there are no cut-offs.');

-- ---------- the document type has the same name ----------
update md.doc set doc_name = 'UCRD / Unique Consignment Reference Document', doc_name_ar = replace(doc_name_ar, 'UCR /', 'UCRD /'), doc_name_tr = replace(doc_name_tr, 'UCR /', 'UCRD /'), doc_name_fr = replace(doc_name_fr, 'UCR /', 'UCRD /'),
  doc_name_es = replace(doc_name_es, 'UCR /', 'UCRD /'), doc_name_zh = replace(doc_name_zh, 'UCR /', 'UCRD /'), doc_name_de = replace(doc_name_de, 'UCR /', 'UCRD /'), doc_name_hi = replace(doc_name_hi, 'UCR /', 'UCRD /'),
  doc_name_pt = replace(doc_name_pt, 'UCR /', 'UCRD /'), doc_name_ja = replace(doc_name_ja, 'UCR /', 'UCRD /'), doc_name_ru = replace(doc_name_ru, 'UCR /', 'UCRD /'), doc_name_ko = replace(doc_name_ko, 'UCR /', 'UCRD /')
  where row_key = 'UCR' and doc_name = 'UCR / Unique Consignment Reference';
