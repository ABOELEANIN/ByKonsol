-- The organization that bills, or is billed, when it is not the shipper or the consignee (docs/adr/0122).
set local lock_timeout = '3s';

alter table public.purchase_orders add column billing_party_id uuid references core.organizations (organization_id) deferrable initially deferred;
alter table public.sales_orders add column billing_party_id uuid references core.organizations (organization_id) deferrable initially deferred;
comment on column public.purchase_orders.billing_party_id is 'BILLED BY: the external organization that sends the commercial invoice, in any country. Empty: the vendor itself, who is the shipper.';
comment on column public.sales_orders.billing_party_id is 'BILL TO: the external organization that gets the commercial invoice, in any country. Empty: the customer itself, who is the consignee.';
create index ix_purchase_orders_billing_party on public.purchase_orders (billing_party_id) where billing_party_id is not null;
create index ix_sales_orders_billing_party on public.sales_orders (billing_party_id) where billing_party_id is not null;

-- pairs of text: what it was, what it is now
create function pg_temp.swap(f regprocedure, variadic pairs text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f); begin
  for i in 1 .. array_length(pairs, 1) by 2 loop
    if length(v) - length(replace(v, pairs[i], '')) <> length(pairs[i]) then raise exception '%: this place was not found once: %', f, pairs[i]; end if;
    v := replace(v, pairs[i], pairs[i + 1]);
  end loop;
  execute v;
end $$;

-- 1. The order ----------------------------------------------------------------------------------------------------------------------------

create function ops.fn_order_billing_put(p_kind text, p_order uuid, p_party uuid) returns void language plpgsql set search_path = '' as $$
begin
  if p_party is not null and not exists (select 1 from (select o.tenant_id from public.purchase_orders o where p_kind = 'PO' and o.id = p_order union all select o.tenant_id from public.sales_orders o where p_kind = 'SO' and o.id = p_order) o
      join public.tenant_stakeholders s on s.tenant_id = o.tenant_id and s.stakeholder_id = p_party) then
    raise exception 'The organization on the bill is not among your external organizations'; end if;
  update public.purchase_orders set billing_party_id = p_party where p_kind = 'PO' and id = p_order and billing_party_id is distinct from p_party;
  update public.sales_orders set billing_party_id = p_party where p_kind = 'SO' and id = p_order and billing_party_id is distinct from p_party;
end $$;
comment on function ops.fn_order_billing_put(text, uuid, uuid) is 'Writes who bills a purchase order, or who is billed for a sales order. The callers check who may do it.';

-- what the order form and an upload send: an organization of the list by id or code, or the tax number, name and country of a new one
create function ops.fn_billing_of(p_kind text, p_tenant uuid, b jsonb) returns uuid language plpgsql set search_path = '' as $$
begin
  if coalesce(jsonb_typeof(b), 'null') <> 'object' then return null; end if;
  if nullif(btrim(b ->> 'id'), '') is not null then return (b ->> 'id')::uuid; end if;
  if nullif(btrim(b ->> 'key'), '') is not null then return public.fn_partner_stakeholder(b ->> 'key', p_tenant); end if;
  if nullif(btrim(concat(b ->> 'tax_id', b ->> 'name')), '') is null then return null; end if;
  return (public.fn_request_stakeholder(b ->> 'name', b ->> 'tax_id', coalesce(nullif(btrim(b ->> 'country'), ''), 'EG'), case p_kind when 'PO' then 'VENDOR' else 'CUSTOMER' end, null, null, p_tenant) ->> 'id')::uuid;
end $$;
comment on function ops.fn_billing_of(text, uuid, jsonb) is 'The organization on the bill as an order names it; a new one is added to the external organizations, as the vendor or customer of an order is.';

-- an order that is saved, uploaded or sent without the field keeps what it has
select pg_temp.swap('public.fn_save_orders(text,jsonb,uuid)', $q$    if o ? 'approved_on' then perform ops.fn_order_approval_keep(p_kind, v_id, o); end if;$q$, $q$    if o ? 'billing' then perform ops.fn_order_billing_put(p_kind, v_id, ops.fn_billing_of(p_kind, v_company, o -> 'billing')); end if;
    if o ? 'approved_on' then perform ops.fn_order_approval_keep(p_kind, v_id, o); end if;$q$);
select pg_temp.swap('ops.fn_order_write(text,uuid,uuid,uuid,jsonb)', $q$  if p ? 'ready_on' then$q$, $q$  if p ?| array['billing_tax_id', 'billing_code'] then perform ops.fn_order_billing_put(p_kind, v_id, ops.fn_order_billing_party(p_tenant, p)); end if;
  if p ? 'ready_on' then$q$);
create function ops.fn_order_billing_party(p_tenant uuid, p jsonb) returns uuid language plpgsql stable set search_path = '' as $$
begin
  if nullif(btrim(concat(p ->> 'billing_tax_id', p ->> 'billing_code')), '') is null then return null; end if;
  return ops.fn_order_party(p_tenant, jsonb_build_object('party_tax_id', p ->> 'billing_tax_id', 'party_code', p ->> 'billing_code'));
exception when sqlstate 'BKMSG' then raise exception 'BILLING: the organization on the bill is not among the external organizations of Master Data' using errcode = 'BKMSG';
end $$;
comment on function ops.fn_order_billing_party(uuid, jsonb) is 'The organization on the bill as the ERP names it, by its tax number or its code.';

-- who is on the bill belongs to the terms of an order. Orders without one keep the same terms as before
select pg_temp.swap('ops.fn_order_terms(text,uuid)',
  $q$'incoterm', o.incoterm, 'lines'$q$, $q$'incoterm', o.incoterm) || case when o.billing_party_id is null then '{}' else jsonb_build_object('billing', o.billing_party_id) end || jsonb_build_object('lines'$q$,
  $q$select x.id, x.stakeholder_id, x.currency, x.incoterm from public.purchase_orders x$q$, $q$select x.id, x.stakeholder_id, x.currency, x.incoterm, x.billing_party_id from public.purchase_orders x$q$,
  $q$select x.id, x.stakeholder_id, x.currency, x.incoterm from public.sales_orders x$q$, $q$select x.id, x.stakeholder_id, x.currency, x.incoterm, x.billing_party_id from public.sales_orders x$q$);
select pg_temp.swap('public.fn_order_versions(uuid)', $q$'terms', r.terms,$q$, $q$'terms', r.terms, 'kind', case when r.po_id is null then 'SO' else 'PO' end, 'billing', ops.fn_org_name((r.terms ->> 'billing')::uuid),$q$);

-- the order waits for both organizations; the vendor or customer itself is never kept as somebody else
select pg_temp.swap('public.fn_order_party_status()',
  $q$  if new.status = 'cancelled' then return new; end if;$q$, $q$  if new.billing_party_id = new.stakeholder_id then new.billing_party_id := null; end if;
  if new.status = 'cancelled' then return new; end if;$q$,
  $q$  return new;
end$q$, $q$  if new.billing_party_id is not null and new.status <> 'party_rejected' then
    select approval_status into v from tenant_stakeholders where tenant_id = new.tenant_id and stakeholder_id = new.billing_party_id;
    new.status := case coalesce(v,'pending') when 'approved' then new.status when 'rejected' then 'party_rejected' else 'awaiting_approval' end;
  end if;
  return new;
end$q$);
select pg_temp.swap('public.fn_decide_stakeholder(uuid,boolean,text,uuid)',
  $q$update purchase_orders set updated_at = now() where tenant_id = v_company and stakeholder_id = p_stakeholder$q$, $q$update purchase_orders set updated_at = now() where tenant_id = v_company and p_stakeholder in (stakeholder_id, billing_party_id)$q$,
  $q$update sales_orders set updated_at = now() where tenant_id = v_company and stakeholder_id = p_stakeholder$q$, $q$update sales_orders set updated_at = now() where tenant_id = v_company and p_stakeholder in (stakeholder_id, billing_party_id)$q$);
select pg_temp.swap('public.fn_verify_stakeholder(uuid,text,text,text,uuid)',
  $q$  update purchase_orders set stakeholder_id = v_existing where tenant_id = v_company and stakeholder_id = p_stakeholder;$q$, $q$  update purchase_orders set billing_party_id = v_existing where tenant_id = v_company and billing_party_id = p_stakeholder;
  update sales_orders set billing_party_id = v_existing where tenant_id = v_company and billing_party_id = p_stakeholder;
  update purchase_orders set stakeholder_id = v_existing where tenant_id = v_company and stakeholder_id = p_stakeholder;$q$);

-- 2. The shipment, its invoice and its papers ---------------------------------------------------------------------------------------------

create function ops.fn_shipment_bills(p_shipment uuid) returns table (order_id uuid, order_no text, kind text, party uuid, billed uuid) language sql stable security definer set search_path = '' as $$
  select o.id, o.order_no, 'PO', o.stakeholder_id, coalesce(o.billing_party_id, o.stakeholder_id) from ops.shipment_order k join public.purchase_orders o on o.id = k.po_id where k.shipment_id = p_shipment
  union all select o.id, o.order_no, 'SO', o.stakeholder_id, coalesce(o.billing_party_id, o.stakeholder_id) from ops.shipment_order k join public.sales_orders o on o.id = k.so_id where k.shipment_id = p_shipment
$$;
comment on function ops.fn_shipment_bills(uuid) is 'Who bills each purchase order of a shipment, or is billed for each sales order of it: the organization on the bill, else the vendor or customer. The callers check who asks.';

create function public.fn_shipment_billing(p_shipment uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('direction', case when m.code::text in ('FIN', 'LIN') then 'PURCHASE' else 'SALE' end, 'parties', coalesce((
      select jsonb_agg(jsonb_build_object('org_uid', g.org_uid, 'name', coalesce(ops.fn_invoice_org_name(s.tenant_id, g.org_uid), g.legal_name_en, g.legal_name_ar), 'country', g.country_code, 'other', b.other, 'orders', b.orders) order by b.orders ->> 0)
        from (select x.billed, bool_or(x.billed <> x.party) as other, jsonb_agg(x.order_no order by x.order_no) as orders from ops.fn_shipment_bills(s.id) x group by x.billed) b join core.organizations g on g.organization_id = b.billed), '[]'))
  from public.shipments s join public.modules m on m.id = s.module_id
  where s.id = p_shipment and public.fn_has_work() and not public.fn_shipment_module_off(s.id) and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])))
$$;
comment on function public.fn_shipment_billing(uuid) is 'For a new commercial invoice: whether the shipment is bought or sold, and who its orders say sends or gets the invoice.';

select pg_temp.swap('cst.fn_tab_sources(shipments)', $q$select jsonb_build_object('rows',$q$, $q$select jsonb_build_object('bills', coalesce((select jsonb_agg(jsonb_build_object('id', b.order_id, 'order', b.order_no, 'kind', b.kind, 'name', coalesce(g.legal_name_en, g.legal_name_ar), 'country', g.country_code, 'other', b.billed <> b.party) order by b.order_no)
      from ops.fn_shipment_bills(s.id) b join core.organizations g on g.organization_id = b.billed), '[]'), 'rows',$q$);

select pg_temp.swap('public.fn_shipment_board(text,text,text,integer)',
  $q$'orders', o.list,$q$, $q$'orders', o.list, 'billing', i.list,$q$,
  $q$where x.shipment_id = k.id) o on true$q$, $q$where x.shipment_id = k.id) o on true
        -- only somebody else than the shipper or the consignee
        left join lateral (select jsonb_agg(distinct coalesce(g.legal_name_en, g.legal_name_ar)) as list from ops.fn_shipment_bills(k.id) b join core.organizations g on g.organization_id = b.billed where b.billed <> b.party) i on true$q$);

-- the papers name the shipper and the consignee of the shipment, whoever is on the invoice
create function ops.fn_shipment_ends(p_shipment uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_object_agg(x.side, jsonb_build_object('name', coalesce(ops.fn_invoice_org_name(s.tenant_id, g.org_uid), g.legal_name_en, g.legal_name_ar),
      'tax', coalesce((select min(t.id_value) from core.org_identifiers t where t.org_uid = g.org_uid and t.id_scheme = 'TAX'), case when g.tax_id !~ '^X[0-9]{8}$' then g.tax_id end)))
  from public.shipments s join public.modules m on m.id = s.module_id
  cross join lateral (select m.code::text in ('FIN', 'LIN') as inbound, coalesce(s.counterparty_id, (select b.party from ops.fn_shipment_bills(s.id) b order by b.order_no limit 1)) as party) o
  cross join lateral (values ('shipper', case when o.inbound then o.party else s.tenant_id end), ('consignee', coalesce(s.consignee_id, case when o.inbound then s.tenant_id else o.party end))) x (side, org)
  join core.organizations g on g.organization_id = x.org
  where s.id = p_shipment and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])))
$$;
comment on function ops.fn_shipment_ends(uuid) is 'The shipper and the consignee of a shipment with their tax numbers, for its printed papers.';
select pg_temp.swap('public.fn_shipment_papers(uuid)', $q$'departure', (select$q$, $q$'shipper', e.ends -> 'shipper', 'consignee', e.ends -> 'consignee',
    'departure', (select$q$,
  $q$  from s left join core.organizations o on$q$, $q$  from s cross join lateral (select ops.fn_shipment_ends(s.id) as ends) e left join core.organizations o on$q$);

revoke all on function ops.fn_order_billing_put(text, uuid, uuid), ops.fn_billing_of(text, uuid, jsonb), ops.fn_order_billing_party(uuid, jsonb), ops.fn_shipment_bills(uuid) from public, anon, authenticated;
revoke all on function ops.fn_shipment_ends(uuid) from public, anon;
grant execute on function ops.fn_shipment_ends(uuid) to authenticated, service_role;
revoke all on function public.fn_shipment_billing(uuid) from public, anon;
grant execute on function public.fn_shipment_billing(uuid) to authenticated;

select public.fn_app_change_note('Orders', 'A purchase order has the field BILLED BY and a sales order the field BILL TO: the organization that sends or gets the commercial invoice when it is not the shipper or the consignee. It is any external organization, in any country, also another one than the country of the shipper or consignee. Empty means the vendor or the customer itself. Purchasing, Sales and the Logistics Manager enter it in the order, in the Excel form, in the mapping of a report or by the AI reading of a file; an ERP sends it as billing_tax_id or billing_code. It belongs to the approved terms of the order.');
select public.fn_app_change_note('Shipments', 'A shipment takes who bills or is billed from its orders, nobody types it again: on the page SHIPMENTS under the consignee when it is another organization, and on the tab ORDERS of the shipment for each order. A new commercial invoice on the page Customs proposes that organization as seller or buyer when its shipment is chosen. The packing list and the transport document name the real shipper and consignee of the shipment, and the commercial invoice names them too when the seller or buyer is somebody else.');
