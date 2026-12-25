-- Extra columns for 12 Master Data lists: payment terms (md.pay), payment modes (md.pym), payment references (md.prf), service codes (md.svc),
-- services (md.src), site types (md.sty), branch types (md.bty), location types (md.lty), external organization categories (md.pct),
-- department types (md.pdt), certificates of origin (md.coo) and flows (md.flw). Adds columns and fills empty cells, changes no existing value.
-- Sources: UN/CEFACT code list 4461 (UNECE_CODE); the texts of the agreements for VALIDITY, December 2026: empty = not found at the source.
set local lock_timeout = '3s';

-- 1. The columns: list, column after which they stand, name, type, linked list, explanation
create temp table new_col (i serial, tbl text, after text, n text, t text, ref text, c text) on commit drop;
insert into new_col (tbl, after, n, t, ref, c) values
  ('pay', 'DESCRIPTION_KO', 'SHORT_NAME', 'text', null, 'Short name built from the two instalments by trigger zz_pay_figures: do not type here.'),
  ('pay', 'DESCRIPTION_KO', 'PAYMENTS', 'number', null, 'Number of instalments, 1 or 2. Kept by trigger zz_pay_figures.'),
  ('pay', 'DESCRIPTION_KO', 'ADVANCE_PCT', 'number', null, 'Percentage paid with the order or proforma invoice, before production. Kept by trigger zz_pay_figures.'),
  ('pay', 'DESCRIPTION_KO', 'BEFORE_SHIPMENT_PCT', 'number', null, 'Percentage paid before the goods leave, the advance included. Kept by trigger zz_pay_figures.'),
  ('pay', 'DESCRIPTION_KO', 'CREDIT_PCT', 'number', null, 'Percentage paid some days after its reference date. Kept by trigger zz_pay_figures.'),
  ('pay', 'DESCRIPTION_KO', 'CREDIT_DAYS', 'number', null, 'Longest credit in days. Kept by trigger zz_pay_figures.'),
  ('pay', 'DESCRIPTION_KO', 'AVERAGE_DAYS', 'number', null, 'Average credit in days, weighted by percentage. Kept by trigger zz_pay_figures.'),
  ('pym', 'TYPICAL_USE', 'CATEGORY', 'text', null, 'Family of the payment mode.'),
  ('pym', 'TYPICAL_USE', 'PAID_WHEN', 'text', null, 'When the buyer pays, seen from the shipment.'),
  ('pym', 'TYPICAL_USE', 'BANK_INVOLVED', 'yesno', null, 'Yes = a bank handles documents or gives an undertaking, not only the transfer of the money.'),
  ('pym', 'TYPICAL_USE', 'BANK_PROMISE', 'yesno', null, 'Yes = a bank itself promises to pay when the conditions are met.'),
  ('pym', 'TYPICAL_USE', 'SELLER_RISK', 'text', null, 'Risk for the seller of not being paid: Low, Medium or High. General guide.'),
  ('pym', 'TYPICAL_USE', 'BUYER_RISK', 'text', null, 'Risk for the buyer of paying without receiving good goods: Low, Medium or High. General guide.'),
  ('pym', 'TYPICAL_USE', 'ICC_RULES', 'text', null, 'Rules of the International Chamber of Commerce that normally apply.'),
  ('pym', 'TYPICAL_USE', 'UNECE_CODE', 'text', null, 'Payment means code for electronic invoices (UN/CEFACT 4461). Empty = the list has no code that fits.'),
  ('prf', 'EVENT', 'DESCRIPTION', 'text', null, 'What the reference means for the date of the payment.'),
  ('prf', 'EVENT', 'PHASE', 'text', null, 'Part of the order in which the event falls.'),
  ('prf', 'EVENT', 'STEP_NO', 'number', null, 'Order of the events from the order to the delivery.'),
  ('prf', 'EVENT', 'DOC_CODE', 'text', 'DOC', 'Document that proves the date (md.doc.doc_code).'),
  ('prf', 'EVENT', 'ISSUED_BY', 'text', null, 'Who issues the document or gives the notice.'),
  ('svc', 'SVC_NAME_KO', 'DESCRIPTION', 'text', null, 'What the charge pays for.'),
  ('svc', 'SVC_NAME_KO', 'FLOWS', 'text', null, 'Flows in which the service is charged, as in the Incoterm cost rules (md.icr).'),
  ('svc', 'SVC_NAME_KO', 'STAGE', 'text', null, 'Part of the journey to which the charge belongs.'),
  ('svc', 'SVC_NAME_KO', 'PAID_TO', 'text', null, 'Who usually sends the bill.'),
  ('svc', 'SVC_NAME_KO', 'GROWS_WITH_TIME', 'yesno', null, 'Yes = the amount grows with every day of delay.'),
  ('src', 'SRC_NAME_KO', 'DESCRIPTION', 'text', null, 'Which services belong to the group.'),
  ('src', 'SRC_NAME_KO', 'ROUTE_STEP', 'number', null, 'Place on the route from the seller to the buyer. Empty = not tied to the route.'),
  ('sty', 'STY_NAME_KO', 'DESCRIPTION', 'text', null, 'What kind of place it is.'),
  ('sty', 'STY_NAME_KO', 'SITE_GROUP', 'text', null, 'Family of the site type.'),
  ('sty', 'STY_NAME_KO', 'OPERATIONAL', 'yesno', null, 'Yes = goods are made, kept or moved there. No = office.'),
  ('sty', 'STY_NAME_KO', 'CUSTOMS_CONTROL', 'yesno', null, 'Yes = goods there are normally under customs control.'),
  ('sty', 'STY_NAME_KO', 'STORES_GOODS', 'yesno', null, 'Yes = goods are normally kept there.'),
  ('bty', 'BTY_NAME_KO', 'DESCRIPTION', 'text', null, 'What the branch does.'),
  ('bty', 'BTY_NAME_KO', 'SITE_GROUP', 'text', null, 'Family of the branch type, the same words as in the site types.'),
  ('bty', 'BTY_NAME_KO', 'STY_CODE', 'text', 'STY', 'Site type of such a branch (md.sty.sty_code).'),
  ('lty', 'LEVEL', 'DESCRIPTION', 'text', null, 'What the place inside a site is for.'),
  ('lty', 'LEVEL', 'PARENT_LTY', 'text', 'LTY', 'Location type in which it lies (md.lty.lty_code).'),
  ('lty', 'LEVEL', 'STORES_GOODS', 'yesno', null, 'Yes = goods are put away there. No = goods only pass, or it is a division of the site.'),
  ('lty', 'LEVEL', 'EXAMPLE_CODE', 'text', null, 'Example of a location code.'),
  ('pct', 'PRT_TYPE', 'DESCRIPTION', 'text', null, 'What the organization does.'),
  ('pct', 'PRT_TYPE', 'ORG_TYPE', 'text', 'PTY', 'Usual organization type (core.org_type.code). Empty = several are possible.'),
  ('pct', 'PRT_TYPE', 'FLOWS', 'text', null, 'Flows in which such an organization takes part.'),
  ('pdt', 'PDT_NAME_KO', 'DESCRIPTION', 'text', null, 'What the department does.'),
  ('pdt', 'PDT_NAME_KO', 'AREA', 'text', null, 'Family of the department.'),
  ('pdt', 'PDT_NAME_KO', 'CONTACT_FOR', 'text', null, 'When to contact this department.'),
  ('coo', 'ISSUING_BODY', 'SELF_CERTIFIED', 'yesno', null, 'Yes = the exporter, producer, importer or supplier makes out the proof. No = an authority or chamber issues it.'),
  ('coo', 'ISSUING_BODY', 'VALIDITY', 'text', null, 'How long the proof can be used after its date. Empty = not confirmed at the source.'),
  ('coo', 'ISSUING_BODY', 'TRADE_BLOC', 'text', null, 'Trade blocs (as in TRADE_BLOCS of the countries) and single country codes, separated by commas. Fills MEMBERS.'),
  ('coo', 'ISSUING_BODY', 'MEMBERS', 'text', null, 'ISO codes of the countries of TRADE_BLOC. Kept by triggers on md.coo and md.cnt: do not type here.'),
  ('coo', 'ISSUING_BODY', 'NOTES', 'text', null, 'What to know before using the proof.'),
  ('flw', 'FLW_NAME_KO', 'DESCRIPTION', 'text', null, 'What the flow is.'),
  ('flw', 'FLW_NAME_KO', 'STARTS_AT', 'text', null, 'Where the journey starts.'),
  ('flw', 'FLW_NAME_KO', 'ENDS_AT', 'text', null, 'Where the journey ends.'),
  ('flw', 'FLW_NAME_KO', 'ORDER_NAME', 'text', null, 'Order that starts the flow.');

do $do$
declare r record; v text := pg_get_viewdef('public.mdx_rows'::regclass); v_old text; v_add text;
begin
  for r in select * from new_col order by i loop
    execute format('alter table md.%I add column if not exists %I %s', r.tbl, lower(r.n), case r.t when 'number' then 'numeric' when 'yesno' then 'boolean' else 'text' end);
    execute format('comment on column md.%I.%I is %L', r.tbl, lower(r.n), r.c);
  end loop;
  -- A database built from the files has no rows in public.mdx_tables, so there the view gets the same columns here.
  if exists (select 1 from public.mdx_tables where code = 'PYM') then return; end if;
  for r in select tbl, after, string_agg(format(case t when 'yesno' then ', %L, case when %s then ''Y'' when not %s then ''N'' end' else ', %L, %s' end,
                    n, tbl || '.' || lower(n), tbl || '.' || lower(n)), '' order by i) a from new_col group by tbl, after loop
    v_old := format('%L, %s', r.after, r.tbl || '.' || lower(r.after));
    if position(v_old in v) = 0 then raise exception 'public.mdx_rows: % was not found', v_old; end if;
    v := replace(v, v_old, v_old || r.a);
  end loop;
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;

-- 2. Show them in the lists. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables t
   set cols = (select jsonb_agg(x.c order by x.o, x.i) from (
                 select e.c, e.o, 0 i from jsonb_array_elements(t.cols) with ordinality e(c, o)
                 union all
                 select jsonb_strip_nulls(jsonb_build_object('n', n.n, 't', n.t, 'ref', n.ref)), e.o, n.i
                   from new_col n join jsonb_array_elements(t.cols) with ordinality e(c, o) on e.c ->> 'n' = n.after
                  where n.tbl = lower(t.code)) x),
       updated_at = now()
 where lower(t.code) in (select tbl from new_col)
   and not exists (select 1 from new_col n where n.tbl = lower(t.code) and t.cols @> jsonb_build_array(jsonb_build_object('n', n.n)));

-- 3. Payment terms: the figures follow the two instalments by themselves, also for a term that is added later.
create or replace function md.fn_pay_part(p_mode text, p_ref text, p_days numeric, p_pct numeric) returns text
language sql immutable set search_path to 'pg_temp'
as $function$
  select trim_scale(p_pct) || '% ' || case
    when coalesce(p_days, 0) = 0 then case
      when p_ref in ('PIN', 'FPO', 'LPO') then 'in advance' when p_ref = 'RDY' then 'when the goods are ready' when p_ref = 'BOL' then 'against shipping documents'
      when p_ref = 'HOV' then 'on delivery' when p_ref = 'CIN' then 'on invoice' else 'at ' || p_ref end
    else trim_scale(p_days) || ' days after ' || case p_ref when 'PIN' then 'the proforma invoice' when 'FPO' then 'the order' when 'LPO' then 'the order'
      when 'RDY' then 'the goods are ready' when 'BOL' then 'shipment' when 'HOV' then 'delivery' when 'CIN' then 'invoice' else p_ref end end
    || case when p_mode like 'LC%' or p_mode in ('CLC', 'RLC', 'TLC', 'BBL', 'RCL') then ' by letter of credit' else '' end
$function$;
comment on function md.fn_pay_part(text, text, numeric, numeric) is 'One instalment of a payment term in words, for md.pay.short_name.';
revoke all on function md.fn_pay_part(text, text, numeric, numeric) from public, anon, authenticated;

create or replace function md.trg_pay_figures() returns trigger
language plpgsql security definer set search_path to 'md', 'pg_temp'
as $function$
declare two boolean := coalesce(new.s2_pct, 0) > 0; d1 numeric := coalesce(new.s1_days, 0); d2 numeric := coalesce(new.s2_days, 0);
  order_refs constant text[] := array['PIN', 'FPO', 'LPO'];
begin
  if new.s1_pct is null or new.s1_ref is null then
    new.short_name := null; new.payments := null; new.advance_pct := null; new.before_shipment_pct := null;
    new.credit_pct := null; new.credit_days := null; new.average_days := null;
    return new;
  end if;
  new.payments := 1 + two::int;
  new.short_name := md.fn_pay_part(new.s1_mode, new.s1_ref, d1, new.s1_pct) || case when two then ', ' || md.fn_pay_part(new.s2_mode, new.s2_ref, d2, new.s2_pct) else '' end;
  new.advance_pct := case when d1 = 0 and new.s1_ref = any (order_refs) then new.s1_pct else 0 end
                   + case when two and d2 = 0 and new.s2_ref = any (order_refs) then new.s2_pct else 0 end;
  new.before_shipment_pct := new.advance_pct + case when d1 = 0 and new.s1_ref = 'RDY' then new.s1_pct else 0 end
                   + case when two and d2 = 0 and new.s2_ref = 'RDY' then new.s2_pct else 0 end;
  new.credit_pct := case when d1 > 0 then new.s1_pct else 0 end + case when two and d2 > 0 then new.s2_pct else 0 end;
  new.credit_days := greatest(d1, case when two then d2 else 0 end);
  new.average_days := round((d1 * new.s1_pct + case when two then d2 * new.s2_pct else 0 end) / nullif(new.s1_pct + case when two then new.s2_pct else 0 end, 0), 1);
  return new;
end $function$;
comment on function md.trg_pay_figures() is 'Keeps the short name, percentages and days of a payment term (md.pay) equal to its two instalments.';
revoke all on function md.trg_pay_figures() from public, anon, authenticated;
create or replace trigger zz_pay_figures before insert or update on md.pay for each row execute function md.trg_pay_figures();
update md.pay set updated_at = now();

-- 4. Certificates of origin: MEMBERS follows TRADE_BLOC and the countries.
create or replace function md.fn_bloc_members(p_blocs text) returns text
language sql stable set search_path to 'pg_temp'
as $function$
  select string_agg(distinct n.cnt_code, ', ' order by n.cnt_code)
    from regexp_split_to_table(p_blocs, '\s*,\s*') b
    join md.cnt n on n.tenant_id = 'a1000000-0000-0000-0000-000000000001'
     and (n.cnt_code = b or b = any (regexp_split_to_array(n.trade_blocs, '\s*,\s*')))
$function$;
comment on function md.fn_bloc_members(text) is 'ISO codes of the countries of one or more trade blocs (md.cnt.trade_blocs) or country codes.';
revoke all on function md.fn_bloc_members(text) from public, anon, authenticated;

create or replace function md.trg_coo_members() returns trigger
language plpgsql security definer set search_path to 'md', 'pg_temp'
as $function$
begin
  if tg_table_name = 'coo' then
    new.members := md.fn_bloc_members(new.trade_bloc);
    return new;
  end if;
  update md.coo c set members = md.fn_bloc_members(c.trade_bloc), updated_at = now()
   where c.trade_bloc is not null and c.members is distinct from md.fn_bloc_members(c.trade_bloc);
  return null;
end $function$;
comment on function md.trg_coo_members() is 'Keeps md.coo.members equal to the countries of its trade blocs.';
revoke all on function md.trg_coo_members() from public, anon, authenticated;
create or replace trigger zz_coo_members before insert or update on md.coo for each row execute function md.trg_coo_members();
create or replace trigger zz_coo_members after insert or delete or update of trade_blocs, cnt_code on md.cnt
  for each statement execute function md.trg_coo_members();

-- 5. Values: empty cells only.
with v(k, category, paid_when, bank_involved, bank_promise, seller_risk, buyer_risk, icc_rules, unece_code) as (values
  ('ACH', 'Bank transfer', 'As agreed', false, false, 'Medium', 'Medium', null, '2'),
  ('AVL', 'Cheque, bill or note', 'After shipment', true, true, 'Low', 'Medium', null, '62'),
  ('BBL', 'Letter of credit', 'Against documents', true, true, 'Low', 'Medium', 'UCP 600', null),
  ('BDR', 'Cheque, bill or note', 'As agreed', false, true, 'Low', 'Medium', null, '21'),
  ('BGT', 'Guarantee', 'After shipment', true, true, 'Low', 'Medium', 'URDG 758', null),
  ('BOE', 'Cheque, bill or note', 'After shipment', true, false, 'Medium', 'Low', null, '70'),
  ('BPO', 'Trade finance', 'After shipment', true, true, 'Low', 'Medium', 'URBPO 750', null),
  ('CAD', 'Collection through banks', 'Against documents', true, false, 'Medium', 'Medium', 'URC 522', null),
  ('CBD', 'Cash', 'Before shipment', false, false, 'Low', 'High', null, null),
  ('CHQ', 'Cheque, bill or note', 'As agreed', false, false, 'High', 'Low', null, '20'),
  ('CIA', 'Cash', 'Before shipment', false, false, 'Low', 'High', null, null),
  ('CLC', 'Letter of credit', 'Against documents', true, true, 'Low', 'Medium', 'UCP 600', null),
  ('CNS', 'Credit account', 'After shipment', false, false, 'High', 'Low', null, null),
  ('COD', 'Cash', 'On delivery', false, false, 'Medium', 'Low', null, null),
  ('CRD', 'Card or online', 'As agreed', false, false, 'Medium', 'Low', null, '48'),
  ('CS', 'Cash', 'On delivery', false, false, 'Medium', 'Low', null, '10'),
  ('CTR', 'Countertrade', 'As agreed', false, false, 'High', 'Medium', null, null),
  ('CWO', 'Cash', 'Before shipment', false, false, 'Low', 'High', null, null),
  ('DAA', 'Collection through banks', 'After shipment', true, false, 'High', 'Low', 'URC 522', null),
  ('DC', 'Collection through banks', 'Against documents', true, false, 'Medium', 'Medium', 'URC 522', null),
  ('DDB', 'Bank transfer', 'As agreed', false, false, 'Medium', 'Low', null, '49'),
  ('DPY', 'Collection through banks', 'Against documents', true, false, 'Medium', 'Medium', 'URC 522', null),
  ('ECI', 'Guarantee', 'After shipment', false, false, 'Low', 'Low', null, null),
  ('ESC', 'Guarantee', 'As agreed', false, false, 'Low', 'Low', null, null),
  ('EWL', 'Card or online', 'As agreed', false, false, 'Medium', 'Medium', null, '68'),
  ('FCT', 'Trade finance', 'After shipment', false, false, 'Low', 'Low', null, null),
  ('FFT', 'Trade finance', 'After shipment', true, true, 'Low', 'Low', 'URF 800', null),
  ('IPN', 'Bank transfer', 'As agreed', false, false, 'Medium', 'Medium', null, '30'),
  ('LC', 'Letter of credit', 'Against documents', true, true, 'Low', 'Medium', 'UCP 600', null),
  ('LCS', 'Letter of credit', 'Against documents', true, true, 'Low', 'Medium', 'UCP 600', null),
  ('LCU', 'Letter of credit', 'After shipment', true, true, 'Low', 'Low', 'UCP 600', null),
  ('NET', 'Credit account', 'After shipment', false, false, 'Low', 'Low', null, '97'),
  ('OAC', 'Credit account', 'After shipment', false, false, 'High', 'Low', null, null),
  ('PNT', 'Cheque, bill or note', 'After shipment', false, false, 'High', 'Low', null, '60'),
  ('RCL', 'Letter of credit', 'Before shipment', true, true, 'Low', 'High', 'UCP 600', null),
  ('RLC', 'Letter of credit', 'Against documents', true, true, 'Low', 'Medium', 'UCP 600', null),
  ('SBL', 'Guarantee', 'After shipment', true, true, 'Low', 'Medium', 'ISP98 or UCP 600', null),
  ('SCF', 'Trade finance', 'After shipment', true, false, 'Low', 'Low', null, null),
  ('SEP', 'Bank transfer', 'As agreed', false, false, 'Medium', 'Medium', null, '58'),
  ('SWF', 'Bank transfer', 'As agreed', false, false, 'Medium', 'Medium', null, '30'),
  ('TLC', 'Letter of credit', 'Against documents', true, true, 'Low', 'Medium', 'UCP 600', null),
  ('VCD', 'Card or online', 'As agreed', false, false, 'Medium', 'Low', null, '48'),
  ('WT', 'Bank transfer', 'As agreed', false, false, 'Medium', 'Medium', null, '30')
)
update md.pym x set category = coalesce(x.category, v.category), paid_when = coalesce(x.paid_when, v.paid_when), bank_involved = coalesce(x.bank_involved, v.bank_involved), bank_promise = coalesce(x.bank_promise, v.bank_promise), seller_risk = coalesce(x.seller_risk, v.seller_risk), buyer_risk = coalesce(x.buyer_risk, v.buyer_risk), icc_rules = coalesce(x.icc_rules, v.icc_rules), unece_code = coalesce(x.unece_code, v.unece_code), updated_at = now()
  from v where x.pym_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, description, phase, step_no, doc_code, issued_by) as (values
  ('FPO', 'The days count from the date of the purchase order to a supplier abroad.', 'Order', 1, 'PO', 'Buyer'),
  ('LPO', 'The days count from the date of the purchase order to a local supplier.', 'Order', 1, 'PO', 'Buyer'),
  ('PIN', 'The days count from the date of the proforma invoice. The usual reference for an advance payment.', 'Order', 2, 'PI', 'Seller'),
  ('RDY', 'The days count from the day on which the supplier reports that the goods are ready to be collected.', 'Before shipment', 3, null, 'Seller'),
  ('CIN', 'The days count from the date of the final invoice. The usual reference for credit.', 'Shipment', 4, 'CI', 'Seller'),
  ('BOL', 'The days count from the shipment date on the bill of lading, which the carrier confirms.', 'Shipment', 5, 'BL', 'Carrier'),
  ('HOV', 'The days count from the day on which the buyer receives and accepts the goods.', 'Delivery', 6, 'DN', 'Seller or carrier')
)
update md.prf x set description = coalesce(x.description, v.description), phase = coalesce(x.phase, v.phase), step_no = coalesce(x.step_no, v.step_no), doc_code = coalesce(x.doc_code, v.doc_code), issued_by = coalesce(x.issued_by, v.issued_by), updated_at = now()
  from v where x.prf_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, description, stage, paid_to, grows_with_time) as (values
  ('ADMN', 'Administration fees that customs charges on the declaration.', 'Port of loading', 'Customs or authority', false),
  ('CRGX', 'Fee for sending the shipping documents through CargoX for the advance cargo information of Egypt.', 'Not tied to the route', 'CargoX', false),
  ('DCDZ', 'Work of the customs broker for the import declaration.', 'Port of discharge', 'Customs broker', false),
  ('DDEM', 'Charge of the shipping line when a full container stays in the port longer than the free days.', 'Port of discharge', 'Shipping line or agent', true),
  ('DDOR', 'Fee for the delivery order that releases the goods to the consignee.', 'Port of discharge', 'Shipping line or agent', false),
  ('DHND', 'Moving and handling the goods at the port of discharge.', 'Port of discharge', 'Port or terminal', false),
  ('dLOD', 'Loading the truck for a local transport.', 'Local transport', 'Warehouse or labour contractor', false),
  ('DPRT', 'Dues of the port at import.', 'Port of discharge', 'Port or terminal', false),
  ('DSTG', 'Storage in the port or terminal at import.', 'Port of discharge', 'Port or terminal', true),
  ('DTHC', 'Terminal handling of the container at the port of discharge.', 'Port of discharge', 'Shipping line or agent', false),
  ('DTOL', 'Road tolls between the port of discharge and the place of delivery.', 'Destination, after the port', 'Trucking company', false),
  ('dTRK', 'Truck for a local transport.', 'Local transport', 'Trucking company', false),
  ('DTRK', 'Truck from the port of discharge to the place of delivery.', 'Destination, after the port', 'Trucking company', false),
  ('dUNL', 'Unloading the truck after a local transport.', 'Local transport', 'Warehouse or labour contractor', false),
  ('ECDZ', 'Work of the customs broker for the export declaration.', 'Port of loading', 'Customs broker', false),
  ('eCOM', 'Commission of a logistics provider for an export shipment.', 'Not tied to the route', 'Freight forwarder', false),
  ('ECOO', 'Fee for issuing the certificate of origin.', 'Port of loading', 'Chamber or authority', false),
  ('eDOX', 'Documents of an export shipment sent by express courier.', 'Not tied to the route', 'Courier', false),
  ('eDTN', 'Charge of the shipping line when its container comes back later than the free days.', 'Not tied to the route', 'Shipping line or agent', true),
  ('EEDF', 'Contribution to the export development fund of Egypt.', 'Port of loading', 'Customs or authority', false),
  ('EFRT', 'Freight of the main journey of an export shipment, by sea, air or road.', 'Main journey', 'Carrier or freight forwarder', false),
  ('eFUL', 'Fuel surcharge of the express courier for an export shipment.', 'Not tied to the route', 'Courier', false),
  ('EHND', 'Moving and handling the goods at the port of loading.', 'Port of loading', 'Port or terminal', false),
  ('eMRK', 'Shipments of marketing material to customers abroad.', 'Not tied to the route', 'Courier', false),
  ('EPRT', 'Dues of the port at export.', 'Port of loading', 'Port or terminal', false),
  ('eSMP', 'Samples sent to customers abroad by express courier.', 'Not tied to the route', 'Courier', false),
  ('eSTG', 'Storage of export goods before the ship or plane leaves.', 'Not tied to the route', 'Port or terminal', true),
  ('ETHC', 'Terminal handling of the container at the port of loading.', 'Port of loading', 'Shipping line or agent', false),
  ('ETOL', 'Road tolls between the factory and the port of loading.', 'Origin, before the port', 'Trucking company', false),
  ('ETRK', 'Truck from the factory or warehouse to the port of loading.', 'Origin, before the port', 'Trucking company', false),
  ('HSPT', 'Hospitality for visitors and officials during an export shipment.', 'Not tied to the route', 'Several', false),
  ('iCOM', 'Commission of a logistics provider for an import shipment.', 'Not tied to the route', 'Freight forwarder', false),
  ('iDOX', 'Documents of an import shipment sent by express courier.', 'Not tied to the route', 'Courier', false),
  ('iFRT', 'Freight of the main journey of an import shipment, by sea, air or road.', 'Main journey', 'Carrier or freight forwarder', false),
  ('iFUL', 'Fuel surcharge of the express courier for an import shipment.', 'Not tied to the route', 'Courier', false),
  ('ILAC', 'Test of imported goods in an accredited laboratory (ILAC).', 'Not tied to the route', 'Laboratory', false),
  ('INSU', 'Insurance of the goods during the journey.', 'Whole journey', 'Insurance company', false),
  ('iORG', 'All charges at origin until the goods are on board, under EXW and FCA purchases.', 'Origin, before the port', 'Freight forwarder', false),
  ('iPKG', 'Export packing at the supplier, when it is not in the price of the goods.', 'Origin, before the port', 'Seller', false),
  ('iSMP', 'Samples received from suppliers abroad by express courier.', 'Not tied to the route', 'Courier', false),
  ('IXXX', 'Charges at import that cannot be planned, such as fines or unexpected inspections.', 'Port of discharge', 'Several', false),
  ('LDOX', 'Documents sent inside the country by courier.', 'Local transport', 'Courier', false),
  ('LTOL', 'Road tolls of local transports, paid against receipts.', 'Local transport', 'Trucking company', false),
  ('LXXX', 'Goods or parcels sent inside the country by courier.', 'Local transport', 'Courier', false),
  ('MTLN', 'Maintenance work done by another company on goods or parts that are sent to it.', 'Local transport', 'Contractor', false),
  ('NFZA', 'Fee of Nafeza, the single window of Egyptian customs.', 'Port of discharge', 'Customs or authority', false),
  ('PTLN', 'Production steps done by another company on goods that are sent to it.', 'Local transport', 'Contractor', false)
)
update md.svc x set description = coalesce(x.description, v.description), stage = coalesce(x.stage, v.stage), paid_to = coalesce(x.paid_to, v.paid_to), grows_with_time = coalesce(x.grows_with_time, v.grows_with_time), updated_at = now()
  from v where x.svc_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

update md.svc x set flows = v.f, updated_at = now()
  from (select tenant_id, svc_code, string_agg(distinct flw_code, ', ' order by flw_code) f from md.icr group by tenant_id, svc_code) v
 where x.flows is null and x.svc_code = v.svc_code and x.tenant_id = v.tenant_id;

with v(k, description, route_step) as (values
  ('ORG', 'Charges at the seller, before the goods reach the port of loading.', 1::numeric),
  ('LOD', 'Putting the goods on the truck.', 2),
  ('EGE', 'Charges in Egypt for an export: transport to the port, port, customs and papers.', 3),
  ('FRT', 'The main journey between two countries, by sea, air or road.', 4),
  ('EGI', 'Charges in Egypt for an import: port, customs and transport to the place of delivery.', 5),
  ('TRK', 'Transport by truck inside the country.', 6),
  ('UNL', 'Taking the goods off the truck.', 7),
  ('OTH', 'Charges that do not belong to one part of the route, such as insurance, courier and samples.', null)
)
update md.src x set description = coalesce(x.description, v.description), route_step = coalesce(x.route_step, v.route_step), updated_at = now()
  from v where x.src_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, description, site_group, operational, customs_control, stores_goods) as (values
  ('AIR', 'Office of an authority or service provider at an airport.', 'Port or border', true, false, false),
  ('APT', 'Terminal where air cargo is received, checked and handed over.', 'Port or border', true, true, true),
  ('AUT', 'Office of a public authority or agency.', 'Authority', false, false, false),
  ('BDR', 'Office at a land border crossing.', 'Port or border', true, false, false),
  ('BRN', 'Office of an organization outside its head office.', 'Office', false, false, false),
  ('CFS', 'Place where part loads are packed into containers and unpacked.', 'Port or border', true, true, true),
  ('CHM', 'Office of a chamber of commerce or a division of it.', 'Authority', false, false, false),
  ('CUS', 'Place of a customer where goods are delivered.', 'Customer or supplier', true, false, true),
  ('DC', 'Warehouse from which goods are sent to many customers or shops.', 'Production and storage', true, false, true),
  ('DRY', 'Inland terminal with customs, linked to a seaport by rail or road.', 'Port or border', true, true, true),
  ('DZN', 'Industrial or economic zone inside the customs territory.', 'Production and storage', true, false, true),
  ('EMB', 'Embassy, consulate or other mission of a foreign country.', 'Authority', false, false, false),
  ('FAC', 'Place where goods are made.', 'Production and storage', true, false, true),
  ('FZN', 'Site in a free zone: goods there count as outside the customs territory.', 'Production and storage', true, true, true),
  ('HQ', 'Main office of the organization.', 'Office', false, false, false),
  ('HUB', 'Place where goods change from one truck to another without long storage.', 'Production and storage', true, false, false),
  ('LAB', 'Place where goods and samples are tested.', 'Production and storage', false, false, false),
  ('MIN', 'Office of a ministry.', 'Authority', false, false, false),
  ('OFF', 'Any other office.', 'Office', false, false, false),
  ('REG', 'Office that is responsible for several countries or branches.', 'Office', false, false, false),
  ('SEA', 'Terminal where ships are loaded and unloaded.', 'Port or border', true, true, true),
  ('SHW', 'Place where customers see and buy goods.', 'Production and storage', true, false, true),
  ('SUP', 'Place of a supplier where goods are collected.', 'Customer or supplier', true, false, true),
  ('TRM', 'Office of a port, terminal or shipping agent.', 'Port or border', true, false, false),
  ('WHS', 'Building where goods are stored.', 'Production and storage', true, false, true)
)
update md.sty x set description = coalesce(x.description, v.description), site_group = coalesce(x.site_group, v.site_group), operational = coalesce(x.operational, v.operational), customs_control = coalesce(x.customs_control, v.customs_control), stores_goods = coalesce(x.stores_goods, v.stores_goods), updated_at = now()
  from v where x.sty_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, description, site_group, sty_code) as (values
  ('AIR', 'Office of an authority or service provider at an airport.', 'Port or border', 'AIR'),
  ('AUT', 'Office of a public authority or agency.', 'Authority', 'AUT'),
  ('BDR', 'Office at a land border crossing.', 'Port or border', 'BDR'),
  ('BRN', 'Office of an organization outside its head office.', 'Office', 'BRN'),
  ('CFS', 'Place where part loads are packed into containers and unpacked.', 'Port or border', 'CFS'),
  ('CHM', 'Office of a chamber of commerce or a division of it.', 'Authority', 'CHM'),
  ('DC', 'Warehouse from which goods are sent to many customers or shops.', 'Production and storage', 'DC'),
  ('EMB', 'Embassy, consulate or other mission of a foreign country.', 'Authority', 'EMB'),
  ('FAC', 'Place where goods are made.', 'Production and storage', 'FAC'),
  ('HQ', 'Main office of the organization.', 'Office', 'HQ'),
  ('LAB', 'Place where goods and samples are tested.', 'Production and storage', 'LAB'),
  ('MIN', 'Office of a ministry.', 'Authority', 'MIN'),
  ('OFF', 'Any other office.', 'Office', 'OFF'),
  ('REG', 'Office that is responsible for several countries or branches.', 'Office', 'REG'),
  ('SHW', 'Place where customers see and buy goods.', 'Production and storage', 'SHW'),
  ('TRM', 'Office of a port, terminal or shipping agent.', 'Port or border', 'TRM'),
  ('WHS', 'Building where goods are stored.', 'Production and storage', 'WHS')
)
update md.bty x set description = coalesce(x.description, v.description), site_group = coalesce(x.site_group, v.site_group), sty_code = coalesce(x.sty_code, v.sty_code), updated_at = now()
  from v where x.bty_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, description, parent_lty, stores_goods, example_code) as (values
  ('SITE', 'The whole place: a factory, warehouse or terminal.', null, false, 'W1'),
  ('ZONE', 'Part of a site for one kind of goods or work.', 'SITE', false, 'W1-A'),
  ('AISLE', 'Path between two rows of racks.', 'ZONE', false, 'W1-A-03'),
  ('DOCK', 'Door where trucks are loaded and unloaded.', 'ZONE', false, 'W1-D-02'),
  ('QRN', 'Place for goods that wait for a quality or customs decision. They must not be used.', 'ZONE', true, 'W1-Q-01'),
  ('STG', 'Place where goods wait for a short time before loading or putting away.', 'ZONE', true, 'W1-S-01'),
  ('RACK', 'Shelves in an aisle.', 'AISLE', false, 'W1-A-03-12'),
  ('BIN', 'The smallest place, where the goods are put.', 'RACK', true, 'W1-A-03-12-B')
)
update md.lty x set description = coalesce(x.description, v.description), parent_lty = coalesce(x.parent_lty, v.parent_lty), stores_goods = coalesce(x.stores_goods, v.stores_goods), example_code = coalesce(x.example_code, v.example_code), updated_at = now()
  from v where x.lty_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, description, org_type, flows) as (values
  ('BCM', 'Bank that opens letters of credit, handles documents and transfers payments.', 'BNK', 'FIN, FOU, LIN, LOU'),
  ('BCN', 'Bank of the state that sets the rules for foreign currency and payments.', 'BNK', 'FIN, FOU'),
  ('BRK', 'Makes the customs declarations for the importer or exporter.', 'LSP', 'FIN, FOU'),
  ('CPX', 'Sells machines, buildings and other investment goods.', null, 'FIN, LIN'),
  ('DOM', 'Buys the goods inside the country.', null, 'LOU'),
  ('EBB', 'Company abroad that buys goods to use or resell.', null, 'FOU'),
  ('ERT', 'Shop or chain abroad that sells to consumers.', 'TRD', 'FOU'),
  ('FWD', 'Organizes the transport and books space with the carriers.', 'LSP', 'FIN, FOU'),
  ('GCU', 'Clears the goods and collects duties and taxes.', 'GOV', 'FIN, FOU'),
  ('GFZ', 'Runs a free zone or economic zone and gives its licences.', 'GOV', 'FIN, FOU'),
  ('GMN', 'Ministry that sets rules or gives approvals.', 'GOV', 'FIN, FOU'),
  ('GPA', 'Runs a seaport or airport.', 'GOV', 'FIN, FOU'),
  ('GRG', 'Checks quality, safety or health before goods are released.', 'GOV', 'FIN, FOU'),
  ('MFR', 'Makes the goods that it sells.', 'MFG', 'FIN, LIN'),
  ('MLC', 'Makes the goods inside the country.', 'MFG', 'LIN'),
  ('MOT', 'Sells motors, machines and their parts.', null, 'FIN, LIN'),
  ('MRK', 'Sells advertising material, print and events.', null, 'FIN, LIN'),
  ('OSC', 'Does production steps on goods that are sent to it and returned.', 'MFG', 'LIN'),
  ('SPR', 'Sells spare parts for machines and vehicles.', null, 'FIN, LIN'),
  ('TRK', 'Moves goods by truck.', 'LSP', 'FIN, FOU, LIN, LOU'),
  ('VOC', 'Runs ships, planes or trains and issues the bill of lading or waybill.', 'LSP', 'FIN, FOU')
)
update md.pct x set description = coalesce(x.description, v.description), org_type = coalesce(x.org_type, v.org_type), flows = coalesce(x.flows, v.flows), updated_at = now()
  from v where x.pct_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, description, area, contact_for) as (values
  ('ACP', 'Checks and pays the invoices of suppliers.', 'Finance', 'Payment of an invoice'),
  ('ACR', 'Sends invoices to customers and follows their payment.', 'Finance', 'Open invoices and statements of account'),
  ('CON', 'Legalises documents at an embassy or consulate.', 'Government relations', 'Stamp on a certificate of origin or invoice'),
  ('CSV', 'Answers customers and follows their orders.', 'Commercial', 'Order status and complaints'),
  ('CUS', 'Prepares customs declarations and speaks with the authorities.', 'Operations', 'Clearance, HS codes and duties'),
  ('ECN', 'Commercial office of an embassy, supports trade between two countries.', 'Government relations', 'Trade questions and contacts in the country'),
  ('EXP', 'Prepares shipments and papers for customers abroad.', 'Operations', 'Export shipments and documents'),
  ('FIN', 'Keeps the books and plans payments.', 'Finance', 'Bank details, credit limits and guarantees'),
  ('HRS', 'Hires and looks after the employees.', 'Support', 'Employees and contacts'),
  ('IMP', 'Follows the shipments of suppliers abroad.', 'Operations', 'Import shipments and documents'),
  ('ITS', 'Runs the systems and the data links.', 'Support', 'System access and data exchange'),
  ('LEG', 'Checks contracts and the following of laws.', 'Support', 'Contracts, claims and sanctions checks'),
  ('LOG', 'Plans transport and storage.', 'Operations', 'Bookings, delivery dates and freight rates'),
  ('MGT', 'Leads the organization.', 'Management', 'Decisions and escalation'),
  ('OPS', 'Runs the daily work.', 'Operations', 'Daily questions about a running shipment'),
  ('PUR', 'Chooses suppliers and places the orders.', 'Commercial', 'Purchase orders and prices'),
  ('QAC', 'Checks the quality of the goods.', 'Operations', 'Test reports and rejected goods'),
  ('SAL', 'Sells the goods and agrees prices.', 'Commercial', 'Quotations and sales orders'),
  ('TRN', 'Runs the trucks and drivers.', 'Operations', 'Truck, driver and arrival time'),
  ('WHS', 'Receives, stores and hands over goods.', 'Operations', 'Receipt, stock and loading times')
)
update md.pdt x set description = coalesce(x.description, v.description), area = coalesce(x.area, v.area), contact_for = coalesce(x.contact_for, v.contact_for), updated_at = now()
  from v where x.pdt_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, self_certified, validity, trade_bloc, notes) as (values
  ('AAN', false, '12 months', 'ASEAN, AU, NZ', null),
  ('ACC', false, null, null, null),
  ('ACE', false, null, 'ASEAN, CN', null),
  ('AFC', false, '12 months', 'AFCFTA', 'For small consignments up to 5,000 US dollars any exporter may write an origin declaration instead.'),
  ('AFD', false, null, 'ASEAN', null),
  ('AGD', false, null, 'AGADIR, LB, PS', null),
  ('AHK', false, null, 'ASEAN, HK', null),
  ('AIF', false, null, 'ASEAN, IN', null),
  ('AJF', false, null, 'ASEAN, JP', null),
  ('AKF', false, null, 'ASEAN, KR', null),
  ('APT', false, null, 'APTA', null),
  ('ATR', false, '4 months', 'EU, TR', 'Proves free circulation in the customs union, not origin.'),
  ('BFT', null, null, null, null),
  ('CAF', true, null, 'CAFTA-DR', null),
  ('CAN', false, null, 'CAN', null),
  ('CCA', true, null, 'CACM', null),
  ('CCP', false, null, 'CN', null),
  ('CMS', false, null, 'COMESA', null),
  ('COO', false, null, null, null),
  ('CPT', true, null, 'CPTPP', 'One certification can cover all shipments of the same goods for up to 12 months.'),
  ('CRC', false, null, 'CARICOM', null),
  ('CTS', false, null, 'CISFTA', null),
  ('DOO', true, null, null, 'Ask customs of the importing country first: some accept only a certificate of a chamber.'),
  ('EAC', false, null, 'EAC', null),
  ('EAU', false, null, 'EAEU, IR, RS, VN', null),
  ('ECO', false, null, null, null),
  ('ECW', false, null, 'ECOWAS', null),
  ('EU1', false, '10 months', null, '10 months is for the revised Pan-Euro-Med rules, which the EU applies since 2026. Other agreements may differ.'),
  ('EUD', true, '10 months', null, '10 months is for the revised Pan-Euro-Med rules, which the EU applies since 2026. Other agreements may differ.'),
  ('EUM', false, '4 months', 'EU, EFTA, CEFTA, AGADIR, DZ, FO, GE, IL, LB, PS, TR, UA', 'Belongs to the 2012 Pan-Euro-Med rules. Under the revised rules use EUR.1 or an origin declaration.'),
  ('FRA', null, '10 months', null, 'Many countries replaced Form A by the statement on origin of registered exporters (REX).'),
  ('GCC', false, null, 'GCC', null),
  ('GFT', false, null, 'GAFTA', null),
  ('GST', false, null, null, null),
  ('INF', false, null, null, null),
  ('KPC', false, null, null, 'Only for rough diamonds.'),
  ('LAD', false, null, 'ALADI', null),
  ('LGC', false, null, null, 'Plan extra days for the stamp of the embassy or consulate.'),
  ('MRC', false, '180 days', 'AR, BR, PY, UY, EG', 'Counts from the day of issue.'),
  ('NMC', false, null, null, 'Proves that the goods were not changed on the way. It is not a proof of origin by itself.'),
  ('PAC', null, null, 'CL, CO, MX, PE', null),
  ('QIZ', false, null, 'EG, IL, US', 'Needs content from Israel and a factory in a qualified zone.'),
  ('RCP', false, '12 months', 'RCEP', 'Approved exporters may write a declaration of origin instead of a certificate.'),
  ('REX', true, null, null, 'The exporter must be registered in the REX system for consignments above 6,000 euro.'),
  ('SAD', false, null, 'SADC', null),
  ('SCO', true, null, null, null),
  ('SDO', true, null, null, null),
  ('SFT', false, null, 'SAFTA', null),
  ('TFT', false, null, 'COMESA, EAC, SADC', null),
  ('UMC', true, '4 years', 'USMCA', 'One certification can cover all shipments of the same goods for up to 12 months.')
)
update md.coo x set self_certified = coalesce(x.self_certified, v.self_certified), validity = coalesce(x.validity, v.validity), trade_bloc = coalesce(x.trade_bloc, v.trade_bloc), notes = coalesce(x.notes, v.notes), updated_at = now()
  from v where x.coo_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

with v(k, description, starts_at, ends_at, order_name) as (values
  ('FIN', 'Goods bought from a supplier abroad and brought into the country.', 'Supplier abroad', 'Own factory or warehouse', 'Import purchase order'),
  ('FOU', 'Goods sold to a customer abroad and sent out of the country.', 'Own factory or warehouse', 'Customer abroad', 'Export sales order'),
  ('LIN', 'Goods bought from a supplier in the same country.', 'Local supplier', 'Own factory or warehouse', 'Local purchase order'),
  ('LOU', 'Goods sold to a customer in the same country.', 'Own factory or warehouse', 'Local customer', 'Local sales order')
)
update md.flw x set description = coalesce(x.description, v.description), starts_at = coalesce(x.starts_at, v.starts_at), ends_at = coalesce(x.ends_at, v.ends_at), order_name = coalesce(x.order_name, v.order_name), updated_at = now()
  from v where x.flw_code = v.k and x.tenant_id = 'a1000000-0000-0000-0000-000000000001';

-- 6. The new texts in the other 11 languages (translation queue), and the note for the in-app documentation.
do $do$
declare r record; v text[];
begin
  if not exists (select 1 from public.mdx_tables where code = 'PYM') then return; end if;
  v := array(select n from new_col);
  for r in select tbl, lower(n) n from new_col where t = 'text' and ref is null and n not in ('MEMBERS', 'TRADE_BLOC', 'ICC_RULES', 'UNECE_CODE', 'EXAMPLE_CODE', 'FLOWS') loop
    execute format('select $1 || array(select distinct %I from md.%I where %I is not null)', r.n, r.tbl, r.n) into v using v;
  end loop;
  perform public.fn_ui_queue(array(select distinct x from unnest(v) x));
end $do$;
select public.fn_app_change_note('Master Data', 'Twelve Master Data lists have extra columns. Payment terms: short name, advance, part paid before shipment, credit days and average days, worked out from the two instalments by themselves. Payment modes: family, when it is paid, bank promise, risk for seller and buyer, ICC rules and the UNECE code for electronic invoices. Payment references, service codes, services, site types, branch types, location types, external organization categories, department types and flows: a description and details such as stage, who sends the bill or the linked document. Certificates of origin: who makes out the proof, how long it is valid, member countries and notes.')
 where exists (select 1 from public.mdx_tables where code = 'PYM');
