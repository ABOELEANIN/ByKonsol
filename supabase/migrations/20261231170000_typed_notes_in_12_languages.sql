-- What people type in the customs and transport modules, and the texts of their lists, in 12 languages (owner, 1 Jan 2027: "check the
-- whole app for what is missing translation"): notes, reasons, conditions, what a law says, what an authority still has to confirm.
-- They go the way of typed texts: docs/adr/0013-typed-texts-in-12-languages.md. The stored texts stay as they are.
set local lock_timeout = '3s';

-- 1. The register of fields that are kept in 12 languages. A field that is there already keeps its line.
do $do$
declare
  d text := pg_get_functiondef('public.text_fields()'::regprocedure);
  a text := '(''cst.acid'', ''remark'', ''keep'', ''tenant_id'', null)';
  v_new text; v_tables text[];
begin
  if position(a in d) = 0 then raise exception 'public.text_fields is not the version this migration expects'; end if;
  select string_agg(format('(%L, %L, ''keep'', %L, null)', l.tbl, f.fld, l.scope), E',\n    ' order by l.tbl, f.fld), array_agg(distinct l.tbl)
    into v_new, v_tables
    from (values
      ('core.org_role_type', null, 'label_en'),
      ('core.tax_id_formats', null, 'label_en'),
      ('cst.charge_rule', 'tenant_id', 'basis,decided_why'),
      ('cst.claim', 'tenant_id', 'note'),
      ('cst.claim_event', 'tenant_id', 'note'),
      ('cst.claim_file', 'tenant_id', 'removed_why'),
      ('cst.component_certificate', 'tenant_id', 'note,reason'),
      ('cst.cost_adjustment', 'tenant_id', 'reason'),
      ('cst.cost_adjustment_event', 'tenant_id', 'note'),
      ('cst.cost_adjustment_lot', 'tenant_id', 'by_hand_why'),
      ('cst.cost_adjustment_part', 'tenant_id', 'basis'),
      ('cst.custody_count', 'tenant_id', 'reason'),
      ('cst.custody_period', 'tenant_id', 'note'),
      ('cst.customs_file', 'tenant_id', 'purpose'),
      ('cst.customs_file_event', 'tenant_id', 'note'),
      ('cst.customs_file_item', 'tenant_id', 'note'),
      ('cst.declaration_correction', 'tenant_id', 'answer_note,reason'),
      ('cst.declaration_place_change', 'tenant_id', 'reason'),
      ('cst.evidence_gap', null, 'authority,effect,note,what'),
      ('cst.export_receipt', 'tenant_id', 'note'),
      ('cst.exposure_answer', 'tenant_id', 'decided_why,reason'),
      ('cst.file_fit', null, 'purpose'),
      ('cst.file_lot', 'tenant_id', 'description'),
      ('cst.file_move', 'tenant_id', 'note'),
      ('cst.fiscal_event', 'tenant_id', 'note'),
      ('cst.fiscal_year', 'tenant_id', 'note'),
      ('cst.fx_entry', 'tenant_id', 'note'),
      ('cst.fx_rate', 'tenant_id', 'decided_why'),
      ('cst.fx_rule', 'tenant_id', 'basis,decided_why'),
      ('cst.guarantee', 'tenant_id', 'note'),
      ('cst.guarantee_move', 'tenant_id', 'note'),
      ('cst.guarantee_request', 'tenant_id', 'note'),
      ('cst.ida_content', 'tenant_id', 'note,reason'),
      ('cst.ida_content_line', 'tenant_id', 'left_out_why'),
      ('cst.ida_licence', 'tenant_id', 'conditions,reason'),
      ('cst.ida_need', 'tenant_id', 'conditions,note,reason'),
      ('cst.ida_take_move', 'tenant_id', 'note'),
      ('cst.machine_extension', 'tenant_id', 'note,undone_why'),
      ('cst.machine_move', 'tenant_id', 'note'),
      ('cst.machine_payment', 'tenant_id', 'undone_why'),
      ('cst.machine_stay', 'tenant_id', 'note,removed_why'),
      ('cst.making_move', 'tenant_id', 'reason'),
      ('cst.making_order', 'tenant_id', 'note,reason'),
      ('cst.netting_rule', null, 'basis'),
      ('cst.norm', 'tenant_id', 'conditions,note,reason'),
      ('cst.norm_dispute_event', 'tenant_id', 'note'),
      ('cst.norm_line', 'tenant_id', 'note'),
      ('cst.obligation_move', 'tenant_id', 'decided_why,note'),
      ('cst.obligation_treatment', 'tenant_id', 'basis'),
      ('cst.order_share', 'tenant_id', 'basis,decided_why'),
      ('cst.origin_proof', 'tenant_id', 'note,reason'),
      ('cst.paper', 'tenant_id', 'removed_why'),
      ('cst.place_setting', 'tenant_id', 'note'),
      ('cst.qiz_check', 'tenant_id', 'basis'),
      ('cst.qiz_entry', 'tenant_id', 'description'),
      ('cst.qiz_facility', 'tenant_id', 'note'),
      ('cst.qiz_period', 'tenant_id', 'note'),
      ('cst.qiz_rule', null, 'note'),
      ('cst.quality_rejection', 'tenant_id', 'note,reason'),
      ('cst.refused_goods_rule', null, 'basis'),
      ('cst.reg_source', null, 'article,authority,basis,date_convention,exceptions,formula,jurisdiction,note,official_title,organization_type,product_category,regulation,says,source_document'),
      ('cst.reg_source_version', null, 'why'),
      ('cst.regime_move', 'tenant_id', 'note,reason'),
      ('cst.regime_pair', null, 'why'),
      ('cst.rejection_settlement', 'tenant_id', 'note'),
      ('cst.rule_exception', 'tenant_id', 'legal_basis,reason'),
      ('cst.rule_exception_event', 'tenant_id', 'note'),
      ('cst.settlement_event', 'tenant_id', 'note'),
      ('cst.settlement_payment', 'tenant_id', 'undone_why'),
      ('cst.support_programme', null, 'conditions,name'),
      ('cst.trademark', 'tenant_id', 'note'),
      ('cst.valuation_rule', null, 'note'),
      ('cst.year_job', 'tenant_id', 'note'),
      ('cst.yearly_report', 'tenant_id', 'note'),
      ('cst.yearly_step', 'tenant_id', 'note,undone_why'),
      ('cst.zone_licence', 'tenant_id', 'note'),
      ('cst.zone_move', 'tenant_id', 'reason'),
      ('cst.zone_order', 'tenant_id', 'note,reason'),
      ('goods_services.cost_run', 'organization_uid', 'note'),
      ('goods_services.custody_release', 'organization_uid', 'note'),
      ('goods_services.landed_charge', 'organization_uid', 'note'),
      ('goods_services.lot_origin_history', 'organization_uid', 'reason'),
      ('goods_services.organization_duty_override', 'organization_uid', 'reason'),
      ('goods_services.origin_rule', null, 'condition,requirement,source'),
      ('goods_services.origin_scheme', null, 'name_en'),
      ('goods_services.recipe_approval', 'organization_uid', 'note'),
      ('goods_services.recipe_line_formula', 'organization_uid', 'note'),
      ('goods_services.recipe_line_rule', 'organization_uid', 'note'),
      ('goods_services.scheme_loss_treatment', 'organization_uid', 'note'),
      ('goods_services.stock_move', 'organization_uid', 'note'),
      ('md.icr', null, 'svc_name'),
      ('ops.approval_decision', 'tenant_id', 'note'),
      ('ops.approval_handover', 'tenant_id', 'note'),
      ('ops.booking', 'tenant_id', 'note,remark'),
      ('ops.booking_bill', 'tenant_id', 'note'),
      ('ops.contract', 'tenant_id', 'note'),
      ('ops.load_plan', 'tenant_id', 'note,reason'),
      ('ops.movement_incident', 'tenant_id', 'held_because,reason'),
      ('ops.order_class', 'tenant_id', 'decided_why'),
      ('ops.order_confirmation', 'tenant_id', 'note,withdrawn_why'),
      ('ops.provider_cost', null, 'description'),
      ('ops.provider_invoice', 'tenant_id', 'note'),
      ('ops.provider_invoice_line', null, 'description'),
      ('ops.provider_job', 'tenant_id', 'asked_note,own_note,reason'),
      ('ops.provider_job_event', null, 'note,undone_why'),
      ('ops.provider_payment', null, 'undone_why'),
      ('ops.provider_trip', null, 'note'),
      ('ops.provider_vehicle', null, 'note'),
      ('ops.service_bill', 'tenant_id', 'reason'),
      ('ops.service_bill_event', 'tenant_id', 'note'),
      ('ops.shipment_file_event', 'tenant_id', 'note'),
      ('ops.shipment_line_event', 'tenant_id', 'note'),
      ('ops.tender_comparison', 'tenant_id', 'note,reason'),
      ('ops.warehouse_work', 'tenant_id', 'note,reopened_why'),
      ('ops.work_role_grant', 'tenant_id', 'ended_why,note'),
      ('public.aim_legal_registry', null, 'issuing_body,note'),
      ('public.aim_sources', null, 'notes'),
      ('public.mdx_tables', 'tenant_id', 'descr')) l(tbl, scope, fields), unnest(string_to_array(l.fields, ',')) f(fld)
   where not exists (select 1 from public.text_fields() x where x.tbl = l.tbl and x.fld = f.fld);
  execute replace(d, a, a || E',\n    ' || v_new);
  create temp table new_text_tables on commit drop as select unnest(v_tables) tbl;
end $do$;

-- 2. The triggers of these tables
do $do$
declare r record;
begin
  for r in select f.tbl, coalesce(max(f.scope), '') scope,
                  string_agg(quote_literal(f.fld || ':' || f.mode || ':' || coalesce(f.ar_fld, '')), ', ' order by f.fld) args,
                  string_agg(quote_ident(f.fld) || coalesce(', ' || quote_ident(f.ar_fld), ''), ', ' order by f.fld) cols,
                  string_agg(quote_literal(f.fld), ', ' order by f.fld) flds, string_agg(quote_ident(f.fld), ', ' order by f.fld) back
             from public.text_fields() f where f.tbl in (select t.tbl from new_text_tables t) group by f.tbl loop
    execute format('create or replace trigger trg_80_text_typed after insert or update of %s or delete on %s for each row execute function public.trg_text_typed(%L, %s)',
                   r.cols, r.tbl, r.scope, r.args);
    execute format('create or replace trigger trg_01_text_unchanged before update of %s on %s for each row execute function public.trg_text_unchanged(%s)', r.back, r.tbl, r.flds);
  end loop;
end $do$;

-- 3. What is there already: the job asks for the translations, each text once
do $do$
declare r record; v_pk text;
begin
  for r in select f.* from public.text_fields() f where f.mode = 'keep' and f.tbl in (select t.tbl from new_text_tables t)
            and not exists (select 1 from public.record_texts x where x.tbl = f.tbl and x.fld = f.fld) loop
    select string_agg(format('%L, m.%I', a.attname, a.attname), ', ') into v_pk
      from pg_index x join pg_attribute a on a.attrelid = x.indrelid and a.attnum = any (x.indkey) where x.indrelid = r.tbl::regclass and x.indisprimary;
    execute format('insert into public.record_texts (tbl, pk, fld, mode, base, typed, lang, state, tenant_id)
      select %L, jsonb_build_object(%s), %L, ''keep'', btrim(m.%I), btrim(m.%I), case when public.fn_text_script_lang(btrim(m.%I), ''en'') is null then ''en'' end,
             ''waiting'', %s
        from %s m where public.fn_text_wanted(btrim(m.%I)) on conflict (tbl, pk, fld) do nothing',
      r.tbl, v_pk, r.fld, r.fld, r.fld, r.fld,
      case r.scope when 'tenant_id' then 'm.tenant_id'
                   when 'organization_uid' then '(select l.tenant_id from core.org_tenant_link l where l.org_uid = m.organization_uid limit 1)' else 'null' end,
      r.tbl, r.fld);
  end loop;
end $do$;

-- 4. The sections and chapters of the list of HS codes: a few words on many thousand rows, so they go where the words of the screens are
insert into public.name_translations (en, kind, source)
select distinct on (lower(w)) w, 'ui', 'pending'
  from (select distinct unnest(array[btrim(section_name), btrim(chapter_name)]) w from md.hsc) x
 where public.fn_text_wanted(w) and length(w) <= 200
on conflict do nothing;
