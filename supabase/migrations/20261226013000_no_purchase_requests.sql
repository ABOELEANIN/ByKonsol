-- Release 34. Decision of the owner, 25 December 2026: ByKonsol starts from approved purchase orders for materials and approved sales orders for finished goods.
-- What was built in front of an order (20261226002000) goes out again. The list of approvals stays for everything else.

-- nobody used it: with a request in it this migration stops, and nothing is lost
do $$ begin
  if exists (select 1 from ops.purchase_request) then raise exception 'There are purchase requests: keep them somewhere before they are taken out'; end if;
end $$;

drop trigger trg_91_request_kept on public.purchase_order_lines;
drop trigger trg_91_request_kept on public.purchase_orders;
drop function ops.fn_request_kept();
drop function public.fn_purchase_requests();
drop function public.fn_purchase_request_order(jsonb);
drop function public.fn_purchase_request_step(uuid, text, text);
drop function public.fn_purchase_request_save(jsonb);

-- what waits for a second person, without the purchase requests
create or replace function ops.fn_waiting(p_tenant uuid) returns table (kind text, item text, label text, amount numeric, currency text, prepared_by uuid, since timestamptz, page text, yes text, no text) language sql stable set search_path = '' as $$
  select w.* from (
    select 'CUSTOMS'::text as module, 'CLAIM'::text as kind, c.id::text as item, concat_ws(' · ', c.claim_no, c.programme) as label, (select m.claimed from cst.fn_claim_money(c.id) m) as amount, c.currency, c.prepared_by,
        coalesce((select max(e.created_at) from cst.claim_event e where e.claim_id = c.id and e.action = 'REVIEW'), c.updated_at) as since, '/customs/claims' as page, 'APPROVE' as yes, 'BACK' as no from cst.claim c where c.tenant_id = p_tenant and c.status = 'REVIEW'
    union all select 'CUSTOMS', 'SETTLEMENT', s.id::text, concat_ws(' · ', s.settlement_no, s.product), s.principal + s.vat_on_duty + s.other_duty, s.currency, s.prepared_by, s.updated_at, '/customs/settlements',
        case when s.internal = 'REVIEWED' then 'APPROVE' when s.customs = 'ASSESSED' then 'ACCEPT' else 'AUTHORISE' end, case when s.internal = 'REVIEWED' then 'BACK' when s.customs = 'ASSESSED' then 'DISPUTE' end
      from cst.settlement s where s.tenant_id = p_tenant and (s.internal = 'REVIEWED' or s.internal = 'APPROVED' and (s.customs = 'ASSESSED' or s.customs = 'ACCEPTED' and s.authorised_at is null))
    union all select 'CUSTOMS', 'CHARGE_RULE', r.id::text, concat_ws(' · ', r.regime, trim_scale(r.month_pct) || ' %', r.valid_from), null, null, r.created_by, r.created_at, '/customs/settlements', 'APPROVE', 'REFUSE' from cst.charge_rule r where r.tenant_id = p_tenant and r.status = 'PROPOSED'
    union all select 'CUSTOMS', 'OBLIGATION', m.id::text, concat_ws(' · ', d.declaration_no, m.reference), m.amount, 'EGP', m.created_by, m.created_at, '/customs/obligations', 'APPROVE', 'REFUSE'
      from cst.obligation_move m join cst.declaration_line l on l.id = m.line_id join cst.declaration d on d.id = l.declaration_id where m.tenant_id = p_tenant and m.status = 'DRAFT'
    union all select 'CUSTOMS', 'DIFFERENCE', a.id::text, concat_ws(' · ', e.exposure_no, a.reference), a.duty + a.vat, e.currency, a.prepared_by, a.created_at, '/customs/settlements', 'APPROVE', 'REFUSE' from cst.exposure_answer a join cst.exposure e on e.id = a.exposure_id where a.tenant_id = p_tenant and a.status = 'PROPOSED'
    union all select 'CUSTOMS', 'REGIME', m.id::text, concat_ws(' · ', m.move_no, m.item_code, m.lot_no), null, null, m.prepared_by, m.created_at, '/customs/obligations', 'APPROVE', 'WITHDRAW' from cst.regime_move m where m.tenant_id = p_tenant and m.status = 'DRAFT'
    union all select 'LCM', 'COST', a.id::text, concat_ws(' · ', a.adjustment_no, a.reference), null, a.currency, coalesce(a.prepared_by, a.reviewed_by), a.updated_at, '/customs/cost-adjustments', 'APPROVED', 'BACK' from cst.cost_adjustment a where a.tenant_id = p_tenant and a.status = 'REVIEWED'
    union all select 'LCM', 'BILL', b.id::text, concat_ws(' · ', c.party_name, b.bill_no, b.consignment_ref), b.amount, b.currency, b.prepared_by, b.created_at, '/customs/landed-cost', 'ACCEPT', 'DISPUTE' from ops.service_bill b join ops.contract c on c.id = b.contract_id where b.tenant_id = p_tenant and b.status = 'DIFFERS'
    union all select 'ICA', 'NORM', n.id::text, concat_ws(' · ', n.norm_no, n.item_code), null, null, n.prepared_by, n.created_at, '/customs/ica', 'APPROVE', 'WITHDRAW' from cst.norm n where n.tenant_id = p_tenant and n.status = 'DRAFT' and n.layer <> 'SUBMITTED'
    union all select 'ICA', 'YEAR', r.id::text, concat_ws(' · ', y.code, r.version), null, null, r.prepared_by, (select max(s.created_at) from cst.yearly_step s where s.report_id = r.id and s.undone_why is null), '/customs/yearly', 'APPROVAL', null
      from cst.yearly_report r join cst.fiscal_year y on y.id = r.year_id where r.tenant_id = p_tenant and r.status = 'CURRENT' and y.status = 'OPEN' and (select count(*) from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and cst.fn_step_rank(s.step) = 1) = 5
        and not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'APPROVAL')
    union all select 'IDA', 'LICENCE', l.id::text, concat_ws(' · ', l.licence_no, l.activity), null, null, l.prepared_by, l.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_licence l where l.tenant_id = p_tenant and l.status = 'DRAFT'
    union all select 'IDA', 'NEED', n.id::text, concat_ws(' · ', n.need_no, n.first_day), null, null, n.prepared_by, n.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_need n where n.tenant_id = p_tenant and n.status = 'DRAFT' and n.layer <> 'SUBMITTED'
    union all select 'IDA', 'CONTENT', c.id::text, concat_ws(' · ', c.content_no, c.item_code), null, null, c.prepared_by, c.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_content c where c.tenant_id = p_tenant and c.status = 'DRAFT'
    union all select 'ZONES', 'CERTIFICATE', c.id::text, concat_ws(' · ', c.certificate_no, c.item_code), null, c.currency, c.prepared_by, c.created_at, '/customs/zones', 'APPROVE', 'CANCEL' from cst.component_certificate c where c.tenant_id = p_tenant and c.status = 'DRAFT'
    union all select 'COO', 'PROOF', o.id::text, concat_ws(' · ', o.proof_no, o.origin_country), null, null, o.prepared_by, o.created_at, '/customs/origin', 'CONFIRM', 'REVOKE' from cst.origin_proof o where o.tenant_id = p_tenant and o.status = 'DRAFT'
  ) v cross join lateral (select v.kind, v.item, v.label, round(v.amount, 2), v.currency, v.prepared_by, v.since, v.page, v.yes, v.no) w (kind, item, label, amount, currency, prepared_by, since, page, yes, no)
  where public.fn_module_on(p_tenant, 'CST') and case v.module when 'CUSTOMS' then true when 'ZONES' then public.fn_module_on(p_tenant, 'FZN') or public.fn_module_on(p_tenant, 'EZN') else public.fn_module_on(p_tenant, v.module) end
$$;

create or replace function public.fn_approval_decide(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); w record; r record; v_yes boolean := (p ->> 'approve')::boolean; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000); act text; v_step jsonb;
begin
  if v_t is null or not public.fn_is_manager() and not exists (select 1 from ops.fn_handovers_now(v_t) h where h.to_user = auth.uid()) then raise exception 'Only a manager, or a person who stands in for one, can approve here' using errcode = '42501'; end if;
  if v_yes is null then raise exception 'Choose approve or refuse'; end if;
  select * into w from ops.fn_waiting(v_t) x where x.kind = p ->> 'kind' and x.item = p ->> 'item';
  if w.kind is null then raise exception 'This does not wait for an approval any more'; end if;
  select * into r from ops.fn_decide_right(v_t, w.prepared_by);
  -- refusing the own work is always possible for a manager, as on the page of the record
  if r.why = 'OWN' and (v_yes or not public.fn_is_manager()) then raise exception 'Another person than the one who prepared it has to approve it' using errcode = '42501'; end if;
  if r.why = 'FOR_PREPARER' then raise exception 'You stand in for the person who prepared this. Another manager has to decide.' using errcode = '42501'; end if;
  act := case when v_yes then w.yes else w.no end;
  if act is null then raise exception 'This cannot be refused here. Open its page.'; end if;
  if not v_yes and v_note is null then raise exception 'Enter the reason'; end if;
  if r.handover is not null then insert into ops.approval_pass (user_id) values (auth.uid()); end if;
  v_step := jsonb_build_object('id', w.item, 'action', act, 'note', v_note);
  case w.kind
    when 'CLAIM' then perform public.fn_rcv_claim_event_save(v_step || jsonb_build_object('claim_id', w.item));
    when 'SETTLEMENT' then perform public.fn_stl_step(v_step);
    when 'CHARGE_RULE' then perform public.fn_stl_rule_step(w.item::bigint, act, v_note);
    when 'OBLIGATION' then perform public.fn_obl_move_step(v_step);
    when 'DIFFERENCE' then perform public.fn_exp_answer_step(w.item::uuid, act, v_note);
    when 'REGIME' then perform public.fn_rgm_step(v_step);
    when 'COST' then perform public.fn_lca_step(v_step);
    when 'BILL' then perform public.fn_bill_step(w.item::uuid, act, v_step);
    when 'NORM' then perform public.fn_ica_norm_step(v_step);
    when 'YEAR' then perform public.fn_fyr_step(jsonb_build_object('report_id', w.item, 'step', act, 'note', v_note));
    when 'LICENCE' then perform public.fn_ida_licence_step(v_step);
    when 'NEED' then perform public.fn_ida_need_step(v_step);
    when 'CONTENT' then perform public.fn_ida_content_step(v_step);
    when 'CERTIFICATE' then perform public.fn_zone_certificate_step(v_step);
    when 'PROOF' then perform public.fn_coo_proof_step(v_step);
  end case;
  delete from ops.approval_pass x where x.user_id = auth.uid();
  insert into ops.approval_decision (tenant_id, kind, item, label, decision, note, handover_id) values (v_t, w.kind, w.item, w.label, case when v_yes then 'APPROVED' else 'REFUSED' end, v_note, r.handover);
end $$;

drop function ops.fn_request_ordered(uuid);
drop table ops.purchase_request_order;
drop table ops.purchase_request_line;
drop table ops.purchase_request;
-- only the approval of a request asked for it
drop function ops.fn_may_decide();

select public.fn_app_change_note('Orders', 'The page PURCHASE REQUESTS is taken out. ByKonsol starts from approved purchase orders for materials and approved sales orders for finished goods; their approval happens before they come into the app. APPROVALS stays for everything else that needs a second person.');
