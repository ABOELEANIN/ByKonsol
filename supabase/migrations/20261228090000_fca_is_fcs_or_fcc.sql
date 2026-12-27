-- FCA of Incoterms 2020 is two rules here (owner, 27 Dec 2026; docs/adr/0046): FCS, Free Carrier at the shipper's premises, and FCC, Free Carrier at the
-- carrier's premises. Who pays the way to the carrier differs (md.icr has a column for each). FCA stays in md.inc as the official name and is chosen no more.
set local lock_timeout = '3s';
alter table md.inc add column if not exists active boolean default true; -- live has it since 20261226160000, a database built from nothing has not

-- 1. The list: the two rules by their name, and the rule to use instead of one that does not fit
update md.inc i set inc_name = n.en, inc_name_ar = n.ar, inc_name_tr = n.tr, inc_name_fr = n.fr, inc_name_es = n.es, inc_name_zh = n.zh, inc_name_de = n.de,
    inc_name_hi = n.hi, inc_name_pt = n.pt, inc_name_ja = n.ja, inc_name_ru = n.ru, inc_name_ko = n.ko, updated_at = now()
  from (values
    ('FCS', 'Free Carrier, shipper premises', 'تسليم للناقل، منشأة الشاحن', 'Taşıyıcıya Teslim, gönderenin tesisi', 'Franco transporteur, locaux de l''expéditeur', 'Franco transportista, instalaciones del expedidor',
      '货交承运人（发货人场所）', 'Frei Frachtführer, Gelände des Versenders', 'वाहक को निःशुल्क, प्रेषक का परिसर', 'Livre Transportador, instalações do expedidor', '運送人渡し（荷送人の施設）', 'Франко-перевозчик, помещения грузоотправителя', '운송인 인도, 송하인 구내'),
    ('FCC', 'Free Carrier, carrier premises', 'تسليم للناقل، منشأة الناقل', 'Taşıyıcıya Teslim, taşıyıcının tesisi', 'Franco transporteur, locaux du transporteur', 'Franco transportista, instalaciones del transportista',
      '货交承运人（承运人场所）', 'Frei Frachtführer, Gelände des Frachtführers', 'वाहक को निःशुल्क, वाहक का परिसर', 'Livre Transportador, instalações do transportador', '運送人渡し（運送人の施設）', 'Франко-перевозчик, помещения перевозчика', '운송인 인도, 운송인 구내')
  ) n (code, en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
 where i.inc_code = n.code;
update md.inc set active = false, updated_at = now() where inc_code = 'FCA';
update md.inc set use_instead = case inc_code when 'EXW' then 'FCS' else 'FCC' end, updated_at = now() where use_instead = 'FCA';
update md.flw set allowed_inc = replace(allowed_inc, 'FCA', 'FCS,FCC'), updated_at = now() where allowed_inc ~ '\mFCA\M';
update md.svc set description = 'All charges at origin until the goods are on board, under EXW, FCS and FCC purchases. Under EXW and FCS the pickup at the shipper is one of them.', updated_at = now()
 where svc_code = 'iORG';

-- 2. A rule that is out of use is offered nowhere and accepted nowhere; what is stored already stays readable
create or replace function public.fn_master_incoterms() returns table(code text, name text)
language sql stable security definer set search_path to 'public' as $$
  select upper(btrim(r.row_key)), coalesce(nullif(coalesce(r.inc_name, r.extra->>'INC_NAME'),''), r.row_key)
    from md.inc r
   where r.active is not false and upper(coalesce(nullif(r.extra->>'ACTIVE',''),'Y')) in ('Y','YES','TRUE','1')
   order by 1 $$;

do $$
declare
  c record;
  was text;
begin
  for c in select * from (values
    -- every table with a checked Incoterm
    ('public.trg_iso_codes()', $a$      if not exists (select 1 from md.inc where inc_code = v) then$a$,
      $b$      if v = 'FCA' then
        raise exception 'FCA needs its place: choose FCS (shipper premises) or FCC (carrier premises)' using errcode = '23503';
      end if;
      if not exists (select 1 from md.inc where inc_code = v and active is not false) then$b$),
    -- orders typed in or uploaded
    ('public.fn_save_orders(text,jsonb,uuid)', $a$    if v_inc is not null and not exists (select 1 from public.fn_master_incoterms()$a$,
      $b$    if v_inc = 'FCA' then raise exception 'Order %: FCA needs its place: choose FCS (shipper premises) or FCC (carrier premises)', v_no; end if;
    if v_inc is not null and not exists (select 1 from public.fn_master_incoterms()$b$),
    -- orders an ERP sends: it gets the reason, not only that something is not valid
    ('ops.fn_order_take(ops.order_source,jsonb)', $a$    v_id := ops.fn_order_write($a$,
      $b$    if upper(trim(p ->> 'incoterm')) = 'FCA' then raise exception 'INCOTERM: FCA needs its place: choose FCS (shipper premises) or FCC (carrier premises)' using errcode = 'BKMSG'; end if;
    v_id := ops.fn_order_write($b$),
    -- the form of a step: a rule out of use changes nothing on the shipment
    ('ops.fn_apply_form(uuid,jsonb,text,uuid)', $a$from md.inc where inc_code = upper(v))$a$, $b$from md.inc where inc_code = upper(v) and active is not false)$b$),
    -- who arranges a service: each of the two rules has its own answers
    ('ops.fn_service_choices(uuid)', $a$      -- FCA in the list has two places; the shipment names one FCA, where the seller hands over to the carrier
      lower(case x.incoterm when 'FCA' then 'FCC' else x.incoterm end) as rule$a$, $b$      lower(x.incoterm) as rule$b$)
  ) x (f, old, new) loop
    was := pg_get_functiondef(c.f::regprocedure);
    if strpos(was, c.old) = 0 then raise exception 'the text to change is not in %', c.f; end if;
    execute replace(was, c.old, c.new);
  end loop;
end $$;

-- 3. The records that name FCA: until now the app read it as the carrier's premises, so they become FCC. Approved versions of an order stay as they were approved.
update public.purchase_orders set incoterm = 'FCC' where incoterm = 'FCA';
update public.sales_orders set incoterm = 'FCC' where incoterm = 'FCA';
update public.role_terms set incoterm = 'FCC' where incoterm = 'FCA';
update core.organization_partner_roles set default_incoterm = 'FCC' where default_incoterm = 'FCA';
update public.shipments set incoterm = 'FCC' where incoterm = 'FCA';
update public.map_shipments set incoterm = 'FCC' where incoterm = 'FCA';
update ops.commercial_invoice set incoterm = 'FCC' where incoterm = 'FCA';
update public.form_records set data = replace(data::text, '"incoterm": "FCA"', '"incoterm": "FCC"')::jsonb where data::text like '%"incoterm": "FCA"%';
update public.shipment_flow set data = replace(data::text, '"incoterm": "FCA"', '"incoterm": "FCC"')::jsonb where data::text like '%"incoterm": "FCA"%';
-- what a demo visitor changed is put back later: also then without FCA
update core.demo_change set old_row = replace(old_row::text, 'incoterm": "FCA"', 'incoterm": "FCC"')::jsonb where old_row::text like '%incoterm": "FCA"%';
-- the learned habits count them under the new name, and the renaming itself is no new choice of anybody
update public.aim_learn_events set value_text = 'FCC' where value_text = 'FCA' and fact in ('incoterm_chosen', 'purchase_orders_created', 'sales_orders_created');
update public.aim_partner_profiles set incoterms = (incoterms - 'FCA') || jsonb_build_object('FCC', coalesce((incoterms ->> 'FCC')::numeric, 0) + (incoterms ->> 'FCA')::numeric) where incoterms ? 'FCA';
delete from public.aim_learn_queue where event_type in ('purchase_orders.UPDATE', 'sales_orders.UPDATE', 'shipments.UPDATE') and payload #>> '{changed,incoterm,old}' = 'FCA' and payload #>> '{changed,incoterm,new}' = 'FCC';

-- an invoice names a rule of the list too
create trigger trg_03_iso_codes before insert or update of incoterm on ops.commercial_invoice for each row execute function public.trg_iso_codes('incoterm:inc');

-- 4. The documentation in the app, in every language
create temp table doc_was on commit drop as select s.id, md5(s.heading || s.body) as was from public.app_doc_sections s where s.body ~ '\mFCA\M';
update public.app_doc_sections s set body = regexp_replace(regexp_replace(s.body, 'EXW, FCA', 'EXW, FCS, FCC', 'g'), 'assumes FCA', 'assumes FCC (Free Carrier, carrier premises)') from doc_was w where w.id = s.id;
update public.app_doc_section_i18n i set body = case when s.heading = 'Glossary' then regexp_replace(i.body, '\mFCA\M', 'FCS, FCC', 'g') else regexp_replace(i.body, '\mFCA\M', 'FCC', 'g') end, src_md5 = md5(s.heading || s.body)
  from doc_was w join public.app_doc_sections s on s.id = w.id where i.section_id = w.id and i.src_md5 = w.was;

select public.fn_app_change_note('Shipments', 'FCA is split into FCS (Free Carrier, shipper premises) and FCC (Free Carrier, carrier premises) in every list: 12 delivery terms instead of 11. FCA cannot be chosen any more; an uploaded order or an order of an ERP that says FCA is sent back with the question which one is meant. Records with FCA became FCC. Under FCS the buyer pays the truck and the tolls from the shipper, under FCC the seller. A new shipping request starts with FCC. Printed papers show the official name: FCA with its place.')
 where exists (select 1 from md.flw);
