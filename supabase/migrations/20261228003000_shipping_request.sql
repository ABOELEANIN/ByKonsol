-- Step 1, THE TRIGGER: Purchasing and Sales create a shipping request, not a shipment (docs/adr/0041). It is the same row of public.shipments, told apart by
-- is_request, with a number of its own (MNL-SRQ-0001). What exists already stays a shipment. Adds only.
set local lock_timeout = '3s';

alter table public.shipments add column if not exists is_request boolean not null default false;
comment on column public.shipments.is_request is 'A shipping request of Purchasing or Sales; false: a shipment';

CREATE OR REPLACE FUNCTION public.fn_shipment_from_orders(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); t public.templates; v_id uuid; l record; v_party uuid[];
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  select * into t from public.templates x where x.id = nullif(p ->> 'template_id', '')::uuid and x.is_active and (x.tenant_id = v_t or x.is_default);
  if t.id is null then raise exception 'There is no process for this module yet.'; end if;
  if t.module_id = any (coalesce(public.fn_my_modules_off(), '{}')) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  if coalesce(jsonb_typeof(p -> 'lines'), '') <> 'array' or jsonb_array_length(p -> 'lines') not between 1 and 500 then raise exception 'Choose the goods of the order and their quantity first' using errcode = 'BKORD'; end if;
  perform ops.fn_need_shipment_team((select ops.fn_order_kind_of(m.code::text) from public.modules m where m.id = t.module_id));
  -- with whom: the one vendor or customer of the orders that were chosen
  select array_agg(distinct o.party) into v_party from (select (e ->> 'line_id')::uuid as id from jsonb_array_elements(p -> 'lines') e) c
    join lateral (select a.party_organization_id as party from public.purchase_order_lines x join public.purchase_orders a on a.id = x.order_id where x.id = c.id and a.tenant_id = v_t
      union all select a.party_organization_id from public.sales_order_lines x join public.sales_orders a on a.id = x.order_id where x.id = c.id and a.tenant_id = v_t) o on true;
  if cardinality(v_party) > 1 then perform ops.fn_one_party_said((select m.code::text from public.modules m where m.id = t.module_id)); end if;
  insert into public.shipments (tenant_id, module_id, template_id, reference, is_request, mot_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, status, created_by)
    values (v_t, t.module_id, t.id, coalesce(nullif(trim(p ->> 'reference'), ''), ops.fn_ref_next(v_t, 'SRQ', null)), true, nullif(p ->> 'mot_code', ''), nullif(trim(p ->> 'description'), ''), coalesce(v_party[1], nullif(p ->> 'counterparty_id', '')::uuid), nullif(p ->> 'port_of_loading', ''), nullif(p ->> 'port_of_discharge', ''), nullif(p ->> 'incoterm', ''), nullif(p ->> 'bl_type', ''), nullif(p ->> 'bl_originals', '')::smallint, 'PENDING', auth.uid()) returning id into v_id;
  for l in select (e ->> 'line_id')::uuid as line_id, sum((e ->> 'qty')::numeric) as qty from jsonb_array_elements(p -> 'lines') e group by 1 order by 1 loop
    if coalesce(l.qty, 0) <= 0 then raise exception 'Enter a quantity above 0 for every line'; end if;
    perform ops.fn_line_put(l.line_id, v_id, l.qty);
  end loop;
  perform public.fn_shipment_start(v_id);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_one_party_said(p_module text)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
begin
  if ops.fn_order_kind_of(p_module) = 'PO' then raise exception 'A shipping request has goods of one vendor only' using errcode = 'BKORD'; end if;
  raise exception 'A shipping request has goods of one customer only' using errcode = 'BKORD';
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_need_shipment_team(p_kind text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  if p_kind is null or public.fn_can_create_shipments(p_kind) then return; end if;
  if p_kind = 'PO' then raise exception 'Only Purchasing and the Logistics Manager can create inbound shipping requests' using errcode = '42501'; end if;
  raise exception 'Only Sales and the Logistics Manager can create outbound shipping requests' using errcode = '42501';
end $function$;

create or replace view public.v_shipments with (security_invoker = true) as
 SELECT s.id,
    s.tenant_id,
    s.reference,
    s.description,
    s.status,
    m.code AS module_code,
    m.name AS module_name,
    st.legal_name_en AS counterparty_name,
    s.due_at,
    s.created_at,
    s.updated_at,
    s.is_request
   FROM ((shipments s
     JOIN modules m ON ((m.id = s.module_id)))
     LEFT JOIN core.organizations st ON ((st.organization_id = s.counterparty_id)))
  WHERE (NOT s.is_test);

select public.fn_app_change_note('Shipments', 'THE TRIGGER, step 1 of every process, creates a SHIPPING REQUEST instead of a shipment. Purchasing (FIN, LIN) and Sales (FOU, LOU) choose the goods of approved orders of one vendor or customer; the request gets its own number, such as MNL-SRQ-0001, and stands in SHIPMENTS with the mark SHIPPING REQUEST. The Logistics team then plans it.');
