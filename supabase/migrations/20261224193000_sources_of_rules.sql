-- Where the rules come from (programme V5.0, release 16): the texts that were read on 24 December 2026, each with its link.
-- None of them is confirmed: a person compares them with the law and ticks them in the app. Until then no agreement gives more than
-- "with a condition". Rewrites data: rows of cst.reg_source and one value of goods_services.entitlement_scheme.
create function pg_temp.splice(f regprocedure, a text, b text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'The place in % was not found once', f; end if;
  execute replace(d, a, b);
end $$;

-- 1. The source of an agreement ------------------------------------------------------------------------------------------------
alter table goods_services.origin_scheme add column source_id uuid references cst.reg_source (id);
create index ix_origin_scheme_source_id on goods_services.origin_scheme (source_id);
comment on column goods_services.origin_scheme.source_id is 'Where the rules of the agreement were read. While nobody has confirmed it, goods that meet the rules meet them with a condition.';

-- True while the source of an agreement waits for a person
create function cst.fn_scheme_waits(p_scheme text)
returns boolean
language sql stable security invoker set search_path to ''
as $$
  select exists (select 1 from goods_services.origin_scheme o join cst.reg_source s on s.id = o.source_id where o.scheme_code = p_scheme and s.verified_on is null)
$$;
revoke all on function cst.fn_scheme_waits(text) from public, anon, authenticated;

select pg_temp.splice('public.fn_coo_compare(bigint, numeric)', 'coalesce(o.name_en, o.name_ar) as name from goods_services.origin_scheme o order by',
  'coalesce(o.name_en, o.name_ar) as name, x.regulation, x.article, x.url, x.verified_on from goods_services.origin_scheme o left join cst.reg_source x on x.id = o.source_id order by');
select pg_temp.splice('public.fn_coo_compare(bigint, numeric)', $a$jsonb_array_length(v_unknown)));$a$,
  $b$jsonb_array_length(v_unknown)));
      if r ->> 'state' = 'QUALIFIED' and cst.fn_scheme_waits(s.scheme_code) then r := r || '{"state": "CONDITIONAL"}'; end if;$b$);
select pg_temp.splice('public.fn_coo_compare(bigint, numeric)', $a$'name', s.name));$a$,
  $b$'name', s.name,
      'source', case when s.regulation is not null then jsonb_build_object('law', concat_ws(' · ', s.regulation, s.article), 'url', s.url, 'confirmed_on', s.verified_on) end));$b$);
select pg_temp.splice('cst.fn_proof_state(uuid)', $a$cst.fn_origin_word(d.qualifies, d.rules, 0) = 'CONDITIONAL') then 'CONDITIONAL'$a$,
  $b$cst.fn_origin_word(d.qualifies, d.rules, 0) = 'CONDITIONAL') then 'CONDITIONAL'
    when cst.fn_scheme_waits(p.scheme_code) then 'CONDITIONAL'$b$);

-- 2. What was read -------------------------------------------------------------------------------------------------------------
-- A source that a person confirmed meanwhile stays as it is
update cst.reg_source set authority = 'Egyptian Customs Authority', evidence = 'OFFICIAL', url = 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=8',
  says = 'Machinery and equipment released temporarily pay in advance 2 % of the duty for each month or part of a month, 20 % a year at most; 1 % and 10 % for renewable energy. A guarantee covers the whole duty and taxes. At a final release the duty in force on that day is due, less the share that was paid for the month of the release.',
  note = 'Page of the authority on temporary release, read in Arabic. It does not say from which day a year counts: ask customs.'
where module = 'TAD' and regulation = 'Customs Law 207 of 2020' and article = '34' and verified_on is null;

update cst.reg_source set article = '40', evidence = 'OFFICIAL', effective_from = date '2017-06-01',
  url = 'https://www.investinegypt.gov.eg/Documents/%D9%82%D8%A7%D9%86%D9%88%D9%86%20%D8%A7%D9%84%D8%A7%D8%B3%D8%AA%D8%AB%D9%85%D8%A7%D8%B1%20%D9%88%D9%84%D8%A7%D8%A6%D8%AD%D8%AA%D9%87%20%D8%A7%D9%84%D8%AA%D9%86%D9%81%D9%8A%D8%B0%D9%8A%D8%A9%20%D9%88%D9%81%D9%82%D8%A7%20%D9%84%D8%A3%D8%AE%D8%B1%20%D8%AA%D8%B9%D8%AF%D9%8A%D9%84%D8%A7%D8%AA.pdf',
  says = 'Goods from a free zone enter Egypt as imports from abroad. When a product has local and foreign parts, duty is due on the value of the foreign parts at the price of the day on which the product leaves the zone, without the operating cost of the zone, and never more than the duty on the finished product.',
  note = 'Text of the investment authority with the latest changes, read in Arabic. Law 160 of 2023 replaced the second and third paragraph (waste), not the rule on parts.'
where module = 'FZN' and regulation = 'Investment Law 72 of 2017, free zones' and article is null and verified_on is null;

update cst.reg_source set evidence = 'SECONDARY', url = 'https://sadanykhalifa.com/ar/single-blog/222',
  says = 'An export needs at least 40 % added value in Egypt, in every sector except handicrafts. The app checks this share (rule EG-EXPORT-SUBSIDY).',
  note = 'Article of a law firm of February 2025 about the programme before the present one. Ask the Export Development Fund whether the share still holds.'
where module = 'EDF' and regulation = 'Export rebate programme: local content' and evidence = 'NONE' and verified_on is null;

insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says, url, evidence, note)
select v.* from (values
  ('FZN', 'EG', 'Egyptian Customs Authority', 'Free zones: shortages and movements', null,
    'A project in a free zone answers for every shortage, loss or change of its goods and pays duty and taxes on shortages and on a surplus without a reason. Goods may move between projects and zones with the approval of the zone and under customs supervision. Foreign goods may enter Egypt for repair or processing for one year against a guarantee; the authority may add one year.',
    'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=5', 'OFFICIAL', 'Page of the authority, read in Arabic. Which shortage is accepted is decided by the board of the investment authority (article 44 of the law): not read.'),
  ('EZN', 'EG', 'Egyptian Customs Authority', 'Economic zones: counts and shortages', null,
    'Customs may read all papers of a project and count its goods without notice, together with the authority of the zone and a person of the project. Shortages and a surplus without a reason follow the customs law.',
    'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=6', 'OFFICIAL', 'Page of the authority, read in Arabic.'),
  ('QIZ', 'EG', 'QIZ Joint Committee', 'Protocol between Egypt and Israel on Qualifying Industrial Zones, Cairo, 14 December 2004', 'II.D, Annex B 3-11',
    'The shares are counted per company and per calendar quarter, on all its duty free exports to the United States under the QIZ. The company sends its evidence within 15 days after the end of the quarter. Instead of the share of content, each side may carry at least 20 % of the total cost of production without profit.',
    'https://dcm.com.eg/files/files/agreements/A31.pdf', 'SECONDARY', 'Copy of the protocol. It writes "at least one third (10.5 %) of the minimum 35 %", but one third is 11.7 %: ask the QIZ unit from which day 10.5 % holds. Newspapers wrote in February 2026 about talks to lower the Israeli share to 5 to 8 %; nothing is final.'),
  ('EDF', 'EG', 'Export Development Fund', 'Export rebate programme 2026/2027: figures in newspapers', null,
    'Approved by the Cabinet on 5 November 2026. Newspapers name: basic support up by 35 % on average, transport by sea and land 50 %, transport in Egypt 25 % and at most EGP 250,000 a year for each company, cargo insurance 25 %. A list of 24 November 2026 gives 70, 60, 50 or 40 % per sector.',
    'https://khalfelhadth.com/159106', 'SECONDARY', 'The app uses none of these figures. The sources disagree: the State Information Service leaves out exports of free zones, this article says that the rates of free zones do not change. The decision of the Fund with its rates, limits and last days is needed.'),
  ('LCM', 'EG', 'International Accounting Standards Board', 'IAS 2 Inventories', '10-17',
    'The cost of goods is their price, import duty and taxes that do not come back, transport, handling and other costs that belong directly to buying them, less discounts and rebates. Not part of it: abnormal waste, storage unless it is needed before a further step of production, administration and selling.',
    'https://www.icab.org.bd/icabadmin/uploads/ckeditor/9495IAS%2002.pdf', 'SECONDARY', 'Copy of the standard. The Egyptian standard on inventories was not read. An accountant has to decide on storage and container days.'),
  ('COO', 'EG', 'Common Market for Eastern and Southern Africa', 'COMESA Protocol on the Rules of Origin', '2, 10',
    'Goods are of origin when they are wholly produced, or when foreign materials (CIF) are at most 60 % of the cost of all materials, or when the added value is at least 35 % of the ex-factory cost, or when the tariff heading changes as listed. Goods of particular importance need 25 %. Papers are kept for five years.',
    'https://www.goeic.gov.eg/upload/online/2024/03/documents/files/ar/1385.pdf', 'OFFICIAL', 'Copy on the site of the Egyptian export and import control. The change of the tariff heading is not worked out by the app.'),
  ('COO', 'EG', 'League of Arab States', 'Arab rules of origin, Greater Arab Free Trade Area', '4, 5, 20',
    'Goods are of origin when they are wholly produced or meet the rule of their own HS heading in the list. 40 % added value is the rule of many headings, not of all. Foreign materials may be 10 % of the ex-works price at most where the list does not allow them, except in chapters 50 to 63. A certificate is valid for six months.',
    'https://zatca.gov.sa/ar/RulesRegulations/Agreements/Documents/GAFTA.PDF', 'OFFICIAL', 'Copy on the site of the Saudi customs, read in Arabic, not to its end. The app checks 40 % for every heading: look up the heading in the list.'),
  ('COO', 'EG', 'European Union', 'EU-Egypt Association Agreement: revised rules of the pan-Euro-Mediterranean convention', null,
    'Egypt applies the revised rules by a national measure until it has ratified the convention. Papers for exports from the EU to Egypt should carry REVISED RULES, papers issued in Egypt for the EU carry TRANSITIONAL RULES.',
    'https://sede.agenciatributaria.gob.es/Sede/en_gb/aduanas/novedades/2026/abril/27/aplicacion-convenio-pem-sobre-normas-egipto.html', 'SECONDARY', 'Notice of the Spanish customs of 27 April 2026. The list of rules per HS heading has to be compared with the convention.'),
  ('COO', 'EG', 'European Free Trade Association', 'EFTA-Egypt Free Trade Agreement, Protocol B', '6, 15, 16, 24, 29',
    'Goods meet the rule of their HS heading in annex II. Other foreign materials may be 10 % of the ex-works price at most, except in chapters 50 to 63. Duty on foreign materials does not come back for goods with a proof of origin. A proof is valid for four months; papers are kept for three years.',
    'https://www.efta.int/sites/default/files/documents/legal-texts/free-trade-relations/egypt/Annexes%20and%20Protocols/EFTA%20EG%20FTA%20-%20Protocol%20B%20-%20Rules%20of%20Origin.pdf', 'OFFICIAL', 'Text of the protocol on the site of EFTA. Later decisions link it to the pan-Euro-Mediterranean convention: compare the version in force.'),
  ('COO', 'EG', 'Ministry of Investment and Foreign Trade', 'Egypt-Türkiye Free Trade Agreement', '20, Protocol III',
    'Protocol III holds the rules of origin. A decision signed on 13 August 2026 changes the protocol.',
    'https://www.italaw.com/treaty-texts/read/egypt-v-turkey-free-trade-agreement-fta-2005_en.html', 'SECONDARY', 'Only the agreement was read. The protocol itself and the decision of August 2026 were not found in public: ask the ministry.'),
  ('COO', 'EG', 'Agadir Technical Unit', 'Agadir Agreement', null,
    'Adopted on 25 February 2004, in force since 27 March 2007. The rules of origin were not read yet.',
    'https://www.wipo.int/wipolex/en/treaties/textdetails/20153', 'NONE', 'The page only links to the text. The app uses the rules of the pan-Euro-Mediterranean convention.'),
  ('COO', 'EG', 'Mercosur', 'Mercosur-Egypt Free Trade Agreement, San Juan, 2 August 2010', 'II: 2-5, 19-21',
    'Goods are of origin when they are wholly produced, or when the tariff heading changes, or when foreign materials are at most 45 % of the ex-works price (55 % for Paraguay). A certificate is valid for 180 days and is issued before the export. Papers are kept for three years.',
    'https://www.italaw.com/treaty-texts/read/egypt-mercosur-fta-2010_en.html', 'SECONDARY', 'Copy of the agreement. The change of the tariff heading is not worked out by the app.')
) v (module, jurisdiction, authority, regulation, article, says, url, evidence, note) join md.cnt c on c.cnt_code = v.jurisdiction;

-- 3. The rules that follow from it ---------------------------------------------------------------------------------------------
update goods_services.origin_scheme o set source_id = s.id
from (values ('COMESA', 'COO', 'COMESA Protocol%'), ('GAFTA', 'COO', 'Arab rules of origin%'), ('EU-EG-PEM', 'COO', 'EU-Egypt%'), ('EFTA-EG-PEM', 'COO', 'EFTA-Egypt%'),
  ('TR-EG-PEM', 'COO', 'Egypt-Türkiye%'), ('AGADIR-PEM', 'COO', 'Agadir%'), ('MERCOSUR-EG', 'COO', 'Mercosur-Egypt%'),
  ('QIZ-US', 'QIZ', 'Qualifying Industrial Zones in Egypt'), ('EG-EXPORT-SUBSIDY', 'EDF', 'Export rebate programme: local content')) v (scheme, module, law)
join cst.reg_source s on s.module = v.module and s.regulation like v.law
where o.scheme_code = v.scheme;

-- Free zones: on the foreign parts, without operating cost, never more than on the product. An approval still needs a reason until the source is confirmed.
insert into cst.valuation_rule (regime, jurisdiction, basis, capped, source_id, effective_from, note)
select 'FREE_ZONE', s.jurisdiction, 'FOREIGN_PARTS', true, s.id, s.effective_from, 'Article 40 leaves out the operating cost of the zone.'
from cst.reg_source s where s.module = 'FZN' and s.article = '40' and not exists (select 1 from cst.valuation_rule r where r.regime = 'FREE_ZONE') limit 1;

-- Drawback: the Minister may add up to one year (Customs Law 207 of 2020, article 36)
update goods_services.entitlement_scheme set max_extension_months = 12 where scheme_code = 'EG-DRW' and max_extension_months is null;
update cst.reg_source set note = 'English translation by a law firm. In the app: goods_services.entitlement_scheme of the scheme EG-DRW, 18 months and up to 12 more that customs approved.'
where module = 'DRW' and regulation = 'Customs Law 207 of 2020' and article = '36' and verified_on is null;
