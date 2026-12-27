-- Step 1, THE TRIGGER, from the other side (owner, 27 December 2026; docs/adr/0044): the vendor creates a shipping request as Purchasing does, and sees only
-- the purchase orders issued to it; the customer creates one as Sales does, and sees only the sales orders issued to it. Adds only.
set local lock_timeout = '3s';

alter table public.shipments add column if not exists asked_by_party boolean not null default false;
comment on column public.shipments.asked_by_party is 'The vendor or customer created this shipping request in its own portal; false: the organization itself did';

-- ---------- which organizations issued orders to mine ----------
create function ops.fn_issuers(p_kind text) returns uuid[]
language plpgsql stable security definer set search_path to '' as $$
declare v_me uuid := public.current_tenant_id(); v_ext boolean := public.fn_ctx() ->> 'ext' is not null; v_outside boolean; v_only uuid;
begin
  if v_me is null or p_kind is null or p_kind not in ('PO', 'SO') then return '{}'; end if;
  v_outside := coalesce(core.portal_account(v_me) = 'partner', false);
  -- in an organization that uses the app itself, Sales looks after the orders of its customers and Purchasing after those of its vendors
  if not (case when v_outside then public.fn_has_work() else public.fn_can_create_shipments(case p_kind when 'PO' then 'SO' else 'PO' end) end) then return '{}'; end if;
  -- whoever acts for an external organization sees the orders of the organization they act in, and no others
  if v_ext then v_only := (select s.tenant_id from public.fn__act_as_session() s); if v_only is null then return '{}'; end if; end if;
  return array(select z.tenant_id from (select o.tenant_id from public.purchase_orders o where p_kind = 'PO' and o.party_organization_id = v_me and o.status = 'open'
      union select o.tenant_id from public.sales_orders o where p_kind = 'SO' and o.party_organization_id = v_me and o.status = 'open') z
    where z.tenant_id <> v_me and (v_only is null or z.tenant_id = v_only) and (v_outside or public.fn_pair_approved(v_me, z.tenant_id)));
end $$;
comment on function ops.fn_issuers(text) is 'The organizations that issued open purchase or sales orders to the organization of this person, who may ask them to ship';

create function ops.fn_issued_lines(p_kind text, p_issuers uuid[]) returns uuid[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(z.id), '{}') from (
    select x.id from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where p_kind = 'PO' and o.party_organization_id = public.current_tenant_id() and o.tenant_id = any (p_issuers) and o.status = 'open'
    union all select x.id from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where p_kind = 'SO' and o.party_organization_id = public.current_tenant_id() and o.tenant_id = any (p_issuers) and o.status = 'open') z
$$;
comment on function ops.fn_issued_lines(text, uuid[]) is 'The lines of open orders these organizations issued to mine';
revoke all on function ops.fn_issuers(text), ops.fn_issued_lines(text, uuid[]) from public, anon, authenticated;

-- ---------- what the page offers ----------
create function public.fn_issued_choices() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_kind text; v_from uuid[]; v_out jsonb := '{}';
begin
  foreach v_kind in array array['PO', 'SO'] loop
    v_from := ops.fn_issuers(v_kind);
    v_out := v_out || jsonb_build_object(v_kind, jsonb_build_object('may', cardinality(v_from) > 0, 'parties', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.tenant_id, 'name', z.name, 'orders', z.orders, 'lines', z.lines) order by lower(z.name), z.tenant_id) from (
        select l.tenant_id, coalesce(g.legal_name_en, g.legal_name_ar) as name, count(distinct l.order_id) as orders, count(*) as lines
        from ops.fn_order_lines(ops.fn_issued_lines(v_kind, v_from)) l join core.organizations g on g.organization_id = l.tenant_id
        where l.block is null and l.allocated < l.approved group by 1, 2) z), '[]')));
  end loop;
  return v_out;
end $$;
comment on function public.fn_issued_choices() is 'NEW SHIPPING REQUEST of a vendor or customer: the organizations with approved orders issued to it that still have free goods';

-- the same answer as public.fn_order_queue, for the other side: only orders issued to it, no prices and nothing about the approval
create function public.fn_issued_queue(p jsonb) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_kind text := upper(p ->> 'kind'); v_find text := lower(trim(coalesce(p ->> 'search', ''))); v_page integer := greatest(coalesce((p ->> 'page')::integer, 1), 1); v_from uuid[]; v_out jsonb;
begin
  if v_kind is null or v_kind not in ('PO', 'SO') then raise exception 'Choose purchase orders or sales orders'; end if;
  v_from := ops.fn_issuers(v_kind);
  if nullif(p ->> 'party', '') is not null then v_from := array(select x from unnest(v_from) x where x = (p ->> 'party')::uuid); end if;
  with f as materialized (select l.*, coalesce(a.order_date, b.order_date) as order_date, coalesce(a.incoterm, b.incoterm) as incoterm from ops.fn_order_lines(ops.fn_issued_lines(v_kind, v_from)) l
      left join public.purchase_orders a on a.id = l.order_id left join public.sales_orders b on b.id = l.order_id
      where l.block is null and l.allocated < l.approved and (nullif(p ->> 'order', '') is null or l.order_id = (p ->> 'order')::uuid)
        and (v_find = '' or strpos(lower(concat_ws(' ', l.order_no, l.item_code, l.description)), v_find) > 0)),
    pg as (select f.*, row_number() over (order by f.order_date desc, f.order_no, f.line_no, f.line_id) as nr from f order by nr offset (v_page - 1) * 100 limit 100)
  select jsonb_build_object('kind', v_kind, 'manager', false, 'total', (select count(*) from f), 'counts', jsonb_build_object('READY', (select count(*) from f), 'BLOCKED', 0, 'DONE', 0),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', pg.line_id, 'order_id', pg.order_id, 'order_no', pg.order_no, 'order_date', pg.order_date, 'line_no', pg.line_no, 'item_code', pg.item_code, 'description', pg.description, 'uom', pg.uom,
      'party', pg.tenant_id, 'party_name', (select coalesce(g.legal_name_en, g.legal_name_ar) from core.organizations g where g.organization_id = pg.tenant_id), 'incoterm', pg.incoterm,
      'approved', pg.approved, 'allocated', pg.allocated, 'fulfilled', 0, 'available', pg.approved - pg.allocated, 'why', null, 'approval', null) order by pg.nr) from pg), '[]')) into v_out;
  return v_out;
end $$;
comment on function public.fn_issued_queue(jsonb) is 'Lines of approved orders issued to the organization of this person that are still free to ship, without prices';

-- ---------- one way to write a request, for both sides ----------
create function ops.fn_request_put(p_tenant uuid, p_template uuid, p_party uuid, p_by_party boolean, p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_id uuid; l record;
begin
  insert into public.shipments (tenant_id, module_id, template_id, reference, is_request, asked_by_party, mot_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, status, created_by)
    select p_tenant, t.module_id, t.id, coalesce(nullif(trim(p ->> 'reference'), ''), ops.fn_ref_next(p_tenant, 'SRQ', null)), true, p_by_party, nullif(p ->> 'mot_code', ''), nullif(trim(p ->> 'description'), ''), p_party, nullif(p ->> 'port_of_loading', ''), nullif(p ->> 'port_of_discharge', ''),
      nullif(p ->> 'incoterm', ''), nullif(p ->> 'bl_type', ''), nullif(p ->> 'bl_originals', '')::smallint, 'PENDING', auth.uid() from public.templates t where t.id = p_template returning id into v_id;
  for l in select (e ->> 'line_id')::uuid as line_id, sum((e ->> 'qty')::numeric) as qty from jsonb_array_elements(p -> 'lines') e group by 1 order by 1 loop
    if coalesce(l.qty, 0) <= 0 then raise exception 'Enter a quantity above 0 for every line'; end if;
    perform ops.fn_line_put(l.line_id, v_id, l.qty);
  end loop;
  return v_id;
end $$;
comment on function ops.fn_request_put(uuid, uuid, uuid, boolean, jsonb) is 'Writes a shipping request and its goods. Who may, and for whom, is checked by the functions that call it';

create function ops.fn_request_lines_ok(p jsonb) returns void
language plpgsql immutable set search_path to '' as $$
begin
  if coalesce(jsonb_typeof(p -> 'lines'), '') <> 'array' or jsonb_array_length(p -> 'lines') not between 1 and 500 then raise exception 'Choose the goods of the order and their quantity first' using errcode = 'BKORD'; end if;
end $$;
comment on function ops.fn_request_lines_ok(jsonb) is 'A shipping request has 1 to 500 lines';
revoke all on function ops.fn_request_put(uuid, uuid, uuid, boolean, jsonb), ops.fn_request_lines_ok(jsonb) from public, anon, authenticated;

create or replace function public.fn_shipment_from_orders(p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); t public.templates; v_id uuid; v_party uuid[];
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() then raise exception 'You have no department, function or step in this organization yet' using errcode = '42501'; end if;
  select * into t from public.templates x where x.id = nullif(p ->> 'template_id', '')::uuid and x.is_active and (x.tenant_id = v_t or x.is_default);
  if t.id is null then raise exception 'There is no process for this module yet.'; end if;
  if t.module_id = any (coalesce(public.fn_my_modules_off(), '{}')) then raise exception 'This module is switched off for you. Your Logistics Manager can switch it on.'; end if;
  perform ops.fn_request_lines_ok(p);
  perform ops.fn_need_shipment_team((select ops.fn_order_kind_of(m.code::text) from public.modules m where m.id = t.module_id));
  -- with whom: the one vendor or customer of the orders that were chosen
  select array_agg(distinct o.party) into v_party from (select (e ->> 'line_id')::uuid as id from jsonb_array_elements(p -> 'lines') e) c
    join lateral (select a.party_organization_id as party from public.purchase_order_lines x join public.purchase_orders a on a.id = x.order_id where x.id = c.id and a.tenant_id = v_t
      union all select a.party_organization_id from public.sales_order_lines x join public.sales_orders a on a.id = x.order_id where x.id = c.id and a.tenant_id = v_t) o on true;
  if cardinality(v_party) > 1 then perform ops.fn_one_party_said((select m.code::text from public.modules m where m.id = t.module_id)); end if;
  v_id := ops.fn_request_put(v_t, t.id, coalesce(v_party[1], nullif(p ->> 'counterparty_id', '')::uuid), false, p);
  perform public.fn_shipment_start(v_id);
  return v_id;
end $$;

-- ---------- the request of the vendor or customer ----------
create function public.fn_issued_request(p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare v_me uuid := public.current_tenant_id(); v_from uuid := nullif(p ->> 'issuer', '')::uuid; v_module text := upper(coalesce(p ->> 'module', '')); v_kind text := ops.fn_order_kind_of(v_module); v_template uuid; v_lines uuid[]; v_id uuid; v_term text;
begin
  if v_me is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if v_kind is null then raise exception 'Choose the kind of shipment'; end if;
  if v_from is null or v_from <> all (ops.fn_issuers(v_kind)) then raise exception 'This organization has issued no orders to yours' using errcode = '42501'; end if;
  perform ops.fn_request_lines_ok(p);
  select array_agg(distinct (e ->> 'line_id')::uuid) into v_lines from jsonb_array_elements(p -> 'lines') e;
  if v_lines is null or not v_lines <@ ops.fn_issued_lines(v_kind, array[v_from]) then raise exception 'Choose goods of orders that were issued to your organization' using errcode = '42501'; end if;
  select x.id into v_template from public.templates x join public.modules m on m.id = x.module_id where m.code::text = v_module and x.is_active and (x.tenant_id = v_from or x.is_default) order by (x.tenant_id = v_from) desc, x.is_default desc, x.created_at limit 1;
  if v_template is null then raise exception 'There is no process for this module yet.'; end if;
  -- the terms are those of the order: they were agreed there
  select x.incoterm into v_term from (select l.id, coalesce(a.incoterm, b.incoterm) as incoterm, coalesce(a.order_no, b.order_no) as order_no from unnest(v_lines) l (id) left join public.purchase_order_lines c on c.id = l.id left join public.purchase_orders a on a.id = c.order_id
    left join public.sales_order_lines d on d.id = l.id left join public.sales_orders b on b.id = d.order_id) x where x.incoterm is not null order by x.order_no, x.id limit 1;
  v_id := ops.fn_request_put(v_from, v_template, v_me, true, jsonb_build_object('description', p ->> 'description', 'bl_type', p ->> 'bl_type', 'bl_originals', p ->> 'bl_originals', 'incoterm', v_term, 'lines', p -> 'lines'));
  -- whoever asked follows it in the portal
  insert into public.shipment_parties (shipment_id, organization_id, role, added_by) values (v_id, v_me, 'counterparty', auth.uid()) on conflict (shipment_id, organization_id) do nothing;
  perform ops.fn_shipment_needs_order(v_id);
  perform public.fn_shipment_run(v_id);
  -- the team that would have created it, and the managers
  perform cst.fn_tell(v_from, array(select u.id from public.users u join public.departments d on d.organization_id = v_from and lower(d.name) = case v_kind when 'PO' then 'purchasing' else 'sales' end
      where u.tenant_id = v_from and (u.department_id = d.id or exists (select 1 from public.user_departments x where x.user_id = u.id and x.department_id = d.id)) union select m.user_id from ops.fn_managers(v_from) m),
    case v_kind when 'PO' then 'A vendor created a shipping request' else 'A customer created a shipping request' end,
    (select concat_ws(' · ', s.reference, coalesce(g.legal_name_en, g.legal_name_ar), v_module) from public.shipments s join core.organizations g on g.organization_id = v_me where s.id = v_id), '/shipments/' || v_id);
  return v_id;
end $$;
comment on function public.fn_issued_request(jsonb) is 'A vendor or customer creates a shipping request for goods of orders issued to it, in the organization that issued them';

-- the goods the vendor or customer asked for, for itself
create function public.fn_issued_goods(p_shipment uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'order_no', coalesce(a.order_no, b.order_no), 'line_no', coalesce(c.line_no, d.line_no), 'item_code', coalesce(c.item_code, d.item_code), 'description', coalesce(c.description_en, d.description_en, c.description_ar, d.description_ar), 'uom', x.uom, 'qty', x.quantity)
      order by coalesce(a.order_no, b.order_no), coalesce(c.line_no, d.line_no)), '[]')
  from public.shipments s join ops.shipment_line x on x.shipment_id = s.id
    left join public.purchase_order_lines c on c.id = x.po_line_id left join public.purchase_orders a on a.id = c.order_id
    left join public.sales_order_lines d on d.id = x.so_line_id left join public.sales_orders b on b.id = d.order_id
  where s.id = p_shipment and s.asked_by_party and s.counterparty_organization_id = public.current_tenant_id() and public.fn_has_work() and coalesce(a.party_organization_id, b.party_organization_id) = public.current_tenant_id()
    and (public.fn_ctx() ->> 'ext' is null or s.tenant_id = (select z.tenant_id from public.fn__act_as_session() z))
$$;
comment on function public.fn_issued_goods(uuid) is 'The goods of a shipping request that the vendor or customer created itself, without prices';

revoke all on function public.fn_issued_choices(), public.fn_issued_queue(jsonb), public.fn_issued_request(jsonb), public.fn_issued_goods(uuid) from public, anon;
grant execute on function public.fn_issued_choices(), public.fn_issued_queue(jsonb), public.fn_issued_request(jsonb), public.fn_issued_goods(uuid) to authenticated, service_role;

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
    s.is_request,
    s.asked_by_party
   FROM ((shipments s
     JOIN modules m ON ((m.id = s.module_id)))
     LEFT JOIN core.organizations st ON ((st.organization_id = s.counterparty_id)))
  WHERE (NOT s.is_test);

select public.fn_app_change_note('Shipments', 'A vendor and a customer can create a SHIPPING REQUEST themselves, in MY PORTAL. The vendor sees only the approved purchase orders issued to it and creates FIN and LIN requests; the customer sees only the approved sales orders issued to it and creates FOU and LOU requests. The team of the organization and its Logistics Manager are told.');
