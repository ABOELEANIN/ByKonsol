set local lock_timeout = '3s';
-- The 12 customs regimes as one list, and the import clearance with its three questions: what the goods are (import purpose), which way
-- they go through customs (procedure) and what happens to the duty (treatment). The entitlement to drawback (docs/adr/0092).

create function pg_temp.change(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if (length(v) - length(replace(v, p_old, ''))) / length(p_old) <> 1 then raise exception '% does not hold this text once: %', p_fn, left(p_old, 80); end if;
  execute replace(v, p_old, p_new);
end $$;

-- ---------- the lists ----------
create table cst.regime (
  code text primary key check (code ~ '^[A-Z]{3}$'), sort smallint not null, word text not null unique,
  ways text[] not null check (cardinality(ways) > 0 and ways <@ array['IMPORT', 'EXPORT']), name_en text not null, name_ar text not null
);
comment on table cst.regime is '[Customs regimes|Customs|code|name_en,word,ways] The 12 customs regimes, under which customs status goods move. cst.declaration.regime and cst.file_route.regime hold the word.';
insert into cst.regime (code, sort, word, ways, name_en, name_ar) values
  ('FNL', 1, 'HOME_USE', '{IMPORT}', 'Permanent Import / Final Release', 'الوارد النهائي'),
  ('TAD', 2, 'TEMP_ADMISSION', '{IMPORT}', 'Temporary Admission', 'السماح المؤقت'),
  ('DRW', 3, 'DRAWBACK', '{IMPORT}', 'Drawback', 'رد الضرائب والرسوم'),
  ('TMP', 4, 'TEMP_IMPORT', '{IMPORT}', 'Temporary Release', 'الإفراج المؤقت'),
  ('FZN', 5, 'FREE_ZONE', '{IMPORT}', 'Free Zone', 'المناطق الحرة'),
  ('EZN', 6, 'ECONOMIC_ZONE', '{IMPORT}', 'Special Economic Zone', 'المناطق الاقتصادية'),
  ('BWH', 7, 'BONDED', '{IMPORT}', 'Customs Bonded Warehouse', 'المستودعات الجمركية'),
  ('TRN', 8, 'TRANSIT', '{IMPORT,EXPORT}', 'Transit', 'الترانزيت'),
  ('EXF', 9, 'EXPORT', '{EXPORT}', 'Export Permanent', 'الصادر النهائي'),
  ('EXT', 10, 'TEMP_EXPORT', '{EXPORT}', 'Export Temporary', 'التصدير المؤقت'),
  ('REX', 11, 'RE_EXPORT', '{EXPORT}', 'Re-export', 'إعادة التصدير'),
  ('RIM', 12, 'RE_IMPORT', '{IMPORT}', 'Re-import', 'إعادة الاستيراد');

create table cst.customs_treatment (code text primary key, sort smallint not null, name_en text not null, name_ar text not null);
comment on table cst.customs_treatment is '[Customs treatments|Customs|code|name_en] What happens to the duty of a line of an import declaration. A person confirms it; the app only proposes.';
insert into cst.customs_treatment (code, sort, name_en, name_ar) values
  ('STANDARD', 1, 'Standard duty', 'ضريبة عادية'),
  ('PREFERENTIAL', 2, 'Preferential duty', 'ضريبة تفضيلية'),
  ('FULL_EXEMPTION', 3, 'Full exemption', 'إعفاء كلي'),
  ('PARTIAL_EXEMPTION', 4, 'Partial exemption', 'إعفاء جزئي'),
  ('CONDITIONAL_EXEMPTION', 5, 'Conditional exemption', 'إعفاء مشروط'),
  ('SUSPENSION', 6, 'Duty suspended', 'ضريبة معلقة'),
  ('REFUNDABLE', 7, 'Duty paid, may be paid back', 'ضريبة مسددة قابلة للرد'),
  ('GUARANTEED', 8, 'Released against a guarantee', 'إفراج بضمان');

create table cst.customs_procedure (
  code text primary key check (code ~ '^[A-Z]{3}$'), sort smallint not null, regime text not null references cst.regime (code),
  treatment text references cst.customs_treatment (code), name_en text not null, name_ar text not null
);
comment on table cst.customs_procedure is '[Procedures of an import|Customs|code|name_en,regime,treatment] The way of imported goods into a customs regime. It follows from the route of the customs file. Empty treatment: a person decides each time.';
create index customs_procedure_regime_idx on cst.customs_procedure (regime);
create index customs_procedure_treatment_idx on cst.customs_procedure (treatment);
insert into cst.customs_procedure (code, sort, regime, name_en, name_ar, treatment) values
  ('FNL', 1, 'FNL', 'Final Release', 'الإفراج النهائي', 'STANDARD'),
  ('TAD', 2, 'TAD', 'Temporary Admission for Processing', 'السماح المؤقت', 'SUSPENSION'),
  ('TMP', 3, 'TMP', 'Temporary Release', 'الإفراج المؤقت', 'SUSPENSION'),
  ('DRW', 4, 'DRW', 'Drawback', 'رد الضريبة', 'REFUNDABLE'),
  ('BWH', 5, 'BWH', 'Customs Warehousing', 'المستودعات الجمركية', 'SUSPENSION'),
  ('TRN', 6, 'TRN', 'Transit', 'الترانزيت', 'SUSPENSION'),
  ('RIM', 7, 'RIM', 'Re-importation', 'إعادة الاستيراد', null),
  ('FZI', 8, 'FZN', 'Free Zone Inward Movement', 'وارد منطقة حرة', 'SUSPENSION'),
  ('EZI', 9, 'EZN', 'Economic Zone Inward Movement', 'وارد منطقة اقتصادية', 'SUSPENSION'),
  ('LRF', 10, 'FNL', 'Local Release from Free Zone', 'إفراج محلي من منطقة حرة', 'STANDARD'),
  ('LRE', 11, 'FNL', 'Local Release from Economic Zone', 'إفراج محلي من منطقة اقتصادية', 'STANDARD');

create table cst.import_purpose (code text primary key check (code ~ '^[A-Z]{3}$'), sort smallint not null, item_kinds text[] not null default '{}', name_en text not null, name_ar text not null);
comment on table cst.import_purpose is '[Import purposes|Customs|code|name_en,item_kinds] What the goods of an import line are and why they come. The kind of the item proposes it where one fits.';
insert into cst.import_purpose (code, sort, name_en, name_ar, item_kinds) values
  ('RAW', 1, 'Raw materials', 'مواد خام', '{RAW}'),
  ('SFG', 2, 'Semi-finished goods', 'منتجات نصف مصنعة', '{SEMI}'),
  ('CMP', 3, 'Components', 'مكونات', '{}'),
  ('PKG', 4, 'Packaging', 'مواد تعبئة وتغليف', '{PACKAGING}'),
  ('SPR', 5, 'Spare parts', 'قطع غيار', '{SPARE}'),
  ('CNS', 6, 'Consumables', 'مستلزمات استهلاكية', '{CONSUMABLE}'),
  ('FGD', 7, 'Finished goods for trading', 'منتجات تامة الصنع للاتجار', '{FINISHED,TRADED}'),
  ('EQP', 8, 'Equipment', 'معدات', '{EQUIPMENT,TOOL}'),
  ('MAC', 9, 'Machinery', 'آلات', '{}'),
  ('SMP', 10, 'Samples', 'عينات', '{SAMPLE}'),
  ('EXP', 11, 'Goods for an exhibition', 'سلع للمعارض', '{}'),
  ('RPR', 12, 'Goods for repair', 'سلع للإصلاح', '{}'),
  ('RET', 13, 'Returned goods', 'بضائع مرتدة', '{}'),
  ('DON', 14, 'Donations', 'تبرعات', '{}'),
  ('PRJ', 15, 'Project equipment', 'معدات مشروعات', '{}');

do $$
declare t text;
begin
  foreach t in array array['cst.regime', 'cst.customs_treatment', 'cst.customs_procedure', 'cst.import_purpose'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy read_all on %s for select to authenticated using (true)', t);
    perform audit.fn_attach(t);
  end loop;
end $$;

-- ---------- regimes of routes and declarations ----------
alter table cst.declaration drop constraint declaration_regime_check;
alter table cst.declaration add constraint declaration_regime_fkey foreign key (regime) references cst.regime (word);
create index ix_declaration_regime on cst.declaration (regime);
alter table cst.file_route drop constraint file_route_regime_check, add column procedure text references cst.customs_procedure (code);
update cst.file_route set regime = case when code = 'IM08' then 'BONDED' when code in ('IM06', 'IM07') then 'RE_IMPORT' when code in ('EX02', 'EX03') then 'TEMP_EXPORT' when code = 'EX15' then 'EXPORT' when code = 'TR04' then 'TRANSIT' end
  where code in ('IM06', 'IM07', 'IM08', 'EX02', 'EX03', 'EX15', 'TR04');
alter table cst.file_route add constraint file_route_regime_fkey foreign key (regime) references cst.regime (word);
create index file_route_regime_idx on cst.file_route (regime);
create index file_route_procedure_idx on cst.file_route (procedure);
update cst.file_route set procedure = case code when 'IM03' then 'TAD' when 'IM04' then 'TMP' when 'IM05' then 'DRW' when 'IM06' then 'RIM' when 'IM07' then 'RIM' when 'IM08' then 'BWH'
    when 'IM09' then 'FZI' when 'IM15' then 'FZI' when 'IM11' then 'EZI' when 'IM16' then 'EZI' when 'IM10' then 'LRF' when 'IM12' then 'LRE' when 'TR01' then 'TRN' when 'TR02' then 'TRN' when 'TR03' then 'TRN' else 'FNL' end
  where code in ('IM01', 'IM02', 'IM03', 'IM04', 'IM05', 'IM06', 'IM07', 'IM08', 'IM09', 'IM10', 'IM11', 'IM12', 'IM14', 'IM15', 'IM16', 'TR01', 'TR02', 'TR03');
comment on column cst.file_route.procedure is 'The procedure of an import (cst.customs_procedure). Empty: an export, or a way without a code: duty-free shop, temporary storage, transit between warehouses or zones';

create function cst.trg_regime_way() returns trigger language plpgsql set search_path to '' as $$
begin
  if not exists (select 1 from cst.regime r where r.word = new.regime and new.direction = any (r.ways)) then
    raise exception 'The regime % does not fit an %', coalesce((select r.code || ' ' || r.name_en from cst.regime r where r.word = new.regime), new.regime), case new.direction when 'EXPORT' then 'ECD' else 'ICD' end;
  end if;
  return new;
end $$;
create trigger trg_05_regime_way before insert or update of regime, direction on cst.declaration for each row execute function cst.trg_regime_way();
-- a new export starts with the regime of an export
select pg_temp.change('public.fn_cst_declaration_save(jsonb)', $a$insert into cst.declaration(tenant_id, direction) values (v_t, v_dir)$a$, $a$insert into cst.declaration(tenant_id, direction, regime) values (v_t, v_dir, case v_dir when 'EXPORT' then 'EXPORT' else 'HOME_USE' end)$a$);

-- goods in a bonded warehouse have unpaid duty, like those in a zone
select pg_temp.change('cst.fn_suspended(text)', $a$'FREE_ZONE', 'ECONOMIC_ZONE')$a$, $a$'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED')$a$);
select pg_temp.change('cst.fn_lot_duty(text, text, text)', $a$'ECONOMIC_ZONE', 'TRANSIT', 'RE_EXPORT')$a$, $a$'ECONOMIC_ZONE', 'BONDED', 'TRANSIT', 'RE_EXPORT')$a$);
select pg_temp.change(f.f, $a$'FREE_ZONE', 'ECONOMIC_ZONE', 'TRANSIT')$a$, $a$'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED', 'TRANSIT')$a$)
  from (select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname || '.' || p.proname in ('cst.fn_obligations', 'public.fn_rcv_lines', 'public.fn_rcv_payment_save')) f (f);
select pg_temp.change('goods_services.guard_lot()', $a$when 'QIZ' then 'QIZ' when 'HOME_USE' then 'DOMESTIC' end$a$, $a$when 'BONDED' then 'BONDED' when 'HOME_USE' then 'DOMESTIC' when 'RE_IMPORT' then 'DOMESTIC' end$a$);

-- ---------- the three questions on a line ----------
alter table cst.declaration_line
  add column import_purpose text references cst.import_purpose (code),
  add column treatment text references cst.customs_treatment (code),
  add column treatment_proof text check (length(btrim(treatment_proof)) between 1 and 200),
  add column treatment_share numeric(5, 2) check (treatment_share > 0 and treatment_share < 100),
  add column treatment_condition text check (length(btrim(treatment_condition)) between 1 and 1000),
  add column treatment_until date,
  add column guaranteed boolean not null default false,
  add column treatment_by uuid,
  add column treatment_at timestamptz,
  add constraint declaration_line_share_check check ((treatment = 'PARTIAL_EXEMPTION') is not true or treatment_share is not null),
  add constraint declaration_line_condition_check check ((treatment = 'CONDITIONAL_EXEMPTION') is not true or treatment_condition is not null);
create index ix_declaration_line_purpose on cst.declaration_line (import_purpose);
create index ix_declaration_line_treatment on cst.declaration_line (treatment);
comment on column cst.declaration_line.treatment is 'What happens to the duty (cst.customs_treatment), confirmed by a person. Empty until then';
comment on column cst.declaration_line.treatment_share is 'The part of the duty that a partial exemption takes away, in percent';
comment on column cst.declaration_line.guaranteed is 'The goods are also covered by a guarantee, beside the treatment';

-- the procedure of an import: from the route of its part of the customs file when the regime fits, else from its regime
create function cst.fn_procedure(p_declaration uuid) returns text language sql stable security definer set search_path to '' as $$
  select coalesce(case when r.regime = d.regime then r.procedure end,
      case d.regime when 'HOME_USE' then case f.from_place when 'FREE_ZONE' then 'LRF' when 'ECONOMIC_ZONE' then 'LRE' else 'FNL' end
        else (select p.code from cst.customs_procedure p join cst.regime g on g.code = p.regime where g.word = d.regime order by p.sort limit 1) end)
  from cst.declaration d left join cst.customs_file f on f.id = cst.fn_part_of(d) left join cst.file_route r on r.code = f.route
  where d.id = p_declaration and d.direction = 'IMPORT' and (d.tenant_id = (select public.current_tenant_id()) or (select public.is_platform_admin()))
$$;
-- what the app proposes for a line: the purpose from the kind of the item, the treatment from the procedure, the certificate and the relief
create function cst.fn_line_clearance(p_line uuid) returns table (purpose text, treatment text, guaranteed boolean) language sql stable security definer set search_path to '' as $$
  select w.purpose, case when l.preference is not null and l.preference not in ('NONE', 'OTHER') then 'PREFERENTIAL' when f.route = 'IM02' and d.regime = 'HOME_USE' then 'FULL_EXEMPTION'
      when q.procedure = 'FNL' and coalesce(l.import_purpose, w.purpose) in ('EQP', 'MAC') and o.operating_regime = 'TECZ' then 'CONDITIONAL_EXEMPTION'
      else (select p.treatment from cst.customs_procedure p where p.code = q.procedure) end, q.procedure = 'TAD'
  from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id left join cst.customs_file f on f.id = cst.fn_part_of(d)
    left join core.organizations o on o.organization_id = d.tenant_id
    left join goods_services.goods_services g on g.organization_uid = l.organization_uid and g.item_code = l.item_code
    left join goods_services.goods_services_type t on t.organization_uid = g.organization_uid and t.type_code = g.type_code
    cross join lateral (select cst.fn_procedure(d.id) as procedure) q
    cross join lateral (select (select p.code from cst.import_purpose p where t.kind = any (p.item_kinds) order by p.sort limit 1) as purpose) w
  where l.id = p_line and d.direction = 'IMPORT' and (d.tenant_id = (select public.current_tenant_id()) or (select public.is_platform_admin()))
$$;
-- keeps the answers of one line; who confirmed the treatment stands beside it. A caller that does not name them leaves them as they are
create function cst.fn_line_clearance_put(p_line uuid, l jsonb) returns void language plpgsql set search_path to '' as $$
declare x cst.declaration_line; v_import boolean; v_treat text; v_share numeric; v_cond text;
begin
  if not (l ?| array['import_purpose', 'treatment', 'guaranteed']) then return; end if;
  select y.* into x from cst.declaration_line y where y.id = p_line;
  v_import := (select d.direction = 'IMPORT' from cst.declaration d where d.id = x.declaration_id);
  v_treat := case when not v_import then null when l ? 'treatment' then nullif(l ->> 'treatment', '') else x.treatment end;
  v_share := case when v_treat = 'PARTIAL_EXEMPTION' then case when l ? 'treatment_share' then nullif(l ->> 'treatment_share', '')::numeric else x.treatment_share end end;
  v_cond := case when v_treat = 'CONDITIONAL_EXEMPTION' then case when l ? 'treatment_condition' then nullif(btrim(l ->> 'treatment_condition'), '') else x.treatment_condition end end;
  if v_treat = 'PARTIAL_EXEMPTION' and not coalesce(v_share > 0 and v_share < 100, false) then raise exception 'Line %: enter the share of the duty that the exemption takes away, between 0 and 100 percent', x.line_no; end if;
  if v_treat = 'CONDITIONAL_EXEMPTION' and v_cond is null then raise exception 'Line %: enter the condition of the exemption', x.line_no; end if;
  update cst.declaration_line y set import_purpose = case when not v_import then null when l ? 'import_purpose' then nullif(l ->> 'import_purpose', '') else y.import_purpose end,
    treatment = v_treat, treatment_share = v_share, treatment_condition = left(v_cond, 1000),
    treatment_proof = case when v_treat is not null then case when l ? 'treatment_proof' then left(nullif(btrim(l ->> 'treatment_proof'), ''), 200) else y.treatment_proof end end,
    treatment_until = case when v_treat is not null then case when l ? 'treatment_until' then nullif(l ->> 'treatment_until', '')::date else y.treatment_until end end,
    guaranteed = v_import and case when l ? 'guaranteed' then coalesce((l ->> 'guaranteed')::boolean, false) else y.guaranteed end,
    treatment_by = case when v_treat is null then null when v_treat is distinct from y.treatment then auth.uid() else y.treatment_by end,
    treatment_at = case when v_treat is null then null when v_treat is distinct from y.treatment then now() else y.treatment_at end
  where y.id = p_line;
end $$;
select pg_temp.change('public.fn_cst_declaration_save(jsonb)', $a$perform cst.fn_sources_put(v_line, nullif(l -> 'sources', 'null'::jsonb));$a$, $a$perform cst.fn_line_clearance_put(v_line, l);
      perform cst.fn_sources_put(v_line, nullif(l -> 'sources', 'null'::jsonb));$a$);
select pg_temp.change('public.fn_cst_declaration_get(uuid)', $a$'hs_desc', cst.fn_hs_desc(l.hs_code),$a$, $a$'hs_desc', cst.fn_hs_desc(l.hs_code), 'proposal', (select to_jsonb(w) from cst.fn_line_clearance(l.id) w), 'treatment_who', (select u.full_name from public.users u where u.id = l.treatment_by),$a$);
select pg_temp.change('public.fn_cst_declaration_get(uuid)', $a$'missing', to_jsonb(cst.fn_places_missing(d)),$a$, $a$'missing', to_jsonb(cst.fn_places_missing(d)), 'procedure', cst.fn_procedure(d.id),$a$);
select pg_temp.change('public.fn_cst_home()', $a$'declarations', coalesce((select jsonb_agg(to_jsonb(d) order by$a$, $a$'declarations', coalesce((select jsonb_agg(to_jsonb(d) || jsonb_build_object('procedure', cst.fn_procedure(d.id)) || (select jsonb_build_object('purposes', coalesce(jsonb_agg(distinct l.import_purpose) filter (where l.import_purpose is not null), '[]'),
                          'treatments', coalesce(jsonb_agg(distinct l.treatment) filter (where l.treatment is not null), '[]')) from cst.declaration_line l where l.declaration_id = d.id) order by$a$);
-- a new ICD starts with the purpose that the kind of each item proposes
select pg_temp.change('public.fn_customs_start(uuid, text)', $a$'preference', 'NONE', 'invoice_links', '[]'::jsonb,$a$, $a$'preference', 'NONE', 'import_purpose', case when not v_out then (select i.code from goods_services.goods_services_type t join cst.import_purpose i on t.kind = any (i.item_kinds) where t.organization_uid = g.organization_uid and t.type_code = g.type_code order by i.sort limit 1) end, 'invoice_links', '[]'::jsonb,$a$);
-- an exemption that a person confirmed changes the estimate of the duty
select pg_temp.change('cst.fn_estimate_taxes(uuid, numeric)', $a$'GAFTA','QIZ') then 0
              else coalesce(cst.fn_duty_pct(r.organization_uid, v_country, r.hs_code), 0) end;$a$, $a$'GAFTA','QIZ') or r.treatment = 'FULL_EXEMPTION' then 0
              else coalesce(cst.fn_duty_pct(r.organization_uid, v_country, r.hs_code), 0) * case when r.treatment = 'PARTIAL_EXEMPTION' then (100 - r.treatment_share) / 100 else 1 end end;$a$);
-- the routes say their procedure on the list of routes; goods that come back or leave again follow an earlier declaration, and that is their regime
select pg_temp.change('public.fn_file_rules()', $a$'regime', r.regime,$a$, $a$'regime', r.regime, 'procedure', r.procedure,$a$);
select pg_temp.change('cst.fn_division(uuid)', $a$where f.shipment_id = s.id and not f.earlier is true)$a$, $a$where f.shipment_id = s.id and (not f.earlier is true or r.regime in ('RE_IMPORT', 'RE_EXPORT')))$a$);

-- ---------- the entitlement to drawback ----------
create table cst.drawback_entitlement (
  line_id uuid primary key references cst.declaration_line (id) on delete restrict,
  tenant_id uuid not null references core.organizations (organization_id),
  note text check (length(btrim(note)) between 1 and 1000),
  opened_by uuid default auth.uid(), opened_at timestamptz not null default now(),
  closed_why text check (length(btrim(closed_why)) between 1 and 1000), closed_by uuid, closed_at timestamptz,
  check ((closed_at is null) = (closed_why is null))
);
comment on table cst.drawback_entitlement is '[Entitlements to drawback|Customs|line_id|opened_at,closed_at,note] A paid import line whose duty can come back after the export. A person opens it; the amounts are worked out from exports and claims.';
create index drawback_entitlement_tenant_idx on cst.drawback_entitlement (tenant_id);
alter table cst.drawback_entitlement enable row level security;
revoke all on cst.drawback_entitlement from public, anon, authenticated;
grant select on cst.drawback_entitlement to authenticated;
select audit.fn_attach('cst.drawback_entitlement');
create policy tenant_read on cst.drawback_entitlement for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()));
create policy "managers: read" on cst.drawback_entitlement as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.drawback_entitlement as restrictive for select to authenticated using (not (select public.fn_my_module_off('DRW')));

-- every paid DRW line with what was proven, claimed and received
create function cst.fn_drawback_rights(p_tenant uuid) returns table (line_id uuid, declaration_no text, line_no smallint, item_code text, description text, currency text, paid numeric, proven numeric, entitled numeric, claimed numeric, received numeric,
    rest numeric, last_day date, opened_at timestamptz, opened_by uuid, note text, closed_at timestamptz, closed_why text) language sql stable security definer set search_path to '' as $$
  select l.id, d.declaration_no, l.line_no, l.item_code, l.description, d.tax_currency, b.paid, b.share_proven, b.entitled, c.claimed, c.received, greatest(coalesce(b.entitled, 0) - c.claimed, 0), b.last_day, e.opened_at, e.opened_by, e.note, e.closed_at, e.closed_why
  from cst.fn_drawback(p_tenant) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id left join cst.drawback_entitlement e on e.line_id = l.id
    cross join lateral (select coalesce(sum(x.amount), 0) as claimed, coalesce(round(sum(m.received * x.amount / nullif(m.claimed, 0)), 2), 0) as received
      from cst.claim_line x join cst.claim k on k.id = x.claim_id and k.module = 'DRW' and k.status not in ('CANCELLED', 'REJECTED') cross join lateral cst.fn_claim_money(k.id) m where x.declaration_line_id = l.id) c
$$;
create function public.fn_drawback_rights() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'SEE', 'DRW');
begin
  perform public.fn_need_module('DRW');
  return jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'lines', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('opened_by', (select u.full_name from public.users u where u.id = r.opened_by)) order by r.closed_at is not null, r.opened_at is not null, r.last_day nulls last, r.declaration_no, r.line_no) from cst.fn_drawback_rights(v_t) r), '[]'));
end $$;
create function public.fn_drawback_right_save(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'DRW'); v_line uuid := nullif(p ->> 'line_id', '')::uuid; v_note text := left(nullif(btrim(p ->> 'note'), ''), 1000); e cst.drawback_entitlement;
begin
  perform public.fn_need_module('DRW');
  perform 1 from cst.declaration_line l where l.id = v_line and l.tenant_id = v_t for update;
  if not found or not exists (select 1 from cst.fn_drawback(v_t) b where b.line_id = v_line) then raise exception 'Only goods that were imported as drawback and whose duty is paid can have it back'; end if;
  select * into e from cst.drawback_entitlement x where x.line_id = v_line;
  if p ->> 'action' = 'OPEN' then
    if e.line_id is not null and e.closed_at is null then return; end if;
    insert into cst.drawback_entitlement (line_id, tenant_id, note) values (v_line, v_t, v_note)
      on conflict (line_id) do update set note = excluded.note, opened_by = auth.uid(), opened_at = now(), closed_at = null, closed_by = null, closed_why = null;
  elsif p ->> 'action' = 'CLOSE' then
    if e.line_id is null then raise exception 'This entitlement is not open'; end if;
    if e.closed_at is not null then return; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    update cst.drawback_entitlement x set closed_at = now(), closed_by = auth.uid(), closed_why = v_note where x.line_id = v_line;
  else raise exception 'Unknown step'; end if;
end $$;
-- a released and paid line reminds on OPEN STEPS until a person opens its entitlement
select pg_temp.change('public.fn_open_steps()', $a$union all select 'DAY', l.kind,$a$, $a$union all select 'DRAWBACK', 'OPEN_RIGHT', 'FINANCE', r.declaration_no || ' / ' || r.line_no, r.item_code, r.last_day, 'DRAWBACK', r.line_id::text from cst.fn_drawback_rights(v_t) r where v_duty and public.fn_module_on(v_t, 'DRW') and not public.fn_my_module_off('DRW') and r.opened_at is null
      union all select 'DAY', l.kind,$a$);

do $do$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'cst'::regnamespace and p.proname in ('trg_regime_way', 'fn_procedure', 'fn_line_clearance', 'fn_line_clearance_put', 'fn_drawback_rights') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $do$;
-- used by the functions that run with the rights of the person who calls them
grant execute on function cst.fn_procedure(uuid), cst.fn_line_clearance(uuid), cst.fn_line_clearance_put(uuid, jsonb) to authenticated;
revoke all on function public.fn_drawback_rights(), public.fn_drawback_right_save(jsonb) from public, anon;
grant execute on function public.fn_drawback_rights(), public.fn_drawback_right_save(jsonb) to authenticated;

-- Texts that people type in new parts are shown in 12 languages: one function adds them to public.text_fields(), sets the triggers
-- and asks for the translations of what is there. Only migrations call it: {'schema.table|organization column|field,field'}
create function ops.fn_text_fields_add(p_rows text[]) returns void language plpgsql set search_path to '' as $fn$
declare
  d text := pg_get_functiondef('public.text_fields()'::regprocedure); a text := '(''cst.acid'', ''remark'', ''keep'', ''tenant_id'', null)';
  v_new text; v_tables text[]; r record; v_pk text;
begin
  assert position(a in d) > 0; -- else public.text_fields() was written anew
  select string_agg('(' || concat_ws(', ', quote_literal(l.tbl), quote_literal(f.fld), '''keep''', quote_literal(l.scope), 'null') || ')', E',\n    ' order by l.tbl, f.fld), array_agg(distinct l.tbl) into v_new, v_tables
    from (select split_part(x, '|', 1) as tbl, split_part(x, '|', 2) as scope, split_part(x, '|', 3) as fields from unnest(p_rows) x) l, unnest(string_to_array(l.fields, ',')) f(fld)
   where not exists (select 1 from public.text_fields() x where x.tbl = l.tbl and x.fld = f.fld);
  if v_new is null then return; end if;
  execute replace(d, a, a || E',\n    ' || v_new);
  for r in select f.tbl, coalesce(max(f.scope), '') scope,
                  string_agg(quote_literal(f.fld || ':' || f.mode || ':' || coalesce(f.ar_fld, '')), ', ' order by f.fld) args,
                  string_agg(quote_ident(f.fld) || coalesce(', ' || quote_ident(f.ar_fld), ''), ', ' order by f.fld) cols,
                  string_agg(quote_literal(f.fld), ', ' order by f.fld) flds, string_agg(quote_ident(f.fld), ', ' order by f.fld) back
             from public.text_fields() f where f.tbl in (select t.tbl from unnest(v_tables) t(tbl)) group by f.tbl loop
    execute format('create or replace trigger trg_80_text_typed after insert or update of %s or delete on %s for each row execute function public.trg_text_typed(%L, %s)',
                   r.cols, r.tbl, r.scope, r.args);
    execute format('create or replace trigger trg_01_text_unchanged before update of %s on %s for each row execute function public.trg_text_unchanged(%s)', r.back, r.tbl, r.flds);
  end loop;

  for r in select f.* from public.text_fields() f where f.mode = 'keep' and f.tbl in (select t.tbl from unnest(v_tables) t(tbl))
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
end $fn$;
comment on function ops.fn_text_fields_add(text[]) is 'For migrations: registers the typed texts of new tables for the 12 languages.';
revoke all on function ops.fn_text_fields_add(text[]) from public, anon, authenticated;
select ops.fn_text_fields_add('{cst.declaration_line|tenant_id|treatment_condition,"cst.drawback_entitlement|tenant_id|closed_why,note"}');

select public.fn_app_change_note('Customs declarations', 'The 12 customs regimes stand in one list with their codes: FNL, TAD, DRW, TMP, FZN, EZN, BWH, TRN, EXF, EXT, REX and RIM. An ICD offers the regimes of an import, an ECD those of an export. QIZ is no regime of a declaration any more.');
select public.fn_app_change_note('Customs declarations', 'Each line of an ICD says what the goods are (import purpose) and what happens to the duty (customs treatment) with its proof. The app proposes both, a person confirms them. The procedure of the ICD follows from the route of the customs file.');
select public.fn_app_change_note('Drawback', 'GUARANTEES & CLAIMS has the tab DRAWBACK ENTITLEMENTS: every paid drawback line with the duty paid, the part proven by exports, what is claimed, received and left, and the last day to export. OPEN STEPS reminds of paid lines whose entitlement nobody has opened.');
update public.modules set name = 'Temporary Release Management' where code::text = 'TMP' and name = 'Temporary Import Management';
update public.modules set name = 'Permanent Import / Final Release' where code::text = 'FNL' and name = 'Final Importation';
