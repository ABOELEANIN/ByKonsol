-- Release 39 (programme V7.1, section 31). Customs, quality and finance have people of their own. A work role opens some areas to a person: to see, to prepare or to approve.
-- An approver is never the person who prepared. Logistics Managers and portal admins keep their rights; without a work role an internal user sees nothing new.

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The roles, what each one opens, and who has them -----------------------------------------------------------------------------------------------------------
create table ops.work_role (
  code text primary key check (code ~ '^[A-Z_]{3,40}$'),
  sort integer not null unique,
  looks_only boolean not null default false,
  needs_last_day boolean not null default false
);
comment on table ops.work_role is '[Work roles|Platform|code|code,sort,looks_only] The kinds of work a person of an organization can have beside the account type: customs, quality, finance, production, stock and audit.';
comment on column ops.work_role.looks_only is 'This role never prepares or approves anything, whatever an organization chooses.';
comment on column ops.work_role.needs_last_day is 'A person gets this role only until a day.';
insert into ops.work_role (code, sort, looks_only, needs_last_day) values ('CUSTOMS_MANAGER', 1, false, false), ('CUSTOMS_SPECIALIST', 2, false, false), ('SHIPPING_COORDINATOR', 3, false, false), ('PURCHASING_OFFICER', 4, false, false),
  ('WAREHOUSE_MANAGER', 5, false, false), ('MANUFACTURING_ENGINEER', 6, false, false), ('QUALITY_MANAGER', 7, false, false), ('INDUSTRIAL_OFFICER', 8, false, false), ('FINANCE_ACCOUNTANT', 9, false, false), ('FINANCE_MANAGER', 10, false, false),
  ('INTERNAL_AUDITOR', 11, true, false), ('EXTERNAL_REVIEWER', 12, true, true);

create table ops.work_right (
  id bigint generated always as identity primary key,
  tenant_id uuid references core.organizations (organization_id),
  role_code text not null references ops.work_role (code),
  area text not null check (area in ('ORDERS', 'SHIPMENTS', 'DUTY', 'SETTLEMENTS', 'QUALITY', 'ZONES', 'INDUSTRY', 'YEAR', 'ORIGIN', 'COST', 'OVERVIEW')),
  level text not null check (level in ('NONE', 'SEE', 'PREPARE', 'APPROVE')),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (tenant_id, role_code, area)
);
comment on table ops.work_right is '[What a work role opens|Platform|role_code|role_code,area,level] How far each work role goes in each area. Lines without an organization are the standard; a line of an organization counts before it.';
create index ix_work_right_role on ops.work_right (role_code);
insert into ops.work_right (role_code, area, level) select r, split_part(x, ':', 1), case split_part(x, ':', 2) when 'S' then 'SEE' when 'P' then 'PREPARE' else 'APPROVE' end from (values
  ('CUSTOMS_MANAGER', 'SHIPMENTS:S DUTY:A SETTLEMENTS:A QUALITY:S ZONES:A INDUSTRY:A YEAR:A ORIGIN:A COST:S OVERVIEW:S'),
  ('CUSTOMS_SPECIALIST', 'SHIPMENTS:S DUTY:P SETTLEMENTS:P QUALITY:S ZONES:P INDUSTRY:P YEAR:P ORIGIN:P OVERVIEW:S'),
  ('SHIPPING_COORDINATOR', 'SHIPMENTS:P DUTY:S ZONES:S ORIGIN:S'),
  ('PURCHASING_OFFICER', 'ORDERS:S SHIPMENTS:S DUTY:S ORIGIN:S COST:S'),
  ('WAREHOUSE_MANAGER', 'SHIPMENTS:S DUTY:S QUALITY:P ZONES:P'),
  ('MANUFACTURING_ENGINEER', 'DUTY:S QUALITY:S ZONES:S INDUSTRY:P YEAR:P ORIGIN:S'),
  ('QUALITY_MANAGER', 'DUTY:S QUALITY:A ZONES:S INDUSTRY:S OVERVIEW:S'),
  ('INDUSTRIAL_OFFICER', 'DUTY:S QUALITY:S ZONES:S INDUSTRY:A YEAR:P ORIGIN:S OVERVIEW:S'),
  ('FINANCE_ACCOUNTANT', 'DUTY:S SETTLEMENTS:P YEAR:S COST:P'),
  ('FINANCE_MANAGER', 'ORDERS:A SHIPMENTS:S DUTY:S SETTLEMENTS:A YEAR:S COST:A OVERVIEW:S'),
  ('INTERNAL_AUDITOR', 'ORDERS:S SHIPMENTS:S DUTY:S SETTLEMENTS:S QUALITY:S ZONES:S INDUSTRY:S YEAR:S ORIGIN:S COST:S OVERVIEW:S'),
  ('EXTERNAL_REVIEWER', 'DUTY:S SETTLEMENTS:S QUALITY:S ZONES:S INDUSTRY:S YEAR:S ORIGIN:S COST:S OVERVIEW:S')) v (r, xs), unnest(string_to_array(xs, ' ')) x;

create table ops.work_role_grant (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  user_id uuid not null references public.users (id) on delete cascade,
  role_code text not null references ops.work_role (code),
  first_day date not null default current_date,
  last_day date check (last_day >= first_day),
  note text check (length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid,
  ended_why text check (length(ended_why) <= 500)
);
comment on table ops.work_role_grant is '[Work roles of people|Platform|role_code|role_code,first_day,last_day,note] Which person has which work role, from and until which day. Taken away with its reason, never deleted.';
create index ix_work_role_grant_user on ops.work_role_grant (user_id);
create index ix_work_role_grant_tenant on ops.work_role_grant (tenant_id);
create index ix_work_role_grant_role on ops.work_role_grant (role_code);

-- 2. How far a person goes ------------------------------------------------------------------------------------------------------------------------------------
-- 0 nothing, 1 see, 2 prepare, 3 approve; several areas with | between them: the furthest counts
create function ops.fn_work_level(p_tenant uuid, p_user uuid, p_areas text) returns integer language sql stable set search_path = '' as $$
  select coalesce(max(least(coalesce(array_position(array['SEE', 'PREPARE', 'APPROVE'], coalesce(o.level, s.level)), 0), case when r.looks_only or u.role = 'VIEWER' then 1 else 3 end)), 0)
  from ops.work_role_grant g join ops.work_role r on r.code = g.role_code join public.users u on u.id = g.user_id cross join unnest(string_to_array(p_areas, '|')) a
    left join ops.work_right s on s.tenant_id is null and s.role_code = g.role_code and s.area = a left join ops.work_right o on o.tenant_id = g.tenant_id and o.role_code = g.role_code and o.area = a
  where g.tenant_id = p_tenant and g.user_id = p_user and g.ended_at is null and current_date between g.first_day and coalesce(g.last_day, 'infinity')
    and u.tenant_id = p_tenant and u.portal_role = 'stakeholder_user' and u.is_active and u.removed_at is null and u.role <> 'EXTERNAL'
$$;
create function ops.fn_may(p_areas text, p_level text) returns boolean language sql stable set search_path = '' as $$
  select public.fn_is_manager() or ops.fn_work_level(public.current_tenant_id(), public.fn_me(), p_areas) >= array_position(array['SEE', 'PREPARE', 'APPROVE'], p_level)
$$;
-- the steps that decide about the work of somebody else
create function ops.fn_step_level(p_action text) returns text language sql immutable set search_path = '' as $$
  select case when p_action in ('APPROVE', 'APPROVED', 'APPROVAL', 'CONFIRM', 'ACCEPT', 'AUTHORISE', 'BACK', 'DISPUTE', 'REFUSE', 'VERIFY', 'REVERSE', 'REVOKE', 'SUSPEND', 'RESUME', 'WRITE_OFF') then 'APPROVE' else 'PREPARE' end
$$;
-- like cst.fn_manager_tenant, for a manager or a person whose work role goes far enough
create function cst.fn_work_tenant(p_areas text, p_level text, p_modules text default null) returns uuid language plpgsql set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may(p_areas, p_level) and not ops.fn_pass_now() then
    if p_level = 'APPROVE' and ops.fn_may(p_areas, 'PREPARE') then raise exception 'Your work role prepares this. A person who may approve has to decide.' using errcode = '42501'; end if;
    if ops.fn_may(p_areas, 'SEE') then raise exception 'Your work role lets you see this, not change it' using errcode = '42501'; end if;
    raise exception 'Only a manager, or a person whose work role allows it, can do this' using errcode = '42501';
  end if;
  if not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if p_modules is not null and not exists (select 1 from unnest(string_to_array(p_modules, '|')) m where public.fn_module_on(v_t, m)) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || v_t, 0));
  return v_t;
end $$;
-- the area of a paper, and of what waits for an approval
create function cst.fn_paper_area(p_about text) returns text language sql immutable set search_path = '' as $$
  select case p_about when 'NORM' then 'INDUSTRY' when 'IDA_LICENCE' then 'INDUSTRY' when 'IDA_NEED' then 'INDUSTRY' when 'IDA_CONTENT' then 'INDUSTRY' when 'YEARLY_REPORT' then 'YEAR' when 'ORDER_SHARE' then 'YEAR'
    when 'SETTLEMENT' then 'SETTLEMENTS' when 'EXPOSURE_ANSWER' then 'SETTLEMENTS' when 'RULE_EXCEPTION' then 'SETTLEMENTS' when 'COST_ADJUSTMENT' then 'COST' else 'DUTY' end
$$;
create function ops.fn_kind_area(p_kind text) returns text language sql immutable set search_path = '' as $$
  select case when p_kind = 'ORDER' then 'ORDERS' when p_kind in ('SETTLEMENT', 'CHARGE_RULE', 'EXCEPTION', 'DIFFERENCE') then 'SETTLEMENTS' when p_kind in ('COST', 'FX_RATE', 'BILL') then 'COST' when p_kind in ('SHARE', 'YEAR') then 'YEAR'
    when p_kind in ('NORM', 'LICENCE', 'NEED', 'CONTENT') then 'INDUSTRY' when p_kind = 'CERTIFICATE' then 'ZONES' when p_kind = 'PROOF' then 'ORIGIN' else 'DUTY' end
$$;

-- 3. Every customs function asks for its area -------------------------------------------------------------------------------------------------------------------
do $do$
declare x record; f regprocedure; d text; was text; v_mod text;
begin
  for x in select split_part(l, ' ', 1) as fn, split_part(l, ' ', 2) as area, split_part(l, ' ', 3) as lvl from unnest(string_to_array(trim(both E'\n' from $list$
fn_bill_save COST PREPARE
fn_bill_step COST p_action
fn_books_import COST PREPARE
fn_coo_proof_save ORIGIN PREPARE
fn_coo_proof_step ORIGIN action
fn_cst_paper_remove paper PREPARE
fn_cst_paper_save about PREPARE
fn_exc_home SETTLEMENTS SEE
fn_exc_save SETTLEMENTS PREPARE
fn_exc_step SETTLEMENTS action
fn_exp_answer_save SETTLEMENTS PREPARE
fn_exp_answer_step SETTLEMENTS p_action
fn_export_receipt_save DUTY PREPARE
fn_fnl_rules DUTY SEE
fn_fx_rate_save COST PREPARE
fn_fx_rate_step COST p_action
fn_fyr_close YEAR APPROVE
fn_fyr_home YEAR SEE
fn_fyr_period_lock YEAR APPROVE
fn_fyr_period_save YEAR PREPARE
fn_fyr_report YEAR SEE
fn_fyr_report_make YEAR PREPARE
fn_fyr_rows YEAR SEE
fn_fyr_save YEAR PREPARE
fn_fyr_share_save YEAR PREPARE
fn_fyr_share_step YEAR action
fn_fyr_shares YEAR SEE
fn_fyr_step yearstep step
fn_ica_dispute_save INDUSTRY PREPARE
fn_ica_move_save INDUSTRY PREPARE
fn_ica_move_undo INDUSTRY PREPARE
fn_ica_norm_save INDUSTRY PREPARE
fn_ica_norm_step INDUSTRY action
fn_ica_order_save INDUSTRY PREPARE
fn_ica_order_step INDUSTRY PREPARE
fn_ica_treatment_save INDUSTRY|QUALITY APPROVE
fn_ica_use_save INDUSTRY PREPARE
fn_ida_capacity_save INDUSTRY PREPARE
fn_ida_content_save INDUSTRY PREPARE
fn_ida_content_step INDUSTRY action
fn_ida_event_save INDUSTRY PREPARE
fn_ida_licence_save INDUSTRY PREPARE
fn_ida_licence_step INDUSTRY action
fn_ida_line_save INDUSTRY PREPARE
fn_ida_need_save INDUSTRY PREPARE
fn_ida_need_step INDUSTRY action
fn_ida_product_save INDUSTRY PREPARE
fn_ida_take_save INDUSTRY PREPARE
fn_ida_take_step INDUSTRY PREPARE
fn_lca_home COST SEE
fn_lca_retry COST PREPARE
fn_lca_reverse COST APPROVE
fn_lca_save COST PREPARE
fn_lca_step COST action
fn_lcm_charge_reverse COST PREPARE
fn_lcm_charge_save COST PREPARE
fn_lcm_days_save COST PREPARE
fn_lcm_packing_save COST PREPARE
fn_lcm_price_delete COST PREPARE
fn_lcm_price_save COST PREPARE
fn_lcm_price_use COST PREPARE
fn_lcm_recalculate COST PREPARE
fn_lcm_type_save COST APPROVE
fn_lcm_unit_save COST PREPARE
fn_obl_home DUTY SEE
fn_obl_move_save DUTY PREPARE
fn_obl_move_step DUTY action
fn_obl_treatment_save DUTY APPROVE
fn_qiz_check_save ORIGIN PREPARE
fn_qiz_entry_remove ORIGIN PREPARE
fn_qiz_entry_save ORIGIN PREPARE
fn_qiz_facility_save ORIGIN PREPARE
fn_qiz_period_close ORIGIN APPROVE
fn_qiz_period_reopen ORIGIN APPROVE
fn_qiz_period_save ORIGIN PREPARE
fn_rcv_claim_event_save DUTY action
fn_rcv_claim_save DUTY PREPARE
fn_rcv_departure_save DUTY PREPARE
fn_rcv_extension_save DUTY PREPARE
fn_rcv_extension_undo DUTY PREPARE
fn_rcv_file_remove DUTY PREPARE
fn_rcv_file_save DUTY PREPARE
fn_rcv_guarantee_save DUTY PREPARE
fn_rcv_payment_save DUTY PREPARE
fn_rcv_rejection_save QUALITY|DUTY PREPARE
fn_rcv_return_save DUTY PREPARE
fn_rcv_return_undo DUTY PREPARE
fn_rcv_settlement_save DUTY PREPARE
fn_rgm_home DUTY SEE
fn_rgm_save DUTY PREPARE
fn_rgm_step DUTY action
fn_stl_home SETTLEMENTS SEE
fn_stl_pay SETTLEMENTS PREPARE
fn_stl_pay_undo SETTLEMENTS PREPARE
fn_stl_rule_save SETTLEMENTS PREPARE
fn_stl_rule_step SETTLEMENTS p_action
fn_stl_save SETTLEMENTS PREPARE
fn_stl_step SETTLEMENTS action
fn_tad_extension_save DUTY PREPARE
fn_tad_extension_undo DUTY PREPARE
fn_tad_machine_remove DUTY PREPARE
fn_tad_machine_save DUTY PREPARE
fn_tad_machines DUTY SEE
fn_tad_payment_save DUTY PREPARE
fn_tad_payment_undo DUTY PREPARE
fn_zone_certificate_save ZONES PREPARE
fn_zone_certificate_step ZONES action
fn_zone_licence_save ZONES PREPARE
fn_zone_move_save ZONES PREPARE
fn_zone_move_undo ZONES PREPARE
fn_zone_order_save ZONES PREPARE
fn_zone_order_step ZONES PREPARE
fn_zone_period_close ZONES APPROVE
fn_zone_period_reopen ZONES APPROVE
fn_zone_period_save ZONES PREPARE
$list$), E'\n')) l loop
    select p.oid::regprocedure, pg_get_functiondef(p.oid) into strict f, d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.fn;
    was := substring(d from 'cst\.fn_(?:manager|lcm|ica|ida|qiz|machine)_tenant\(\)');
    v_mod := case was when 'cst.fn_lcm_tenant()' then 'LCM' when 'cst.fn_ica_tenant()' then 'ICA' when 'cst.fn_ida_tenant()' then 'IDA' when 'cst.fn_qiz_tenant()' then 'QIZ' when 'cst.fn_machine_tenant()' then 'TAD|TMP' end;
    perform pg_temp.splice(f, was, format('cst.fn_work_tenant(%s, %s%s)',
      case x.area when 'about' then 'cst.fn_paper_area(p ->> ''about'')' when 'paper' then 'cst.fn_paper_area((select k.about from cst.paper k where k.id = p_id))'
        when 'yearstep' then 'case when p ->> ''step'' in (''FINANCE_ACKNOWLEDGED'', ''POSTING_CHECKED'') then ''YEAR|COST'' else ''YEAR'' end' else quote_literal(x.area) end,
      case x.lvl when 'action' then 'ops.fn_step_level(p ->> ''action'')' when 'step' then 'ops.fn_step_level(p ->> ''step'')' when 'p_action' then 'ops.fn_step_level(p_action)' else quote_literal(x.lvl) end, coalesce(', ' || quote_literal(v_mod), '')));
  end loop;

  -- the pages that only read
  for x in select split_part(l, ' ', 1) as fn, split_part(l, ' ', 2) as area from unnest(string_to_array(trim(both E'\n' from $list$
fn_bills COST
fn_coo_compare ORIGIN
fn_coo_home ORIGIN
fn_coo_rules ORIGIN
fn_edf_forecast DUTY
fn_ica_balance INDUSTRY
fn_ica_compare INDUSTRY
fn_ica_home INDUSTRY
fn_ica_recipes INDUSTRY
fn_ida_capacity INDUSTRY
fn_ida_home INDUSTRY
fn_ida_plan INDUSTRY
fn_lcm_file COST
fn_lcm_home COST
fn_lcm_report COST
fn_lcm_units COST
fn_pair_home DUTY
fn_qiz_entries ORIGIN
fn_qiz_home ORIGIN
fn_rcv_extensions DUTY
fn_rcv_home DUTY
fn_rcv_lines DUTY
fn_rcv_rejections DUTY|QUALITY
fn_rcv_returns DUTY
fn_shipment_file SHIPMENTS
fn_tad_report DUTY
fn_zone_home ZONES
fn_zone_making ZONES
fn_zone_period_lines ZONES
cst.fn_trace_tenant OVERVIEW
$list$), E'\n')) l loop
    select p.oid::regprocedure into strict f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname || '.' || p.proname = case when x.fn like 'cst.%' then x.fn else 'public.' || x.fn end;
    perform pg_temp.splice(f, 'if not public.fn_is_manager() then raise exception ''This page is for the Logistics Manager and admins.''', format('if not ops.fn_may(%L, ''SEE'') then raise exception ''This page is for the Logistics Manager, admins and people whose work role opens it.''', x.area));
  end loop;
end $do$;
-- customs custody: every function of the page asks for the right itself
create function ops.fn_need_work(p_areas text, p_level text) returns void language plpgsql stable set search_path = '' as $$
begin
  if ops.fn_may(p_areas, p_level) then return; end if;
  if ops.fn_may(p_areas, 'SEE') then raise exception 'Your work role lets you see this, not change it' using errcode = '42501'; end if;
  raise exception 'Only a manager, or a person whose work role allows it, can do this' using errcode = '42501';
end $$;
do $$ declare x record; begin
  for x in select p.oid::regprocedure f, case when p.proname ~ 'origin' then 'ORIGIN|DUTY' else 'DUTY' end area,
      case when p.provolatile = 's' or p.proname ~ 'origin' then 'SEE' else 'PREPARE' end level
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prosrc ~ 'require_origin_access\(v_co\)' loop
    perform pg_temp.splice(x.f, 'goods_services.require_origin_access(v_co)', format('ops.fn_need_work(%L, %L)', x.area, x.level));
    -- the right to change goods & services is another one
    if x.level = 'PREPARE' then perform pg_temp.splice(x.f, case x.f::text when 'fn_export_consumption_build(uuid,text,numeric,jsonb,date,text[],numeric,uuid,text,boolean,jsonb)' then 'goods_services.x_co(p_tenant, coalesce(p_commit, false))'
      else 'goods_services.x_co(p_tenant, true)' end, 'goods_services.x_co(p_tenant, false)'); end if;
  end loop;
end $$;
select pg_temp.splice(f, 'goods_services.x_co(p_tenant, p_save)', 'goods_services.x_co(p_tenant, false)'), pg_temp.splice(f, $a$'SEE')$a$, $b$case when p_save then 'PREPARE' else 'SEE' end)$b$) from (values ('public.fn_cmp_origin_check(uuid, bigint, text, numeric, boolean, text)'::regprocedure)) v (f);
select pg_temp.splice('public.fn_cmp_home(uuid)', 'goods_services.can_write(v_co)', $b$ops.fn_may('DUTY', 'PREPARE')$b$);
select pg_temp.splice('public.fn_shipment_file_close(uuid, boolean, text)', $a$if not public.fn_is_manager() then raise exception 'Only a manager closes or opens the file of a shipment'$a$, $b$if not ops.fn_may('SHIPMENTS', 'PREPARE') then raise exception 'Only a manager, or a person whose work role allows it, closes or opens the file of a shipment'$b$);
select pg_temp.splice('public.fn_order_check(bigint, boolean, text)', $a$if not public.fn_is_manager() then$a$, $b$if not ops.fn_may('ORDERS', 'APPROVE') then$b$);

-- files with a record: whoever sees the record sees them; whoever may prepare in an area adds them
create function public.fn_paper_open(p_name text, p_level text) returns boolean language sql stable security definer set search_path = '' as $$
  select public.fn_is_manager() or starts_with(p_name, public.current_tenant_id() || '/') and case when split_part(p_name, '/', 2) = 'claims' then ops.fn_may('DUTY', p_level) else coalesce(
    (select ops.fn_may(cst.fn_paper_area(k.about), p_level) from cst.paper k where k.storage_path = p_name limit 1), ops.fn_may('DUTY|SETTLEMENTS|QUALITY|ZONES|INDUSTRY|YEAR|ORIGIN|COST', 'PREPARE')) end
$$;
revoke all on function public.fn_paper_open(text, text) from public, anon;
grant execute on function public.fn_paper_open(text, text) to authenticated;
drop policy "documents: claims read" on storage.objects;
create policy "documents: claims read" on storage.objects as restrictive for select to authenticated using (bucket_id <> 'documents' or coalesce((storage.foldername(name))[2], '') <> all (array['claims', 'papers']) or public.fn_paper_open(name, 'SEE'));
drop policy "documents: claims upload" on storage.objects;
create policy "documents: claims upload" on storage.objects as restrictive for insert to authenticated with check (bucket_id <> 'documents' or coalesce((storage.foldername(name))[2], '') <> all (array['claims', 'papers']) or public.fn_paper_open(name, 'PREPARE'));

-- 4. Approvals: a person who may approve in an area decides there, never about the own work --------------------------------------------------------------------------
drop function ops.fn_decide_right(uuid, uuid);
create function ops.fn_decide_right(p_tenant uuid, p_prepared uuid, p_kind text, out handover uuid, out why text) language plpgsql stable set search_path = '' as $$
declare v_two boolean := coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = p_tenant), true);
begin
  if v_two and p_prepared = auth.uid() then why := 'OWN'; return; end if;
  if ops.fn_may(ops.fn_kind_area(p_kind), 'APPROVE') then return; end if;
  -- the stand-in has the right of the absent manager, and that manager could not approve the own work either
  select h.id into handover from ops.fn_handovers_now(p_tenant) h where h.to_user = auth.uid() and (not v_two or h.from_user is distinct from p_prepared) order by h.first_day, h.id limit 1;
  if handover is null then why := case when exists (select 1 from ops.fn_handovers_now(p_tenant) h where h.to_user = auth.uid()) then 'FOR_PREPARER' else 'OTHER_AREA' end; end if;
end $$;
revoke all on function ops.fn_decide_right(uuid, uuid, text) from public, anon, authenticated;
select pg_temp.splice('public.fn_approvals()', 'ops.fn_decide_right(v_t, w.prepared_by) r)', $b$ops.fn_decide_right(v_t, w.prepared_by, w.kind) r where v_all or r.why is null or w.prepared_by = auth.uid())$b$);
select pg_temp.splice('public.fn_approvals()', $a$v_manager boolean := public.fn_is_manager();$a$, $b$v_manager boolean := public.fn_is_manager(); v_all boolean; v_may boolean;$b$);
select pg_temp.splice('public.fn_approvals()', $a$  return jsonb_build_object('manager', v_manager, 'me', auth.uid(),$a$, $b$  v_all := v_manager or exists (select 1 from ops.fn_handovers_now(v_t) h where h.to_user = auth.uid());
  v_may := v_all or ops.fn_may('ORDERS|DUTY|SETTLEMENTS|ZONES|INDUSTRY|YEAR|ORIGIN|COST', 'PREPARE');
  return jsonb_build_object('manager', v_manager, 'me', auth.uid(), 'decides', v_may,$b$);
select pg_temp.splice('public.fn_approvals()', $a$'waiting', case when v_manager or exists (select 1 from ops.fn_handovers_now(v_t) h where h.to_user = auth.uid()) then$a$, $b$'waiting', case when v_may then$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$if v_t is null or not public.fn_is_manager() and not exists (select 1 from ops.fn_handovers_now(v_t) h where h.to_user = auth.uid()) then$a$,
  $b$if v_t is null or not ops.fn_may('ORDERS|DUTY|SETTLEMENTS|ZONES|INDUSTRY|YEAR|ORIGIN|COST', 'APPROVE') and not exists (select 1 from ops.fn_handovers_now(v_t) h where h.to_user = auth.uid()) then$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', 'ops.fn_decide_right(v_t, w.prepared_by);', 'ops.fn_decide_right(v_t, w.prepared_by, w.kind);');
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$(v_yes or not public.fn_is_manager())$a$, $b$(v_yes or not ops.fn_may(ops.fn_kind_area(w.kind), 'APPROVE'))$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$  act := case when v_yes$a$, $b$  if r.why = 'OTHER_AREA' then raise exception 'Your work role does not approve this' using errcode = '42501'; end if;
  act := case when v_yes$b$);
-- who approves in an area is told about what waits there; the managers about everything, as before
create function ops.fn_role_approvers(p_tenant uuid) returns table (user_id uuid, area text) language sql stable set search_path = '' as $$
  select g.user_id, a from (select distinct x.user_id from ops.work_role_grant x where x.tenant_id = p_tenant and x.ended_at is null) g cross join unnest(array['ORDERS', 'DUTY', 'SETTLEMENTS', 'ZONES', 'INDUSTRY', 'YEAR', 'ORIGIN', 'COST']) a
  where ops.fn_work_level(p_tenant, g.user_id, a) = 3
$$;
select pg_temp.splice('ops.fn_approval_tell(uuid)', 'v_lines text[]; v_told uuid[];', 'v_lines text[]; v_told uuid[]; v_new text[]; r record;');
select pg_temp.splice('ops.fn_approval_tell(uuid)', $a$      select array_agg(w.label || ' · ' || (current_date - w.since::date) order by w.since) into v_lines from new n$a$, $b$      select array_agg(w.label || ' · ' || (current_date - w.since::date) order by w.since), array_agg(ops.fn_kind_area(w.kind) order by w.since) into v_lines, v_new from new n$b$);
select pg_temp.splice('ops.fn_approval_tell(uuid)', $a$'/approvals');
    end if;$a$, $b$'/approvals');
      for r in select a.user_id, array_agg(l.line order by l.nr) as lines from ops.fn_role_approvers(p_tenant) a join unnest(v_lines, v_new) with ordinality l (line, area, nr) on l.area = a.area where a.user_id <> all (v_people) group by a.user_id loop
        v_told := cst.fn_tell(p_tenant, array[r.user_id], case v_step when 'REMINDER' then 'Approvals that wait' else 'Approvals that wait too long' end,
          array_to_string(r.lines[1:10], E'\n') || case when cardinality(r.lines) > 10 then E'\n+ ' || cardinality(r.lines) - 10 else '' end, '/approvals');
      end loop;
    end if;$b$);

-- 5. A guarantee is released, reversed, given back or replaced by two people ---------------------------------------------------------------------------------------
create table cst.guarantee_request (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  guarantee_id uuid not null references cst.guarantee (id),
  move jsonb not null,
  status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REFUSED', 'TAKEN_BACK')),
  note text check (length(note) <= 2000),
  prepared_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  check ((status = 'PROPOSED') = (decided_at is null))
);
comment on table cst.guarantee_request is '[Releases of guarantees that wait|Customs|status|status,note,created_at] A release, reversal, return or replacement of a guarantee as one person entered it. It counts when another person approved it.';
create index ix_guarantee_request_guarantee on cst.guarantee_request (guarantee_id);
create unique index ux_guarantee_request_open on cst.guarantee_request (tenant_id, guarantee_id) where status = 'PROPOSED';

do $$ begin
  execute replace(replace(pg_get_functiondef('public.fn_rcv_guarantee_move_save(jsonb)'::regprocedure), 'FUNCTION public.fn_rcv_guarantee_move_save(p jsonb)', 'FUNCTION cst.fn_guarantee_move(v_t uuid, p jsonb)'), 'declare v_t uuid := cst.fn_manager_tenant(); g cst.guarantee;', 'declare g cst.guarantee;');
  if (select prosrc from pg_proc where oid = 'cst.fn_guarantee_move(uuid, jsonb)'::regprocedure) ~ 'fn_manager_tenant' then raise exception 'The movement of a guarantee is not as expected'; end if;
end $$;
alter function cst.fn_guarantee_move(uuid, jsonb) security invoker;
create or replace function public.fn_rcv_guarantee_move_save(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE'); v_g uuid := nullif(p ->> 'guarantee_id', '')::uuid;
begin
  if exists (select 1 from cst.guarantee_request r where r.guarantee_id = v_g and r.tenant_id = v_t and r.status = 'PROPOSED') then raise exception 'A change of this guarantee waits for a second person. Decide about it first.'; end if;
  if p ->> 'kind' not in ('RELEASE', 'REVERSAL', 'CANCEL', 'REPLACE') or not coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true) then perform cst.fn_guarantee_move(v_t, p); return; end if;
  -- tried and taken back at once: what cannot be done is refused now, not only when it is approved
  begin
    perform cst.fn_guarantee_move(v_t, p);
    raise exception using errcode = 'BKDRY';
  exception when sqlstate 'BKDRY' then null;
  end;
  insert into cst.guarantee_request (tenant_id, guarantee_id, move) values (v_t, v_g, p);
end $$;
create function public.fn_rcv_guarantee_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; r cst.guarantee_request; act text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000);
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', ops.fn_step_level(p ->> 'action'));
  select * into r from cst.guarantee_request x where x.id = nullif(p ->> 'id', '')::uuid and x.tenant_id = v_t for update;
  if r.id is null then raise exception 'This change of a guarantee was not found'; end if;
  if r.status <> 'PROPOSED' then raise exception 'This was decided already'; end if;
  if act = 'APPROVE' then
    perform cst.fn_two_people(v_t, r.prepared_by);
    perform cst.fn_guarantee_move(v_t, r.move);
  elsif act = 'REFUSE' then if v_note is null then raise exception 'Enter the reason'; end if;
  elsif act = 'TAKE_BACK' then if r.prepared_by is distinct from auth.uid() then raise exception 'Only the person who prepared it takes it back' using errcode = '42501'; end if;
  else raise exception 'Unknown step'; end if;
  update cst.guarantee_request set status = case act when 'APPROVE' then 'APPROVED' when 'REFUSE' then 'REFUSED' else 'TAKEN_BACK' end, note = v_note, decided_by = auth.uid(), decided_at = now() where id = r.id;
end $$;
revoke all on function public.fn_rcv_guarantee_step(jsonb) from public, anon;
grant execute on function public.fn_rcv_guarantee_step(jsonb) to authenticated;
select pg_temp.splice('ops.fn_waiting(uuid)', $a$    union all select 'CUSTOMS', 'OBLIGATION',$a$, $b$    union all select 'CUSTOMS', 'GUARANTEE', q.id::text, concat_ws(' · ', g.guarantee_no, q.move ->> 'kind', q.move ->> 'reference'), nullif(q.move ->> 'amount', '')::numeric, g.currency, q.prepared_by, q.created_at, '/customs/claims', 'APPROVE', 'REFUSE'
      from cst.guarantee_request q join cst.guarantee g on g.id = q.guarantee_id where q.tenant_id = p_tenant and q.status = 'PROPOSED'
    union all select 'CUSTOMS', 'OBLIGATION',$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$    when 'OBLIGATION' then$a$, $b$    when 'GUARANTEE' then perform public.fn_rcv_guarantee_step(v_step);
    when 'OBLIGATION' then$b$);
select pg_temp.splice('public.fn_rcv_home()', $a$'papers', cst.fn_papers(g.id),$a$, $b$'papers', cst.fn_papers(g.id),
        'waits', (select jsonb_build_object('id', q.id, 'kind', q.move ->> 'kind', 'amount', nullif(q.move ->> 'amount', '')::numeric, 'reference', q.move ->> 'reference', 'mine', q.prepared_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = q.prepared_by)) from cst.guarantee_request q where q.guarantee_id = g.id and q.status = 'PROPOSED'),$b$);

-- 6. Whoever opens a closed period again does not close it alone -----------------------------------------------------------------------------------------------
select pg_temp.splice('public.fn_zone_period_reopen(uuid, text)', $a$set status = 'OPEN', closed_by = null,$a$, $b$set status = 'OPEN', prepared_by = auth.uid(), closed_by = null,$b$);
select pg_temp.splice('public.fn_fyr_close(uuid, boolean, text)', $a$    perform cst.fn_two_people(v_t, coalesce(r.prepared_by, y.created_by));$a$, $b$    perform cst.fn_two_people(v_t, coalesce(r.prepared_by, y.created_by));
    perform cst.fn_two_people(v_t, (select e.created_by from cst.fiscal_event e where e.year_id = y.id and e.what = 'YEAR_REOPENED' order by e.id desc limit 1));$b$);
select pg_temp.splice('public.fn_fyr_period_lock(bigint, boolean, text)', $a$  if not p_lock and nullif$a$, $b$  if p_lock then perform cst.fn_two_people(v_t, (select e.created_by from cst.fiscal_event e where e.year_id = z.year_id and e.what = 'PERIOD_REOPENED' and e.kind = z.kind and e.starts_on = z.starts_on order by e.id desc limit 1)); end if;
  if not p_lock and nullif$b$);
select pg_temp.splice('public.fn_rcv_setting_save(boolean)', $a$  insert into cst.compliance_setting$a$, $b$  if not coalesce(p_two_people, true) and exists (select 1 from ops.fn_role_approvers(v_t)) then raise exception 'A person with a work role can approve here, so every approval keeps its second person'; end if;
  insert into cst.compliance_setting$b$);

-- 7. The page WORK ROLES ----------------------------------------------------------------------------------------------------------------------------------------
create function public.fn_my_work() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(a, l), '{}') from (select a, ops.fn_work_level(public.current_tenant_id(), public.fn_me(), a) as l from unnest(array['ORDERS', 'SHIPMENTS', 'DUTY', 'SETTLEMENTS', 'QUALITY', 'ZONES', 'INDUSTRY', 'YEAR', 'ORIGIN', 'COST', 'OVERVIEW']) a) x where l > 0
$$;
create function ops.fn_roles_tenant() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if public.current_tenant_id() is null or not public.fn_is_manager() then raise exception 'Only a manager gives and takes away work roles' using errcode = '42501'; end if;
  return public.current_tenant_id();
end $$;
create function public.fn_work_roles() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := ops.fn_roles_tenant();
begin
  return jsonb_build_object(
    'roles', (select jsonb_agg(jsonb_build_object('code', r.code, 'looks_only', r.looks_only, 'needs_last_day', r.needs_last_day,
        'rights', (select coalesce(jsonb_object_agg(s.area, jsonb_build_object('level', coalesce(s.own, s.std, 'NONE'), 'standard', coalesce(s.std, 'NONE'))), '{}') from (select w.area, max(w.level) filter (where w.tenant_id is null) as std, max(w.level) filter (where w.tenant_id = v_t) as own
            from ops.work_right w where w.role_code = r.code and (w.tenant_id is null or w.tenant_id = v_t) group by w.area) s)) order by r.sort) from ops.work_role r),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name, u.id), '[]') from public.users u where u.tenant_id = v_t and u.portal_role = 'stakeholder_user' and u.is_active and u.removed_at is null and u.role <> 'EXTERNAL'),
    'grants', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'role', g.role_code, 'name', u.full_name, 'first_day', g.first_day, 'last_day', g.last_day, 'note', g.note, 'by', (select b.full_name from public.users b where b.id = g.created_by), 'ended_on', g.ended_at::date, 'ended_why', g.ended_why,
        'state', case when g.ended_at is not null then 'ENDED' when g.last_day < current_date then 'OVER' when g.first_day > current_date then 'COMING' when not (u.is_active and u.removed_at is null and u.portal_role = 'stakeholder_user' and u.tenant_id = v_t) then 'OFF' else 'NOW' end)
        order by g.ended_at is not null, u.full_name, g.first_day desc, g.id), '[]') from ops.work_role_grant g join public.users u on u.id = g.user_id where g.tenant_id = v_t));
end $$;
create function public.fn_work_role_give(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := ops.fn_roles_tenant(); v_user uuid := nullif(p ->> 'user_id', '')::uuid; r ops.work_role; v_first date := coalesce(nullif(p ->> 'first_day', '')::date, current_date); v_last date := nullif(p ->> 'last_day', '')::date; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('ops.work_role_grant ' || v_t, 0));
  select * into r from ops.work_role where code = p ->> 'role';
  if r.code is null then raise exception 'Choose a work role'; end if;
  if v_user is null or not exists (select 1 from public.users u where u.id = v_user and u.tenant_id = v_t and u.portal_role = 'stakeholder_user' and u.is_active and u.removed_at is null and u.role <> 'EXTERNAL') then raise exception 'Choose an internal user of this organization. Managers have every right already.'; end if;
  if v_first < current_date then raise exception 'The first day lies in the past'; end if;
  if v_last < v_first then raise exception 'The last day lies before the first day'; end if;
  if r.needs_last_day and v_last is null then raise exception 'An external reviewer gets the role until a last day'; end if;
  if r.needs_last_day and v_last > v_first + 366 then raise exception 'An external reviewer gets the role for one year at most'; end if;
  if exists (select 1 from ops.work_role_grant g where g.tenant_id = v_t and g.user_id = v_user and g.role_code = r.code and g.ended_at is null and g.first_day <= coalesce(v_last, 'infinity') and coalesce(g.last_day, 'infinity') >= v_first) then raise exception 'This person has this role in these days already'; end if;
  insert into ops.work_role_grant (tenant_id, user_id, role_code, first_day, last_day, note) values (v_t, v_user, r.code, v_first, v_last, left(nullif(trim(p ->> 'note'), ''), 500)) returning id into v_id;
  -- somebody else can approve now, so nobody approves the own work any more
  update cst.compliance_setting set two_people = true, updated_at = now() where tenant_id = v_t and not two_people and exists (select 1 from ops.fn_role_approvers(v_t));
  perform cst.fn_tell(v_t, array[v_user], 'You have a new work role', concat_ws(' · ', v_first, v_last), '/approvals');
  return v_id;
end $$;
create function public.fn_work_role_end(p_id uuid, p_why text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := ops.fn_roles_tenant(); g ops.work_role_grant;
begin
  select * into g from ops.work_role_grant x where x.id = p_id and x.tenant_id = v_t for update;
  if g.id is null then raise exception 'This work role was not found'; end if;
  if g.ended_at is not null or g.last_day < current_date then raise exception 'This work role has ended already'; end if;
  if nullif(trim(p_why), '') is null then raise exception 'Enter the reason'; end if;
  update ops.work_role_grant set ended_at = now(), ended_by = auth.uid(), ended_why = left(trim(p_why), 500) where id = g.id;
end $$;
create function public.fn_work_right_save(p_role text, p_area text, p_level text) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := ops.fn_roles_tenant(); r ops.work_role;
begin
  select * into r from ops.work_role where code = p_role;
  if r.code is null then raise exception 'Choose a work role'; end if;
  if r.looks_only and p_level in ('PREPARE', 'APPROVE') then raise exception 'This work role only looks. It never prepares or approves.'; end if;
  if coalesce((select s.level from ops.work_right s where s.tenant_id is null and s.role_code = r.code and s.area = p_area), 'NONE') = p_level then
    delete from ops.work_right w where w.tenant_id = v_t and w.role_code = r.code and w.area = p_area;
  else
    insert into ops.work_right (tenant_id, role_code, area, level) values (v_t, r.code, p_area, p_level) on conflict (tenant_id, role_code, area) do update set level = excluded.level, updated_by = auth.uid(), updated_at = now();
  end if;
  update cst.compliance_setting set two_people = true, updated_at = now() where tenant_id = v_t and not two_people and exists (select 1 from ops.fn_role_approvers(v_t));
exception when check_violation or not_null_violation then raise exception 'Choose the area and how far the role goes';
end $$;
do $$
declare f text;
begin
  foreach f in array array['fn_my_work()', 'fn_work_roles()', 'fn_work_role_give(jsonb)', 'fn_work_role_end(uuid, text)', 'fn_work_right_save(text, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['ops.fn_work_level(uuid, uuid, text)', 'ops.fn_may(text, text)', 'ops.fn_step_level(text)', 'cst.fn_work_tenant(text, text, text)', 'cst.fn_paper_area(text)', 'ops.fn_kind_area(text)', 'ops.fn_role_approvers(uuid)', 'ops.fn_roles_tenant()', 'cst.fn_guarantee_move(uuid, jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- 8. Who reads the tables, and the history ------------------------------------------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['ops.work_role', 'ops.work_right', 'ops.work_role_grant', 'cst.guarantee_request'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy tenant_read on %s for select to authenticated using (%s)', t, case t when 'ops.work_role' then 'true' else case t when 'ops.work_right' then 'tenant_id is null or ' else '' end
      || '(select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[]))' end);
    perform audit.fn_attach(t::regclass, '{}');
  end loop;
end $$;
create policy "modules of the person" on cst.guarantee_request as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));

drop function cst.fn_lcm_tenant(), cst.fn_ica_tenant(), cst.fn_ida_tenant(), cst.fn_qiz_tenant(), cst.fn_machine_tenant();

select public.fn_app_change_note('Approvals', 'The page APPROVALS (/approvals) has the tab WORK ROLES for managers. A manager gives internal users a work role: customs manager, customs specialist, shipping coordinator, purchasing officer, warehouse manager, manufacturing engineer, quality manager, industrial compliance officer, finance accountant, finance manager, internal auditor or external reviewer. Each role sees, prepares or approves in its areas, and each organization can change how far a role goes. The customs pages open for these people, and nobody approves the own work.');
select public.fn_app_change_note('Customs', 'Giving back, reversing, cancelling or replacing a customs guarantee on GUARANTEES & CLAIMS (/customs/claims) waits for a second person, who approves it on /approvals. Whoever opens a closed period, year or zone period again cannot close it alone.');
