-- Steps for the organizations outside: the supplier confirms the order and sends the shipping documents, the logistics provider
-- reports the transport, the customer confirms the receipt. Until now a step of a recommended process went to a department of the
-- shipment's own organization only, so an outside organization never had an open step.
--
-- Who gets such a step: the counterparty (supplier or customer) or the logistics provider named on the shipment, and only when it is a
-- party of that shipment (public.shipment_parties). That list is as before: Portal Customers, and in the demo the external
-- organizations. The own department keeps the step too, so nothing waits for an organization that is not on the portal.
set local lock_timeout = '3s';

create function public.fn_step_outside(p_ss uuid) returns uuid
language sql stable security definer set search_path to '' as $$
  select x.org
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id and st.sender_party in ('VND', 'CNE', 'LSP')
    join public.shipments sh on sh.id = ss.shipment_id
    join public.modules m on m.id = sh.module_id
    cross join lateral (select case
      when st.sender_party = 'VND' and m.direction::text = 'INBOUND' then sh.counterparty_organization_id
      when st.sender_party = 'CNE' and m.direction::text = 'OUTBOUND' then coalesce(sh.counterparty_organization_id, sh.consignee_organization_id)
      when st.sender_party = 'LSP' then case st.lsp_role::text
        when 'BROKER' then sh.lsp_broker_id
        when 'TRUCKER' then coalesce(sh.lsp_trucker_id, sh.lsp_forwarder_id)
        else coalesce(sh.lsp_forwarder_id, sh.lsp_trucker_id) end end org) x
   where ss.id = p_ss and x.org <> ss.tenant_id
     and exists (select 1 from public.shipment_parties sp where sp.shipment_id = public.fn_ship_root(sh.id) and sp.organization_id = x.org)
$$;
comment on function public.fn_step_outside(uuid) is 'The organization outside that a step of a shipment goes to: supplier, customer or logistics provider, when it is a party of the shipment';
revoke all on function public.fn_step_outside(uuid) from public, anon, authenticated;

create function public.fn_outside_department(p_organization uuid, p_party text) returns uuid
language sql stable security definer set search_path to '' as $$
  select d.id from public.departments d
    join unnest(case p_party when 'VND' then array['sales', 'logistics'] when 'CNE' then array['purchasing', 'logistics']
                             when 'LSP' then array['operations', 'logistics'] end) with ordinality w (name, place) on w.name = lower(d.name)
   where d.organization_id = p_organization order by w.place, d.created_at limit 1
$$;
comment on function public.fn_outside_department(uuid, text) is 'The department of an outside organization that does the steps of a supplier (VND), a customer (CNE) or a logistics provider (LSP)';
revoke all on function public.fn_outside_department(uuid, text) from public, anon, authenticated;

-- The organization and the role are the ones a person works with now, so it also holds while acting for somebody
create or replace function public.fn_step_routed_to(p_ss uuid, p_user uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1 from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id
    join public.users u on u.id = p_user and u.is_active
    cross join lateral (select case when p_user = public.fn_me() then public.current_tenant_id() else u.tenant_id end tenant,
                               case when p_user = public.fn_me() then public.me_role() else u.portal_role end as role) me
    where ss.id = p_ss and st.sender_party is not null
      and ((me.tenant = ss.tenant_id
            and not exists (select 1 from public.step_assignments sa join public.departments d on d.id = sa.department_id
                             where sa.step_id = st.id and d.organization_id = ss.tenant_id)
            and (me.role in ('logistics_manager','stakeholder_admin')
                 or exists (select 1 from public.user_departments ud where ud.user_id = u.id
                             and ud.department_id = public.fn_party_department(ss.tenant_id, st.sender_party::text))))
        or (me.tenant <> ss.tenant_id and st.sender_party in ('VND', 'CNE', 'LSP') and me.tenant = public.fn_step_outside(ss.id)
            and (me.role in ('logistics_manager','stakeholder_admin')
                 or exists (select 1 from public.user_departments ud where ud.user_id = u.id
                             and ud.department_id = public.fn_outside_department(me.tenant, st.sender_party::text))))))
$function$;

create or replace function public.fn_can_view_ss(p_ss uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_platform_admin() or exists (
    select 1 from public.shipment_steps ss where ss.id = p_ss and not public.fn_shipment_module_off(ss.shipment_id)
      and (public.can_act_on_step(ss.step_id) or ss.assigned_to = public.fn_me() or public.fn_step_routed_to(ss.id, public.fn_me()) or ss.tenant_id = any(public.mdx_linked_tenants())))
$function$;

create or replace function public.fn_step_form(p_step uuid) RETURNS SETOF public.step_form_fields
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select f.* from public.step_form_fields f
  where f.step_id = p_step
    and (public.is_platform_admin() or f.tenant_id = public.current_tenant_id() or public.can_act_on_step(p_step)
         -- the form of a recommended process is no secret (policy "step_form_fields: see recommended"); an outside organization fills it in too
         or exists (select 1 from public.steps s join public.phases p on p.id = s.phase_id join public.templates t on t.id = p.template_id where s.id = p_step and t.is_default)
         or exists (select 1 from public.shipment_steps ss join public.steps s on s.id = ss.step_id where s.id = p_step and s.sender_party in ('VND', 'CNE', 'LSP') and public.fn_step_routed_to(ss.id, public.fn_me()))
         or exists (select 1 from public.shipment_steps ss where ss.step_id = p_step and ss.tenant_id = public.current_tenant_id()))
  order by f.position
$$;

create or replace function public.fn_shipment_step_detail(p_ss uuid)
 RETURNS TABLE(shipment_step_id uuid, status text, due_at timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, notes text, step_id uuid, step_name text, step_description text, phase_name text, process_name text, shipment_reference text, customer_company text, departments text, can_act boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare ss public.shipment_steps; act boolean;
begin
  select * into ss from public.shipment_steps where id = p_ss;
  if not found or public.fn_shipment_module_off(ss.shipment_id) then return; end if;
  act := public.is_platform_admin() or public.can_act_on_step(ss.step_id) or coalesce(ss.assigned_to = public.fn_me(), false) or public.fn_step_routed_to(ss.id, public.fn_me());
  if not (act or ss.tenant_id = public.current_tenant_id()) then return; end if;
  return query
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at, ss.notes,
           st.id, st.name, st.description, ph.name, tp.name, sh.reference, t.legal_name_en,
           coalesce((select string_agg(coalesce(nullif(dt.name, ''), '') || case when dt.organization_id <> ss.tenant_id then ' (' || dtn.legal_name_en || ')' else '' end, ', ')
              from public.step_assignments sa join public.departments dt on dt.id = sa.department_id
              join core.organizations dtn on dtn.organization_id = dt.organization_id where sa.step_id = st.id),
             (select o.legal_name_en from core.organizations o where o.organization_id = public.fn_step_outside(ss.id)),
             (select pd.name from public.departments pd where pd.id = public.fn_party_department(ss.tenant_id, st.sender_party::text))),
           act or (ss.tenant_id = public.current_tenant_id() and public.me_role() = 'logistics_manager')
    from public.steps st
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id
    join core.organizations t on t.organization_id = ss.tenant_id
    where st.id = ss.step_id;
end $function$;

create or replace function public.fn_queue(p_user uuid DEFAULT NULL::uuid)
 RETURNS TABLE(shipment_step_id uuid, status text, due_at timestamp with time zone, started_at timestamp with time zone, completed_at timestamp with time zone, step_id uuid, step_name text, step_description text, phase_name text, process_name text, shipment_id uuid, shipment_reference text, customer_company_id uuid, customer_company text, department_id uuid, department_name text, record_count bigint, has_form boolean, function_id uuid, function_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare uid uuid := coalesce(p_user, public.fn_me()); v_tenant uuid := case when coalesce(p_user, public.fn_me()) = public.fn_me() then public.current_tenant_id() else (select tenant_id from public.users where id = p_user) end; v_off uuid[] := public.fn_modules_off_of(uid);
begin
  if p_user is not null and p_user <> public.fn_me() and not public.is_platform_admin() then
    raise exception 'Only platform admins can act as another user'; end if;
  return query
  select q.a1,q.a2,q.a3,q.a4,q.a5,q.a6,q.a7,q.a8,q.a9,q.a10,q.a11,q.a12,q.a13,q.a14,q.a15,q.a16,q.a17,q.a18,q.a19,q.a20 from (
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, d.id, d.name,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           sa.function_id, fx.name, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    join public.step_assignments sa on sa.step_id = st.id and sa.department_id is not null
    join public.departments d on d.id = sa.department_id
    left join public.functions fx on fx.id = sa.function_id
    join public.users u on u.id = uid and u.is_active
    where ss.status::text not in ('BLOCKED','SKIPPED') and ss.assigned_to is null
      and ((exists (select 1 from public.user_departments ud where ud.user_id = u.id and ud.department_id = d.id)
            and (sa.function_id is null or sa.function_id = any(u.function_ids)))
           or (u.portal_role in ('stakeholder_admin','logistics_manager') and d.organization_id = u.tenant_id))
    union all
    -- steps of a standard process, routed to the shipment company's department for the step's party
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, coalesce(od.id, pd.id),
           coalesce(od.name, pd.name, 'Logistics Manager') ||
             case when od.id is null and st.sender_party::text in ('LSP','VND','CNE','EDF') then ' (for ' ||
               case st.sender_party::text when 'LSP' then coalesce(initcap(lower(st.lsp_role::text)), 'service provider') when 'VND' then 'supplier' when 'CNE' then 'consignee' else 'EDF' end || ')' else '' end,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           null::uuid, null::text, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    left join public.departments pd on pd.id = public.fn_party_department(ss.tenant_id, st.sender_party::text)
    -- seen by the outside organization itself: its own department
    left join public.departments od on ss.tenant_id <> v_tenant and od.id = public.fn_outside_department(v_tenant, st.sender_party::text)
    where ss.status::text not in ('BLOCKED','SKIPPED') and (ss.assigned_to is null
        -- a person of the shipment's own organization follows the step up: the outside organization still has it
        or (ss.tenant_id <> v_tenant and exists (select 1 from public.users au where au.id = ss.assigned_to and au.tenant_id = ss.tenant_id)))
      and public.fn_step_routed_to(ss.id, uid)
    union all
    select ss.id, ss.status::text, ss.due_at, ss.started_at, ss.completed_at,
           st.id, st.name, st.description, ph.name, tp.name, sh.id, sh.reference, t.organization_id, t.legal_name_en, null::uuid, 'Assigned to me'::text,
           (select count(*) from public.form_records fr where fr.shipment_step_id = ss.id),
           exists (select 1 from public.step_form_fields f where f.step_id = st.id),
           null::uuid, null::text, ss.created_at
    from public.shipment_steps ss
    join public.steps st on st.id = ss.step_id
    join public.phases ph on ph.id = st.phase_id
    join public.templates tp on tp.id = ph.template_id
    join public.shipments sh on sh.id = ss.shipment_id and not sh.is_test and sh.module_id <> all(v_off)
    join core.organizations t on t.organization_id = ss.tenant_id
    where ss.assigned_to = uid and ss.status::text not in ('BLOCKED','SKIPPED')
  ) q(a1,a2,a3,a4,a5,a6,a7,a8,a9,a10,a11,a12,a13,a14,a15,a16,a17,a18,a19,a20,created)
  order by (q.a2 = 'COMPLETED'), q.a3 nulls last, q.created;
end $function$;

-- The recommended processes ------------------------------------------------------------------------------------------------------------------
do $do$
declare
  byk constant uuid := 'a1000000-0000-0000-0000-000000000001';
  a record; f record; tpl uuid; ph uuid; stp uuid; before_node uuid; next_node uuid; nid uuid; y int; o int;
begin
  if not exists (select 1 from public.templates where tenant_id = byk and is_default and name = 'Import process' and flow_version = 1) then return; end if; -- an empty database
  perform set_config('app.flow_bulk', '1', true);

  -- steps that are there already and that the outside organization knows best
  update public.steps s set sender_party = v.party::party_code, lsp_role = v.lsp::lsp_role, is_external = true
    from (values ('Import process', 'Shipping documents', 'VND', null), ('Import process', 'On the way', 'LSP', 'FORWARDER'),
                 ('Export process', 'Loading and departure', 'LSP', 'FORWARDER')) v (process, step, party, lsp),
         public.phases p, public.templates t
   where p.id = s.phase_id and t.id = p.template_id and t.tenant_id = byk and t.is_default and t.name = v.process and s.name = v.step;
  insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, is_required, position, options)
  select s.id, byk, v.k, v.l, 'ATTACHMENT', false, v.pos, '[]'
    from (values ('invoice_file', 'Commercial invoice (file)', 8), ('packing_list_file', 'Packing list (file)', 9)) v (k, l, pos),
         public.steps s join public.phases p on p.id = s.phase_id join public.templates t on t.id = p.template_id
   where t.tenant_id = byk and t.is_default and t.name = 'Import process' and s.name = 'Shipping documents';

  -- one new step in each process
  for a in select * from (values
      ('Import process', 'Order confirmation', 'VND', 'Order', 'Purchase order', false, 'Seven simple steps from the purchase order to the closed file'),
      ('Local purchase process', 'Order confirmation', 'VND', 'Order', 'Purchase order', false, 'Four simple steps: order, confirmation, goods received, payment'),
      ('Export process', 'Confirm receipt', 'CNE', 'Delivery', 'Bill of lading and certificate of origin', true, 'Seven simple steps from the sales order to the payment'),
      ('Local sale process', 'Confirm receipt', 'CNE', 'Delivery', 'Packing and delivery', true, 'Four simple steps: order, delivery, receipt, payment')) v (process, step, party, phase, after, milestone, about)
  loop
    select id into strict tpl from public.templates where tenant_id = byk and is_default and name = a.process;
    select id into strict ph from public.phases where template_id = tpl and name = a.phase;
    select n.id, n.pos_y, s.position into strict before_node, y, o from public.workflow_nodes n join public.steps s on s.id = n.step_id
     where n.template_id = tpl and n.version = 0 and s.name = a.after;
    -- make room, from the last one back because a position is used once in a phase
    for f in select id from public.steps where phase_id = ph and position > o order by position desc loop
      update public.steps set position = position + 1 where id = f.id;
    end loop;
    insert into public.steps (phase_id, tenant_id, name, position, sla_hours, sender_party, is_milestone, is_external)
    values (ph, byk, a.step, o + 1, 48, a.party::party_code, a.milestone, true) returning id into stp;
    insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, is_required, position, options)
    select stp, byk, k, l, ty::field_type, r, pos, '[]' from (values
      ('VND', 'confirmation_no', 'Confirmation number', 'TEXT', true, 1), ('VND', 'cargo_ready_date', 'Goods ready on', 'DATE', true, 2), ('VND', 'remarks', 'Note', 'LONG_TEXT', false, 3),
      ('CNE', 'delivery_date', 'Received on', 'DATE', true, 1), ('CNE', 'packages_received', 'Packages received', 'NUMBER', false, 2), ('CNE', 'damage_or_shortage', 'Damage or shortage', 'LONG_TEXT', false, 3)) x (party, k, l, ty, r, pos)
     where x.party = a.party;

    -- the drawing: the new box goes between the two
    select to_node into strict next_node from public.workflow_edges where template_id = tpl and version = 0 and from_node = before_node;
    update public.workflow_nodes set pos_y = pos_y + 130 where template_id = tpl and version = 0 and pos_y > y;
    insert into public.workflow_nodes (template_id, tenant_id, kind, step_id, config, pos_x, pos_y, version) values (tpl, byk, 'TASK', stp, '{}', 0, y + 130, 0) returning id into nid;
    update public.workflow_edges set to_node = nid where template_id = tpl and version = 0 and from_node = before_node;
    insert into public.workflow_edges (template_id, from_node, to_node, version) values (tpl, nid, next_node, 0);

    -- version 2 is the drawing as it is now; shipments that run on version 1 keep it
    create temp table m_new on commit drop as select id as old, gen_random_uuid() as new from public.workflow_nodes where template_id = tpl and version = 0;
    insert into public.workflow_nodes (id, template_id, tenant_id, kind, label, step_id, config, pos_x, pos_y, version)
    select m.new, n.template_id, n.tenant_id, n.kind, n.label, n.step_id, n.config, n.pos_x, n.pos_y, 2 from public.workflow_nodes n join m_new m on m.old = n.id;
    insert into public.workflow_edges (template_id, from_node, to_node, branch, config, version)
    select e.template_id, x.new, z.new, e.branch, e.config, 2 from public.workflow_edges e join m_new x on x.old = e.from_node join m_new z on z.old = e.to_node
     where e.template_id = tpl and e.version = 0;
    drop table m_new;
    insert into public.workflow_publishes (template_id, version) values (tpl, 2);
    update public.templates set description = a.about, flow_version = 2, flow_published_at = now(), flow_dirty = false where id = tpl;
  end loop;

  -- Every second demo shipment that waits for its payment gets the new receipt step first, so the demo customers have something to do
  for a in
    select w.* from (select s.id, s.template_id, ss.id last_ss, row_number() over (partition by s.tenant_id, s.counterparty_organization_id order by s.reference) nr
        from public.shipments s join core.demo_account d on d.organization_id = s.tenant_id
        join public.templates t on t.id = s.template_id and t.tenant_id = byk and t.name in ('Export process', 'Local sale process')
        join public.shipment_steps ss on ss.shipment_id = s.id and ss.status = 'PENDING'
        join public.steps st on st.id = ss.step_id and st.name in ('Delivery and payment', 'Invoice and payment')
       where s.flow_status = 'RUNNING' and s.flow_version = 1 and not s.is_test) w
     where w.nr % 2 = 1
  loop
    select n2.id into strict nid from public.workflow_nodes n2 join public.steps s on s.id = n2.step_id where n2.template_id = a.template_id and n2.version = 2 and s.name = 'Confirm receipt';
    delete from public.shipment_flow x using public.workflow_nodes n where x.shipment_id = a.id and n.id = x.node_id and x.status = 'ACTIVE';
    delete from public.workflow_events x using public.workflow_nodes n, public.shipment_steps ss
     where x.shipment_id = a.id and n.id = x.node_id and ss.id = a.last_ss and n.step_id = ss.step_id;
    update public.workflow_run_edges x set edge_id = e2.id
      from public.workflow_edges e1 join public.workflow_nodes f1 on f1.id = e1.from_node, public.workflow_edges e2 join public.workflow_nodes f2 on f2.id = e2.from_node
     where x.shipment_id = a.id and e1.id = x.edge_id and e2.template_id = a.template_id and e2.version = 2 and f2.kind = f1.kind and f2.step_id is not distinct from f1.step_id;
    update public.shipment_flow x set node_id = n2.id from public.workflow_nodes n1, public.workflow_nodes n2
     where x.shipment_id = a.id and n1.id = x.node_id and n2.template_id = a.template_id and n2.version = 2 and n2.kind = n1.kind and n2.step_id is not distinct from n1.step_id;
    update public.workflow_events x set node_id = n2.id from public.workflow_nodes n1, public.workflow_nodes n2
     where x.shipment_id = a.id and n1.id = x.node_id and n2.template_id = a.template_id and n2.version = 2 and n2.kind = n1.kind and n2.step_id is not distinct from n1.step_id;
    update public.shipments set flow_version = 2 where id = a.id;
    update public.shipment_steps set status = 'BLOCKED', due_at = null, started_at = null where id = a.last_ss;
    perform public.fn_flow_enter(a.id, nid);
  end loop;
  perform set_config('app.flow_bulk', '', true);
end $do$;

insert into public.name_translations as n (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind)
select v.*, 'dictionary', 'name' from (values
('Order confirmation', 'تأكيد الطلب', 'Sipariş onayı', 'Confirmation de commande', 'Confirmación del pedido', '订单确认', 'Auftragsbestätigung', 'ऑर्डर की पुष्टि', 'Confirmação do pedido', '注文確認', 'Подтверждение заказа', '주문 확인'),
('Confirm receipt', 'تأكيد الاستلام', 'Teslim alındığını onayla', 'Confirmer la réception', 'Confirmar la recepción', '确认收货', 'Empfang bestätigen', 'प्राप्ति की पुष्टि करें', 'Confirmar o recebimento', '受領の確認', 'Подтвердить получение', '수령 확인'),
('Confirmation number', 'رقم التأكيد', 'Onay numarası', 'Numéro de confirmation', 'Número de confirmación', '确认编号', 'Bestätigungsnummer', 'पुष्टि संख्या', 'Número de confirmação', '確認番号', 'Номер подтверждения', '확인 번호'),
('Packages received', 'الطرود المستلمة', 'Teslim alınan koliler', 'Colis reçus', 'Bultos recibidos', '收到的件数', 'Erhaltene Packstücke', 'प्राप्त पैकेज', 'Volumes recebidos', '受領した梱包数', 'Получено мест', '수령한 포장 수'),
('Damage or shortage', 'تلف أو نقص', 'Hasar veya eksiklik', 'Dommage ou manquant', 'Daño o faltante', '损坏或短缺', 'Schaden oder Fehlmenge', 'क्षति या कमी', 'Avaria ou falta', '破損または不足', 'Повреждение или недостача', '파손 또는 부족'),
('Commercial invoice (file)', 'الفاتورة التجارية (ملف)', 'Ticari fatura (dosya)', 'Facture commerciale (fichier)', 'Factura comercial (archivo)', '商业发票（文件）', 'Handelsrechnung (Datei)', 'वाणिज्यिक चालान (फ़ाइल)', 'Fatura comercial (arquivo)', '商業送り状（ファイル）', 'Коммерческий инвойс (файл)', '상업 송장 (파일)'),
('Packing list (file)', 'قائمة التعبئة (ملف)', 'Çeki listesi (dosya)', 'Liste de colisage (fichier)', 'Lista de empaque (archivo)', '装箱单（文件）', 'Packliste (Datei)', 'पैकिंग सूची (फ़ाइल)', 'Lista de embalagem (arquivo)', 'パッキングリスト（ファイル）', 'Упаковочный лист (файл)', '포장 명세서 (파일)'),
('Seven simple steps from the purchase order to the closed file', 'سبع خطوات بسيطة من أمر الشراء إلى إغلاق الملف', 'Satın alma siparişinden dosyanın kapanmasına kadar yedi basit adım', 'Sept étapes simples, de la commande d’achat à la clôture du dossier', 'Siete pasos sencillos, desde la orden de compra hasta el cierre del expediente', '从采购订单到结案的七个简单步骤', 'Sieben einfache Schritte von der Bestellung bis zur abgeschlossenen Akte', 'खरीद ऑर्डर से फ़ाइल बंद होने तक सात सरल चरण', 'Sete etapas simples, do pedido de compra ao encerramento do processo', '発注書から完了までの7つの簡単なステップ', 'Семь простых шагов от заказа на закупку до закрытия дела', '구매 주문서부터 종결까지 간단한 7단계'),
('Seven simple steps from the sales order to the payment', 'سبع خطوات بسيطة من أمر البيع إلى السداد', 'Satış siparişinden ödemeye kadar yedi basit adım', 'Sept étapes simples, de la commande client au paiement', 'Siete pasos sencillos, desde el pedido de venta hasta el pago', '从销售订单到付款的七个简单步骤', 'Sieben einfache Schritte vom Kundenauftrag bis zur Zahlung', 'बिक्री ऑर्डर से भुगतान तक सात सरल चरण', 'Sete etapas simples, do pedido de venda ao pagamento', '受注から支払いまでの7つの簡単なステップ', 'Семь простых шагов от заказа клиента до оплаты', '판매 주문부터 결제까지 간단한 7단계'),
('Four simple steps: order, confirmation, goods received, payment', 'أربع خطوات بسيطة: الطلب، التأكيد، استلام البضاعة، السداد', 'Dört basit adım: sipariş, onay, mal kabulü, ödeme', 'Quatre étapes simples : commande, confirmation, réception, paiement', 'Cuatro pasos sencillos: pedido, confirmación, recepción, pago', '四个简单步骤：订单、确认、收货、付款', 'Vier einfache Schritte: Bestellung, Bestätigung, Wareneingang, Zahlung', 'चार सरल चरण: ऑर्डर, पुष्टि, माल प्राप्ति, भुगतान', 'Quatro etapas simples: pedido, confirmação, recebimento, pagamento', '4つの簡単なステップ：注文、確認、入荷、支払い', 'Четыре простых шага: заказ, подтверждение, приёмка, оплата', '간단한 4단계: 주문, 확인, 입고, 결제'),
('Four simple steps: order, delivery, receipt, payment', 'أربع خطوات بسيطة: الطلب، التسليم، الاستلام، السداد', 'Dört basit adım: sipariş, teslimat, teslim alma, ödeme', 'Quatre étapes simples : commande, livraison, réception, paiement', 'Cuatro pasos sencillos: pedido, entrega, recepción, pago', '四个简单步骤：订单、交付、签收、付款', 'Vier einfache Schritte: Auftrag, Lieferung, Empfang, Zahlung', 'चार सरल चरण: ऑर्डर, डिलीवरी, प्राप्ति, भुगतान', 'Quatro etapas simples: pedido, entrega, recebimento, pagamento', '4つの簡単なステップ：注文、納品、受領、支払い', 'Четыре простых шага: заказ, доставка, получение, оплата', '간단한 4단계: 주문, 납품, 수령, 결제')
) v (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
where not exists (select 1 from public.name_translations x where lower(x.en) = lower(v.en));

select public.fn_app_change_note('Processes', 'The recommended processes have steps for organizations outside. The supplier confirms the order and sends the shipping documents, the logistics provider reports the transport, the customer confirms the receipt. Each finds its open steps under MY PORTAL; the Logistics Manager can do them with ACT AS. The own department still sees these steps, so nothing waits for an organization that is not on the portal.');
