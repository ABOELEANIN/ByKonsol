-- The customs file of a shipment: it opens by itself when STEP 4 of a FIN or FOU shipment ends (docs/adr/0074). It asks where the goods are, where they go and what happens to them,
-- names the customs route with its reason and source, keeps the checklist and the facts of the authority, and leads to the compliance modules.
-- Nothing is sent to customs from here: an official fact is written down with its evidence.
set local lock_timeout = '3s';

-- 1. Sources get a short name, so that a rule can point at them -----------------------------------------------------------------------------------------------------
alter table cst.reg_source add column code text unique check (code ~ '^[A-Z0-9-]{3,40}$');
comment on column cst.reg_source.code is 'Short name by which the rules of the customs file point at this source';
insert into cst.reg_source (code, module, jurisdiction, authority, regulation, article, says, url, evidence, note)
select v.code, 'CST', 'EG', 'Egyptian Customs Authority', v.regulation, v.article, v.says, v.url, v.evidence, 'Read on 30 December 2026 for the customs file. No lawyer has approved it yet.' from (values
  ('EG-DECLARATION', 'Customs Law 207 of 2020 and its executive regulation: the customs declaration', '50', 'Every consignment has a declaration, exempt goods too. It is valid for three months from its registration. Imports need the delivery order, the transport document and a detailed invoice, a packing list when the invoice does not show the packages, and the origin document when an origin is claimed. Exports need the invoice, the approval of the authorities and the shipping permit. Two customs regimes are never in one declaration.', 'https://customs.gov.eg/Legislations/InternationalTrade?internationalTradeTypeId=8', 'OFFICIAL'),
  ('EG-PAYMENT', 'Customs Law 207 of 2020: payment before release', '12', 'Goods are not released before the duty and the other taxes are paid, except under the regimes the law names.', 'https://alberonsy.com/?p=2979', 'SECONDARY'),
  ('EG-EXEMPTION', 'Customs Law 207 of 2020: exemptions and reduced duty', '19 to 24', 'The law lists the exemptions and reduced rates and what the goods may be used for. Using them for something else, or handing them over, needs customs first.', 'https://alberonsy.com/?p=2979', 'SECONDARY'),
  ('EG-ACI', 'Advance cargo information (ACI): the ACID number', '198', 'Needed for sea freight since 1 October 2021 and for air freight since 1 January 2026. The number is valid for six months. Some air consignments are exempt, others are handled apart on Nafeza, such as goods that come back. Goods without a number are sent back.', 'https://customs.gov.eg/PDF_Docs/CustomsGuidingManuals/16.pdf', 'OFFICIAL'),
  ('EG-TEMP-ADMISSION', 'Temporary admission of materials for production', '33; regulation 155 to 164', 'Export within one year and six months of the release, extended by one year at most when asked for before the last day. The guarantee can be cash, a bank guarantee, assets or an undertaking, each with its own limits. Three samples are taken. The exporter settles with the documents of article 162.', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=1', 'OFFICIAL'),
  ('EG-TEMP-RELEASE', 'Temporary release of goods and equipment', '34; regulation 165, 166', 'Release against a cash or bank guarantee and re-export within one year, extended by one more year. Containers have one month. Machines pay 2 % of the duty for each month, 20 % a year at most. The official page and other texts differ on the day whose duty counts at a final release: a reviewer decides.', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=8', 'OFFICIAL'),
  ('EG-DRAWBACK', 'Drawback: refund of duty on exported products', '36 to 38', 'Drawback is declared at the import and duty and taxes are paid. Export within one year and six months, extended by one year. The claim stands on a letter of the Industrial Control Authority and the exit of the goods.', 'https://customs.gov.eg/PDF_Docs/CustomsGuidingManuals/17.pdf', 'OFFICIAL'),
  ('EG-REFUND-UNUSED', 'Refund for foreign goods that leave again as they came', '37, 62', 'Within one year of the payment, for unused goods that can be recognized and are exported by their importer.', 'https://customs.gov.eg/PDF_Docs/CustomsGuidingManuals/17.pdf', 'OFFICIAL'),
  ('EG-WAREHOUSE', 'Customs warehouses', '26, 27; regulation 105 to 127', 'Public or private, with a licence and a guarantee. The web page of customs says nine months, the newer guide one year (Ministerial Decision 548 of 2025). Goods leave in parts; the texts differ on how many. Customs counts a part every three months and everything once a year.', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=3', 'OFFICIAL'),
  ('EG-TEMP-STORAGE', 'Temporary storage', '28; regulation 128 to 138', 'Two months at most, goods that perish as their state allows. Dangerous goods one month (Ministerial Decision 548 of 2025).', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=4', 'OFFICIAL'),
  ('EG-FREE-ZONE', 'Free zones: customs treatment', 'Investment Law 72 of 2017; regulation 139 to 145', 'Customs, the zone and the project inspect together. Goods move to, from and between zones under the transit rules. Shortages are taxed. Projects may trade with each other.', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=5', 'OFFICIAL'),
  ('EG-ECONOMIC-ZONE', 'Economic zones of a special nature: customs treatment', 'Law 83 of 2002; regulation 146, 147', 'The zone has customs rules of its own. They are not the rules of the free zones.', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=6', 'OFFICIAL'),
  ('EG-DUTY-FREE', 'Duty-free shops', '31, 32; regulation 148 to 154', 'A licence for the place, a controlled receipt, and sales to the persons the rules name.', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=7', 'OFFICIAL'),
  ('EG-TRANSIT', 'Transit, direct and indirect', '25; regulation 95 to 104', 'The guarantee covers duty and taxes and is released only after the arrival is confirmed. The signed copy of the dispatch comes back within two working days. No number of transit days was found in the text.', 'https://customs.gov.eg/Legislations/TransitDefinition', 'OFFICIAL'),
  ('EG-TEMP-EXPORT', 'Goods that leave for a time and come back', '20 (6); regulation 77, 283 of the draft', 'Customs describes the goods before they leave (form 126 K.M. for goods that are not commercial) with samples, catalogues or marks, and compares them when they come back. No fixed period was found.', 'https://customs.gov.eg/Legislations/TravelAndTourism?travelAndTourismId=7', 'OFFICIAL'),
  ('EG-RETURNED-EXPORT', 'Exports that come back refused', '20 (6); regulation 77 (b)', 'Within two years of the export, unchanged, and only after refunds of duty, value added tax or export support are paid back.', 'https://lawyeregypt.net/?p=19973', 'SECONDARY'),
  ('EG-REJECTED', 'Goods refused by an authority', '62', 'Refused goods are sent back or destroyed in the time customs sets.', 'https://alberonsy.com/?p=2979', 'SECONDARY'),
  ('EG-EXPORT-SYSTEM', 'The new export system and the UCRD number', null, 'Since 6 April 2026 at Ain Sokhna, and port by port after it, every exporter needs a unique consignment reference before the goods arrive at the port.', 'https://customs.gov.eg/Home/NewsDetail/167', 'OFFICIAL'),
  ('EG-INCOMPLETE', 'Release with documents that are not complete', 'regulation 243 of the draft', 'Customs can release against a guarantee when the papers show enough. The missing papers follow within six months.', 'https://customs.gov.eg/Legislations/InternationalTrade?internationalTradeTypeId=8', 'OFFICIAL')) v (code, regulation, article, says, url, evidence) where exists (select 1 from md.cnt c where c.cnt_code = 'EG');

-- 2. Routes, purposes, their combinations and the checklist: rules of the app, the same for every organization ----------------------------------------------------------
create table cst.file_route (
  code text primary key check (code ~ '^(IM|EX|TR|ST)[0-9]{2}$'),
  sort smallint not null,
  version smallint not null default 1 check (version > 0),
  direction text not null check (direction in ('IMPORT', 'EXPORT', 'TRANSIT', 'STORAGE')),
  from_places text[] not null check (cardinality(from_places) > 0),
  to_places text[] not null check (cardinality(to_places) > 0),
  uses text[] not null check (cardinality(uses) > 0),
  needs_earlier boolean not null default false,
  regime text check (regime in ('HOME_USE', 'EXPORT', 'TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DRAWBACK', 'TRANSIT', 'RE_EXPORT', 'QIZ')),
  modules text[] not null default '{}',
  built text not null check (built in ('LEDGER', 'FILE')),
  sources text[] not null default '{}'
);
comment on table cst.file_route is '[Customs routes|Customs|code|code,direction,version,regime,built] The ways goods can take through customs, with the movement each one covers. The codes are of this app, not of the authority.';
comment on column cst.file_route.regime is 'Regime of the declaration that belongs to the route; empty: the app has none of its own for it';
comment on column cst.file_route.built is 'LEDGER: a module keeps the quantities and money after the release; FILE: the customs file only';
insert into cst.file_route (code, sort, direction, from_places, to_places, uses, needs_earlier, regime, modules, built, sources) values
  ('IM01', 1, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE,BONDED}', '{MAINLAND}', '{SELL,USE,PROCESS}', false, 'HOME_USE', '{LCM,COO,FNL}', 'LEDGER', '{EG-DECLARATION,EG-PAYMENT}'),
  ('IM02', 2, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE,BONDED}', '{MAINLAND}', '{SELL,USE,PROCESS}', false, 'HOME_USE', '{LCM,COO,FNL}', 'FILE', '{EG-EXEMPTION,EG-DECLARATION}'),
  ('IM03', 3, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE,BONDED,FREE_ZONE,ECONOMIC_ZONE}', '{MAINLAND}', '{PROCESS}', false, 'TEMP_ADMISSION', '{LCM,TAD,ICA,IDA}', 'LEDGER', '{EG-TEMP-ADMISSION,EG-DECLARATION}'),
  ('IM04', 4, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE,BONDED,FREE_ZONE,ECONOMIC_ZONE}', '{MAINLAND}', '{USE,REPAIR,RETURN}', false, 'TEMP_IMPORT', '{LCM,TMP}', 'LEDGER', '{EG-TEMP-RELEASE}'),
  ('IM05', 5, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE,BONDED,FREE_ZONE,ECONOMIC_ZONE}', '{MAINLAND}', '{PROCESS}', false, 'DRAWBACK', '{LCM,DRW,ICA,IDA}', 'LEDGER', '{EG-DRAWBACK,EG-DECLARATION}'),
  ('IM06', 6, 'IMPORT', '{OVERSEAS}', '{MAINLAND}', '{RETURN}', true, null, '{LCM}', 'FILE', '{EG-RETURNED-EXPORT}'),
  ('IM07', 7, 'IMPORT', '{OVERSEAS}', '{MAINLAND}', '{RETURN,REPAIR}', true, null, '{LCM}', 'FILE', '{EG-TEMP-EXPORT}'),
  ('IM08', 8, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE}', '{BONDED}', '{STORE,TRANSFER}', false, null, '{LCM}', 'FILE', '{EG-WAREHOUSE}'),
  ('IM09', 9, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE,BONDED}', '{FREE_ZONE}', '{SELL,USE,PROCESS,STORE,REPAIR}', false, 'FREE_ZONE', '{LCM,FZN,ICA}', 'LEDGER', '{EG-FREE-ZONE}'),
  ('IM10', 10, 'IMPORT', '{FREE_ZONE}', '{MAINLAND}', '{SELL,USE,PROCESS}', false, 'HOME_USE', '{LCM,COO,FZN}', 'LEDGER', '{EG-FREE-ZONE,EG-DECLARATION}'),
  ('IM11', 11, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE,BONDED}', '{ECONOMIC_ZONE}', '{SELL,USE,PROCESS,STORE,REPAIR}', false, 'ECONOMIC_ZONE', '{LCM,EZN,ICA}', 'LEDGER', '{EG-ECONOMIC-ZONE}'),
  ('IM12', 12, 'IMPORT', '{ECONOMIC_ZONE}', '{MAINLAND}', '{SELL,USE,PROCESS}', false, 'HOME_USE', '{LCM,COO,EZN}', 'LEDGER', '{EG-ECONOMIC-ZONE,EG-DECLARATION}'),
  ('IM13', 13, 'IMPORT', '{OVERSEAS,CUSTOMS_OFFICE,TEMP_STORE,BONDED}', '{DUTY_FREE}', '{SELL,STORE}', false, null, '{LCM}', 'FILE', '{EG-DUTY-FREE}'),
  ('IM14', 14, 'IMPORT', '{MAINLAND}', '{MAINLAND}', '{SELL,USE}', true, 'HOME_USE', '{TAD,TMP}', 'LEDGER', '{EG-TEMP-ADMISSION,EG-TEMP-RELEASE}'),
  ('EX01', 15, 'EXPORT', '{MAINLAND}', '{OVERSEAS}', '{SELL,USE,TRANSFER}', false, 'EXPORT', '{EDF,QIZ,COO}', 'LEDGER', '{EG-DECLARATION,EG-EXPORT-SYSTEM}'),
  ('EX02', 16, 'EXPORT', '{MAINLAND}', '{OVERSEAS}', '{USE}', false, null, '{}', 'FILE', '{EG-TEMP-EXPORT}'),
  ('EX03', 17, 'EXPORT', '{MAINLAND}', '{OVERSEAS}', '{REPAIR,PROCESS}', false, null, '{}', 'FILE', '{EG-TEMP-EXPORT}'),
  ('EX04', 18, 'EXPORT', '{CUSTOMS_OFFICE,TEMP_STORE}', '{OVERSEAS}', '{RETURN,SELL}', false, 'RE_EXPORT', '{}', 'FILE', '{EG-REJECTED}'),
  ('EX05', 19, 'EXPORT', '{MAINLAND}', '{OVERSEAS}', '{RETURN}', true, 'RE_EXPORT', '{FNL}', 'LEDGER', '{EG-REFUND-UNUSED}'),
  ('EX06', 20, 'EXPORT', '{MAINLAND}', '{OVERSEAS}', '{RETURN}', true, 'RE_EXPORT', '{TMP}', 'LEDGER', '{EG-TEMP-RELEASE}'),
  ('EX07', 21, 'EXPORT', '{MAINLAND}', '{OVERSEAS,FREE_ZONE,ECONOMIC_ZONE}', '{SELL}', true, 'EXPORT', '{EDF,QIZ,COO,TAD,ICA,IDA}', 'LEDGER', '{EG-TEMP-ADMISSION}'),
  ('EX08', 22, 'EXPORT', '{MAINLAND}', '{OVERSEAS,FREE_ZONE,ECONOMIC_ZONE}', '{SELL}', true, 'EXPORT', '{EDF,QIZ,COO,DRW,ICA,IDA}', 'LEDGER', '{EG-DRAWBACK}'),
  ('EX09', 23, 'EXPORT', '{BONDED}', '{OVERSEAS}', '{SELL,RETURN}', false, 'RE_EXPORT', '{}', 'FILE', '{EG-WAREHOUSE,EG-TRANSIT}'),
  ('EX10', 24, 'EXPORT', '{FREE_ZONE}', '{OVERSEAS}', '{SELL,USE,REPAIR,RETURN}', false, 'EXPORT', '{QIZ,COO,FZN,ICA}', 'LEDGER', '{EG-FREE-ZONE}'),
  ('EX11', 25, 'EXPORT', '{MAINLAND}', '{FREE_ZONE}', '{SELL,USE,PROCESS,STORE,REPAIR}', false, 'EXPORT', '{FZN}', 'FILE', '{EG-FREE-ZONE}'),
  ('EX12', 26, 'EXPORT', '{ECONOMIC_ZONE}', '{OVERSEAS}', '{SELL,USE,REPAIR,RETURN}', false, 'EXPORT', '{QIZ,COO,EZN,ICA}', 'LEDGER', '{EG-ECONOMIC-ZONE}'),
  ('EX13', 27, 'EXPORT', '{MAINLAND}', '{ECONOMIC_ZONE}', '{SELL,USE,PROCESS,STORE,REPAIR}', false, 'EXPORT', '{EZN}', 'FILE', '{EG-ECONOMIC-ZONE}'),
  ('EX14', 28, 'EXPORT', '{MAINLAND,BONDED,DUTY_FREE}', '{OVERSEAS}', '{TRANSFER}', false, null, '{}', 'FILE', '{EG-DUTY-FREE}'),
  ('EX15', 29, 'EXPORT', '{OVERSEAS}', '{OVERSEAS}', '{SELL,USE}', true, null, '{}', 'FILE', '{EG-TEMP-EXPORT}'),
  ('TR01', 30, 'TRANSIT', '{OVERSEAS}', '{OVERSEAS}', '{TRANSFER}', false, 'TRANSIT', '{}', 'FILE', '{EG-TRANSIT}'),
  ('TR02', 31, 'TRANSIT', '{OVERSEAS}', '{OVERSEAS}', '{TRANSFER}', false, 'TRANSIT', '{}', 'FILE', '{EG-TRANSIT}'),
  ('TR03', 32, 'TRANSIT', '{CUSTOMS_OFFICE,TEMP_STORE}', '{CUSTOMS_OFFICE,TEMP_STORE,BONDED,FREE_ZONE,ECONOMIC_ZONE,DUTY_FREE}', '{TRANSFER}', false, 'TRANSIT', '{}', 'FILE', '{EG-TRANSIT}'),
  ('TR04', 33, 'TRANSIT', '{BONDED,FREE_ZONE,ECONOMIC_ZONE}', '{BONDED,FREE_ZONE,ECONOMIC_ZONE}', '{TRANSFER,PROCESS,SELL,STORE}', false, null, '{FZN,EZN}', 'FILE', '{EG-FREE-ZONE,EG-WAREHOUSE}'),
  ('ST01', 34, 'STORAGE', '{OVERSEAS,CUSTOMS_OFFICE}', '{TEMP_STORE}', '{STORE}', false, null, '{}', 'FILE', '{EG-TEMP-STORAGE}');

create table cst.file_fit (
  purpose text not null check (purpose ~ '^(IP|EP)[0-9]{2}$'),
  route text not null references cst.file_route (code),
  verdict text not null check (verdict in ('ALLOWED', 'CONDITIONAL', 'PROHIBITED', 'OUT', 'PENDING')),
  primary key (purpose, route)
);
comment on table cst.file_fit is '[Purposes and customs routes|Customs|purpose|purpose,route,verdict] Whether a purpose fits a customs route. A combination that is not here waits for a legal review, it is never taken as allowed.';
create index ix_file_fit_route on cst.file_fit (route);
insert into cst.file_fit (purpose, route, verdict) values
  ('IP01', 'IM01', 'ALLOWED'), ('IP01', 'IM02', 'CONDITIONAL'), ('IP01', 'IM03', 'PENDING'), ('IP01', 'IM04', 'OUT'), ('IP01', 'IM05', 'PENDING'), ('IP01', 'IM06', 'OUT'), ('IP01', 'IM07', 'OUT'), ('IP01', 'IM08', 'CONDITIONAL'), ('IP01', 'IM09', 'CONDITIONAL'), ('IP01', 'IM10', 'CONDITIONAL'), ('IP01', 'IM11', 'CONDITIONAL'), ('IP01', 'IM12', 'CONDITIONAL'), ('IP01', 'IM13', 'CONDITIONAL'), ('IP01', 'IM14', 'CONDITIONAL'),
  ('IP02', 'IM01', 'ALLOWED'), ('IP02', 'IM02', 'CONDITIONAL'), ('IP02', 'IM03', 'CONDITIONAL'), ('IP02', 'IM04', 'OUT'), ('IP02', 'IM05', 'CONDITIONAL'), ('IP02', 'IM06', 'OUT'), ('IP02', 'IM07', 'OUT'), ('IP02', 'IM08', 'CONDITIONAL'), ('IP02', 'IM09', 'CONDITIONAL'), ('IP02', 'IM10', 'CONDITIONAL'), ('IP02', 'IM11', 'CONDITIONAL'), ('IP02', 'IM12', 'CONDITIONAL'), ('IP02', 'IM13', 'OUT'), ('IP02', 'IM14', 'CONDITIONAL'),
  ('IP03', 'IM01', 'ALLOWED'), ('IP03', 'IM02', 'CONDITIONAL'), ('IP03', 'IM03', 'OUT'), ('IP03', 'IM04', 'CONDITIONAL'), ('IP03', 'IM05', 'PENDING'), ('IP03', 'IM06', 'OUT'), ('IP03', 'IM07', 'OUT'), ('IP03', 'IM08', 'CONDITIONAL'), ('IP03', 'IM09', 'CONDITIONAL'), ('IP03', 'IM10', 'CONDITIONAL'), ('IP03', 'IM11', 'CONDITIONAL'), ('IP03', 'IM12', 'CONDITIONAL'), ('IP03', 'IM13', 'OUT'), ('IP03', 'IM14', 'CONDITIONAL'),
  ('IP04', 'IM01', 'CONDITIONAL'), ('IP04', 'IM02', 'CONDITIONAL'), ('IP04', 'IM03', 'OUT'), ('IP04', 'IM04', 'CONDITIONAL'), ('IP04', 'IM05', 'OUT'), ('IP04', 'IM06', 'OUT'), ('IP04', 'IM07', 'CONDITIONAL'), ('IP04', 'IM08', 'PENDING'), ('IP04', 'IM09', 'OUT'), ('IP04', 'IM10', 'PENDING'), ('IP04', 'IM11', 'OUT'), ('IP04', 'IM12', 'PENDING'), ('IP04', 'IM13', 'OUT'), ('IP04', 'IM14', 'PENDING'),
  ('IP05', 'IM01', 'ALLOWED'), ('IP05', 'IM02', 'CONDITIONAL'), ('IP05', 'IM03', 'PENDING'), ('IP05', 'IM04', 'CONDITIONAL'), ('IP05', 'IM05', 'PENDING'), ('IP05', 'IM06', 'OUT'), ('IP05', 'IM07', 'OUT'), ('IP05', 'IM08', 'CONDITIONAL'), ('IP05', 'IM09', 'PENDING'), ('IP05', 'IM10', 'CONDITIONAL'), ('IP05', 'IM11', 'PENDING'), ('IP05', 'IM12', 'CONDITIONAL'), ('IP05', 'IM13', 'OUT'), ('IP05', 'IM14', 'CONDITIONAL'),
  ('IP06', 'IM01', 'CONDITIONAL'), ('IP06', 'IM02', 'CONDITIONAL'), ('IP06', 'IM03', 'PENDING'), ('IP06', 'IM04', 'PENDING'), ('IP06', 'IM05', 'OUT'), ('IP06', 'IM06', 'OUT'), ('IP06', 'IM07', 'OUT'), ('IP06', 'IM08', 'PENDING'), ('IP06', 'IM09', 'PENDING'), ('IP06', 'IM10', 'PENDING'), ('IP06', 'IM11', 'PENDING'), ('IP06', 'IM12', 'PENDING'), ('IP06', 'IM13', 'OUT'), ('IP06', 'IM14', 'PENDING'),
  ('IP07', 'IM01', 'CONDITIONAL'), ('IP07', 'IM02', 'CONDITIONAL'), ('IP07', 'IM03', 'OUT'), ('IP07', 'IM04', 'CONDITIONAL'), ('IP07', 'IM05', 'OUT'), ('IP07', 'IM06', 'OUT'), ('IP07', 'IM07', 'CONDITIONAL'), ('IP07', 'IM08', 'CONDITIONAL'), ('IP07', 'IM09', 'PENDING'), ('IP07', 'IM10', 'PENDING'), ('IP07', 'IM11', 'PENDING'), ('IP07', 'IM12', 'PENDING'), ('IP07', 'IM13', 'OUT'), ('IP07', 'IM14', 'CONDITIONAL'),
  ('IP08', 'IM01', 'CONDITIONAL'), ('IP08', 'IM02', 'PENDING'), ('IP08', 'IM03', 'OUT'), ('IP08', 'IM04', 'CONDITIONAL'), ('IP08', 'IM05', 'OUT'), ('IP08', 'IM06', 'PENDING'), ('IP08', 'IM07', 'CONDITIONAL'), ('IP08', 'IM08', 'PENDING'), ('IP08', 'IM09', 'PENDING'), ('IP08', 'IM10', 'PENDING'), ('IP08', 'IM11', 'PENDING'), ('IP08', 'IM12', 'PENDING'), ('IP08', 'IM13', 'OUT'), ('IP08', 'IM14', 'CONDITIONAL'),
  ('IP09', 'IM01', 'CONDITIONAL'), ('IP09', 'IM02', 'PENDING'), ('IP09', 'IM03', 'OUT'), ('IP09', 'IM04', 'OUT'), ('IP09', 'IM05', 'OUT'), ('IP09', 'IM06', 'CONDITIONAL'), ('IP09', 'IM07', 'CONDITIONAL'), ('IP09', 'IM08', 'PENDING'), ('IP09', 'IM09', 'PENDING'), ('IP09', 'IM10', 'PENDING'), ('IP09', 'IM11', 'PENDING'), ('IP09', 'IM12', 'PENDING'), ('IP09', 'IM13', 'OUT'), ('IP09', 'IM14', 'OUT'),
  ('IP10', 'IM01', 'PENDING'), ('IP10', 'IM02', 'OUT'), ('IP10', 'IM03', 'CONDITIONAL'), ('IP10', 'IM04', 'OUT'), ('IP10', 'IM05', 'CONDITIONAL'), ('IP10', 'IM06', 'OUT'), ('IP10', 'IM07', 'OUT'), ('IP10', 'IM08', 'PENDING'), ('IP10', 'IM09', 'CONDITIONAL'), ('IP10', 'IM10', 'CONDITIONAL'), ('IP10', 'IM11', 'CONDITIONAL'), ('IP10', 'IM12', 'CONDITIONAL'), ('IP10', 'IM13', 'OUT'), ('IP10', 'IM14', 'CONDITIONAL'),
  ('IP11', 'IM01', 'CONDITIONAL'), ('IP11', 'IM02', 'CONDITIONAL'), ('IP11', 'IM03', 'OUT'), ('IP11', 'IM04', 'CONDITIONAL'), ('IP11', 'IM05', 'OUT'), ('IP11', 'IM06', 'OUT'), ('IP11', 'IM07', 'OUT'), ('IP11', 'IM08', 'CONDITIONAL'), ('IP11', 'IM09', 'CONDITIONAL'), ('IP11', 'IM10', 'CONDITIONAL'), ('IP11', 'IM11', 'CONDITIONAL'), ('IP11', 'IM12', 'CONDITIONAL'), ('IP11', 'IM13', 'OUT'), ('IP11', 'IM14', 'CONDITIONAL'),
  ('IP12', 'IM01', 'CONDITIONAL'), ('IP12', 'IM02', 'CONDITIONAL'), ('IP12', 'IM03', 'OUT'), ('IP12', 'IM04', 'CONDITIONAL'), ('IP12', 'IM05', 'OUT'), ('IP12', 'IM06', 'OUT'), ('IP12', 'IM07', 'CONDITIONAL'), ('IP12', 'IM08', 'PENDING'), ('IP12', 'IM09', 'OUT'), ('IP12', 'IM10', 'OUT'), ('IP12', 'IM11', 'OUT'), ('IP12', 'IM12', 'OUT'), ('IP12', 'IM13', 'PENDING'), ('IP12', 'IM14', 'PENDING'),
  ('EP01', 'EX01', 'ALLOWED'), ('EP01', 'EX02', 'OUT'), ('EP01', 'EX03', 'OUT'), ('EP01', 'EX04', 'OUT'), ('EP01', 'EX05', 'OUT'), ('EP01', 'EX06', 'OUT'), ('EP01', 'EX07', 'CONDITIONAL'), ('EP01', 'EX08', 'CONDITIONAL'), ('EP01', 'EX09', 'PENDING'), ('EP01', 'EX10', 'CONDITIONAL'), ('EP01', 'EX11', 'CONDITIONAL'), ('EP01', 'EX12', 'CONDITIONAL'), ('EP01', 'EX13', 'CONDITIONAL'), ('EP01', 'EX14', 'CONDITIONAL'), ('EP01', 'EX15', 'OUT'),
  ('EP02', 'EX01', 'ALLOWED'), ('EP02', 'EX02', 'OUT'), ('EP02', 'EX03', 'OUT'), ('EP02', 'EX04', 'OUT'), ('EP02', 'EX05', 'OUT'), ('EP02', 'EX06', 'OUT'), ('EP02', 'EX07', 'PENDING'), ('EP02', 'EX08', 'PENDING'), ('EP02', 'EX09', 'CONDITIONAL'), ('EP02', 'EX10', 'CONDITIONAL'), ('EP02', 'EX11', 'CONDITIONAL'), ('EP02', 'EX12', 'CONDITIONAL'), ('EP02', 'EX13', 'CONDITIONAL'), ('EP02', 'EX14', 'CONDITIONAL'), ('EP02', 'EX15', 'OUT'),
  ('EP03', 'EX01', 'CONDITIONAL'), ('EP03', 'EX02', 'CONDITIONAL'), ('EP03', 'EX03', 'OUT'), ('EP03', 'EX04', 'OUT'), ('EP03', 'EX05', 'OUT'), ('EP03', 'EX06', 'OUT'), ('EP03', 'EX07', 'PENDING'), ('EP03', 'EX08', 'PENDING'), ('EP03', 'EX09', 'PENDING'), ('EP03', 'EX10', 'PENDING'), ('EP03', 'EX11', 'PENDING'), ('EP03', 'EX12', 'PENDING'), ('EP03', 'EX13', 'PENDING'), ('EP03', 'EX14', 'PENDING'), ('EP03', 'EX15', 'OUT'),
  ('EP04', 'EX01', 'OUT'), ('EP04', 'EX02', 'CONDITIONAL'), ('EP04', 'EX03', 'OUT'), ('EP04', 'EX04', 'OUT'), ('EP04', 'EX05', 'OUT'), ('EP04', 'EX06', 'CONDITIONAL'), ('EP04', 'EX07', 'OUT'), ('EP04', 'EX08', 'OUT'), ('EP04', 'EX09', 'PENDING'), ('EP04', 'EX10', 'PENDING'), ('EP04', 'EX11', 'OUT'), ('EP04', 'EX12', 'PENDING'), ('EP04', 'EX13', 'OUT'), ('EP04', 'EX14', 'OUT'), ('EP04', 'EX15', 'CONDITIONAL'),
  ('EP05', 'EX01', 'OUT'), ('EP05', 'EX02', 'PENDING'), ('EP05', 'EX03', 'CONDITIONAL'), ('EP05', 'EX04', 'OUT'), ('EP05', 'EX05', 'OUT'), ('EP05', 'EX06', 'PENDING'), ('EP05', 'EX07', 'OUT'), ('EP05', 'EX08', 'OUT'), ('EP05', 'EX09', 'PENDING'), ('EP05', 'EX10', 'PENDING'), ('EP05', 'EX11', 'PENDING'), ('EP05', 'EX12', 'PENDING'), ('EP05', 'EX13', 'PENDING'), ('EP05', 'EX14', 'OUT'), ('EP05', 'EX15', 'CONDITIONAL'),
  ('EP06', 'EX01', 'PENDING'), ('EP06', 'EX02', 'OUT'), ('EP06', 'EX03', 'OUT'), ('EP06', 'EX04', 'CONDITIONAL'), ('EP06', 'EX05', 'CONDITIONAL'), ('EP06', 'EX06', 'CONDITIONAL'), ('EP06', 'EX07', 'PENDING'), ('EP06', 'EX08', 'PENDING'), ('EP06', 'EX09', 'CONDITIONAL'), ('EP06', 'EX10', 'CONDITIONAL'), ('EP06', 'EX11', 'OUT'), ('EP06', 'EX12', 'CONDITIONAL'), ('EP06', 'EX13', 'OUT'), ('EP06', 'EX14', 'OUT'), ('EP06', 'EX15', 'OUT'),
  ('EP07', 'EX01', 'CONDITIONAL'), ('EP07', 'EX02', 'OUT'), ('EP07', 'EX03', 'PENDING'), ('EP07', 'EX04', 'OUT'), ('EP07', 'EX05', 'OUT'), ('EP07', 'EX06', 'OUT'), ('EP07', 'EX07', 'CONDITIONAL'), ('EP07', 'EX08', 'CONDITIONAL'), ('EP07', 'EX09', 'PENDING'), ('EP07', 'EX10', 'CONDITIONAL'), ('EP07', 'EX11', 'CONDITIONAL'), ('EP07', 'EX12', 'CONDITIONAL'), ('EP07', 'EX13', 'CONDITIONAL'), ('EP07', 'EX14', 'CONDITIONAL'), ('EP07', 'EX15', 'OUT'),
  ('EP08', 'EX01', 'PENDING'), ('EP08', 'EX02', 'OUT'), ('EP08', 'EX03', 'OUT'), ('EP08', 'EX04', 'OUT'), ('EP08', 'EX05', 'OUT'), ('EP08', 'EX06', 'OUT'), ('EP08', 'EX07', 'PENDING'), ('EP08', 'EX08', 'PENDING'), ('EP08', 'EX09', 'PENDING'), ('EP08', 'EX10', 'PENDING'), ('EP08', 'EX11', 'OUT'), ('EP08', 'EX12', 'PENDING'), ('EP08', 'EX13', 'OUT'), ('EP08', 'EX14', 'CONDITIONAL'), ('EP08', 'EX15', 'OUT'),
  ('EP09', 'EX01', 'CONDITIONAL'), ('EP09', 'EX02', 'CONDITIONAL'), ('EP09', 'EX03', 'OUT'), ('EP09', 'EX04', 'OUT'), ('EP09', 'EX05', 'OUT'), ('EP09', 'EX06', 'CONDITIONAL'), ('EP09', 'EX07', 'OUT'), ('EP09', 'EX08', 'OUT'), ('EP09', 'EX09', 'OUT'), ('EP09', 'EX10', 'PENDING'), ('EP09', 'EX11', 'OUT'), ('EP09', 'EX12', 'PENDING'), ('EP09', 'EX13', 'OUT'), ('EP09', 'EX14', 'PENDING'), ('EP09', 'EX15', 'PENDING'),
  ('EP10', 'EX01', 'OUT'), ('EP10', 'EX02', 'OUT'), ('EP10', 'EX03', 'OUT'), ('EP10', 'EX04', 'OUT'), ('EP10', 'EX05', 'OUT'), ('EP10', 'EX06', 'OUT'), ('EP10', 'EX07', 'PENDING'), ('EP10', 'EX08', 'PENDING'), ('EP10', 'EX09', 'PENDING'), ('EP10', 'EX10', 'OUT'), ('EP10', 'EX11', 'CONDITIONAL'), ('EP10', 'EX12', 'OUT'), ('EP10', 'EX13', 'CONDITIONAL'), ('EP10', 'EX14', 'CONDITIONAL'), ('EP10', 'EX15', 'OUT');

create table cst.file_step (
  code text primary key check (code ~ '^[A-Z_]{3,30}$'),
  sort smallint not null,
  kind text not null check (kind in ('DOC', 'TASK')),
  stage text not null check (stage in ('PREPARE', 'DECLARE', 'INSPECT', 'RELEASE', 'SETTLE')),
  routes text[] not null check (cardinality(routes) > 0),
  only_when boolean not null,
  who text not null check (who in ('LOGISTICS', 'BROKER', 'FINANCE', 'FACTORY')),
  source text check (source ~ '^[A-Z0-9-]{3,40}$')
);
comment on table cst.file_step is '[Checklist of the customs routes|Customs|code|code,kind,stage,who,only_when] The papers and tasks of a customs file, for the routes that need them.';
comment on column cst.file_step.only_when is 'Needed only in the case the page names; a person can say that it is not needed';
insert into cst.file_step (code, sort, kind, stage, routes, only_when, who, source) values
  ('PARTY', 1, 'TASK', 'PREPARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,EX15}', false, 'LOGISTICS', null),
  ('MANDATE', 2, 'DOC', 'PREPARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,EX15,TR01,TR02,TR03,TR04,ST01}', true, 'LOGISTICS', null),
  ('INVOICE', 3, 'DOC', 'PREPARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,EX15}', false, 'LOGISTICS', 'EG-DECLARATION'),
  ('PACKING', 4, 'DOC', 'PREPARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,EX15}', true, 'LOGISTICS', 'EG-DECLARATION'),
  ('TRANSPORT', 5, 'DOC', 'PREPARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM11,IM13,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,TR01,TR02,TR03,TR04,ST01}', false, 'LOGISTICS', 'EG-DECLARATION'),
  ('ACID', 6, 'DOC', 'PREPARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM11,IM13}', true, 'LOGISTICS', 'EG-ACI'),
  ('UCRD', 7, 'DOC', 'PREPARE', '{EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX12,EX14}', true, 'LOGISTICS', 'EG-EXPORT-SYSTEM'),
  ('TARIFF', 8, 'TASK', 'PREPARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,EX15}', false, 'BROKER', 'EG-DECLARATION'),
  ('PERMIT', 9, 'DOC', 'PREPARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,EX15}', true, 'BROKER', null),
  ('ORIGIN', 10, 'DOC', 'PREPARE', '{IM01,IM02,IM10,IM12,EX01,EX07,EX08,EX10,EX12}', true, 'LOGISTICS', 'EG-DECLARATION'),
  ('RELIEF', 11, 'DOC', 'PREPARE', '{IM02}', false, 'BROKER', 'EG-EXEMPTION'),
  ('EARLIER', 12, 'DOC', 'PREPARE', '{IM06,IM07,IM14,EX05,EX06,EX07,EX08,EX15}', false, 'BROKER', null),
  ('LICENCE', 13, 'DOC', 'PREPARE', '{IM09,IM10,EX10,EX11,IM11,IM12,EX12,EX13,IM08,EX09,IM13,TR04,ST01}', false, 'LOGISTICS', null),
  ('ZONE', 14, 'DOC', 'PREPARE', '{IM09,IM10,EX10,EX11,IM11,IM12,EX12,EX13}', false, 'LOGISTICS', null),
  ('CONTRACT', 15, 'DOC', 'PREPARE', '{IM04,EX02,EX03}', false, 'LOGISTICS', null),
  ('IDENTITY', 16, 'TASK', 'PREPARE', '{IM04,IM06,IM07,EX02,EX03,EX05,EX06}', false, 'LOGISTICS', 'EG-TEMP-EXPORT'),
  ('MADE_FROM', 17, 'TASK', 'PREPARE', '{EX07,EX08}', false, 'FACTORY', 'EG-TEMP-ADMISSION'),
  ('ICA_LETTER', 18, 'DOC', 'PREPARE', '{IM03,IM05,EX07,EX08}', false, 'FACTORY', 'EG-DRAWBACK'),
  ('REFUSAL', 19, 'DOC', 'PREPARE', '{EX04,EX05}', false, 'LOGISTICS', 'EG-REJECTED'),
  ('AGREED', 20, 'DOC', 'PREPARE', '{IM14,EX15}', false, 'BROKER', null),
  ('BENEFITS', 21, 'TASK', 'PREPARE', '{IM06,IM07,EX05}', false, 'FINANCE', 'EG-RETURNED-EXPORT'),
  ('DELIVERY', 22, 'DOC', 'DECLARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM11,IM13}', false, 'LOGISTICS', 'EG-DECLARATION'),
  ('SHIP_PERMIT', 23, 'DOC', 'DECLARE', '{EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX12,EX14}', false, 'LOGISTICS', 'EG-DECLARATION'),
  ('VALUE', 24, 'TASK', 'DECLARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,EX15}', false, 'FINANCE', 'EG-DECLARATION'),
  ('TAXES', 25, 'TASK', 'DECLARE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14}', false, 'FINANCE', 'EG-PAYMENT'),
  ('GUARANTEE', 26, 'DOC', 'DECLARE', '{IM03,IM04,IM08,IM09,IM11,IM13,EX09,TR02,TR03,TR04}', false, 'FINANCE', null),
  ('COUNT', 27, 'TASK', 'INSPECT', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX11,EX12,EX13,EX14,EX15,TR01,TR02,TR03,TR04,ST01}', false, 'BROKER', null),
  ('SAMPLES', 28, 'TASK', 'INSPECT', '{IM03}', false, 'BROKER', 'EG-TEMP-ADMISSION'),
  ('DESCRIBED', 29, 'DOC', 'INSPECT', '{EX02,EX03}', false, 'BROKER', 'EG-TEMP-EXPORT'),
  ('PAY', 30, 'TASK', 'RELEASE', '{IM01,IM02,IM05,IM10,IM12,IM14}', false, 'FINANCE', 'EG-PAYMENT'),
  ('RECEIVE', 31, 'TASK', 'RELEASE', '{IM01,IM02,IM03,IM04,IM05,IM06,IM07,IM08,IM09,IM10,IM11,IM12,IM13,IM14,EX11,EX13,TR03,TR04,ST01}', false, 'LOGISTICS', null),
  ('EXIT', 32, 'DOC', 'RELEASE', '{EX01,EX02,EX03,EX04,EX05,EX06,EX07,EX08,EX09,EX10,EX12,EX14,TR01,TR02}', false, 'LOGISTICS', 'EG-DECLARATION'),
  ('ARRIVED', 33, 'DOC', 'SETTLE', '{TR02,TR03,TR04,IM09,IM11}', false, 'BROKER', 'EG-TRANSIT'),
  ('LAST_DAY', 34, 'TASK', 'SETTLE', '{IM03,IM04,IM05,IM08,ST01,EX02,EX03}', false, 'BROKER', null),
  ('SETTLE', 35, 'TASK', 'SETTLE', '{IM03,IM04,IM08,EX06,EX07,EX09,EX02,EX03,IM07,EX15,IM14}', false, 'BROKER', null),
  ('CLAIM', 36, 'TASK', 'SETTLE', '{EX05,EX08}', false, 'FINANCE', 'EG-DRAWBACK'),
  ('BACK', 37, 'TASK', 'SETTLE', '{IM04,EX06,EX07,TR02}', true, 'FINANCE', null);

-- 3. The file of a shipment ----------------------------------------------------------------------------------------------------------------------------------------
create table cst.customs_file (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  part_no smallint not null default 1 check (part_no between 1 and 50),
  covers text check (length(covers) <= 500),
  from_place text check (from_place in ('OVERSEAS', 'MAINLAND', 'CUSTOMS_OFFICE', 'TEMP_STORE', 'BONDED', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DUTY_FREE')),
  to_place text check (to_place in ('OVERSEAS', 'MAINLAND', 'CUSTOMS_OFFICE', 'TEMP_STORE', 'BONDED', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DUTY_FREE')),
  use_code text check (use_code in ('SELL', 'USE', 'PROCESS', 'STORE', 'REPAIR', 'RETURN', 'TRANSFER')),
  earlier boolean,
  earlier_ref text check (length(earlier_ref) <= 200),
  purpose text check (purpose ~ '^(IP|EP)[0-9]{2}$'),
  route text references cst.file_route (code),
  verdict text check (verdict in ('ALLOWED', 'CONDITIONAL', 'PENDING')),
  rules jsonb,
  chosen_by uuid,
  chosen_at timestamptz,
  review text check (review in ('ASKED', 'AGREED')),
  ready_by uuid,
  ready_at timestamptz,
  closed_by uuid,
  closed_at timestamptz,
  owner_id uuid references public.users (id) on delete set null,
  due_on date,
  opened_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shipment_id, part_no),
  check ((route is null) = (verdict is null)),
  check (ready_at is null or route is not null),
  check (closed_at is null or ready_at is not null)
);
comment on table cst.customs_file is '[Customs files|Customs|route|part_no,route,purpose,verdict,due_on] The way of a shipment through customs: movement, purpose, route, checklist and what the authority did. Always belongs to a shipment; a shipment with goods of two routes has two parts.';
comment on column cst.customs_file.rules is 'The rule and its sources as they were when the route was chosen';
create index ix_customs_file_tenant on cst.customs_file (tenant_id);
create index ix_customs_file_route on cst.customs_file (route);
create index ix_customs_file_owner on cst.customs_file (owner_id);

create table cst.customs_file_item (
  id bigint generated always as identity primary key,
  file_id uuid not null references cst.customs_file (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  step text not null references cst.file_step (code),
  status text not null default 'OPEN' check (status in ('OPEN', 'DONE', 'NOT_NEEDED')),
  reference text check (length(reference) <= 200),
  valid_until date,
  note text check (length(note) <= 1000),
  done_by uuid,
  done_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (file_id, step),
  check ((status = 'OPEN') = (done_at is null))
);
comment on table cst.customs_file_item is '[Checklist of a customs file|Customs|step|step,status,reference,valid_until] Each paper and task of a customs file, with its number, last day and who did it.';
create index ix_customs_file_item_tenant on cst.customs_file_item (tenant_id);
create index ix_customs_file_item_step on cst.customs_file_item (step);

create table cst.customs_file_event (
  id bigint generated always as identity primary key,
  file_id uuid not null references cst.customs_file (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('OPENED', 'ANSWERED', 'CHOSEN', 'REVIEW_ASKED', 'REVIEW_AGREED', 'REVIEW_REFUSED', 'READY', 'NOT_READY', 'SPLIT', 'CLOSED', 'REOPENED', 'TAKEN_BACK',
    'SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED', 'RELEASED', 'LEFT', 'CANCELLED')),
  happened_on date not null default current_date,
  reference text check (length(reference) <= 200),
  packages numeric check (packages > 0),
  note text check (length(note) <= 1000),
  takes_back bigint references cst.customs_file_event (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'TAKEN_BACK') = (takes_back is not null))
);
comment on table cst.customs_file_event is '[History of a customs file|Customs|kind|kind,happened_on,reference,packages,note] What people decided and what the authority did, each with its evidence. Never changed: a wrong line is taken back by another one.';
create index ix_customs_file_event_file on cst.customs_file_event (file_id);
create index ix_customs_file_event_tenant on cst.customs_file_event (tenant_id);
create unique index ux_customs_file_event_back on cst.customs_file_event (takes_back);

do $$
declare t text;
begin
  foreach t in array array['file_route', 'file_fit', 'file_step'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy read_all on cst.%I for select to authenticated using (true)', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
  foreach t in array array['customs_file', 'customs_file_item', 'customs_file_event'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;
-- the history of a file goes only together with its shipment
create function cst.trg_file_history_stays() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from cst.customs_file f where f.id = old.file_id) then return old; end if;
  raise exception 'The history of a customs file is never changed. Take the line back instead.';
end $$;
create trigger trg_10_stays before update or delete on cst.customs_file_event for each row execute function cst.trg_file_history_stays();

-- 4. The file opens when STEP 4 hands the shipment to customs ----------------------------------------------------------------------------------------------------------
create function cst.fn_file_open(p_shipment uuid) returns uuid language plpgsql set search_path = '' as $$
declare s record; v_id uuid; v_own text;
begin
  select h.id, h.tenant_id, m.code::text as flow into s from public.shipments h join public.modules m on m.id = h.module_id where h.id = p_shipment;
  if s.flow is null or s.flow not in ('FIN', 'FOU') then return null; end if;
  -- the licence says that the organization is in a zone; without one the mainland is proposed, and a person confirms it
  select coalesce(min(z.regime), 'MAINLAND') into v_own from cst.zone_licence z where z.tenant_id = s.tenant_id and (z.valid_to is null or z.valid_to >= current_date) having count(distinct z.regime) < 2;
  insert into cst.customs_file (tenant_id, shipment_id, from_place, to_place) values (s.tenant_id, s.id, case when s.flow = 'FIN' then 'OVERSEAS' else v_own end, case when s.flow = 'FIN' then v_own else 'OVERSEAS' end)
    on conflict (shipment_id, part_no) do nothing returning id into v_id;
  if v_id is not null then insert into cst.customs_file_event (file_id, tenant_id, kind) values (v_id, s.tenant_id, 'OPENED'); end if;
  return v_id;
end $$;
revoke all on function cst.fn_file_open(uuid) from public, anon, authenticated;
create function cst.trg_file_opens() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.goes_to = 'CUSTOMS' then perform cst.fn_file_open(new.shipment_id); end if;
  return null;
end $$;
revoke all on function cst.trg_file_opens() from public, anon, authenticated;
create trigger trg_60_customs_file after insert or update of goes_to on ops.shipment_handover for each row execute function cst.trg_file_opens();

-- 5. What the authority did, and the state that follows from it ----------------------------------------------------------------------------------------------------------
-- a line that was taken back does not count, and a cancelled declaration ends everything before it
create function cst.fn_file_facts(p_file uuid) returns table (submitted boolean, registered boolean, assessed boolean, released boolean, released_packages numeric, left_customs boolean, left_packages numeric, holds bigint)
language sql stable set search_path = '' as $$
  with e as (select x.* from cst.customs_file_event x where x.file_id = p_file and not exists (select 1 from cst.customs_file_event b where b.takes_back = x.id)),
    live as (select e.* from e where e.id > coalesce((select max(c.id) from e c where c.kind = 'CANCELLED'), 0))
  select coalesce(bool_or(l.kind = 'SUBMITTED'), false), coalesce(bool_or(l.kind = 'REGISTERED'), false), coalesce(bool_or(l.kind = 'ASSESSED'), false), coalesce(bool_or(l.kind = 'RELEASED'), false),
    sum(l.packages) filter (where l.kind = 'RELEASED'), coalesce(bool_or(l.kind = 'LEFT'), false), sum(l.packages) filter (where l.kind = 'LEFT'),
    count(*) filter (where l.kind = 'HOLD') - count(*) filter (where l.kind = 'HOLD_OVER')
  from live l
$$;
create function cst.fn_file_state(f cst.customs_file) returns text language sql stable set search_path = '' as $$
  select case when f.closed_at is not null then 'CLOSED' when f.review = 'ASKED' or f.verdict = 'PENDING' and f.review is null then 'REVIEW' when f.route is null then 'QUESTION' when f.ready_at is null then 'PREPARE'
    when x.left_customs then 'LEFT' when x.released then 'RELEASED' when x.registered then 'REGISTERED' when x.submitted then 'SUBMITTED' else 'READY' end
  from cst.fn_file_facts(f.id) x
$$;
create function cst.fn_file_sources(p_codes text[]) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'regulation', s.regulation, 'article', s.article, 'says', s.says, 'url', s.url, 'evidence', s.evidence, 'status', cst.fn_source_status(s)) order by s.code), '[]')
  from cst.reg_source s where s.code = any (p_codes)
$$;
-- the routes that cover the movement the person named; what no rule covers is left to a reviewer
create function cst.fn_file_routes(f cst.customs_file) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'needs_earlier', r.needs_earlier, 'regime', r.regime, 'built', r.built, 'fits', case when r.needs_earlier and f.earlier is false then '{}'::jsonb
      else coalesce((select jsonb_object_agg(x.purpose, x.verdict) from cst.file_fit x where x.route = r.code), '{}') end,
      'sources', cst.fn_file_sources(r.sources)) order by r.sort), '[]')
  from cst.file_route r where f.from_place = any (r.from_places) and f.to_place = any (r.to_places) and f.use_code = any (r.uses)
$$;

-- 6. The page CUSTOMS FILES ------------------------------------------------------------------------------------------------------------------------------------------
create function public.fn_file_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('organization', v_t, 'may_approve', ops.fn_may('DUTY', 'APPROVE'), 'may_prepare', ops.fn_may('DUTY', 'PREPARE'),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name), '[]') from public.users u where u.tenant_id = v_t and u.is_active and u.removed_at is null),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'shipment_id', f.shipment_id, 'reference', s.reference, 'part_no', f.part_no, 'parts', (select count(*) from cst.customs_file c where c.shipment_id = f.shipment_id), 'flow', m.code, 'mode', s.mot_code,
        'route', f.route, 'purpose', f.purpose, 'verdict', f.verdict, 'state', cst.fn_file_state(f), 'holds', x.holds, 'opened_on', f.opened_at::date, 'days', current_date - f.opened_at::date,
        'eta', (select max(l.eta)::date from ops.leg l where l.shipment_id = s.id), 'due_on', f.due_on, 'owner', u.full_name, 'office', (select min(d.customs_office) from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED'),
        'next', (select i.step from cst.customs_file_item i join cst.file_step t on t.code = i.step where i.file_id = f.id and i.status = 'OPEN' order by t.sort limit 1),
        'open_items', (select count(*) from cst.customs_file_item i where i.file_id = f.id and i.status = 'OPEN')) order by f.closed_at is not null, f.due_on nulls last, f.opened_at desc, s.reference, f.part_no), '[]')
      from cst.customs_file f join public.shipments s on s.id = f.shipment_id join public.modules m on m.id = s.module_id left join public.users u on u.id = f.owner_id cross join lateral cst.fn_file_facts(f.id) x
      where f.tenant_id = v_t));
end $$;

create function public.fn_file_get(p_file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid; f cst.customs_file; r cst.file_route; x record;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  select * into f from cst.customs_file c where c.id = p_file and c.tenant_id = v_t;
  if f.id is null then raise exception 'This customs file was not found'; end if;
  select * into r from cst.file_route where code = f.route;
  select * into x from cst.fn_file_facts(f.id);
  return jsonb_build_object('state', cst.fn_file_state(f), 'facts', to_jsonb(x), 'routes', cst.fn_file_routes(f),
    'file', to_jsonb(f) - 'tenant_id' - 'chosen_by' - 'ready_by' - 'closed_by' || jsonb_build_object('reference', (select s.reference from public.shipments s where s.id = f.shipment_id), 'regime', r.regime, 'built', r.built),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'step', i.step, 'kind', t.kind, 'stage', t.stage, 'only_when', t.only_when, 'who', t.who, 'status', i.status, 'reference', i.reference, 'valid_until', i.valid_until,
        'note', i.note, 'by', u.full_name, 'on', i.done_at::date) order by t.sort), '[]') from cst.customs_file_item i join cst.file_step t on t.code = i.step left join public.users u on u.id = i.done_by where i.file_id = f.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'on', e.happened_on, 'reference', e.reference, 'packages', e.packages, 'note', e.note, 'takes_back', e.takes_back, 'by', u.full_name,
        'back', exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)) order by e.id desc), '[]') from cst.customs_file_event e left join public.users u on u.id = e.created_by where e.file_id = f.id),
    'declarations', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'type', d.decl_type, 'regime', d.regime, 'status', d.status, 'fits', r.regime is null or d.regime = r.regime) order by d.created_at, d.id), '[]')
      from cst.declaration d where d.shipment_id = f.shipment_id and d.status <> 'CANCELLED'),
    'rules_changed', f.rules is not null and f.rules -> 'sources' is distinct from cst.fn_file_sources(r.sources),
    'modules', (select jsonb_agg(jsonb_build_object('code', c, 'on', public.fn_module_on(v_t, c), 'applies', c = any (r.modules)) order by n)
      from unnest(array['LCM', 'EDF', 'QIZ', 'COO', 'DRW', 'TAD', 'FZN', 'EZN', 'TMP', 'ICA', 'IDA', 'FNL']) with ordinality m (c, n)),
    'papers', cst.fn_papers(f.id));
end $$;

-- a file that a person changes: found, of this organization, open and locked
create function cst.fn_file_for_change(p_file text, p_level text) returns cst.customs_file language plpgsql set search_path = '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', p_level); f cst.customs_file;
begin
  select * into f from cst.customs_file c where c.id = nullif(p_file, '')::uuid and c.tenant_id = v_t for update;
  if f.id is null then raise exception 'This customs file was not found'; end if;
  return f;
end $$;

create function public.fn_file_answer(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare f cst.customs_file; v_moved boolean;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if nullif(p ->> 'from_place', '') is null or nullif(p ->> 'to_place', '') is null or nullif(p ->> 'use_code', '') is null then raise exception 'Say where the goods are now, where they go and what happens to them'; end if;
  if (p ->> 'earlier')::boolean and nullif(trim(p ->> 'earlier_ref'), '') is null then raise exception 'Enter the number of the earlier declaration'; end if;
  v_moved := (f.from_place, f.to_place, f.use_code, f.earlier) is distinct from (p ->> 'from_place', p ->> 'to_place', p ->> 'use_code', (p ->> 'earlier')::boolean);
  if v_moved and f.ready_at is not null then raise exception 'This file is ready for the declaration. Take that back before you change the movement.'; end if;
  update cst.customs_file set from_place = p ->> 'from_place', to_place = p ->> 'to_place', use_code = p ->> 'use_code', earlier = (p ->> 'earlier')::boolean, earlier_ref = nullif(trim(p ->> 'earlier_ref'), ''), covers = nullif(trim(p ->> 'covers'), ''),
    owner_id = (select u.id from public.users u where u.id = nullif(p ->> 'owner_id', '')::uuid and u.tenant_id = f.tenant_id), due_on = nullif(p ->> 'due_on', '')::date, updated_at = now() where id = f.id;
  -- another movement needs its route chosen again
  if v_moved then
    update cst.customs_file set route = null, purpose = null, verdict = null, rules = null, chosen_by = null, chosen_at = null, review = null where id = f.id;
    insert into cst.customs_file_event (file_id, tenant_id, kind, note) values (f.id, f.tenant_id, 'ANSWERED', concat_ws(' > ', p ->> 'from_place', p ->> 'to_place', p ->> 'use_code'));
  end if;
exception
  when check_violation then raise exception 'Say where the goods are now, where they go and what happens to them';
end $$;

create function public.fn_file_choose(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare f cst.customs_file; r cst.file_route; v_verdict text;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if f.ready_at is not null then raise exception 'This file is ready for the declaration. Take that back before you change the route.'; end if;
  select * into r from cst.file_route x where x.code = p ->> 'route' and f.from_place = any (x.from_places) and f.to_place = any (x.to_places) and f.use_code = any (x.uses);
  if r.code is null then raise exception 'This route does not cover the movement of the goods'; end if;
  if r.needs_earlier and f.earlier is not true then raise exception 'This route needs an earlier declaration. Enter its number first.'; end if;
  if nullif(p ->> 'purpose', '') is null then raise exception 'Choose the purpose'; end if;
  select x.verdict into v_verdict from cst.file_fit x where x.purpose = p ->> 'purpose' and x.route = r.code;
  -- what no rule covers waits for a review, it is never taken as allowed
  v_verdict := coalesce(v_verdict, 'PENDING');
  if v_verdict in ('OUT', 'PROHIBITED') then raise exception 'This route is not for this purpose. Choose another route or purpose.'; end if;
  update cst.customs_file set route = r.code, purpose = p ->> 'purpose', verdict = v_verdict, review = null, chosen_by = auth.uid(), chosen_at = now(), updated_at = now(),
    rules = jsonb_build_object('route', r.code, 'version', r.version, 'verdict', v_verdict, 'sources', cst.fn_file_sources(r.sources)) where id = f.id;
  -- papers and tasks that are done stay; what the new route does not need goes, unless somebody wrote on it
  delete from cst.customs_file_item i using cst.file_step t where i.file_id = f.id and t.code = i.step and not r.code = any (t.routes) and i.status = 'OPEN' and i.reference is null and i.note is null;
  insert into cst.customs_file_item (file_id, tenant_id, step) select f.id, f.tenant_id, t.code from cst.file_step t where r.code = any (t.routes) on conflict (file_id, step) do nothing;
  insert into cst.customs_file_event (file_id, tenant_id, kind, reference, note) values (f.id, f.tenant_id, 'CHOSEN', r.code || ' / ' || (p ->> 'purpose'), nullif(trim(p ->> 'note'), ''));
exception
  when check_violation then raise exception 'Choose the purpose';
end $$;

create function public.fn_file_item_save(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare f cst.customs_file; i cst.customs_file_item; t cst.file_step; v_status text := p ->> 'status'; v_ref text := nullif(trim(p ->> 'reference'), ''); v_until date := nullif(p ->> 'valid_until', '')::date; v_note text := nullif(trim(p ->> 'note'), '');
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change((select x.file_id::text from cst.customs_file_item x where x.id = (p ->> 'id')::bigint), 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  select * into i from cst.customs_file_item x where x.id = (p ->> 'id')::bigint for update;
  select * into t from cst.file_step where code = i.step;
  if v_status = 'DONE' and t.kind = 'DOC' and v_ref is null then raise exception 'Enter the number or name of the paper'; end if;
  if v_status = 'DONE' and v_until < current_date then raise exception 'This paper is no longer valid. Enter the new one.'; end if;
  if v_status = 'NOT_NEEDED' and v_note is null then raise exception 'Say why this is not needed'; end if;
  if v_status = 'NOT_NEEDED' and not t.only_when then raise exception 'This route always needs it. It cannot be left out.'; end if;
  if v_status = 'OPEN' and i.status <> 'OPEN' and f.ready_at is not null and t.stage = 'PREPARE' then raise exception 'This file is ready for the declaration. Take that back first.'; end if;
  update cst.customs_file_item set status = v_status, reference = v_ref, valid_until = v_until, note = v_note, updated_at = now(), done_by = case when v_status <> 'OPEN' then auth.uid() end, done_at = case when v_status <> 'OPEN' then now() end where id = i.id;
exception
  when check_violation or not_null_violation then raise exception 'Choose open, done or not needed';
end $$;

-- a fact of the authority: only with its evidence, once, and in an order that can be true
create function public.fn_file_event_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare f cst.customs_file; x record; v_kind text := p ->> 'kind'; v_ref text := nullif(trim(p ->> 'reference'), ''); v_day date := cst.fn_day(p ->> 'happened_on'); v_n numeric := nullif(p ->> 'packages', '')::numeric; v_note text := nullif(trim(p ->> 'note'), ''); v_id bigint;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if v_kind is null or v_kind not in ('SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED', 'RELEASED', 'LEFT', 'CANCELLED') then raise exception 'Choose what happened'; end if;
  if v_ref is null then raise exception 'Enter the number or the paper that proves it'; end if;
  if f.ready_at is null then raise exception 'A second person has to say first that the file is ready for the declaration'; end if;
  if exists (select 1 from cst.customs_file_event e where e.file_id = f.id and e.kind = v_kind and upper(e.reference) = upper(v_ref) and e.happened_on = v_day and not exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)) then
    raise exception 'This is already written down'; end if;
  select * into x from cst.fn_file_facts(f.id);
  if v_kind <> 'SUBMITTED' and not x.submitted then raise exception 'Write down first when the declaration was sent'; end if;
  if v_kind in ('INSPECTED', 'ASSESSED', 'RELEASED', 'LEFT') and not x.registered then raise exception 'Write down first the number customs gave the declaration'; end if;
  if v_kind = 'HOLD_OVER' and x.holds < 1 then raise exception 'No authority holds these goods'; end if;
  if v_kind in ('RELEASED', 'LEFT') and x.holds > 0 then raise exception 'An authority still holds these goods. Write down first that the hold is over.'; end if;
  if v_kind = 'HOLD' and v_note is null then raise exception 'Say which authority holds the goods, and why'; end if;
  if v_kind = 'RELEASED' and exists (select 1 from cst.customs_file_item i join cst.file_step t on t.code = i.step where i.file_id = f.id and i.status = 'OPEN' and t.stage in ('PREPARE', 'DECLARE', 'INSPECT')) then
    raise exception 'Papers or tasks before the release are still open'; end if;
  if v_kind = 'LEFT' and not x.released then raise exception 'Write down first that customs released the goods'; end if;
  if v_kind = 'LEFT' and x.released_packages is not null and v_n is null then raise exception 'Enter how many packages left'; end if;
  if v_kind = 'LEFT' and coalesce(x.left_packages, 0) + v_n > x.released_packages then raise exception 'Customs released % packages and % left before. More cannot leave.', x.released_packages, coalesce(x.left_packages, 0); end if;
  insert into cst.customs_file_event (file_id, tenant_id, kind, happened_on, reference, packages, note) values (f.id, f.tenant_id, v_kind, v_day, v_ref, v_n, v_note) returning id into v_id;
  -- a cancelled declaration is prepared anew
  if v_kind = 'CANCELLED' then update cst.customs_file set ready_at = null, ready_by = null, updated_at = now() where id = f.id; end if;
  return v_id;
exception
  when check_violation then raise exception 'Enter how many packages, above 0';
end $$;

-- the decisions of people: review, ready, split, close, open again, and a wrong line taken back
create function public.fn_file_step(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare f cst.customs_file; x record; e cst.customs_file_event; v_do text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); v_id uuid; v_state text;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', case when v_do in ('REVIEW_AGREED', 'REVIEW_REFUSED', 'READY', 'CLOSED', 'REOPENED') then 'APPROVE' else 'PREPARE' end);
  v_state := cst.fn_file_state(f);
  select * into x from cst.fn_file_facts(f.id);
  if v_state = 'CLOSED' and v_do is distinct from 'REOPENED' then raise exception 'This customs file is closed. Open it again first.'; end if;
  if v_do = 'REVIEW_ASKED' then
    if v_note is null then raise exception 'Say what the reviewer has to decide'; end if;
    if f.route is not null or f.use_code is null then raise exception 'A review is asked for when no route fits the movement'; end if;
    update cst.customs_file set review = 'ASKED', chosen_by = auth.uid(), updated_at = now() where id = f.id;
  elsif v_do in ('REVIEW_AGREED', 'REVIEW_REFUSED') then
    if v_state <> 'REVIEW' then raise exception 'This file does not wait for a review'; end if;
    perform cst.fn_two_people(f.tenant_id, f.chosen_by);
    if v_note is null then raise exception 'Name the text or the person the decision stands on'; end if;
    if f.route is null and v_do = 'REVIEW_AGREED' then raise exception 'No route was chosen. Say in the refusal which movement or route is right.'; end if;
    if v_do = 'REVIEW_AGREED' then update cst.customs_file set review = 'AGREED', updated_at = now() where id = f.id;
    else update cst.customs_file set review = null, route = null, purpose = null, verdict = null, rules = null, updated_at = now() where id = f.id; end if;
  elsif v_do = 'READY' then
    if v_state <> 'PREPARE' then raise exception 'This file cannot be made ready now'; end if;
    perform cst.fn_two_people(f.tenant_id, f.chosen_by);
    if exists (select 1 from cst.customs_file_item i join cst.file_step t on t.code = i.step where i.file_id = f.id and i.status = 'OPEN' and t.stage = 'PREPARE') then raise exception 'Papers or tasks before the declaration are still open'; end if;
    if exists (select 1 from cst.customs_file_item i where i.file_id = f.id and i.status = 'DONE' and i.valid_until < current_date) then raise exception 'A paper of this file is no longer valid'; end if;
    -- nobody has approved the rules as a lawyer yet: the approver says who checked them
    if v_note is null then raise exception 'Say who checked the rules of this route: the customs broker or a legal reviewer'; end if;
    update cst.customs_file set ready_at = now(), ready_by = auth.uid(), updated_at = now() where id = f.id;
  elsif v_do = 'NOT_READY' then
    if f.ready_at is null or x.submitted then raise exception 'The declaration was sent already, or the file is not ready'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    update cst.customs_file set ready_at = null, ready_by = null, updated_at = now() where id = f.id;
  elsif v_do = 'SPLIT' then
    if v_note is null then raise exception 'Say which goods go into the new part'; end if;
    if x.submitted then raise exception 'The declaration was sent already. It cannot be split here.'; end if;
    insert into cst.customs_file (tenant_id, shipment_id, part_no, covers, from_place, to_place, owner_id, due_on)
      select f.tenant_id, f.shipment_id, max(c.part_no) + 1, left(v_note, 500), f.from_place, f.to_place, f.owner_id, f.due_on from cst.customs_file c where c.shipment_id = f.shipment_id returning id into v_id;
    insert into cst.customs_file_event (file_id, tenant_id, kind, note) values (v_id, f.tenant_id, 'OPENED', left(v_note, 1000));
  elsif v_do = 'TAKEN_BACK' then
    select * into e from cst.customs_file_event h where h.id = (p ->> 'event')::bigint and h.file_id = f.id;
    if e.id is null or e.kind not in ('SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED', 'RELEASED', 'LEFT') then raise exception 'Only what the authority did can be taken back'; end if;
    if exists (select 1 from cst.customs_file_event h where h.takes_back = e.id) then raise exception 'This line is taken back already'; end if;
    if exists (select 1 from cst.customs_file_event h where h.file_id = f.id and h.id > e.id and h.kind in ('SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED', 'RELEASED', 'LEFT', 'CANCELLED')
        and not exists (select 1 from cst.customs_file_event b where b.takes_back = h.id)) then raise exception 'Take back the later lines first'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    insert into cst.customs_file_event (file_id, tenant_id, kind, takes_back, reference, note) values (f.id, f.tenant_id, 'TAKEN_BACK', e.id, e.reference, left(v_note, 1000));
    return f.id;
  elsif v_do = 'CLOSED' then
    if v_state <> 'LEFT' then raise exception 'A file is closed after the goods have left customs'; end if;
    perform cst.fn_two_people(f.tenant_id, f.chosen_by);
    if x.holds > 0 then raise exception 'An authority still holds these goods. Write down first that the hold is over.'; end if;
    if exists (select 1 from cst.customs_file_item i where i.file_id = f.id and i.status = 'OPEN') then raise exception 'Papers or tasks of this file are still open'; end if;
    if coalesce(x.left_packages, x.released_packages) is distinct from x.released_packages and v_note is null then raise exception 'Fewer packages left than customs released. Say what happened to the rest.'; end if;
    update cst.customs_file set closed_at = now(), closed_by = auth.uid(), updated_at = now() where id = f.id;
  elsif v_do = 'REOPENED' then
    if v_state <> 'CLOSED' then raise exception 'This file is open'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    update cst.customs_file set closed_at = null, closed_by = null, updated_at = now() where id = f.id;
  else raise exception 'Unknown step'; end if;
  insert into cst.customs_file_event (file_id, tenant_id, kind, note) values (f.id, f.tenant_id, v_do, left(v_note, 1000));
  return coalesce(v_id, f.id);
end $$;

-- every rule in one answer, for the page and for a report
create function public.fn_file_rules() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.fn_need_module('CST');
  perform cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('routes', (select jsonb_agg(jsonb_build_object('code', r.code, 'direction', r.direction, 'version', r.version, 'regime', r.regime, 'built', r.built, 'modules', r.modules, 'sources', cst.fn_file_sources(r.sources),
      'fits', coalesce((select jsonb_object_agg(x.purpose, x.verdict) from cst.file_fit x where x.route = r.code), '{}')) order by r.sort) from cst.file_route r));
end $$;

-- papers can be kept with a customs file
alter table cst.paper drop constraint paper_about_check, add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE', 'YEARLY_REPORT', 'SETTLEMENT', 'COST_ADJUSTMENT', 'EXPOSURE_ANSWER', 'GUARANTEE', 'ORDER_SHARE', 'RULE_EXCEPTION', 'CUSTOMS_FILE'));
do $$
declare d text := replace(pg_get_functiondef('public.fn_cst_paper_save(jsonb)'::regprocedure), chr(13), ''); v_was text := 'when ''GUARANTEE'' then exists (select 1 from cst.guarantee n where n.id = v_of and n.tenant_id = v_t)';
begin
  if (length(d) - length(replace(d, v_was, ''))) <> length(v_was) then raise exception 'fn_cst_paper_save is not as expected'; end if;
  execute replace(d, v_was, v_was || E'\n      when ''CUSTOMS_FILE'' then exists (select 1 from cst.customs_file n where n.id = v_of and n.tenant_id = v_t)');
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.fn_file_home()', 'public.fn_file_get(uuid)', 'public.fn_file_answer(jsonb)', 'public.fn_file_choose(jsonb)', 'public.fn_file_item_save(jsonb)', 'public.fn_file_event_save(jsonb)', 'public.fn_file_step(jsonb)', 'public.fn_file_rules()'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function cst.fn_file_facts(uuid), cst.fn_file_state(cst.customs_file), cst.fn_file_routes(cst.customs_file), cst.fn_file_sources(text[]), cst.fn_file_for_change(text, text), cst.trg_file_history_stays() from public, anon, authenticated;

select public.fn_app_change_note('Customs', 'New page CUSTOMS FILES (/customs/files), the start of all compliance modules. When STEP 4 of a FIN or FOU shipment ends, its customs file opens by itself; without a shipment there is no file. The file asks where the goods are, where they go and what happens to them, shows the customs routes that fit with the reason and the official source, and gives the checklist of papers and tasks. A second person says that it is ready, then each fact of the authority is written down with its evidence: sent, registered, held, inspected, released, left. It leads to the modules that apply: LCM, EDF, QIZ, COO, DRW, TAD, FZN, EZN, TMP, ICA, IDA, FNL. Nothing is sent to customs from the app.');
