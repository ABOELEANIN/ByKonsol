-- Many people at once: the questions that every page asks. The answers stay the same, only the way to them is shorter.
-- A function in plain SQL is planned again at each call. Written in PL/pgSQL its plan is kept for the connection.

-- The organizations that are partners of one's own organization, asked as one list and not one by one.
-- The words are those of core.portal_account: an active customer of the portal is no partner here.
CREATE OR REPLACE FUNCTION public.fn_partner_company_ids()
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $$
declare v_org text := (select tl.org_uid from core.org_tenant_link tl where tl.tenant_id = public.current_tenant_id());
begin
  if v_org is null then return; end if;
  return query select tp.tenant_id from core.organization_partners cp join core.org_tenant_link tp on tp.org_uid = cp.partner_uid
    where cp.organization_uid = v_org
      and exists (select 1 from core.partner_code_link l where l.partner_uid = tp.org_uid and l.prt_type in ('VND', 'CUS', 'LSP'))
      and tp.org_uid not in (select r.org_uid from core.org_role r where r.role in ('PLT', 'PCL') and r.active);
end
$$;

-- Whose name one acts in: names are looked up only while somebody does.
CREATE OR REPLACE FUNCTION public.fn__act_as_current_base()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
as $$
declare
  s act_as_sessions; m uuid := fn_acting_manager_customer(); v_name text; v_code text;
begin
  select * into s from fn__act_as_session() x where x.user_id is not null;
  if s.user_id is not null then
    select v.name, v.prt_code into v_name, v_code from core.v_partner_organization v
     where v.tenant_id = s.tenant_id and v.organization_id = s.party_organization_id
     order by (v.prt_type = s.party_type) desc, v.prt_code limit 1;
  end if;
  return jsonb_build_object(
    'types', to_jsonb(fn_act_as_types()),
    'platform', coalesce(is_platform_admin(), false),
    'director', public.fn_is_director(),
    'active', s.user_id is not null,
    'as_admin', coalesce(s.as_admin, false) and s.user_id is not null,
    'customer_id', s.tenant_id,
    'customer_name', (select legal_name_en from core.organizations where organization_id = s.tenant_id),
    'organization_id', s.party_organization_id,
    'party_type', s.party_type,
    'started_at', s.started_at,
    'name', coalesce(v_name, (select legal_name_en from core.organizations where organization_id = s.party_organization_id)),
    'prt_code', v_code,
    'manager_customer_id', m,
    'manager_customer_name', (select legal_name_en from core.organizations where organization_id = m),
    'manager_names', case when m is not null then (select string_agg(u.full_name, ', ' order by u.full_name) from users u
                       where u.tenant_id = m and u.portal_role = 'logistics_manager' and u.removed_at is null) end);
end
$$;

CREATE OR REPLACE FUNCTION public.fn_act_as_current()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
as $$
begin
  return (select public.fn__act_as_current_base() || jsonb_build_object(
    'ext_ok', coalesce((select portal_role::text in ('super_admin','portal_admin','logistics_manager','logistics_director') from users where id = auth.uid() and is_active), false),
    'internal_ok', cardinality(public.fn_internal_as_companies()) > 0,
    'internal_user_id', i.id,
    'internal_user_name', i.full_name,
    'internal_username', i.username,
    'internal_role', i.portal_role,
    'internal_company_id', i.tenant_id,
    'internal_company_name', (select legal_name_en from core.organizations where organization_id = i.tenant_id),
    'internal_departments', (select string_agg(d.name, ', ' order by d.name) from user_departments ud join departments d on d.id = ud.department_id where ud.user_id = i.id),
    'internal_started_at', (select started_at from act_as_internal_sessions where user_id = auth.uid() and visit = core.fn_visit() and ended_at is null))
  from (select 1) x left join users i on i.id = public.fn_acting_internal_user());
end
$$;

-- The departments of the person in use, by name in small letters: one question instead of one per department.
create or replace function public.fn_my_department_names() returns text[]
 language plpgsql stable security definer set search_path to 'public'
as $$
declare v_me uuid := public.fn_me();
begin
  return array(
    select lower(d.name) from users u join departments d on d.id = u.department_id where u.id = v_me and u.is_active
    union
    select lower(d.name) from user_departments ud join departments d on d.id = ud.department_id join users u on u.id = ud.user_id
     where ud.user_id = v_me and u.is_active and d.organization_id = u.tenant_id);
end
$$;
revoke execute on function public.fn_my_department_names() from public, anon, authenticated;

create or replace function public.fn_in_department(p_name text) returns boolean
 language plpgsql stable security definer set search_path to 'public'
as $$
begin
  return coalesce(lower(p_name) = any (public.fn_my_department_names()), false);
end
$$;

create or replace function public.fn_act_as_types() returns text[]
 language plpgsql stable security definer set search_path to 'public'
as $$
declare v_names text[];
begin
  if auth.uid() is null then return array[]::text[]; end if;
  if is_platform_admin() or coalesce(me_role() = 'logistics_manager', false) then return array['CUS', 'VND', 'LSP']; end if;
  v_names := public.fn_my_department_names();
  return array_remove(array[
    case when 'sales' = any (v_names) then 'CUS' end,
    case when 'purchasing' = any (v_names) then 'VND' end,
    case when 'logistics' = any (v_names) then 'LSP' end], null);
end
$$;

-- Most people act in nobody's name: then the rules of it are not asked at all.
create or replace function public.fn__act_as_session() returns act_as_sessions
 language plpgsql stable security definer set search_path to 'public'
as $$
declare s act_as_sessions; v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from act_as_sessions x where x.user_id = v_uid and x.ended_at is null) then return null; end if;
  select x.* into s from act_as_sessions x
   where x.user_id = v_uid and x.visit = core.fn_visit() and x.ended_at is null
     and ((x.as_admin and x.party_organization_id = fn_acting_external_company())
          or ((x.tenant_id = current_tenant_id() or is_platform_admin())
              and x.party_type = any (fn_act_as_types())
              and fn__act_as_is_partner_in(x.tenant_id, x.party_organization_id, x.party_type)));
  if not found then return null; end if;
  return s;
end
$$;

CREATE OR REPLACE FUNCTION public.fn_modules_off_of(p_user uuid)
 RETURNS uuid[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
as $$
begin
  return (select coalesce(array_agg(m.id), '{}'::uuid[])
    from public.user_module_settings s
    join public.users u on u.id = s.user_id and u.portal_role not in ('super_admin', 'portal_admin')
    join public.modules m on m.code = s.module_code
   where s.user_id = p_user and not s.enabled);
end
$$;

CREATE OR REPLACE FUNCTION public.fn_step_routed_to(p_ss uuid, p_user uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
as $$
begin
  return (select exists (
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
                             and ud.department_id = public.fn_outside_department(me.tenant, st.sender_party::text)))))));
end
$$;

CREATE OR REPLACE FUNCTION public.fn_session_touch(p_device text, p_device_id text DEFAULT NULL::text, p_user_agent text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  v_dev text := case when p_device = 'mobile' then 'mobile' else 'browser' end;
  v_row public.user_sessions;
  l public.session_limits;
  v_open int;
  v_max int;
  v_ip inet;
begin
  if v_uid is null or v_sid is null then return jsonb_build_object('ok', true, 'tracked', false); end if;
  -- visitors of a demo share one account: they are not counted, and one does not end the visit of another
  if core.fn_demo_visitor() then return jsonb_build_object('ok', exists (select 1 from auth.sessions where id = v_sid), 'tracked', false, 'reason', 'signed_out'); end if;
  select * into l from public.session_limits where id = 1;
  select * into v_row from public.user_sessions where session_id = v_sid;
  if found then
    if v_row.ended_at is not null then
      return jsonb_build_object('ok', false, 'reason', v_row.end_reason);
    end if;
    if not exists (select 1 from auth.sessions where id = v_sid) then
      update public.user_sessions set ended_at = now(), end_reason = 'signed_out' where session_id = v_sid;
      return jsonb_build_object('ok', false, 'reason', 'signed_out');
    end if;
    -- once a minute is enough: every page asks this, and two pages of one person would wait for each other
    if v_row.last_seen < now() - interval '1 minute' then update public.user_sessions set last_seen = now() where session_id = v_sid; end if;
    return jsonb_build_object('ok', true);
  end if;
  perform pg_advisory_xact_lock(hashtext('byk_session:' || v_uid::text));
  begin v_ip := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)::inet;
  exception when others then v_ip := null; end;
  update public.user_sessions u set ended_at = now(), end_reason = 'signed_out'
   where u.user_id = v_uid and u.ended_at is null and not exists (select 1 from auth.sessions s where s.id = u.session_id);
  with idle as (
    update public.user_sessions u set ended_at = now(), end_reason = 'idle'
     where u.user_id = v_uid and u.ended_at is null and u.last_seen < now() - make_interval(mins => l.idle_minutes)
    returning u.session_id)
  delete from auth.sessions s using idle where s.id = idle.session_id;
  if p_device_id is not null and p_device_id <> '' then
    with rep as (
      update public.user_sessions u set ended_at = now(), end_reason = 'replaced'
       where u.user_id = v_uid and u.ended_at is null and u.device_id = p_device_id
      returning u.session_id)
    delete from auth.sessions s using rep where s.id = rep.session_id;
  end if;
  select count(*) into v_open from public.user_sessions where user_id = v_uid and ended_at is null and device_class = v_dev;
  v_max := case when v_dev = 'mobile' then l.max_mobile else l.max_browser end;
  if l.enabled and v_open >= v_max then
    insert into public.user_sessions (session_id, user_id, device_class, device_id, user_agent, ip)
      values (v_sid, v_uid, v_dev, nullif(p_device_id, ''), left(p_user_agent, 400), v_ip);
    perform public.fn__session_end_all(v_uid, 'limit');
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  insert into public.user_sessions (session_id, user_id, device_class, device_id, user_agent, ip)
    values (v_sid, v_uid, v_dev, nullif(p_device_id, ''), left(p_user_agent, 400), v_ip);
  return jsonb_build_object('ok', true, 'tracked', true);
end $function$;

-- What is owed for each import line: what settlements made due is worked out once for all lines, no longer again for each. With 500 imports a year
-- the pages of fiscal years and cost adjustments needed over 20 seconds. One line can be asked for alone.
drop function cst.fn_obligations(uuid);
CREATE OR REPLACE FUNCTION cst.fn_obligations(p_tenant uuid, p_line uuid DEFAULT NULL::uuid)
 RETURNS TABLE(line_id uuid, component text, provisional boolean, paid_known boolean, assessed numeric, increased numeric, reduced numeric, exempt numeric, paid numeric, discharged numeric, outstanding numeric, suspended numeric, deferred numeric, payable numeric, disputed numeric, refunded numeric, recovery text, accounting text, account text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with line as (
    select l.id, d.regime, coalesce(d.released_at::date, d.lodged_at::date, current_date) as day, case when d.currency = d.tax_currency then 1 else d.fx_rate end as fx,
      d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'TRANSIT') as held, coalesce(s.share, 0) as share
    from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id left join cst.fn_line_settled(p_tenant) s on s.line_id = l.id
    where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and (p_line is null or l.id = p_line)
  ), tax as (
    select t.line_id, case t.tax_type when 'DUTY' then 'DUTY' when 'VAT' then 'VAT' when 'SERVICE_FEE' then 'FEE' when 'DEVELOPMENT_FEE' then 'FEE' else 'OTHER_TAX' end as component,
      bool_or(t.is_estimate) as provisional, bool_and(t.paid_amount is not null) as paid_known, sum(round(t.amount * x.fx, 2)) as assessed, bool_or(x.fx is null) as unknown, sum(coalesce(t.paid_amount, 0)) as paid
    from cst.declaration_tax t join line x on x.id = t.line_id group by 1, 2
  ), credit as (
    -- what customs accepted as paid before, on the declaration that releases the goods for the local market
    select m.new_line_id as line_id, 'DUTY' as component, sum(m.credit) as amount from cst.regime_move m where m.tenant_id = p_tenant and m.status = 'DONE' and m.credit > 0 group by 1
  ), moved as (
    select m.line_id, m.component,
      coalesce(sum(m.amount) filter (where m.kind = 'INCREASE'), 0) as increased, coalesce(sum(m.amount) filter (where m.kind = 'REDUCTION'), 0) as reduced, coalesce(sum(m.amount) filter (where m.kind = 'EXEMPTION'), 0) as exempt,
      coalesce(sum(m.amount) filter (where m.kind = 'PAYMENT'), 0) as paid, coalesce(sum(m.amount) filter (where m.kind = 'DISCHARGE'), 0) as discharged,
      coalesce(sum(m.amount) filter (where m.kind = 'DEFERRAL' and m.until_day >= current_date), 0) as deferred,
      coalesce(sum(case m.kind when 'DISPUTE' then m.amount when 'DISPUTE_END' then -m.amount end), 0) as disputed
    from cst.obligation_move m where m.tenant_id = p_tenant and m.status = 'APPROVED' and m.kind <> 'REVERSAL' and not exists (select 1 from cst.obligation_move r where r.reverses_id = m.id and r.status = 'APPROVED') group by 1, 2
  ), back as (
    select c.declaration_line_id as line_id, sum(m.received * c.amount / nullif(m.claimed, 0)) as refunded
    from cst.claim_line c join cst.claim k on k.id = c.claim_id and k.tenant_id = p_tenant and k.module in ('DRW', 'FNL') and k.status <> 'CANCELLED' cross join lateral cst.fn_claim_money(k.id) m group by 1
  ), due as (
    -- what a settlement with customs made due: it is suspended no longer
    select t.line_id, case a.code when 'DUTY_PRINCIPAL_DUE' then 'DUTY' else 'VAT' end as component, sum(a.amount) as amount from cst.settlement t join cst.settlement_amount a on a.settlement_id = t.id and a.stage = 'ASSESSED' and a.code in ('DUTY_PRINCIPAL_DUE', 'OTHER_VAT_ADJUSTMENT')
    where t.tenant_id = p_tenant and t.customs in ('ACCEPTED', 'CLOSED') group by 1, 2
  ), sums as (
    select x.*, coalesce(t.component, m.component) as component, coalesce(t.provisional, false) as provisional, coalesce(t.paid_known, true) as paid_known,
      case when not coalesce(t.unknown, false) then coalesce(t.assessed, 0) end as assessed, coalesce(m.increased, 0) as increased, coalesce(m.reduced, 0) + coalesce(c.amount, 0) as reduced, coalesce(m.exempt, 0) as exempt,
      coalesce(t.paid, 0) + coalesce(m.paid, 0) as paid, coalesce(m.discharged, 0) as by_hand, coalesce(m.deferred, 0) as deferral, coalesce(m.disputed, 0) as disputed
    from line x join (tax t full join moved m on m.line_id = t.line_id and m.component = t.component) on x.id = coalesce(t.line_id, m.line_id)
      left join credit c on c.line_id = x.id and c.component = coalesce(t.component, m.component)
  ), owed as (
    select s.*, s.by_hand + case when s.held then round(s.assessed * s.share, 2) else 0 end as discharged from sums s
  ), rest as (
    select o.*, o.assessed + o.increased - o.reduced - o.exempt - o.paid - o.discharged as outstanding from owed o
  ), split as (
    select r.*, case when r.held then greatest(0, least(r.outstanding, r.assessed - round(r.assessed * r.share, 2) - coalesce(u.amount, 0))) else 0 end as suspended
    from rest r left join due u on u.line_id = r.id and u.component = r.component
  )
  select s.id, s.component, s.provisional, s.paid_known, s.assessed, s.increased, s.reduced, s.exempt, s.paid, s.discharged, s.outstanding, s.suspended,
    greatest(0, least(s.deferral, s.outstanding - s.suspended)), greatest(0, s.outstanding - s.suspended - s.deferral), greatest(0, s.disputed),
    case when s.component = 'DUTY' then round(coalesce(b.refunded, 0), 2) else 0 end, y.recovery, y.accounting, y.account
  from split s left join back b on b.line_id = s.id
  left join lateral (select z.* from cst.obligation_treatment z where z.tenant_id = p_tenant and z.component = s.component and z.regime in ('ANY', s.regime) and z.valid_from <= s.day
    order by z.regime = 'ANY', z.valid_from desc limit 1) y on true
$function$;

CREATE OR REPLACE FUNCTION cst.fn_adjustment_view(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select to_jsonb(a) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' - 'reviewed_by' - 'approved_by' - 'approved_at' || jsonb_build_object('mine', a.prepared_by = auth.uid(), 'to_me', a.finance_person = auth.uid(), 'approved_on', a.approved_at::date,
    'prepared', (select u.full_name from public.users u where u.id = a.prepared_by), 'reviewer', (select u.full_name from public.users u where u.id = a.reviewed_by), 'approver', (select u.full_name from public.users u where u.id = a.approved_by), 'finance', (select u.full_name from public.users u where u.id = a.finance_person),
    'reverses', (select b.adjustment_no from cst.cost_adjustment b where b.id = a.reverses_id), 'reversed_by', (select b.adjustment_no from cst.cost_adjustment b where b.reverses_id = a.id and b.status <> 'WITHDRAWN'),
    'organization', o.legal_name_en, 'year', (select y.code from cst.fiscal_year y where y.tenant_id = a.tenant_id and a.booked_on between y.starts_on and y.ends_on), 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'regime', d.regime, 'hs_code', l.hs_code, 'description', l.description, 'imported', l.quantity, 'import_uom', l.uom,
    'customs_value', l.customs_value, 'value_currency', d.currency, 'fx_rate', case when d.currency = d.tax_currency then 1 else d.fx_rate end, 'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place),
    'invoices', (select string_agg(distinct v.invoice_no, ', ') from cst.declaration_line_invoice i join ops.v_invoice_line_pick v on v.id = i.invoice_line_id where i.declaration_line_id = l.id), 'shipment', (select h.reference from public.shipments h where h.id = d.shipment_id),
    'settlement', (select jsonb_build_object('settlement_no', s.settlement_no, 'cause', s.cause, 'qty', s.qty, 'uom', s.uom, 'assessment_no', s.assessment_no, 'calc', cst.fn_settlement_calc(s.id), 'paid', cst.fn_settlement_paid(s.id),
        'used', (select jsonb_build_object('accepted', sum(y.accepted), 'actual', sum(y.actual), 'excess', sum(y.excess), 'norms', (select string_agg(distinct n.document_no, ', ') from cst.yearly_line w join cst.norm n on n.id = any (w.norm_ids) where w.report_id = s.report_id and w.line_id = s.line_id and w.product is not distinct from s.product))
          from cst.yearly_line y where y.report_id = s.report_id and y.line_id = s.line_id and y.product is not distinct from s.product)) from cst.settlement s where s.id = a.settlement_id),
    'parts', coalesce((select jsonb_agg(to_jsonb(p) - 'tenant_id' - 'adjustment_id' order by p.code) from cst.cost_adjustment_part p where p.adjustment_id = a.id), '[]'),
    'lots', coalesce((select jsonb_agg(to_jsonb(k) - 'tenant_id' - 'adjustment_id' || jsonb_build_object('name', g.description, 'supplier', (select coalesce(c.trade_name_en, c.legal_name_en) from core.organizations c where c.org_uid = z.partner_uid), 'order_ref', (select w.order_ref from goods_services.lot_packing w where w.organization_uid = z.organization_uid and w.item_code = z.item_code and w.lot_no = z.lot_no)) order by k.item_code, k.lot_no)
      from cst.cost_adjustment_lot k join goods_services.lot z on z.organization_uid = o.org_uid and z.item_code = k.item_code and z.lot_no = k.lot_no join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code where k.adjustment_id = a.id), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'action', e.action, 'happened_on', e.happened_on, 'reference', e.reference, 'note', e.note, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from cst.cost_adjustment_event e where e.adjustment_id = a.id), '[]'),
    'notices', coalesce((select jsonb_agg(jsonb_build_object('nr', n.nr, 'kind', n.kind, 'sent_on', n.sent_at::date, 'error', n.error, 'people', (select string_agg(u.full_name, ', ' order by u.full_name) from public.users u where u.id = any (n.people))) order by n.nr desc) from cst.finance_notice n where n.adjustment_id = a.id), '[]'),
    'books_total', cst.fn_adjustment_books(a.id),
    'books', (select jsonb_build_object('entry_no', k.entry_no, 'booked_on', k.booked_on, 'currency', k.currency, 'total', k.total) from cst.books_entry k where k.tenant_id = a.tenant_id and upper(k.entry_no) = upper((select e.reference from cst.cost_adjustment_event e where e.adjustment_id = a.id and e.action = 'POSTED' order by e.id desc limit 1))),
    'papers', cst.fn_papers(a.id))
    || (select jsonb_build_object('duty', max(b.assessed) filter (where b.component = 'DUTY'), 'vat', max(b.assessed) filter (where b.component = 'VAT')) from cst.fn_obligations(a.tenant_id, l.id) b)
  from cst.cost_adjustment a join core.organizations o on o.organization_id = a.tenant_id join cst.declaration_line l on l.id = a.line_id join cst.declaration d on d.id = l.declaration_id where a.id = p_id
$function$;
