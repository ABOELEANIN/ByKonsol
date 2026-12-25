-- Origin rules by version (programme V5.0, release 18), from the owner's answers of 25 December 2026: a tolerance depends on the agreement,
-- the version of its protocol, the HS code and the day of the export. Read for it: the convention of 2012 (OJ L 54 of 26 February 2013, notes 5
-- and 6), its revised text (notes 6 and 7), the pages of the European Commission, EFTA, the Swiss customs and the Turkish Ministry of Trade.
-- Rewrites data: rows of goods_services.origin_rule and origin_group_country, cst.qiz_rule and notes of cst.reg_source. Marks no source as confirmed.

-- 1. What a rule says beside its share ----------------------------------------------------------------------------------------
alter table goods_services.origin_rule
  add column protocol_version text check (protocol_version in ('ORIGINAL', 'REVISED')),
  add column requirement text check (length(requirement) <= 500),
  add column excludes text check (length(excludes) <= 500),
  add column condition text check (length(condition) <= 500),
  add column base_hs_prefixes text[];
comment on column goods_services.origin_rule.protocol_version is 'Version of the pan-Euro-Mediterranean rules: ORIGINAL (2012) or REVISED (2023). Empty: the agreement has one version.';
comment on column goods_services.origin_rule.requirement is 'What has to be done in the country of origin for goods of this HS code';
comment on column goods_services.origin_rule.excludes is 'Materials that may not use the tolerance. The app does not know them: a person checks it.';
comment on column goods_services.origin_rule.condition is 'What else has to be true before the tolerance may be used. The app does not know it: a person checks it.';
comment on column goods_services.origin_rule.base_hs_prefixes is 'HS codes of the materials that make up the whole of a share of quantity. Empty: all materials.';
alter table goods_services.origin_group_country
  add column cumulation text check (cumulation in ('BILATERAL', 'DIAGONAL')),
  add column protocol_version text check (protocol_version in ('ORIGINAL', 'REVISED'));
comment on column goods_services.origin_group_country.cumulation is 'BILATERAL: a party of the agreement. DIAGONAL: another country whose materials count as well.';
comment on column goods_services.origin_group_country.protocol_version is 'The country counts only for rules of this version. Empty: for every rule.';

-- 2. The check ------------------------------------------------------------------------------------------------------------------
create function pg_temp.respell(f regprocedure, variadic p text[]) returns text language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  for i in 1 .. cardinality(p) by 2 loop
    if (length(d) - length(replace(d, p[i], ''))) / length(p[i]) <> 1 then raise exception 'The place % in % was not found once', i, f; end if;
    d := replace(d, p[i], p[i + 1]);
  end loop;
  return d;
end $$;
do $$
declare
  c regprocedure := 'goods_services.origin_content(text, text, text, text, date, numeric, numeric, text, text, text, text[])';
  k regprocedure := 'goods_services.origin_check(text, text, text, text, date, numeric, numeric)';
  v_content text; v_check text;
begin
  -- a country of another version of the protocol is a foreign one, and a share of quantity can have a whole of its own
  v_content := pg_temp.respell(c, 'p_input_hs text[] DEFAULT NULL::text[])', 'p_input_hs text[] DEFAULT NULL::text[], p_version text DEFAULT NULL::text, p_base_hs text[] DEFAULT NULL::text[])',
    'if p_input_hs is not null then
      select hs_code', 'if p_input_hs is not null or p_base_hs is not null then
      select hs_code',
    '    if p_basis = ''VALUE'' then
      v_vlot', '    if p_base_hs is not null then
      continue when not exists (select 1 from unnest(p_base_hs) x where v_hs like x || ''%'');
    end if;
    if p_basis = ''VALUE'' then
      v_vlot',
    'gc.country_code = leaf.origin_country', 'gc.country_code = leaf.origin_country and (gc.protocol_version is null or gc.protocol_version = p_version)');
  v_check := pg_temp.respell(k, 'passed boolean, provisional boolean)', 'passed boolean, provisional boolean, protocol_version text, requirement text, excludes text, condition text)',
    'r.share_of, r.input_hs_prefixes) c', 'r.share_of, r.input_hs_prefixes, r.protocol_version, r.base_hs_prefixes) c',
    'm.provisional', 'm.provisional, m.protocol_version, m.requirement, m.excludes, m.condition',
    'v_reg is not distinct from v_req, false', 'v_reg is not distinct from v_req, false, null, null, null, null');
  execute format('drop function %s', c); execute v_content;
  execute format('drop function %s', k); execute v_check;
end $$;
revoke all on function goods_services.origin_content(text, text, text, text, date, numeric, numeric, text, text, text, text[], text, text[]) from public, anon;
revoke all on function goods_services.origin_check(text, text, text, text, date, numeric, numeric) from public, anon;
grant execute on function goods_services.origin_content(text, text, text, text, date, numeric, numeric, text, text, text, text[], text, text[]) to authenticated, service_role;
grant execute on function goods_services.origin_check(text, text, text, text, date, numeric, numeric) to authenticated, service_role;

-- One whole set of rules that is met without a question left is enough. A question is left when a rule is not confirmed, or when
-- a tolerance is used that has a condition or leaves materials out.
create or replace function cst.fn_origin_word(p_qualifies boolean, p_rules jsonb, p_unknown numeric)
returns text
language sql immutable set search_path to ''
as $$
  select case when p_qualifies is null then 'NOT_ASSESSED'
    when p_qualifies then case when exists (
        select 1 from jsonb_array_elements(p_rules) r where r ->> 'rule_set' <> '*' group by r ->> 'rule_set'
        having bool_and((r ->> 'passed')::boolean and not coalesce((r ->> 'provisional')::boolean, false)
          and (coalesce(r ->> 'condition', r ->> 'excludes') is null or coalesce((r ->> 'actual_pct')::numeric, 0) = 0))) then 'QUALIFIED' else 'CONDITIONAL' end
    when p_unknown > 0 then 'PENDING_EVIDENCE' else 'NOT_QUALIFIED' end
$$;

-- 3. The rules on the page, and their change by a portal admin --------------------------------------------------------------------
create function public.fn_coo_rules()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
begin
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return jsonb_build_object('is_admin', public.is_platform_admin(),
    'agreements', coalesce((select jsonb_agg(jsonb_build_object('scheme_code', o.scheme_code, 'name', coalesce(o.name_en, o.name_ar),
        'law', nullif(concat_ws(' · ', s.regulation, s.article), ''), 'url', s.url, 'confirmed_on', s.verified_on,
        'countries', coalesce((select jsonb_agg(to_jsonb(c) order by c.cumulation, c.protocol_version nulls first, c.effective_from) from (
          select g.cumulation, g.protocol_version, g.effective_from, g.effective_to, string_agg(distinct g.country_code::text, ' ' order by g.country_code::text) as codes
          from goods_services.origin_group_country g where g.scheme_code = o.scheme_code and g.cumulation is not null group by 1, 2, 3, 4) c), '[]')) order by o.scheme_code)
      from goods_services.origin_scheme o left join cst.reg_source s on s.id = o.source_id), '[]'),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) order by r.scheme_code, r.hs_prefix, r.protocol_version, r.basis desc, r.rule_code, r.effective_from) from goods_services.origin_rule r), '[]'));
end $$;
comment on function public.fn_coo_rules() is 'The origin rules of every agreement with version, HS code, share and days, and the countries whose materials count';

-- p.key names a stored rule (scheme_code, rule_code, hs_prefix, effective_from). With p.copy the changed values become a new rule beside it.
create function public.fn_coo_rule_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare
  o goods_services.origin_rule; n goods_services.origin_rule; k jsonb := p -> 'key'; v_copy boolean := coalesce((p ->> 'copy')::boolean, false);
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the rules of the agreements' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('goods_services.origin_rule', 0));
  select * into o from goods_services.origin_rule r where r.scheme_code = k ->> 'scheme_code' and r.rule_code = k ->> 'rule_code' and r.hs_prefix = k ->> 'hs_prefix' and r.effective_from = (k ->> 'effective_from')::date for update;
  if o.scheme_code is null then raise exception 'Rule not found'; end if;
  n := o;
  n.rule_code := upper(trim(p ->> 'rule_code')); n.hs_prefix := coalesce(trim(p ->> 'hs_prefix'), ''); n.pct := nullif(p ->> 'pct', '')::numeric;
  n.protocol_version := nullif(p ->> 'protocol_version', ''); n.effective_from := nullif(p ->> 'effective_from', '')::date; n.effective_to := nullif(p ->> 'effective_to', '')::date;
  n.requirement := nullif(trim(p ->> 'requirement'), ''); n.excludes := nullif(trim(p ->> 'excludes'), ''); n.condition := nullif(trim(p ->> 'condition'), '');
  n.source := nullif(trim(p ->> 'source'), ''); n.provisional := coalesce((p ->> 'provisional')::boolean, true);
  if coalesce(n.rule_code, '') !~ '^[A-Z][A-Z0-9_]{1,29}$' then raise exception 'The code has 2 to 30 letters, digits or _ and begins with a letter'; end if;
  if n.hs_prefix !~ '^[0-9]{0,12}$' then raise exception 'The HS code has digits only'; end if;
  if n.pct is null or n.pct < 0 or n.pct > 100 then raise exception 'Enter a share between 0 and 100'; end if;
  if n.source is null then raise exception 'Enter where the rule was read'; end if;
  if n.effective_from is null then raise exception 'Enter from which day the rule holds'; end if;
  if n.effective_to < n.effective_from then raise exception 'The last day is before the first day'; end if;
  if exists (select 1 from goods_services.origin_rule r where r.scheme_code = n.scheme_code and r.rule_code = n.rule_code and r.hs_prefix = n.hs_prefix
      and (v_copy or (r.rule_code, r.hs_prefix, r.effective_from) is distinct from (o.rule_code, o.hs_prefix, o.effective_from))
      and daterange(r.effective_from, r.effective_to, '[]') && daterange(n.effective_from, n.effective_to, '[]')) then raise exception 'Another rule with this code holds on some of these days'; end if;
  -- rules of one set are met together: a rule of another version is an alternative, so it gets a set of its own
  if n.protocol_version is distinct from o.protocol_version then
    select 'V' || (count(distinct r.rule_set) + 1) into n.rule_set from goods_services.origin_rule r where r.scheme_code = n.scheme_code;
    while exists (select 1 from goods_services.origin_rule r where r.scheme_code = n.scheme_code and r.rule_set = n.rule_set) loop n.rule_set := n.rule_set || 'X'; end loop;
  end if;
  if v_copy then
    insert into goods_services.origin_rule select n.*;
  else
    update goods_services.origin_rule r set rule_code = n.rule_code, hs_prefix = n.hs_prefix, pct = n.pct, protocol_version = n.protocol_version, rule_set = n.rule_set, effective_from = n.effective_from,
      effective_to = n.effective_to, requirement = n.requirement, excludes = n.excludes, condition = n.condition, source = n.source, provisional = n.provisional
    where r.scheme_code = o.scheme_code and r.rule_code = o.rule_code and r.hs_prefix = o.hs_prefix and r.effective_from = o.effective_from;
  end if;
end $$;
comment on function public.fn_coo_rule_save(jsonb) is 'Changes an origin rule of an agreement, or adds a new one beside it. A saved origin check keeps the rule it was made with.';
revoke all on function public.fn_coo_rules(), public.fn_coo_rule_save(jsonb) from public, anon;
grant execute on function public.fn_coo_rules(), public.fn_coo_rule_save(jsonb) to authenticated;

-- 4. The pan-Euro-Mediterranean agreements ----------------------------------------------------------------------------------------
create temp table pem as select v.* from (values
  ('EU-EG-PEM', 'REVISED', 'European Commission: the revised rules hold between the EU and Egypt since 11 March 2025', false),
  ('EFTA-EG-PEM', 'ORIGINAL', 'EFTA and Swiss customs: the agreement with Egypt keeps the original rules, the change is not finished', false),
  ('TR-EG-PEM', 'REVISED', 'Turkish Ministry of Trade, 24 February 2026: revised rules since 26 February 2026, beside the original ones', false),
  ('AGADIR-PEM', 'ORIGINAL', 'Original rules between the Agadir countries; no revised version was found', true)) v (scheme, version, source, open);
-- textile materials other than fibres and yarns: a foreign one breaks the rule of a garment and needs the tolerance
create temp table textiles as select array['5007', '5111', '5112', '5113', '5208', '5209', '5210', '5211', '5212', '5309', '5310', '5311', '5407', '5408', '5512', '5513', '5514', '5515', '5516',
  '5601', '5602', '5603', '5608', '5609', '57', '58', '59', '60', '61', '62', '63'] as cloth, array(select n::text from generate_series(50, 63) n) as textile;

-- Türkiye: today's rules become the original ones, which go on, and the revised ones are added beside them
insert into goods_services.origin_rule (scheme_code, rule_code, hs_prefix, group_code, measure, pct, basis, qty_uom, rule_set, provisional, source, share_of, input_hs_prefixes, effective_from, protocol_version)
select r.scheme_code, r.rule_code || '_2023', r.hs_prefix, r.group_code, r.measure, r.pct, r.basis, r.qty_uom, case r.rule_set when 'A' then 'C' else 'D' end, r.provisional, r.source, r.share_of, r.input_hs_prefixes, date '2026-02-26', 'REVISED'
from goods_services.origin_rule r where r.scheme_code = 'TR-EG-PEM' and r.effective_to is null and r.hs_prefix in ('61', '62');
update goods_services.origin_rule r set protocol_version = case when r.scheme_code = 'TR-EG-PEM' and r.rule_code !~ '_2023$' then 'ORIGINAL' else p.version end
from pem p where p.scheme = r.scheme_code and r.hs_prefix in ('61', '62');
update goods_services.origin_rule r set
  pct = case when r.protocol_version = 'REVISED' then 15 when r.basis = 'VALUE' then 8 else 10 end,
  input_hs_prefixes = t.cloth, base_hs_prefixes = case r.basis when 'QUANTITY' then t.textile end,
  provisional = p.open or (r.protocol_version = 'ORIGINAL' and r.hs_prefix = '61'),
  requirement = case when r.protocol_version = 'REVISED' and r.hs_prefix = '61' then 'Knitting or crocheting combined with making-up, including cutting'
    when r.protocol_version = 'REVISED' then 'Weaving combined with making-up, including cutting'
    when r.hs_prefix = '61' then 'Cut and sewn: manufacture from yarn. Knitted to shape: manufacture from fibres or chemical materials.' else 'Manufacture from yarn' end,
  excludes = case r.basis when 'VALUE' then 'Linings and interlinings, and materials of the same HS heading as the goods' end,
  condition = case r.basis when 'QUANTITY' then 'Only for goods made of two or more basic textile materials' end,
  source = p.source || case when r.protocol_version = 'REVISED' then '. Revised convention, annex I, note ' || case r.basis when 'VALUE' then '7.1' else '6.1' end
    else '. Convention of 2012 (OJ L 54, 26 February 2013), annex I, note ' || case r.basis when 'VALUE' then '6.1' else '5.1' end end
from pem p, textiles t where p.scheme = r.scheme_code and r.hs_prefix in ('61', '62');

-- whose materials count: since 1 January 2026 the EU countries follow the revised rules only, so they no longer count under the original ones
update goods_services.origin_group_country g set cumulation = case when g.country_code = 'EG'
    or (g.scheme_code = 'EU-EG-PEM' and g.country_code <> 'TR') or (g.scheme_code = 'EFTA-EG-PEM' and g.country_code in ('CH', 'LI', 'IS', 'NO')) or (g.scheme_code = 'TR-EG-PEM' and g.country_code = 'TR')
    or (g.scheme_code = 'AGADIR-PEM' and g.country_code in ('JO', 'MA', 'TN')) then 'BILATERAL' else 'DIAGONAL' end
where g.scheme_code in (select scheme from pem);
update goods_services.origin_group_country g set effective_to = date '2025-12-31'
where g.scheme_code in ('EFTA-EG-PEM', 'AGADIR-PEM') and g.cumulation = 'DIAGONAL' and g.effective_to is null;
insert into goods_services.origin_group_country (scheme_code, group_code, country_code, effective_from, cumulation, protocol_version)
select 'TR-EG-PEM', g.group_code, g.country_code, date '2026-02-26', 'DIAGONAL', 'REVISED' from goods_services.origin_group_country g
where g.scheme_code = 'EU-EG-PEM' and g.cumulation = 'BILATERAL' and g.country_code <> 'EG' and exists (select 1 from goods_services.origin_scheme where scheme_code = 'TR-EG-PEM');

-- 5. Qualified zones: 10.5 % of Israeli content since 1 January 2008 ----------------------------------------------------------------
update cst.qiz_rule set effective_from = date '2008-01-01', updated_at = now(),
  note = case rule_code when 'ISRAELI_CONTENT' then 'Since 1 January 2008 (answer of the owner, and the page of AmCham Egypt); 11.7 % before.' else 'The shares of 35 % and 11.7 % are those of the protocol of 2004. The app counts from 1 January 2008.' end
where rule_code in ('TOTAL_CONTENT', 'ISRAELI_CONTENT', 'EGYPTIAN_CONTENT') and effective_from = date '2026-12-23';
update goods_services.origin_group_country set effective_from = date '2008-01-01' where scheme_code = 'QIZ-US' and effective_from = date '2013-03-12';
update goods_services.origin_rule set effective_from = date '2008-01-01' where scheme_code = 'QIZ-US' and effective_from = date '2013-03-12';

-- 6. What the register says ---------------------------------------------------------------------------------------------------------
update cst.reg_source s set note = v.note, says = coalesce(v.says, s.says), url = coalesce(v.url, s.url), evidence = coalesce(v.evidence, s.evidence), updated_at = now()
from (values
  ('TAD', 'Customs Law 207 of 2020', '34', null, null, null, 'Page of the authority on temporary release, read in Arabic. Answer of the owner on 25 December 2026: a year counts from the day of the temporary release, not from 1 January. The app counts so.'),
  ('QIZ', 'Qualifying Industrial Zones in Egypt', null, null, null, null, 'Answer of the owner on 25 December 2026: 10.5 % holds since 1 January 2008. AmCham Egypt says the same (https://www.amchamegyptinc.org/QIZs11.asp). Newspapers wrote in February 2026 about talks to lower the Israeli share.'),
  ('COO', 'EU-Egypt Association Agreement: revised rules of the pan-Euro-Mediterranean convention', null,
    'The revised rules hold between the EU and Egypt since 11 March 2025: foreign textile materials may be 15 % of the ex-works price of a garment. Papers for exports from the EU to Egypt should carry REVISED RULES, papers issued in Egypt for the EU carry TRANSITIONAL RULES.',
    'https://taxation-customs.ec.europa.eu/customs/preferential-arrangements/pan-euro-mediterranean-cumulation-and-pem-convention_en', 'OFFICIAL', 'Page of the European Commission, and a notice of the Spanish customs of 27 April 2026. The app has the rules of HS chapters 61 and 62.'),
  ('COO', 'EFTA-Egypt Free Trade Agreement, Protocol B', '6, 15, 16, 24, 29',
    'Goods meet the rule of their HS heading in annex II. The agreement keeps the original rules: foreign textile materials may be 8 % of the ex-works price of a garment. Duty on foreign materials does not come back for goods with a proof of origin. A proof is valid for four months; papers are kept for three years.',
    null, null, 'Protocol on the site of EFTA. EFTA (https://www.efta.int/trade-relations/horizontal-work/customs-and-origin) and the Swiss customs name Egypt among the agreements that keep the original rules; the change is not finished. Look again before a large export.'),
  ('COO', 'Egypt-Türkiye Free Trade Agreement', '20, Protocol III',
    'Since 26 February 2026 the revised rules hold beside the original ones: foreign textile materials may be 15 % of the ex-works price of a garment under the revised rules, 8 % under the original ones. A paper issued in Egypt under the revised rules carries TRANSITIONAL RULES; without these words it counts under the original ones.',
    'https://ticaret.gov.tr/duyurular/pan-avrupa-akdeniz-tercihli-mense-kurallari-revizyonunun-2026-itibariyla-ulke-bazli-sonuclarina-dair-duyuru-3', 'OFFICIAL', 'Notice of the Turkish Ministry of Trade, and its letter of 24 February 2026. The decision signed on 13 August 2026 was not found in public: ask the ministry.'),
  ('COO', 'Agadir Agreement', null, 'In force since 27 March 2007. The app uses the original rules: foreign textile materials may be 8 % of the ex-works price of a garment.', null, null,
    'Answer of the owner on 25 December 2026: original rules, a revised version was not verified. The text of the agreement on origin was not read yet.')
) v (module, regulation, article, says, url, evidence, note)
where s.module = v.module and s.regulation = v.regulation and s.article is not distinct from v.article and s.verified_on is null;
update cst.reg_source set note = replace(note, 'ask the QIZ unit from which day 10.5 % holds', '10.5 % holds since 1 January 2008 (answer of the owner on 25 December 2026)'), updated_at = now()
where module = 'QIZ' and regulation like 'Protocol between Egypt and Israel%';
