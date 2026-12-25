-- In a demo organization the customers, vendors and logistics providers see the shipments they take part in and the orders made with them.
-- For every other organization nothing changes: a shipment is shared with Portal Customers only, an order with an approved connection only.

create function core.fn_demo_sharers(p_party uuid) returns uuid[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(d.organization_id), '{}') from core.demo_account d
  where core.portal_account(p_party) = 'partner'
    and core.fn_demo_org_ours((select o.org_uid::text from core.organizations o where o.organization_id = p_party))
$$;
comment on function core.fn_demo_sharers(uuid) is 'The demo organizations whose shipments and orders an external organization sees; none when it also works with somebody outside the demo';
revoke all on function core.fn_demo_sharers(uuid) from public, anon, authenticated;

-- Shipments: the counterparty, the consignee and the logistics providers become parties of the shipment
create function core.fn_demo_share_shipment(p_shipment uuid) returns void
language sql security definer set search_path to '' as $$
  insert into public.shipment_parties (shipment_id, organization_id, role, added_by)
  select distinct on (x.org) s.id, x.org, x.role, s.created_by
  from public.shipments s
  join core.demo_account d on d.organization_id = s.tenant_id
  cross join lateral (values (s.counterparty_organization_id, 'counterparty', 1), (s.consignee_organization_id, 'consignee', 2),
    (s.lsp_forwarder_id, 'party', 3), (s.lsp_broker_id, 'party', 3), (s.lsp_trucker_id, 'party', 3)) x (org, role, rank)
  where s.id = p_shipment and x.org is not null and s.tenant_id = any(core.fn_demo_sharers(x.org))
  order by x.org, x.rank
  on conflict (shipment_id, organization_id) do nothing
$$;
comment on function core.fn_demo_share_shipment(uuid) is 'Puts the external organizations of a shipment of a demo organization on public.shipment_parties; does nothing for other organizations';
revoke all on function core.fn_demo_share_shipment(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_shipment_parties_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- sub-workflow runs and a company's own run on someone else's shipment are not shared records
  if new.parent_ship is not null
     or current_setting('app.joining_shipment', true) = 'on'
     or exists (select 1 from shipment_parties where run_id = new.id and shipment_id <> new.id) then
    return null;
  end if;
  insert into shipment_parties (shipment_id, organization_id, role, run_id, added_by)
    values (new.id, new.tenant_id, 'owner', new.id, new.created_by)
    on conflict (shipment_id, organization_id) do update set role = 'owner', run_id = coalesce(shipment_parties.run_id, new.id);
  if new.counterparty_organization_id is not null and new.counterparty_organization_id <> new.tenant_id
     and core.portal_account(new.counterparty_organization_id) = 'customer' then
    insert into shipment_parties (shipment_id, organization_id, role, added_by) values (new.id, new.counterparty_organization_id, 'counterparty', new.created_by)
      on conflict (shipment_id, organization_id) do nothing;
  end if;
  if new.consignee_organization_id is not null and new.consignee_organization_id <> new.tenant_id
     and core.portal_account(new.consignee_organization_id) = 'customer' then
    insert into shipment_parties (shipment_id, organization_id, role, added_by) values (new.id, new.consignee_organization_id, 'consignee', new.created_by)
      on conflict (shipment_id, organization_id) do nothing;
  end if;
  perform core.fn_demo_share_shipment(new.id);
  return null;
end $function$;

drop trigger trg_shipment_parties_sync on public.shipments;
create trigger trg_shipment_parties_sync
  after insert or update of counterparty_organization_id, consignee_organization_id, lsp_forwarder_id, lsp_broker_id, lsp_trucker_id
  on public.shipments for each row execute function public.trg_shipment_parties_sync();

CREATE OR REPLACE FUNCTION core.fn_demo_offer(p_user uuid, p_offer boolean DEFAULT true, p_sort smallint DEFAULT 100)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org uuid;
begin
  select u.tenant_id into v_org from public.users u where u.id = p_user and u.portal_role = 'logistics_manager' and u.is_active;
  if p_offer and v_org is null then raise exception 'Only an active Logistics Manager can be offered as a demo'; end if;
  update auth.users set raw_app_meta_data = case when p_offer then coalesce(raw_app_meta_data, '{}') || '{"demo": true}' else raw_app_meta_data - 'demo' end where id = p_user;
  delete from core.demo_account where user_id = p_user;
  if p_offer then insert into core.demo_account (user_id, organization_id, sort_order) values (p_user, v_org, p_sort);
    perform core.fn_demo_share_shipment(s.id) from public.shipments s where s.tenant_id = v_org and s.parent_ship is null;
  end if;
end $function$;

-- Orders made with the external organization
CREATE OR REPLACE FUNCTION public.fn_shared_orders(p_kind text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_me uuid := current_tenant_id(); v_demo uuid[] := core.fn_demo_sharers(v_me); v_other text := case when p_kind = 'SO' then 'PO' else 'SO' end; r jsonb;
begin
  if p_kind not in ('PO','SO') then raise exception 'Unknown order kind %', p_kind; end if;
  with o as (
    select h.* from (
      select o.id, o.tenant_id, o.party_organization_id, o.order_no, o.order_date, o.status, o.currency, o.incoterm, o.created_at from purchase_orders o where v_other = 'PO'
      union all
      select o.id, o.tenant_id, o.party_organization_id, o.order_no, o.order_date, o.status, o.currency, o.incoterm, o.created_at from sales_orders o where v_other = 'SO'
    ) h
    where h.party_organization_id = v_me and h.tenant_id <> v_me and (h.tenant_id = any(v_demo) or fn_pair_approved(v_me, h.tenant_id)))
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'tenant_id', o.tenant_id, 'their_kind', v_other, 'order_no', o.order_no, 'order_date', o.order_date,
      'status', o.status, 'currency', o.currency, 'incoterm', o.incoterm, 'created_at', o.created_at,
      'company', t.legal_name_en, 'company_tax', t.tax_id, 'company_country', t.country_code,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', l.line_no, 'item_code', l.item_code, 'description_en', l.description,
                         'description_ar', '', 'uom', l.uom, 'qty', l.qty, 'hs_code', '', 'unit_price', l.unit_price,
                         'total_price', round(coalesce(l.qty,0) * coalesce(l.unit_price,0), 2)) order by l.line_no)
                        from fn__order_lines(v_other, o.id) l), '[]'::jsonb),
      'links', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'status', k.status, 'note', k.note, 'my_order', k.my_order,
                         'my_order_no', (select hh.order_no from fn__order_head(k.my_kind, k.my_order) hh),
                         'diffs', (fn__link_compare(k.id)->>'diffs')::int))
                        from order_links k where k.other_order = o.id and k.my_tenant = v_me), '[]'::jsonb)
    ) order by o.order_date desc, o.order_no), '[]'::jsonb) into r
  from o join core.organizations t on t.organization_id = o.tenant_id;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.fn__order_shared_with(p_kind text, p_order uuid, p_me uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from fn__order_head(p_kind, p_order) h
                  where fn__order_party(p_kind, p_order) = p_me and h.tenant_id <> p_me and (h.tenant_id = any(core.fn_demo_sharers(p_me)) or fn_pair_approved(p_me, h.tenant_id)))
$function$;

-- What the organization acted for takes part in, for the page that covers the app while acting
create function public.fn_act_as_records() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with s as (select a.tenant_id, a.party_organization_id party from fn__act_as_session() a
              where a.user_id is not null and a.tenant_id = any(core.fn_demo_sharers(a.party_organization_id))),
  ship as (
    select sh.id, sh.reference, m.code::text module, sh.status::text status, sh.port_of_loading, sh.port_of_discharge, sh.due_at, sh.created_at
      from s join shipments sh on sh.tenant_id = s.tenant_id
      join shipment_parties sp on sp.shipment_id = sh.id and sp.organization_id = s.party
      left join modules m on m.id = sh.module_id),
  ord as (
    select 'PO' kind, o.id, o.order_no, o.order_date, o.status, o.currency from s join purchase_orders o on o.tenant_id = s.tenant_id and o.party_organization_id = s.party
    union all
    select 'SO', o.id, o.order_no, o.order_date, o.status, o.currency from s join sales_orders o on o.tenant_id = s.tenant_id and o.party_organization_id = s.party)
  select jsonb_build_object(
    'shipments', coalesce((select jsonb_agg(to_jsonb(ship) order by ship.created_at desc, ship.reference) from ship), '[]'),
    'orders', coalesce((select jsonb_agg(to_jsonb(ord) || jsonb_build_object(
                'total', (select round(sum(coalesce(l.qty, 0) * coalesce(l.unit_price, 0)), 2) from fn__order_lines(ord.kind, ord.id) l)) order by ord.order_date desc, ord.order_no) from ord), '[]'))
$$;
comment on function public.fn_act_as_records() is 'Shipments and orders of a demo organization that the external organization acted for takes part in; empty outside the demo';
revoke all on function public.fn_act_as_records() from public, anon;
grant execute on function public.fn_act_as_records() to authenticated, service_role;

-- The shipments that are there already
select core.fn_demo_share_shipment(s.id) from public.shipments s join core.demo_account d on d.organization_id = s.tenant_id where s.parent_ship is null;

-- The other six languages of the new text
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.en, 'dict', 'demo25', v.de, v.hi, v.pt, v.ja, v.ru, v.ko from (values
  ('Shipments my organization takes part in. Open one to see the common milestones.', 'Sendungen, an denen meine Organisation beteiligt ist. Öffnen Sie eine, um die gemeinsamen Meilensteine zu sehen.', 'वे शिपमेंट जिनमें मेरा संगठन शामिल है। साझा माइलस्टोन देखने के लिए किसी एक को खोलें।', 'Embarques dos quais minha organização participa. Abra um para ver os marcos comuns.', '自組織が参加している出荷です。1件開くと共通のマイルストーンが表示されます。', 'Отправки, в которых участвует моя организация. Откройте одну, чтобы увидеть общие этапы.', '우리 조직이 참여하는 화물입니다. 하나를 열어 공통 마일스톤을 확인하세요.')
) v (en, de, hi, pt, ja, ru, ko)
where not exists (select 1 from public.name_translations n where lower(n.en) = lower(v.en));

select public.fn_app_change_note('Demo', 'In the demo organizations a customer, vendor or logistics provider sees the shipments it takes part in and the orders made with it: on the page shown while you ACT AS it, and as its External Admin under MY PORTAL (shipments), PURCHASE ORDERS and SALES ORDERS. Other organizations are not changed.');
