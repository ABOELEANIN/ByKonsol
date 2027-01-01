set local lock_timeout = '3s';
-- Inspections and approvals by authorities of an import, first GOEIC and NTRA: which HS codes they look at, one flow per authority with its
-- own statuses, what customs may release meanwhile, goods under custody, and the last days (docs/adr/0107). A new authority needs rows, no tables.

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %: %', p_fn, left(p_old, 60); end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. What the app knows about an authority ---------------------------------------------------------------------------------------------------

create table cst.authority_flow (authority text primary key references cst.permit_authority (code), sort smallint not null, product_paper boolean not null default false, import_paper boolean not null default false);
comment on table cst.authority_flow is '[Authorities with an inspection flow|Customs|authority|authority,product_paper,import_paper] The authorities that look at an import before customs releases it, and the papers each one wants before the shipment.';
insert into cst.authority_flow values ('GOEIC', 1, false, false), ('NTRA', 2, true, true);

-- the names, colours and own values stay with the other statuses of a shipment
alter table ops.status_value drop constraint status_value_area_check, add constraint status_value_area_check check (area ~ '^[A-Z]{2,15}$');
create table cst.authority_status (code text primary key references ops.status_value (code), authority text not null references cst.authority_flow (authority),
  meaning text not null check (meaning in ('START', 'WAIT', 'BACK', 'SAMPLES', 'LAB', 'CUSTODY', 'CLEAR', 'REFUSED', 'APPEAL', 'GONE', 'NOT_NEEDED')), needs text[] not null default '{}' check (needs <@ array['reference', 'paper', 'laboratory', 'samples', 'place', 'note']));
create index on cst.authority_status (authority);
comment on table cst.authority_status is '[Meaning of the statuses of an authority|Customs|code|code,authority,meaning,needs] What each status of an authority means for the release by customs, and what has to be entered with it.';
insert into ops.status_value (code, area, position) values
  ('GOE_TO_REQUEST', 'GOEIC', 1), ('GOE_REQUESTED', 'GOEIC', 2), ('GOE_RETURNED', 'GOEIC', 3), ('GOE_VISUAL', 'GOEIC', 4), ('GOE_SAMPLES', 'GOEIC', 5), ('GOE_LAB', 'GOEIC', 6), ('GOE_CUSTODY', 'GOEIC', 7),
  ('GOE_REFUSED', 'GOEIC', 8), ('GOE_APPEAL', 'GOEIC', 9), ('GOE_CONFORMING', 'GOEIC', 10), ('GOE_GONE', 'GOEIC', 11), ('GOE_NOT_NEEDED', 'GOEIC', 12),
  ('NTR_PAPERS_MISSING', 'NTRA', 1), ('NTR_TO_REQUEST', 'NTRA', 2), ('NTR_REQUESTED', 'NTRA', 3), ('NTR_RETURNED', 'NTRA', 4), ('NTR_REVIEW', 'NTRA', 5), ('NTR_SAMPLES', 'NTRA', 6), ('NTR_REFUSED', 'NTRA', 7), ('NTR_APPROVED', 'NTRA', 8), ('NTR_NOT_NEEDED', 'NTRA', 9);
insert into cst.authority_status values
  ('GOE_TO_REQUEST', 'GOEIC', 'START', '{}'), ('GOE_REQUESTED', 'GOEIC', 'WAIT', '{reference}'), ('GOE_RETURNED', 'GOEIC', 'BACK', '{note}'), ('GOE_VISUAL', 'GOEIC', 'WAIT', '{}'), ('GOE_SAMPLES', 'GOEIC', 'SAMPLES', '{reference,samples}'),
  ('GOE_LAB', 'GOEIC', 'LAB', '{laboratory}'), ('GOE_CUSTODY', 'GOEIC', 'CUSTODY', '{reference,place}'), ('GOE_REFUSED', 'GOEIC', 'REFUSED', '{reference,note}'), ('GOE_APPEAL', 'GOEIC', 'APPEAL', '{reference}'),
  ('GOE_CONFORMING', 'GOEIC', 'CLEAR', '{reference,paper}'), ('GOE_GONE', 'GOEIC', 'GONE', '{reference,paper}'), ('GOE_NOT_NEEDED', 'GOEIC', 'NOT_NEEDED', '{note,paper}'),
  ('NTR_PAPERS_MISSING', 'NTRA', 'START', '{}'), ('NTR_TO_REQUEST', 'NTRA', 'START', '{}'), ('NTR_REQUESTED', 'NTRA', 'WAIT', '{reference}'), ('NTR_RETURNED', 'NTRA', 'BACK', '{note}'), ('NTR_REVIEW', 'NTRA', 'WAIT', '{}'),
  ('NTR_SAMPLES', 'NTRA', 'SAMPLES', '{reference,samples}'), ('NTR_REFUSED', 'NTRA', 'REFUSED', '{reference,note}'), ('NTR_APPROVED', 'NTRA', 'CLEAR', '{reference,paper}'), ('NTR_NOT_NEEDED', 'NTRA', 'NOT_NEEDED', '{note,paper}');

create table cst.authority_day (authority text not null references cst.authority_flow (authority), kind text not null check (kind in ('MOVE', 'APPEAL', 'RETEST', 'RETURN', 'SAMPLES')), days smallint not null check (days > 0), food_days smallint check (food_days > 0), source text not null, primary key (authority, kind));
comment on table cst.authority_day is '[Last days of an authority|Customs|kind|authority,kind,days,food_days] How many days there are to move goods under custody, to appeal, to ask for a new test, to bring refused goods back and to collect samples.';
insert into cst.authority_day values ('GOEIC', 'MOVE', 2, null, 'GOEIC, stages of the inspection'), ('GOEIC', 'APPEAL', 7, null, 'GOEIC, stages of the inspection'), ('GOEIC', 'RETEST', 7, null, 'GOEIC, stages of the inspection'),
  ('GOEIC', 'RETURN', 14, null, 'GOEIC, rules of the inspection'), ('GOEIC', 'SAMPLES', 15, 2, 'GOEIC, rules of the inspection');

create table cst.authority_scope (id uuid primary key default gen_random_uuid(), authority text not null references cst.authority_flow (authority), hs_code text not null check (hs_code ~ '^[0-9]{2,12}$'), whole boolean not null default true,
  numbers boolean not null default false, basis text not null check (length(btrim(basis)) between 1 and 200), goods text not null check (length(btrim(goods)) between 1 and 500), starts_on date, ends_on date check (ends_on >= starts_on), source text check (length(source) <= 500),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (authority, hs_code, basis));
comment on table cst.authority_scope is '[HS codes of the authorities|Customs|id|authority,hs_code,whole,basis,goods,starts_on,ends_on] The HS codes an authority looks at, kept once for everybody by the Portal Super Admin. A code also counts for every longer code that begins with it.';
comment on column cst.authority_scope.whole is 'True: every good of this code waits for the authority. False: the rule means only some goods of this code, so the app asks and stops nothing.';
comment on column cst.authority_scope.numbers is 'True: the authority wants the number (IMEI) of every single device.';
insert into cst.authority_scope (authority, hs_code, whole, basis, goods, numbers) values
  ('GOEIC', '6802', true, 'Annex 8, item 1', 'Marble, granite and building stone articles', false),
  ('GOEIC', '2523', true, 'Annex 8, item 2', 'Cement', false),
  ('GOEIC', '2710', false, 'Annex 8, item 2 bis, Decision 627 of 2010', 'Lubricating oils, butane, petrol, jet fuel, diesel', false),
  ('GOEIC', '320642', true, 'Annex 8, item 3', 'Lithopone and zinc-based pigments', false),
  ('GOEIC', '2817', true, 'Annex 8, item 3 bis, Decision 818 of 2015', 'Zinc oxide', false),
  ('GOEIC', '3208', false, 'Annex 8, item 4', 'Varnishes and paints', false),
  ('GOEIC', '3209', false, 'Annex 8, item 4', 'Varnishes and paints', false),
  ('GOEIC', '3210', false, 'Annex 8, item 4', 'Varnishes and paints', false),
  ('GOEIC', '32', false, 'Annex 8, item 4 bis, Decision 219 of 2012', 'Dyes and colours used in the textile industry', false),
  ('GOEIC', '3215', true, 'Annex 8, item 5', 'Printing and writing ink', false),
  ('GOEIC', '3401', true, 'Annex 8, item 6', 'Soap', false),
  ('GOEIC', '3402', false, 'Annex 8, item 7', 'Industrial detergents and washing preparations, for retail sale or not', false),
  ('GOEIC', '3503', false, 'Annex 8, item 8', 'Gelatin, except for licensed medicine makers', false),
  ('GOEIC', '3506', true, 'Annex 8, item 9', 'Glue', false),
  ('GOEIC', '3605', true, 'Annex 8, item 10', 'Safety matches', false),
  ('GOEIC', '3813', true, 'Annex 8, item 11', 'Charges for fire extinguishers', false),
  ('GOEIC', '390940', true, 'Annex 8, item 12', 'Phenol-formaldehyde moulding powder', false),
  ('GOEIC', '3917', false, 'Annex 8, item 13', 'Pipes, and household, kitchen and sanitary articles of plastics', false),
  ('GOEIC', '3922', false, 'Annex 8, item 13', 'Pipes, and household, kitchen and sanitary articles of plastics', false),
  ('GOEIC', '3923', false, 'Annex 8, item 13', 'Pipes, and household, kitchen and sanitary articles of plastics', false),
  ('GOEIC', '3924', false, 'Annex 8, item 13', 'Pipes, and household, kitchen and sanitary articles of plastics', false),
  ('GOEIC', '3917', false, 'Annex 8, item 13 bis, Decision 169 of 2009', 'Brake, hydraulic and water hoses, tableware of plastics', false),
  ('GOEIC', '4009', false, 'Annex 8, item 13 bis, Decision 169 of 2009', 'Brake, hydraulic and water hoses, tableware of plastics', false),
  ('GOEIC', '3924', false, 'Annex 8, item 13 bis, Decision 169 of 2009', 'Brake, hydraulic and water hoses, tableware of plastics', false),
  ('GOEIC', '3918', true, 'Annex 8, item 14', 'Wall and floor coverings, formica sheets', false),
  ('GOEIC', '392190', true, 'Annex 8, item 14', 'Wall and floor coverings, formica sheets', false),
  ('GOEIC', '392051', true, 'Annex 8, item 15', 'Acrylic sheets', false),
  ('GOEIC', '392690', false, 'Annex 8, item 16', 'Drive belts', false),
  ('GOEIC', '4010', false, 'Annex 8, item 16', 'Drive belts', false),
  ('GOEIC', '5910', false, 'Annex 8, item 16', 'Drive belts', false),
  ('GOEIC', '392690', true, 'Annex 8, item 16 bis (1), Decision 32 of 2006', 'Friction parts of plastics', false),
  ('GOEIC', '392690', false, 'Annex 8, item 16 bis (2), Decision 169 of 2009', 'Reflective triangles', false),
  ('GOEIC', '7020', true, 'Annex 8, item 16 bis (2), Decision 169 of 2009', 'Reflective triangles', false),
  ('GOEIC', '4009', false, 'Annex 8, item 17', 'Fire hoses', false),
  ('GOEIC', '5909', false, 'Annex 8, item 17', 'Fire hoses', false),
  ('GOEIC', '4011', true, 'Annex 8, item 18', 'Tyres and inner tubes', false),
  ('GOEIC', '4012', true, 'Annex 8, item 18', 'Tyres and inner tubes', false),
  ('GOEIC', '4013', true, 'Annex 8, item 18', 'Tyres and inner tubes', false),
  ('GOEIC', '401693', true, 'Annex 8, item 18 bis (3), Decision 32 of 2006', 'Rubber rings and gaskets', false),
  ('GOEIC', '4202', false, 'Annex 8, item 18 bis (4), Decision 169 of 2009', 'Bags, belts, wallets', false),
  ('GOEIC', '44', false, 'Annex 8, item 19', 'Wood, joinery, parquet, prefabricated wood structures', false),
  ('GOEIC', '48', false, 'Annex 8, item 20', 'Printing and writing paper, kraft, cellophane, exercise books, stickers; boxes, bags and packaging', false),
  ('GOEIC', '481810', false, 'Annex 8, item 20 bis, Decision 169 of 2009', 'Toilet paper, sanitary towels, diapers', false),
  ('GOEIC', '50', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '51', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '52', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '53', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '54', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '55', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '56', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '57', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '58', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '59', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '60', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '61', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '62', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '63', false, 'Annex 8, item 21', 'Textiles and fabrics, carpets, ready-made garments, blankets, curtains, bed, table, bath and kitchen linen. Not for medical use', false),
  ('GOEIC', '50', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '51', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '52', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '53', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '54', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '55', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '56', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '57', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '58', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '59', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '60', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '61', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '62', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '63', false, 'Annex 8, item 21 bis, Decision 219 of 2012', 'Raw yarns and raw fabrics', false),
  ('GOEIC', '64', true, 'Annex 8, item 22', 'Footwear and parts', false),
  ('GOEIC', '6804', false, 'Annex 8, item 23', 'Grinding and cutting stones', false),
  ('GOEIC', '6805', false, 'Annex 8, item 24', 'Abrasive powder or grain on a backing', false),
  ('GOEIC', '6810', false, 'Annex 8, item 25', 'Cement articles', false),
  ('GOEIC', '6812', false, 'Annex 8, item 26', 'Asbestos fibre articles', false),
  ('GOEIC', '6813', false, 'Annex 8, item 27', 'Brake linings', false),
  ('GOEIC', '6813', false, 'Annex 8, item 27 bis, Import circular 6 of 2006', 'Friction parts for brakes or gears', false),
  ('GOEIC', '6906', true, 'Annex 8, item 28', 'Pipes and fittings of ceramics', false),
  ('GOEIC', '6907', false, 'Annex 8, item 29', 'Ceramic tiles', false),
  ('GOEIC', '6910', true, 'Annex 8, item 30', 'Ceramic sanitary ware', false),
  ('GOEIC', '6911', false, 'Annex 8, item 31', 'Household articles of ceramics or glass', false),
  ('GOEIC', '6912', false, 'Annex 8, item 31', 'Household articles of ceramics or glass', false),
  ('GOEIC', '7013', false, 'Annex 8, item 31', 'Household articles of ceramics or glass', false),
  ('GOEIC', '7003', false, 'Annex 8, item 32', 'Flat glass, vehicle glass and mirrors, insulating and safety glass', false),
  ('GOEIC', '7004', false, 'Annex 8, item 32', 'Flat glass, vehicle glass and mirrors, insulating and safety glass', false),
  ('GOEIC', '7005', false, 'Annex 8, item 32', 'Flat glass, vehicle glass and mirrors, insulating and safety glass', false),
  ('GOEIC', '7006', false, 'Annex 8, item 32', 'Flat glass, vehicle glass and mirrors, insulating and safety glass', false),
  ('GOEIC', '7007', false, 'Annex 8, item 32', 'Flat glass, vehicle glass and mirrors, insulating and safety glass', false),
  ('GOEIC', '7008', false, 'Annex 8, item 32', 'Flat glass, vehicle glass and mirrors, insulating and safety glass', false),
  ('GOEIC', '7009', false, 'Annex 8, item 32', 'Flat glass, vehicle glass and mirrors, insulating and safety glass', false),
  ('GOEIC', '8708', false, 'Annex 8, item 32', 'Flat glass, vehicle glass and mirrors, insulating and safety glass', false),
  ('GOEIC', '7207', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7208', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7209', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7210', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7211', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7212', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7213', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7214', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7215', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7216', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7217', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7218', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7219', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7220', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7221', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7222', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7223', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7224', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7225', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7226', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7227', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7228', false, 'Annex 8, item 33', 'Rolled products, bars, angles and shapes of iron and steel', false),
  ('GOEIC', '7303', true, 'Annex 8, item 34', 'Iron and steel pipes, tubes and fittings', false),
  ('GOEIC', '7304', true, 'Annex 8, item 34', 'Iron and steel pipes, tubes and fittings', false),
  ('GOEIC', '7305', true, 'Annex 8, item 34', 'Iron and steel pipes, tubes and fittings', false),
  ('GOEIC', '7306', true, 'Annex 8, item 34', 'Iron and steel pipes, tubes and fittings', false),
  ('GOEIC', '7307', true, 'Annex 8, item 34', 'Iron and steel pipes, tubes and fittings', false),
  ('GOEIC', '7304', false, 'Annex 8, item 34 bis (3), Decision 169 of 2009', 'Pipes and fittings of stainless steel', false),
  ('GOEIC', '7305', false, 'Annex 8, item 34 bis (3), Decision 169 of 2009', 'Pipes and fittings of stainless steel', false),
  ('GOEIC', '7306', false, 'Annex 8, item 34 bis (3), Decision 169 of 2009', 'Pipes and fittings of stainless steel', false),
  ('GOEIC', '7307', false, 'Annex 8, item 34 bis (3), Decision 169 of 2009', 'Pipes and fittings of stainless steel', false),
  ('GOEIC', '7312', false, 'Annex 8, item 34 bis (4), Decision 169 of 2009', 'Steel stranded wire, cables and ropes, not insulated', false),
  ('GOEIC', '731021', false, 'Annex 8, item 35', 'Aerosol cans', false),
  ('GOEIC', '731029', false, 'Annex 8, item 35', 'Aerosol cans', false),
  ('GOEIC', '761290', false, 'Annex 8, item 35', 'Aerosol cans', false),
  ('GOEIC', '7311', true, 'Annex 8, item 36', 'Gas cylinders. A note says that parts for making them are inspected too, also as production inputs of a factory', false),
  ('GOEIC', '7317', true, 'Annex 8, item 37', 'Screws, nuts and nails', false),
  ('GOEIC', '7318', true, 'Annex 8, item 37', 'Screws, nuts and nails', false),
  ('GOEIC', '7415', true, 'Annex 8, item 37', 'Screws, nuts and nails', false),
  ('GOEIC', '7320', true, 'Annex 8, item 38', 'Springs of iron', false),
  ('GOEIC', '7321', false, 'Annex 8, item 39', 'Household stoves, heaters, ovens and parts', false),
  ('GOEIC', '851650', false, 'Annex 8, item 39', 'Household stoves, heaters, ovens and parts', false),
  ('GOEIC', '851660', false, 'Annex 8, item 39', 'Household stoves, heaters, ovens and parts', false),
  ('GOEIC', '851690', false, 'Annex 8, item 39', 'Household stoves, heaters, ovens and parts', false),
  ('GOEIC', '7323', false, 'Annex 8, item 40', 'Pressure cookers', false),
  ('GOEIC', '7508', false, 'Annex 8, item 40', 'Pressure cookers', false),
  ('GOEIC', '732392', true, 'Annex 8, item 40 bis, Decision 169 of 2009', 'Cooking vessels', false),
  ('GOEIC', '732393', true, 'Annex 8, item 40 bis, Decision 169 of 2009', 'Cooking vessels', false),
  ('GOEIC', '732394', true, 'Annex 8, item 40 bis, Decision 169 of 2009', 'Cooking vessels', false),
  ('GOEIC', '7418', true, 'Annex 8, item 40 bis, Decision 169 of 2009', 'Cooking vessels', false),
  ('GOEIC', '7615', true, 'Annex 8, item 40 bis, Decision 169 of 2009', 'Cooking vessels', false),
  ('GOEIC', '7324', false, 'Annex 8, item 41, Decision 169 of 2009', 'Sanitary articles and parts', false),
  ('GOEIC', '7408', false, 'Annex 8, item 42, Decision 169 of 2009', 'Copper wire and cables, insulated or not', false),
  ('GOEIC', '7413', true, 'Annex 8, item 42, Decision 169 of 2009', 'Copper wire and cables, insulated or not', false),
  ('GOEIC', '8544', false, 'Annex 8, item 42, Decision 169 of 2009', 'Copper wire and cables, insulated or not', false),
  ('GOEIC', '7407', true, 'Annex 8, item 43', 'Copper rods, tubes, pipes and fittings', false),
  ('GOEIC', '7411', true, 'Annex 8, item 43', 'Copper rods, tubes, pipes and fittings', false),
  ('GOEIC', '7412', true, 'Annex 8, item 43', 'Copper rods, tubes, pipes and fittings', false),
  ('GOEIC', '7418', false, 'Annex 8, item 44', 'Heating and cooking appliances of copper', false),
  ('GOEIC', '7419', false, 'Annex 8, item 44 bis, Decision 169 of 2009', 'Heating and cooking appliances and parts', false),
  ('GOEIC', '7505', true, 'Annex 8, item 45', 'Nickel rods, tubes and fittings', false),
  ('GOEIC', '7507', true, 'Annex 8, item 45', 'Nickel rods, tubes and fittings', false),
  ('GOEIC', '7604', true, 'Annex 8, item 46', 'Aluminium rods, tubes and profiles', false),
  ('GOEIC', '7608', true, 'Annex 8, item 46', 'Aluminium rods, tubes and profiles', false),
  ('GOEIC', '7609', true, 'Annex 8, item 46', 'Aluminium rods, tubes and profiles', false),
  ('GOEIC', '7605', false, 'Annex 8, item 46 bis, Decision 169 of 2009', 'Aluminium wire and stranded cables', false),
  ('GOEIC', '7614', false, 'Annex 8, item 46 bis, Decision 169 of 2009', 'Aluminium wire and stranded cables', false),
  ('GOEIC', '8212', true, 'Annex 8, item 47', 'Razor blades and shaving tools', false),
  ('GOEIC', '8215', false, 'Annex 8, item 48, Decision 169 of 2009', 'Cutlery', false),
  ('GOEIC', '8301', true, 'Annex 8, item 49', 'Locks, padlocks and parts', false),
  ('GOEIC', '8302', false, 'Annex 8, item 50', 'Furniture and door fittings', false),
  ('GOEIC', '8307', false, 'Annex 8, item 51', 'Flexible metal tubes', false),
  ('GOEIC', '8311', true, 'Annex 8, item 52', 'Welding rods', false),
  ('GOEIC', '8407', true, 'Annex 8, item 53', 'Engines and parts', false),
  ('GOEIC', '8408', true, 'Annex 8, item 53', 'Engines and parts', false),
  ('GOEIC', '8409', true, 'Annex 8, item 53', 'Engines and parts', false),
  ('GOEIC', '8413', true, 'Annex 8, item 54', 'Pumps and parts', false),
  ('GOEIC', '8415', true, 'Annex 8, item 55', 'Air conditioners and parts', false),
  ('GOEIC', '8418', false, 'Annex 8, item 55', 'Air conditioners and parts', false),
  ('GOEIC', '8418', false, 'Annex 8, item 56', 'Household refrigerators, coolers and parts', false),
  ('GOEIC', '8414', false, 'Annex 8, item 57', 'Fans, extractors and parts', false),
  ('GOEIC', '8419', false, 'Annex 8, item 58', 'Instant water heaters, not electric', false),
  ('GOEIC', '8424', false, 'Annex 8, item 59', 'Fire extinguishers and parts', false),
  ('GOEIC', '842542', true, 'Annex 8, item 59 bis, Decision 32 of 2006', 'Hydraulic vehicle lifts', false),
  ('GOEIC', '8481', true, 'Annex 8, item 60', 'Taps, mixers, valves and gas regulators', false),
  ('GOEIC', '8482', true, 'Annex 8, item 61', 'Ball and roller bearings', false),
  ('GOEIC', '8483', true, 'Annex 8, item 62', 'Transmission shafts, gears, pulleys', false),
  ('GOEIC', '842121', true, 'Annex 8, item 63', 'Filters and parts', false),
  ('GOEIC', '842123', true, 'Annex 8, item 63', 'Filters and parts', false),
  ('GOEIC', '842131', true, 'Annex 8, item 63', 'Filters and parts', false),
  ('GOEIC', '842199', false, 'Annex 8, item 63', 'Filters and parts', false),
  ('GOEIC', '842211', false, 'Annex 8, item 64', 'Washing and drying machines for household use, and parts', false),
  ('GOEIC', '842290', false, 'Annex 8, item 64', 'Washing and drying machines for household use, and parts', false),
  ('GOEIC', '8451', false, 'Annex 8, item 64', 'Washing and drying machines for household use, and parts', false),
  ('GOEIC', '845011', false, 'Annex 8, item 64 bis', 'Household washing machines up to 10 kg', false),
  ('GOEIC', '845012', false, 'Annex 8, item 64 bis', 'Household washing machines up to 10 kg', false),
  ('GOEIC', '8431', true, 'Annex 8, item 65', 'Lift parts', false),
  ('GOEIC', '8467', false, 'Annex 8, item 65 bis, Decision 169 of 2009', 'Electric hand tools and parts', false),
  ('GOEIC', '8501', false, 'Annex 8, item 66', 'Motors, generators, transformers and parts', false),
  ('GOEIC', '8502', true, 'Annex 8, item 66', 'Motors, generators, transformers and parts', false),
  ('GOEIC', '8503', true, 'Annex 8, item 66', 'Motors, generators, transformers and parts', false),
  ('GOEIC', '8504', true, 'Annex 8, item 66', 'Motors, generators, transformers and parts', false),
  ('GOEIC', '850410', true, 'Annex 8, item 67', 'Lamp ballasts', false),
  ('GOEIC', '8506', true, 'Annex 8, item 68', 'Primary cells', false),
  ('GOEIC', '8507', true, 'Annex 8, item 69', 'Accumulators (batteries)', false),
  ('GOEIC', '8509', false, 'Annex 8, item 70', 'Household appliances with a motor, and parts', false),
  ('GOEIC', '8508', true, 'Annex 8, item 70 bis, Decision 169 of 2009', 'Vacuum cleaners and parts', false),
  ('GOEIC', '851110', true, 'Annex 8, item 71', 'Spark plugs', false),
  ('GOEIC', '8516', true, 'Annex 8, item 72', 'Irons, heaters, hair dryers and parts', false),
  ('GOEIC', '8519', false, 'Annex 8, item 73', 'Radio, television, cassette and video devices, and parts', false),
  ('GOEIC', '8521', false, 'Annex 8, item 73', 'Radio, television, cassette and video devices, and parts', false),
  ('GOEIC', '8522', false, 'Annex 8, item 73', 'Radio, television, cassette and video devices, and parts', false),
  ('GOEIC', '8535', true, 'Annex 8, item 74', 'Switches, sockets, circuit breakers', false),
  ('GOEIC', '8536', true, 'Annex 8, item 74', 'Switches, sockets, circuit breakers', false),
  ('GOEIC', '8539', true, 'Annex 8, item 75, LED lamps: import circular 2 of 2015', 'Electric lamps, LED lamps', false),
  ('GOEIC', '854370', true, 'Annex 8, item 75, LED lamps: import circular 2 of 2015', 'Electric lamps, LED lamps', false),
  ('GOEIC', '8523', false, 'Annex 8, item 76', 'Recording media for sound, picture and computers', false),
  ('GOEIC', '8510', true, 'Annex 8, item 77', 'Shavers and hair clippers', false),
  ('GOEIC', '8511', true, 'Annex 8, item 78', 'Ignition and starting devices', false),
  ('GOEIC', '851220', false, 'Annex 8, item 78 bis, Decision 784 of 2010', 'Front lamps of vehicles', false),
  ('GOEIC', '8513', true, 'Annex 8, item 79', 'Portable lamps', false),
  ('GOEIC', '8518', true, 'Annex 8, item 80', 'Microphones, loudspeakers, headphones, amplifiers', false),
  ('GOEIC', '8531', true, 'Annex 8, item 81', 'Alarms and signalling devices', false),
  ('GOEIC', '8532', false, 'Annex 8, item 82', 'Capacitors, resistors, printed circuits, control panels, integrated circuits', false),
  ('GOEIC', '8533', false, 'Annex 8, item 82', 'Capacitors, resistors, printed circuits, control panels, integrated circuits', false),
  ('GOEIC', '8534', false, 'Annex 8, item 82', 'Capacitors, resistors, printed circuits, control panels, integrated circuits', false),
  ('GOEIC', '8535', false, 'Annex 8, item 82', 'Capacitors, resistors, printed circuits, control panels, integrated circuits', false),
  ('GOEIC', '8536', false, 'Annex 8, item 82', 'Capacitors, resistors, printed circuits, control panels, integrated circuits', false),
  ('GOEIC', '8537', false, 'Annex 8, item 82', 'Capacitors, resistors, printed circuits, control panels, integrated circuits', false),
  ('GOEIC', '8538', false, 'Annex 8, item 82', 'Capacitors, resistors, printed circuits, control panels, integrated circuits', false),
  ('GOEIC', '8542', false, 'Annex 8, item 82', 'Capacitors, resistors, printed circuits, control panels, integrated circuits', false),
  ('GOEIC', '854520', true, 'Annex 8, item 83', 'Carbon brushes', false),
  ('GOEIC', '8546', true, 'Annex 8, item 84', 'Electrical insulators', false),
  ('GOEIC', '851610', false, 'Annex 8, item 85', 'Household water heaters and parts', false),
  ('GOEIC', '851690', false, 'Annex 8, item 85', 'Household water heaters and parts', false),
  ('GOEIC', '8708', true, 'Annex 8, item 86, Decision 305 of 2010', 'Vehicle parts', false),
  ('GOEIC', '8711', false, 'Annex 8, item 86 bis, Decision 169 of 2009', 'Motorcycles', false),
  ('GOEIC', '8714', false, 'Annex 8, item 87', 'Motorcycle parts', false),
  ('GOEIC', '8712', true, 'Annex 8, item 88', 'Bicycles and parts', false),
  ('GOEIC', '8714', false, 'Annex 8, item 88', 'Bicycles and parts', false),
  ('GOEIC', '900140', true, 'Annex 8, item 89', 'Spectacle lenses', false),
  ('GOEIC', '900150', true, 'Annex 8, item 89', 'Spectacle lenses', false),
  ('GOEIC', '9003', true, 'Annex 8, item 90', 'Spectacles and parts', false),
  ('GOEIC', '9004', true, 'Annex 8, item 90', 'Spectacles and parts', false),
  ('GOEIC', '902920', false, 'Annex 8, item 90 bis, Decision 784 of 2010', 'Speedometers', false),
  ('GOEIC', '903210', true, 'Annex 8, item 91', 'Thermostats', false),
  ('GOEIC', '903220', true, 'Annex 8, item 92', 'Pressure regulators', false),
  ('GOEIC', '91', true, 'Annex 8, item 93', 'Watches and clocks, and parts', false),
  ('GOEIC', '9401', false, 'Annex 8, item 93 bis, Decision 169 of 2009', 'Household furniture of wood and metal', false),
  ('GOEIC', '9402', false, 'Annex 8, item 93 bis, Decision 169 of 2009', 'Household furniture of wood and metal', false),
  ('GOEIC', '9403', false, 'Annex 8, item 93 bis, Decision 169 of 2009', 'Household furniture of wood and metal', false),
  ('GOEIC', '9404', false, 'Annex 8, item 93 bis, Decision 169 of 2009', 'Household furniture of wood and metal', false),
  ('GOEIC', '9405', true, 'Annex 8, item 94', 'Lighting and illuminated signs', false),
  ('GOEIC', '940550', false, 'Annex 8, item 95', 'Household gas lamps', false),
  ('GOEIC', '3407', false, 'Annex 8, item 95 bis, Decision 305 of 2010', 'Toys', false),
  ('GOEIC', '401695', false, 'Annex 8, item 95 bis, Decision 305 of 2010', 'Toys', false),
  ('GOEIC', '9503', true, 'Annex 8, item 95 bis, Decision 305 of 2010', 'Toys', false),
  ('GOEIC', '9603', false, 'Annex 8, item 96', 'Toothbrushes', false),
  ('GOEIC', '960810', true, 'Annex 8, item 97', 'Ballpoint pens', false),
  ('GOEIC', '960910', true, 'Annex 8, item 98', 'Pencils', false),
  ('GOEIC', '9613', false, 'Annex 8, item 99', 'Lighters', false),
  ('GOEIC', '960820', false, 'Annex 8, item 100', 'Felt-tip pens and refills', false),
  ('GOEIC', '960860', true, 'Annex 8, item 100', 'Felt-tip pens and refills', false),
  ('GOEIC', '9609', false, 'Annex 8, item 101', 'Pencil leads', false),
  ('GOEIC', '9617', true, 'Annex 8, item 102', 'Vacuum flasks', false),
  ('NTRA', '8471300010', true, 'Customs tariff, note 4032', 'Automatic data processing machines; portable, weighing not more than 10kg, consisting of at least a central processing unit, a keyboard and a display: tablet computers, including iPad', false),
  ('NTRA', '8517110000', true, 'Customs tariff, note 4032', 'Line telephone sets with cordless handsets', false),
  ('NTRA', '8517130000', true, 'Customs tariff, note 4032', 'Telephone sets; smartphones for cellular or other wireless networks', true),
  ('NTRA', '8517140010', true, 'Customs tariff, note 4032', 'Telephone sets; other than smartphones, for cellular or other wireless networks: other phones for mobile networks', true),
  ('NTRA', '8517140020', true, 'Customs tariff, note 4032', 'Telephone sets; other than smartphones, for cellular or other wireless networks: mobile phones with GPS', true),
  ('NTRA', '8517140090', true, 'Customs tariff, note 4032', 'Telephone sets; other than smartphones, for cellular or other wireless networks: phones for other wireless networks', true),
  ('NTRA', '8517180000', true, 'Customs tariff, note 4032', 'Telephone sets n.e.c. in item no. 8517.1', false),
  ('NTRA', '8517610000', true, 'Customs tariff, note 4032', 'Base stations', false),
  ('NTRA', '8517620010', true, 'Customs tariff, note 4032', 'Communication apparatus (excluding telephone sets or base stations); machines for the reception, conversion and transmission or regeneration of voice, images or other data, including switching and routing apparatus: for use with mobile phones', false),
  ('NTRA', '8517620090', true, 'Customs tariff, note 4032', 'Communication apparatus (excluding telephone sets or base stations); machines for the reception, conversion and transmission or regeneration of voice, images or other data, including switching and routing apparatus: other, including switching and routing apparatus', false),
  ('NTRA', '8517690010', true, 'Customs tariff, note 4032', 'Communication apparatus (excluding telephone sets or base stations); machines for the transmission or reception of voice, images or other data (including wired/wireless networks), n.e.c. in item no. 8517.6: with a cooling unit', false),
  ('NTRA', '8517690090', true, 'Customs tariff, note 4032', 'Communication apparatus (excluding telephone sets or base stations); machines for the transmission or reception of voice, images or other data (including wired/wireless networks), n.e.c. in item no. 8517.6: other', false),
  ('NTRA', '8517710010', true, 'Customs tariff, note 4032', 'Communication apparatus; parts, aerials and aerial reflectors of all kinds, part suitable for use therewith: for mobile phones and smartphones', false),
  ('NTRA', '8517710090', true, 'Customs tariff, note 4032', 'Communication apparatus; parts, aerials and aerial reflectors of all kinds, part suitable for use therewith: other', false),
  ('NTRA', '8517790010', true, 'Customs tariff, note 4032', 'Communication apparatus; parts, other than aerials and aerial reflectors of all kinds: other parts of mobile phones and smartphones', false),
  ('NTRA', '8517790020', true, 'Customs tariff, note 4032', 'Communication apparatus; parts, other than aerials and aerial reflectors of all kinds: parts of telephones for other wireless networks', false),
  ('NTRA', '8517790090', true, 'Customs tariff, note 4032', 'Communication apparatus; parts, other than aerials and aerial reflectors of all kinds: parts of other apparatus for transmitting or receiving voice, images or data', false),
  ('NTRA', '8518309010', true, 'Customs tariff, note 4032', 'Headphones and earphones, whether or not combined with a microphone, and sets consisting of a microphone and one or more loudspeakers: very small earphones, cordless', false),
  ('NTRA', '8518309020', true, 'Customs tariff, note 4032', 'Headphones and earphones, whether or not combined with a microphone, and sets consisting of a microphone and one or more loudspeakers: other, for mobile phones, including Wi-Fi, WiMAX or Bluetooth types', false),
  ('NTRA', '8525500090', true, 'Customs tariff, note 4032', 'Transmission apparatus for radio-broadcasting or television, whether or not incorporating sound recording or reproducing apparatus, not incorporating reception apparatus: other', false),
  ('NTRA', '8525600090', true, 'Customs tariff, note 4032', 'Transmission apparatus for radio-broadcasting or television, whether or not incorporating sound recording or reproducing apparatus, incorporating reception apparatus: other', false),
  ('NTRA', '8525810010', true, 'Customs tariff, note 4032', 'Television cameras, digital cameras and video camera recorders; high-speed goods as specified in subheading note 1 to this chapter: wireless television cameras', false),
  ('NTRA', '8525899010', true, 'Customs tariff, note 4032', 'Television cameras; n.e.c. in item no 8525.8: wireless television cameras, including webcams', false),
  ('NTRA', '8525899020', true, 'Customs tariff, note 4032', 'Television cameras; n.e.c. in item no 8525.8: digital cameras integrated in a remote-controlled four-rotor aircraft (drone)', false),
  ('NTRA', '8525899070', true, 'Customs tariff, note 4032', 'Television cameras; n.e.c. in item no 8525.8: video camera recorders, including surveillance cameras', false),
  ('NTRA', '8526100000', true, 'Customs tariff, note 4032', 'Radar apparatus', false),
  ('NTRA', '8526910000', true, 'Customs tariff, note 4032', 'Radio navigational aid apparatus', false),
  ('NTRA', '8527210020', true, 'Customs tariff, note 4032', 'Radio-broadcast receivers not capable of operating without an external source of power, of a kind used in motor vehicles; combined with sound recording or reproducing apparatus: car cassette sets with Bluetooth or navigation', false),
  ('GOEIC', '8527210020', true, 'Customs tariff, note 4518', 'Radio-broadcast receivers not capable of operating without an external source of power, of a kind used in motor vehicles; combined with sound recording or reproducing apparatus: car cassette sets with Bluetooth or navigation', false);

-- 2. The flow of one authority for one shipment ----------------------------------------------------------------------------------------------

create table cst.authority_case (id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), shipment_id uuid not null references public.shipments (id) on delete cascade, authority text not null references cst.authority_flow (authority),
  arrived_on date, samples_back_on date, back_on date, created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on cst.authority_case (tenant_id);
create index on cst.authority_case (shipment_id, authority);
comment on table cst.authority_case is '[Flows of an authority|Customs|id|shipment_id,authority,arrived_on,samples_back_on,back_on] The inspection or approval of goods of one shipment by one authority. A part of the goods can have a flow of its own.';
comment on column cst.authority_case.arrived_on is 'The day on which goods under custody reached the warehouse.';
comment on column cst.authority_case.back_on is 'The day on which refused goods were back in the customs area.';
create table cst.authority_case_line (case_id uuid not null references cst.authority_case (id) on delete cascade, shipment_line_id uuid not null references ops.shipment_line (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id),
  quantity numeric(18, 4) not null check (quantity > 0), primary key (case_id, shipment_line_id));
create index on cst.authority_case_line (shipment_line_id);
create index on cst.authority_case_line (tenant_id);
comment on table cst.authority_case_line is '[Goods in the flow of an authority|Customs|shipment_line_id|shipment_line_id,quantity] The goods lines, and how much of each, that one flow is about.';
create table cst.authority_step (id bigint generated always as identity primary key, case_id uuid not null references cst.authority_case (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), status text not null references cst.authority_status (code),
  on_day date not null, reference text check (length(reference) <= 200), paper text check (length(paper) <= 200), laboratory text check (length(laboratory) <= 200), samples integer check (samples > 0), place text check (length(place) <= 200), note text check (length(note) <= 1000),
  request_key uuid not null unique, created_by uuid default auth.uid(), created_at timestamptz not null default now(), taken_back_at timestamptz, taken_back_by uuid, taken_back_why text check (length(taken_back_why) between 1 and 1000), check ((taken_back_at is null) = (taken_back_why is null)));
create index on cst.authority_step (case_id, id desc);
create index on cst.authority_step (tenant_id);
comment on table cst.authority_step is '[Steps of the flow of an authority|Customs|id|status,on_day,reference,paper,note] Every status of a flow with its day and paper. The newest one that was not taken back is the status now.';
create table cst.authority_exempt (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), item_code text not null check (length(item_code) between 1 and 100), authority text not null references cst.authority_flow (authority),
  reason text not null check (length(btrim(reason)) between 1 and 1000), paper text not null check (length(btrim(paper)) between 1 and 200), valid_until date, created_by uuid default auth.uid(), created_at timestamptz not null default now(), ended_at timestamptz, ended_by uuid);
create unique index on cst.authority_exempt (tenant_id, item_code, authority) where ended_at is null;
comment on table cst.authority_exempt is '[Goods an authority does not look at|Customs|id|item_code,authority,reason,paper,valid_until] An item that needs no inspection in any shipment, for example an input of the own factory, with the reason and the paper.';
create table cst.authority_unit (id bigint generated always as identity primary key, case_id uuid not null references cst.authority_case (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), shipment_line_id uuid not null references ops.shipment_line (id) on delete cascade,
  number text not null check (number ~ '^[0-9]{15}$'), created_by uuid default auth.uid(), created_at timestamptz not null default now());
create unique index on cst.authority_unit (tenant_id, number);
create index on cst.authority_unit (case_id, shipment_line_id);
create index on cst.authority_unit (shipment_line_id);
comment on table cst.authority_unit is '[Numbers of devices|Customs|number|shipment_line_id,number] The IMEI number of every phone or cellular device that an authority wants to see.';

alter table cst.permit add column brand text check (length(brand) <= 100), add column model text check (length(model) <= 100);
comment on column cst.permit.model is 'The model name exactly as the authority approved it. The invoice has to show the same name.';

do $$
declare t text;
begin
  foreach t in array '{authority_case,authority_case_line,authority_step,authority_exempt,authority_unit}'::text[] loop
    t := 'cst.' || t;
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(t::regclass);
  end loop;
  foreach t in array '{authority_flow,authority_status,authority_day,authority_scope}'::text[] loop
    t := 'cst.' || t;
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy everyone_reads on %s for select to authenticated using (true)', t);
    perform audit.fn_attach(t::regclass);
  end loop;
end $$;
select ops.fn_text_fields_add(array['cst.authority_scope||goods', 'cst.authority_step|tenant_id|note,taken_back_why', 'cst.authority_exempt|tenant_id|reason']);

-- 3. Which goods wait for which authority ----------------------------------------------------------------------------------------------------

-- the newest step that counts; custody stays until the result
create function cst.fn_case_now(p_case uuid, out step_id bigint, out status text, out meaning text, out on_day date, out custody boolean) language sql stable set search_path to '' as $$
  select t.id, t.status, k.meaning, t.on_day, exists (select 1 from cst.authority_step c join cst.authority_status q on q.code = c.status where c.case_id = p_case and c.taken_back_at is null and q.meaning = 'CUSTODY')
    from cst.authority_step t join cst.authority_status k on k.code = t.status where t.case_id = p_case and t.taken_back_at is null order by t.id desc limit 1
$$;
-- an authority that wants papers before the shipment: the type approval of the model, and the permit to import goods for trade
create function cst.fn_authority_missing(p_tenant uuid, p_item text, p_authority text) returns text[] language sql stable set search_path to '' as $$
  with p as (select x.kind, x.item_code, x.brand, x.model from cst.permit x where x.tenant_id = p_tenant and x.authority = p_authority and x.ended_at is null and (x.valid_until is null or x.valid_until >= public.fn_today()))
  select array_remove(array[
      case when a.product_paper and not exists (select 1 from p where p.kind = 'PRODUCT' and (upper(p.item_code) = upper(p_item) or p.item_code is null and p.model = g.manufacturer_part_no)) then 'TYPE_APPROVAL' end,
      case when a.import_paper and g.is_sellable and not exists (select 1 from p where p.kind = 'IMPORT' and (p.brand is null or upper(p.brand) = upper(g.brand))) then 'IMPORT_PERMIT' end], null)
    from cst.authority_flow a left join goods_services.goods_services g on g.organization_uid = core.tenant_org(p_tenant) and g.item_code = p_item where a.authority = p_authority
$$;
create function cst.fn_authority_lines(p_shipment uuid) returns table (line_id uuid, item text, name text, hs text, quantity numeric, uom text, authority text, why text, basis text, goods text, numbers boolean) language sql stable set search_path to '' as $$
  with s as (select x.id, x.tenant_id from public.shipments x join public.modules m on m.id = x.module_id where x.id = p_shipment and m.code::text = 'FIN' and not x.is_request),
    g as materialized (select l.id, l.item, l.name, regexp_replace(coalesce(d.hs_code, l.hs, ''), '\D', '', 'g') as hs, l.quantity, l.uom, s.tenant_id from s cross join lateral cst.fn_goods_said(s.id) l
      left join lateral (select k.hs_code, c.regime from cst.declaration_source o join cst.declaration_line k on k.id = o.declaration_line_id join cst.declaration c on c.id = k.declaration_id where o.shipment_line_id = l.id and c.status <> 'CANCELLED' order by c.created_at desc limit 1) d on true
      -- goods that stay under customs control do not come on the market: nobody is asked before they are released for it
      where d.regime is null or d.regime in ('HOME_USE', 'DRAWBACK'))
  select g.id, g.item, g.name, g.hs, g.quantity, g.uom, a.authority, case when p.id is not null then 'ITEM' when q.whole then 'LIST' else 'PART' end, q.basis, q.goods, coalesce(q.numbers, false)
  from g cross join cst.authority_flow a
    left join lateral (select i.id from cst.item_profile i where i.tenant_id = g.tenant_id and i.item_code = g.item and i.ended_at is null and a.authority = any (i.authorities) and (i.valid_until is null or i.valid_until >= public.fn_today()) limit 1) p on true
    -- a code of 6 digits also meets a longer rule: the whole rule when only zeros follow, otherwise a person is asked until the full code is known
    left join lateral (select w.whole, o.basis, o.goods, o.numbers from cst.authority_scope o cross join lateral (select o.whole and (g.hs like o.hs_code || '%' or o.hs_code = rpad(g.hs, length(o.hs_code), '0')) as whole) w where o.authority = a.authority and (g.hs like o.hs_code || '%' or length(g.hs) >= 6 and o.hs_code like g.hs || '%') and coalesce(o.starts_on, '-infinity') <= public.fn_today() and coalesce(o.ends_on, 'infinity') >= public.fn_today()
      order by w.whole desc, length(o.hs_code) desc, o.basis limit 1) q on true
  where (p.id is not null or q.basis is not null) and not exists (select 1 from cst.authority_exempt e where e.tenant_id = g.tenant_id and e.item_code = g.item and e.authority = a.authority and e.ended_at is null and (e.valid_until is null or e.valid_until >= public.fn_today()))
$$;
-- how much of a line an authority is done with: its flows, or an approval of exactly these goods that was entered as a permit, or an old answer for the whole shipment
create function cst.fn_authority_done(p_line uuid, p_authority text) returns numeric language sql stable set search_path to '' as $$
  select greatest(
    (select coalesce(sum(l.quantity), 0) from cst.authority_case_line l join cst.authority_case c on c.id = l.case_id cross join lateral cst.fn_case_now(c.id) n
      where l.shipment_line_id = p_line and c.authority = p_authority and (n.meaning in ('CLEAR', 'NOT_NEEDED') or n.custody and n.meaning not in ('REFUSED', 'APPEAL', 'GONE'))),
    cst.fn_approved_qty(p_line, p_authority),
    (select x.quantity from ops.shipment_line x join cst.approval q on q.shipment_id = x.shipment_id where x.id = p_line and q.authority = p_authority and q.removed_at is null and (q.status = 'NOT_NEEDED' or q.status = 'GRANTED' and (q.valid_until is null or q.valid_until >= public.fn_today())) limit 1))
$$;
-- two authorities clear different parts of a line: only what both certainly cleared may be released
create function cst.fn_authority_free(p_line uuid) returns numeric language sql stable set search_path to '' as $$
  select greatest(0, x.quantity - coalesce((select sum(x.quantity - least(x.quantity, cst.fn_authority_done(x.id, a.authority))) from (
      select w.authority from cst.fn_authority_lines(x.shipment_id) w where w.line_id = x.id and w.why <> 'PART'
      union select c.authority from cst.authority_case_line l join cst.authority_case c on c.id = l.case_id where l.shipment_line_id = x.id) a), 0)) from ops.shipment_line x where x.id = p_line
$$;
create function cst.fn_authority_released(p_line uuid) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(o.quantity), 0) from cst.declaration_source o join cst.declaration_line k on k.id = o.declaration_line_id join cst.declaration d on d.id = k.declaration_id
    where o.shipment_line_id = p_line and d.direction = 'IMPORT' and d.status = 'RELEASED' and d.regime in ('HOME_USE', 'DRAWBACK')
$$;
-- the first authority that still has goods of a line to clear, for the message
create function cst.fn_authority_waits(p_line uuid) returns text language sql stable set search_path to '' as $$
  select string_agg(a.authority, ', ' order by f.sort) from ops.shipment_line x cross join lateral (select w.authority from cst.fn_authority_lines(x.shipment_id) w where w.line_id = x.id and w.why <> 'PART'
      union select c.authority from cst.authority_case_line l join cst.authority_case c on c.id = l.case_id where l.shipment_line_id = x.id) a join cst.authority_flow f on f.authority = a.authority
    where x.id = p_line and cst.fn_authority_done(x.id, a.authority) < x.quantity
$$;
create function cst.trg_authority_first() returns trigger language plpgsql security definer set search_path to '' as $$
declare l record; v_free numeric; v_out numeric;
begin
  for l in select o.shipment_line_id as id, max(k.item_code) as item, sum(o.quantity) as q, max(x.uom) as uom from cst.declaration_source o join cst.declaration_line k on k.id = o.declaration_line_id join ops.shipment_line x on x.id = o.shipment_line_id where k.declaration_id = new.id group by 1 loop
    v_free := cst.fn_authority_free(l.id); v_out := cst.fn_authority_released(l.id);
    if v_out > v_free + 0.0001 then
      raise exception '% waits for %: only % % can be released now. Enter the answer of the authority on the page GOEIC AND NTRA first.', coalesce(l.item, '-'), cst.fn_authority_waits(l.id), trim_scale(greatest(0, v_free - v_out + l.q)), coalesce(l.uom, '') using errcode = '23514'; end if;
  end loop;
  return null;
end $$;
create constraint trigger trg_93_authority_new after insert on cst.declaration deferrable initially deferred for each row when (new.status = 'RELEASED' and new.direction = 'IMPORT' and new.shipment_id is not null and new.regime in ('HOME_USE', 'DRAWBACK')) execute function cst.trg_authority_first();
create constraint trigger trg_93_authority after update of status on cst.declaration deferrable initially deferred for each row when (new.status = 'RELEASED' and old.status is distinct from 'RELEASED' and new.direction = 'IMPORT' and new.shipment_id is not null and new.regime in ('HOME_USE', 'DRAWBACK')) execute function cst.trg_authority_first();

-- 4. Goods under custody stay where they are -------------------------------------------------------------------------------------------------

create function cst.fn_lot_under(p_org text, p_item text, p_lot text, out authority text, out meaning text) language sql stable set search_path to '' as $$
  select c.authority, n.meaning from (
      select o.shipment_line_id as id from goods_services.lot l join cst.declaration_source o on o.declaration_line_id = l.declaration_line_id where l.organization_uid = p_org and l.item_code = p_item and l.lot_no = p_lot
      union select e.shipment_line_id from goods_services.lot_entry e where e.organization_uid = p_org and e.item_code = p_item and e.lot_no = p_lot and e.kind = 'RECEIPT') x
    join cst.authority_case_line k on k.shipment_line_id = x.id join cst.authority_case c on c.id = k.case_id cross join lateral cst.fn_case_now(c.id) n
    where n.custody and n.meaning not in ('CLEAR', 'NOT_NEEDED') order by n.meaning in ('REFUSED', 'GONE') limit 1
$$;
create function goods_services.trg_under_custody() returns trigger language plpgsql security definer set search_path to '' as $$
declare n jsonb := to_jsonb(new); v_item text := coalesce(n ->> 'input_item', n ->> 'item_code'); v_lot text := coalesce(n ->> 'input_lot', n ->> 'lot_no'); u record;
begin
  if v_lot is null then return new; end if;
  select * into u from cst.fn_lot_under(coalesce(n ->> 'organization_uid', core.tenant_org((n ->> 'tenant_id')::uuid)), v_item, v_lot);
  if u.authority is null then return new; end if;
  -- goods that were finally refused may leave the country
  if u.meaning in ('REFUSED', 'GONE') and (tg_table_name = 'export_consumption_alloc' or tg_table_name = 'lot_entry') then return new; end if;
  raise exception 'Lot % is under custody and waits for %. It cannot be used, sold or moved before the result.', v_lot, u.authority using errcode = '23514';
end $$;
create trigger trg_12_under_custody before insert on goods_services.lot_consumption for each row execute function goods_services.trg_under_custody();
create trigger trg_12_under_custody before insert on goods_services.export_consumption_alloc for each row execute function goods_services.trg_under_custody();
create trigger trg_12_under_custody before insert on goods_services.custody_release for each row when (new.kind = 'RELEASE' and new.reason in ('LOCAL_USE_DUTY_PAID', 'OTHER')) execute function goods_services.trg_under_custody();
create trigger trg_12_under_custody before insert on goods_services.lot_entry for each row when (new.kind = 'LOADING' and new.reverses_id is null) execute function goods_services.trg_under_custody();
create trigger trg_12_under_custody before insert on goods_services.stock_move for each row when (new.source_doc_type = 'TRANSFER' and new.qty < 0) execute function goods_services.trg_under_custody();
create trigger trg_12_under_custody before insert on cst.making_move for each row when (new.kind in ('ISSUE', 'ADDITION') and new.reverses_id is null) execute function goods_services.trg_under_custody();

-- 5. The last days ---------------------------------------------------------------------------------------------------------------------------

create function cst.fn_case_days(p_case uuid) returns table (kind text, due date) language sql stable set search_path to '' as $$
  with c as (select x.*, n.meaning, n.on_day, n.custody from cst.authority_case x cross join lateral cst.fn_case_now(x.id) n where x.id = p_case),
    t as (select k.meaning, max(s.on_day) as day from cst.authority_step s join cst.authority_status k on k.code = s.status where s.case_id = p_case and s.taken_back_at is null group by 1),
    f as (select exists (select 1 from cst.authority_case_line l join c on c.id = l.case_id join lateral cst.fn_goods_said(c.shipment_id) g on g.id = l.shipment_line_id where left(regexp_replace(g.hs, '\D', '', 'g'), 2) between '01' and '24') as food)
  select d.kind, case d.kind when 'MOVE' then (select t.day from t where t.meaning = 'CUSTODY') else c.on_day end + case when f.food then coalesce(d.food_days, d.days) else d.days end::integer
  from c cross join f join cst.authority_day d on d.authority = c.authority where case d.kind
    when 'MOVE' then c.custody and c.arrived_on is null and c.meaning not in ('REFUSED', 'GONE', 'CLEAR', 'NOT_NEEDED')
    when 'APPEAL' then c.meaning = 'REFUSED' and not exists (select 1 from t where t.meaning in ('SAMPLES', 'LAB'))
    when 'RETEST' then c.meaning = 'REFUSED' and exists (select 1 from t where t.meaning in ('SAMPLES', 'LAB'))
    when 'RETURN' then c.meaning = 'REFUSED' and c.arrived_on is not null and c.back_on is null
    else c.meaning in ('CLEAR', 'REFUSED') and c.samples_back_on is null and exists (select 1 from t where t.meaning = 'SAMPLES') end
$$;
select pg_temp.patch('cst.fn_paper_days', $a$  union all select 'PERMIT', p.permit_no,$a$, $b$  union all select 'AUTHORITY_' || d.kind, c.authority || ' · ' || s.reference, d.due from cst.authority_case c join public.shipments s on s.id = c.shipment_id cross join lateral cst.fn_case_days(c.id) d where c.tenant_id = p_tenant and public.fn_module_on(p_tenant, 'CST')
  union all select 'PERMIT', p.permit_no,$b$);

-- 6. The page --------------------------------------------------------------------------------------------------------------------------------

create function cst.fn_case_said(c cst.authority_case) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('id', c.id, 'shipment_id', c.shipment_id, 'shipment', s.reference, 'authority', c.authority, 'status', n.status, 'meaning', n.meaning, 'custody', n.custody, 'on', n.on_day,
    'name', v.name, 'color', v.color, 'own', (select o.name from ops.status_value o join ops.milestone e on e.shipment_id = c.shipment_id and e.event_code = o.event_code and e.actual_at is not null where o.own and o.area = c.authority and o.after_code = n.status order by o.position desc limit 1),
    'arrived_on', c.arrived_on, 'samples_back_on', c.samples_back_on, 'back_on', c.back_on,
    'lines', (select jsonb_agg(jsonb_build_object('id', g.id, 'item', g.item, 'name', g.name, 'hs', g.hs, 'quantity', trim_scale(l.quantity), 'of', trim_scale(g.quantity), 'uom', g.uom, 'missing', to_jsonb(cst.fn_authority_missing(c.tenant_id, g.item, c.authority)),
        'model', p.manufacturer_part_no, 'on_invoice', case when p.manufacturer_part_no is null or i.n = 0 then null else i.same end, 'numbers', (select count(*) from cst.authority_unit u where u.case_id = c.id and u.shipment_line_id = g.id),
        'wants_numbers', exists (select 1 from cst.authority_scope o where o.authority = c.authority and o.numbers and (regexp_replace(g.hs, '\D', '', 'g') like o.hs_code || '%' or length(regexp_replace(g.hs, '\D', '', 'g')) >= 6 and o.hs_code like regexp_replace(g.hs, '\D', '', 'g') || '%'))) order by g.item, g.id)
      from cst.authority_case_line l join cst.fn_goods_said(c.shipment_id) g on g.id = l.shipment_line_id left join goods_services.goods_services p on p.organization_uid = core.tenant_org(c.tenant_id) and p.item_code = g.item
        cross join lateral (select count(*) as n, bool_and(strpos(coalesce(b.description, ''), coalesce(p.manufacturer_part_no, '')) > 0) as same from ops.commercial_invoice a join ops.commercial_invoice_line b on b.invoice_id = a.id where a.shipment_id = c.shipment_id and b.item_code = g.item) i where l.case_id = c.id),
    'steps', (select jsonb_agg(jsonb_build_object('id', t.id, 'status', t.status, 'on', t.on_day, 'reference', t.reference, 'paper', t.paper, 'laboratory', t.laboratory, 'samples', t.samples, 'place', t.place, 'note', t.note,
        'by', (select u.full_name from public.users u where u.id = t.created_by), 'back_why', t.taken_back_why) order by t.id) from cst.authority_step t where t.case_id = c.id),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'due', d.due) order by d.due, d.kind), '[]') from cst.fn_case_days(c.id) d))
  from public.shipments s cross join lateral cst.fn_case_now(c.id) n left join ops.status_value v on v.code = n.status where s.id = c.shipment_id
$$;
-- goods that no flow covers yet
create function cst.fn_authority_open(p_tenant uuid, p_shipment uuid default null) returns table (shipment_id uuid, shipment text, line_id uuid, item text, name text, hs text, quantity numeric, left_over numeric, uom text, authority text, why text, basis text, goods text) language sql stable set search_path to '' as $$
  select s.id, s.reference, w.line_id, w.item, w.name, w.hs, w.quantity, w.quantity - r.q, w.uom, w.authority, w.why, w.basis, w.goods
  from public.shipments s join public.modules m on m.id = s.module_id and m.code::text = 'FIN' cross join lateral cst.fn_authority_lines(s.id) w
    cross join lateral (select greatest(cst.fn_authority_done(w.line_id, w.authority), coalesce((select sum(l.quantity) from cst.authority_case_line l join cst.authority_case c on c.id = l.case_id where l.shipment_line_id = w.line_id and c.authority = w.authority), 0)) as q) r
  where s.tenant_id = p_tenant and (p_shipment is null or s.id = p_shipment) and not s.is_request and not s.is_test and s.status::text not in ('CANCELLED', 'COMPLETED') and w.quantity - r.q > 0.0001 and not (cst.fn_cleared(s.id)).done
$$;
create function public.fn_authority_home() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not ops.fn_may('SHIPMENTS|DUTY', 'SEE') or not public.fn_module_on(v_t, 'CST') or public.fn_my_module_off('CST') then return '{}'; end if;
  return jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'super', coalesce(public.is_super_admin(), false),
    'authorities', (select jsonb_agg(jsonb_build_object('code', f.authority, 'name', a.name, 'statuses', (select jsonb_agg(jsonb_build_object('code', k.code, 'meaning', k.meaning, 'needs', k.needs, 'name', v.name, 'color', v.color) order by v.position) from cst.authority_status k join ops.status_value v on v.code = k.code where k.authority = f.authority)) order by f.sort)
      from cst.authority_flow f join cst.permit_authority a on a.code = f.authority),
    'cases', coalesce((select jsonb_agg(cst.fn_case_said(c) order by c.created_at desc) from (select c.* from cst.authority_case c join public.shipments s on s.id = c.shipment_id where c.tenant_id = v_t and s.module_id <> all (coalesce(public.fn_my_modules_off(), '{}')) order by c.created_at desc limit 500) c), '[]'),
    'open', coalesce((select jsonb_agg(to_jsonb(o) order by o.why = 'PART', o.shipment, o.authority, o.item) from (select * from cst.fn_authority_open(v_t) x order by x.why = 'PART', x.shipment limit 500) o), '[]'),
    'exempt', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'item', e.item_code, 'authority', e.authority, 'reason', e.reason, 'paper', e.paper, 'until', e.valid_until, 'late', e.valid_until < public.fn_today()) order by e.item_code, e.authority) from cst.authority_exempt e where e.tenant_id = v_t and e.ended_at is null), '[]'));
end $$;
create function public.fn_authority_scope() returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'authority', o.authority, 'hs', o.hs_code, 'whole', o.whole, 'numbers', o.numbers, 'basis', o.basis, 'goods', o.goods, 'from', o.starts_on, 'to', o.ends_on, 'source', o.source) order by o.authority, o.hs_code, o.basis), '[]')
    from cst.authority_scope o where auth.uid() is not null and (public.is_super_admin() or ops.fn_may('SHIPMENTS|DUTY', 'SEE') and public.fn_module_on(public.current_tenant_id(), 'CST') and not public.fn_my_module_off('CST'))
$$;
create function public.fn_authority_scope_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_hs text := regexp_replace(v ->> 'hs', '[ .]', '', 'g'); v_id uuid;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Only the Portal Super Admin can change this' using errcode = '42501'; end if;
  if not exists (select 1 from cst.authority_flow f where f.authority = v ->> 'authority') then raise exception 'Choose the authority'; end if;
  if v_hs is null or v_hs !~ '^[0-9]{2,12}$' then raise exception 'Enter the first 2 to 12 digits of the HS code'; end if;
  if not exists (select 1 from md.hsc h where h.hs_code like v_hs || '%') then raise exception 'This HS code is not in the list'; end if;
  if v ->> 'basis' is null then raise exception 'Enter the rule, for example the annex and the item'; end if;
  if v ->> 'goods' is null then raise exception 'Enter the goods that the rule means'; end if;
  if (v ->> 'to')::date < (v ->> 'from')::date then raise exception 'The last day is before the first day'; end if;
  -- one change of the list at a time, so that the second person reads what the first one wrote
  perform pg_advisory_xact_lock(hashtextextended('cst.authority_scope', 0));
  if exists (select 1 from cst.authority_scope o where o.authority = v ->> 'authority' and o.hs_code = v_hs and o.basis = v ->> 'basis' and o.id is distinct from (v ->> 'id')::uuid) then raise exception 'This HS code stands in the list already, with the same rule'; end if;
  if v ->> 'id' is null then
    insert into cst.authority_scope (authority, hs_code, whole, numbers, basis, goods, starts_on, ends_on, source) values (v ->> 'authority', v_hs, coalesce((v ->> 'whole')::boolean, true), coalesce((v ->> 'numbers')::boolean, false), left(v ->> 'basis', 200), left(v ->> 'goods', 500), (v ->> 'from')::date, (v ->> 'to')::date, left(v ->> 'source', 500)) returning id into v_id;
  else
    update cst.authority_scope o set authority = v ->> 'authority', hs_code = v_hs, whole = coalesce((v ->> 'whole')::boolean, true), numbers = coalesce((v ->> 'numbers')::boolean, false), basis = left(v ->> 'basis', 200), goods = left(v ->> 'goods', 500), starts_on = (v ->> 'from')::date, ends_on = (v ->> 'to')::date, source = left(v ->> 'source', 500), updated_at = now()
      where o.id = (v ->> 'id')::uuid returning o.id into v_id;
    if v_id is null then raise exception 'This line was not found'; end if;
  end if;
  return v_id;
end $$;

-- 7. What a person does ----------------------------------------------------------------------------------------------------------------------

create function cst.fn_case_mine(p_case uuid, out c cst.authority_case) language plpgsql set search_path to '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  select * into c from cst.authority_case x where x.id = p_case and x.tenant_id = v_t for update;
  if c.id is null or public.fn_shipment_module_off(c.shipment_id) then raise exception 'This flow was not found'; end if;
end $$;
create function public.fn_authority_start(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid; v_id uuid := (p ->> 'id')::uuid; s public.shipments; v_who text := p ->> 'authority'; l record; g record; v_missing boolean := false; v_n integer := 0;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  if v_id is null then raise exception 'Unknown step'; end if;
  if exists (select 1 from cst.authority_case c where c.id = v_id and c.tenant_id = v_t) then return v_id; end if;
  if not exists (select 1 from cst.authority_flow f where f.authority = v_who) then raise exception 'Choose the authority'; end if;
  select x.* into s from public.shipments x join public.modules m on m.id = x.module_id and m.code::text = 'FIN' where x.id = (p ->> 'shipment')::uuid and x.tenant_id = v_t and not x.is_request for update of x;
  if s.id is null or public.fn_shipment_module_off(s.id) then raise exception 'Shipment not found'; end if;
  if 'CANCELLED' in (s.status::text, s.flow_status::text) then raise exception 'This shipment is cancelled'; end if;
  insert into cst.authority_case (id, tenant_id, shipment_id, authority) values (v_id, v_t, s.id, v_who);
  for l in select (x ->> 'id')::uuid as id, sum((x ->> 'quantity')::numeric) as q from jsonb_array_elements(case jsonb_typeof(p -> 'lines') when 'array' then p -> 'lines' else '[]' end) x where nullif(btrim(x ->> 'quantity'), '') is not null group by 1 loop
    select * into g from cst.fn_goods_said(s.id) x where x.id = l.id;
    if g.id is null then raise exception 'These goods are not in the shipment'; end if;
    if l.q is null or l.q = 'NaN' or l.q <= 0 then raise exception 'Enter a quantity above 0'; end if;
    if l.q + coalesce((select sum(k.quantity) from cst.authority_case_line k join cst.authority_case c on c.id = k.case_id where k.shipment_line_id = l.id and c.authority = v_who), 0) > g.quantity + 0.0001 then
      raise exception 'The flows of % would have more of % than the shipment', v_who, coalesce(g.item, g.name, '-'); end if;
    insert into cst.authority_case_line (case_id, shipment_line_id, tenant_id, quantity) values (v_id, l.id, v_t, l.q);
    v_missing := v_missing or cardinality(cst.fn_authority_missing(v_t, g.item, v_who)) > 0; v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Choose the goods'; end if;
  insert into cst.authority_step (case_id, tenant_id, status, on_day, request_key) select v_id, v_t, k.code, public.fn_today(), v_id from cst.authority_status k join ops.status_value v on v.code = k.code
    where k.authority = v_who and k.meaning = 'START' order by case when v_missing then v.position else -v.position end limit 1;
  return v_id;
end $$;
create function public.fn_authority_step(p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); c cst.authority_case; n record; k cst.authority_status; v_id bigint; v_day date := (v ->> 'on')::date; v_need text; v_miss text;
begin
  select (cst.fn_case_mine((v ->> 'case')::uuid)).* into c;
  select t.id into v_id from cst.authority_step t where t.request_key = (v ->> 'key')::uuid and t.case_id = c.id;
  if v_id is not null then return v_id; end if;
  select * into n from cst.fn_case_now(c.id);
  select * into k from cst.authority_status x where x.code = v ->> 'status' and x.authority = c.authority;
  if k.code is null then raise exception 'Choose the status'; end if;
  if n.meaning in ('CLEAR', 'GONE', 'NOT_NEEDED') then raise exception 'This flow is over. Take the last status back first.'; end if;
  if n.meaning = 'REFUSED' and k.meaning not in ('APPEAL', 'GONE', 'WAIT') then raise exception 'The authority refused these goods. Enter the appeal, a new request, or the proof that they left.'; end if;
  if k.meaning in ('APPEAL', 'GONE') and not exists (select 1 from cst.authority_step t join cst.authority_status q on q.code = t.status where t.case_id = c.id and t.taken_back_at is null and q.meaning = 'REFUSED') then raise exception 'This comes only after a refusal'; end if;
  if k.meaning in ('BACK', 'SAMPLES', 'LAB', 'CUSTODY', 'CLEAR', 'REFUSED') and not exists (select 1 from cst.authority_step t join cst.authority_status q on q.code = t.status where t.case_id = c.id and t.taken_back_at is null and q.meaning = 'WAIT') then raise exception 'Enter the request to the authority first'; end if;
  if v_day is null then raise exception 'Enter the day'; end if;
  if v_day > public.fn_today() then raise exception 'The day is in the future'; end if;
  if v_day < n.on_day and n.meaning <> 'START' then raise exception 'This day is before the last status, %', n.on_day; end if;
  foreach v_need in array k.needs loop
    if v ->> v_need is null then raise exception '%', case v_need when 'reference' then 'Enter the number' when 'paper' then 'Enter the paper' when 'laboratory' then 'Enter the laboratory' when 'samples' then 'Enter how many samples were taken' when 'place' then 'Enter the warehouse' else 'Enter the reason' end; end if;
  end loop;
  if k.meaning = 'WAIT' then
    select string_agg(distinct coalesce(g.item, g.name), ', ') into v_miss from cst.authority_case_line l join cst.fn_goods_said(c.shipment_id) g on g.id = l.shipment_line_id where l.case_id = c.id and cardinality(cst.fn_authority_missing(c.tenant_id, g.item, c.authority)) > 0;
    if v_miss is not null then raise exception 'A paper is missing for %. Enter the type approval or the import permit on the page OPEN STEPS, tab PERMITS, first.', v_miss; end if;
  end if;
  insert into cst.authority_step (case_id, tenant_id, status, on_day, reference, paper, laboratory, samples, place, note, request_key)
    values (c.id, c.tenant_id, k.code, v_day, left(v ->> 'reference', 200), left(v ->> 'paper', 200), left(v ->> 'laboratory', 200), (v ->> 'samples')::integer, left(v ->> 'place', 200), left(v ->> 'note', 1000), (v ->> 'key')::uuid) returning id into v_id;
  return v_id;
end $$;
create function public.fn_authority_step_back(p_step bigint, p_why text) returns void language plpgsql security definer set search_path to '' as $$
declare c cst.authority_case; n record; v_before jsonb;
begin
  select (cst.fn_case_mine((select t.case_id from cst.authority_step t where t.id = p_step))).* into c;
  if nullif(btrim(p_why), '') is null then raise exception 'Enter the reason'; end if;
  select * into n from cst.fn_case_now(c.id);
  if n.meaning = 'START' then raise exception 'This is the first status of the flow'; end if;
  if n.step_id <> p_step then raise exception 'This is not the last status any more. Look at the flow again.'; end if;
  select jsonb_object_agg(l.shipment_line_id, cst.fn_authority_free(l.shipment_line_id)) into v_before from cst.authority_case_line l where l.case_id = c.id;
  update cst.authority_step t set taken_back_at = now(), taken_back_by = auth.uid(), taken_back_why = left(btrim(p_why), 1000) where t.id = n.step_id;
  if exists (select 1 from cst.authority_case_line l cross join lateral (select cst.fn_authority_free(l.shipment_line_id) as free) f where l.case_id = c.id and f.free < (v_before ->> l.shipment_line_id::text)::numeric and cst.fn_authority_released(l.shipment_line_id) > f.free + 0.0001) then
    raise exception 'Customs released these goods already, so this answer stays' using errcode = '23514'; end if;
end $$;
create function public.fn_authority_days_save(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare c cst.authority_case; n record; v_in date := nullif(p ->> 'arrived_on', '')::date; v_samples date := nullif(p ->> 'samples_back_on', '')::date; v_back date := nullif(p ->> 'back_on', '')::date;
begin
  select (cst.fn_case_mine((p ->> 'case')::uuid)).* into c;
  select * into n from cst.fn_case_now(c.id);
  if greatest(v_in, v_samples, v_back) > public.fn_today() then raise exception 'The day is in the future'; end if;
  if v_in is not null and not n.custody then raise exception 'These goods are not under custody'; end if;
  if v_back is not null and (v_in is null or v_back < v_in) then raise exception 'The goods come back after they arrived at the warehouse'; end if;
  if v_samples is not null and not exists (select 1 from cst.authority_step t join cst.authority_status k on k.code = t.status where t.case_id = c.id and t.taken_back_at is null and k.meaning = 'SAMPLES') then raise exception 'No samples were taken'; end if;
  update cst.authority_case x set arrived_on = v_in, samples_back_on = v_samples, back_on = v_back, updated_at = now() where x.id = c.id;
end $$;
create function public.fn_authority_exempt_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_t uuid; v_id uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  if v ->> 'end' is not null then
    update cst.authority_exempt e set ended_at = now(), ended_by = auth.uid() where e.id = (v ->> 'end')::uuid and e.tenant_id = v_t and e.ended_at is null returning e.id into v_id;
    if v_id is null then raise exception 'This line was not found'; end if;
    return v_id;
  end if;
  if not exists (select 1 from cst.authority_flow f where f.authority = v ->> 'authority') then raise exception 'Choose the authority'; end if;
  if not exists (select 1 from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = v ->> 'item' and not g.is_service) then raise exception 'Item not found'; end if;
  if v ->> 'reason' is null then raise exception 'Enter the reason'; end if;
  if v ->> 'paper' is null then raise exception 'Enter the paper'; end if;
  if (v ->> 'until')::date < public.fn_today() then raise exception 'The last day has passed already'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.authority_exempt|' || v_t, 0));
  update cst.authority_exempt e set ended_at = now(), ended_by = auth.uid() where e.tenant_id = v_t and e.item_code = v ->> 'item' and e.authority = v ->> 'authority' and e.ended_at is null;
  insert into cst.authority_exempt (tenant_id, item_code, authority, reason, paper, valid_until) values (v_t, v ->> 'item', v ->> 'authority', left(v ->> 'reason', 1000), left(v ->> 'paper', 200), (v ->> 'until')::date) returning id into v_id;
  return v_id;
end $$;
-- the check digit of an IMEI number
create function cst.fn_imei_ok(p text) returns boolean language sql immutable set search_path to '' as $$
  select p ~ '^[0-9]{15}$' and (select sum(case when i % 2 = 0 then (d * 2) / 10 + (d * 2) % 10 else d end) from (select i, substr(p, i, 1)::integer as d from generate_series(1, 15) i) x) % 10 = 0
$$;
create function public.fn_authority_units(p_case uuid, p_line uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(u.number order by u.number), '[]') from cst.authority_unit u where u.case_id = p_case and u.shipment_line_id = p_line and u.tenant_id = public.current_tenant_id() and ops.fn_may('SHIPMENTS|DUTY', 'SEE') and not public.fn_my_module_off('CST')
$$;
-- the whole list of one line, as it should be
create function public.fn_authority_units_save(p_case uuid, p_line uuid, p_numbers text) returns integer language plpgsql security definer set search_path to '' as $$
declare c cst.authority_case; v text[]; v_most numeric; v_bad text;
begin
  select (cst.fn_case_mine(p_case)).* into c;
  select l.quantity into v_most from cst.authority_case_line l where l.case_id = c.id and l.shipment_line_id = p_line;
  if v_most is null then raise exception 'These goods are not in the flow'; end if;
  if (select n.meaning from cst.fn_case_now(c.id) n) in ('CLEAR', 'GONE', 'NOT_NEEDED') then raise exception 'This flow is over. Take the last status back first.'; end if;
  v := array(select distinct x from regexp_split_to_table(coalesce(p_numbers, ''), '[^0-9]+') x where x <> '');
  select x into v_bad from unnest(v) x where not cst.fn_imei_ok(x) order by x limit 1;
  if v_bad is not null then raise exception '% is not an IMEI number. It has 15 digits, and the last one is a check digit.', left(v_bad, 30); end if;
  if cardinality(v) > v_most then raise exception 'There are % numbers for % devices', cardinality(v), trim_scale(v_most); end if;
  select u.number into v_bad from cst.authority_unit u where u.tenant_id = c.tenant_id and u.number = any (v) and (u.case_id, u.shipment_line_id) <> (c.id, p_line) order by 1 limit 1;
  if v_bad is not null then raise exception 'The number % stands in another list already', v_bad; end if;
  delete from cst.authority_unit u where u.case_id = c.id and u.shipment_line_id = p_line and not u.number = any (v);
  insert into cst.authority_unit (case_id, tenant_id, shipment_line_id, number) select c.id, c.tenant_id, p_line, x from unnest(v) x on conflict (tenant_id, number) do nothing;
  return cardinality(v);
end $$;

-- 8. The rest of the app ---------------------------------------------------------------------------------------------------------------------

-- an authority with a flow is not asked a second time on the tab of the shipment; the old answers stay and count
select pg_temp.patch('cst.fn_approval_write', $a$  if v ->> 'authority' = 'OTHER' and$a$, $b$  if exists (select 1 from cst.authority_flow f where f.authority = v ->> 'authority') and not exists (select 1 from cst.approval o where o.id = (v ->> 'id')::uuid and o.authority = v ->> 'authority') then raise exception '% has its own flow. Open it on the page GOEIC AND NTRA.', v ->> 'authority'; end if;
  if v ->> 'authority' = 'OTHER' and$b$);
create function cst.fn_authority_short(p_shipment uuid) returns table (n integer, authority text, status text, place integer) language sql stable set search_path to '' as $$
  select case when x.meaning in ('REFUSED', 'APPEAL', 'GONE') then 1 when x.meaning in ('CLEAR', 'NOT_NEEDED') then 4 else 3 end, c.authority, x.status, v.position::integer from cst.authority_case c cross join lateral cst.fn_case_now(c.id) x join ops.status_value v on v.code = x.status where c.shipment_id = p_shipment and x.meaning <> 'GONE'
  union all select distinct 3, w.authority, k.code, v.position::integer from public.shipments s cross join lateral cst.fn_authority_open(s.tenant_id, s.id) w join cst.authority_status k on k.authority = w.authority and k.meaning = 'START' join ops.status_value v on v.code = k.code
    where s.id = p_shipment and w.why <> 'PART' and v.position = (select case when cardinality(cst.fn_authority_missing(s.tenant_id, w.item, w.authority)) > 0 then min(b.position) else max(b.position) end from cst.authority_status a join ops.status_value b on b.code = a.code where a.authority = w.authority and a.meaning = 'START')
$$;
select pg_temp.patch('cst.fn_status_regulatory', $a$    union all select 4, null from cst.permit_use$a$, $b$    union all select f.n, f.authority from cst.fn_authority_short(p_shipment) f
    union all select 4, null from cst.permit_use$b$);
select pg_temp.patch('cst.fn_status_regulatory', $a$from a where a.n = m.n) end) from m$a$, $b$from a where a.n = m.n) end)
    || coalesce((select jsonb_build_object('flow', jsonb_strip_nulls(jsonb_build_object('authority', f.authority, 'code', f.status, 'name', v.name))) from cst.fn_authority_short(p_shipment) f join ops.status_value v on v.code = f.status where f.n = m.n and m.n in (1, 3) order by f.place, f.authority limit 1), '{}') from m$b$);
select pg_temp.patch('cst.fn_tab_asked', $a$ from cst.permit_authority a),$a$, $b$ from cst.permit_authority a where not exists (select 1 from cst.authority_flow f where f.authority = a.code) or exists (select 1 from cst.approval q where q.shipment_id = s.id and q.authority = a.code and q.removed_at is null)),
    'flows', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', f.authority || f.status, 'authority', f.authority, 'status', f.status, 'name', v.name, 'n', f.n)) order by f.authority, f.place) from (select distinct * from cst.fn_authority_short(s.id)) f join ops.status_value v on v.code = f.status), '[]'),$b$);
select pg_temp.patch('cst.fn_tab_states', $a$or cst.fn_registers_short(s.id) <> '[]' then 'OPEN'$a$, $b$or cst.fn_registers_short(s.id) <> '[]' or exists (select 1 from cst.fn_authority_short(s.id) f where f.n < 4) then 'OPEN'
      when exists (select 1 from cst.authority_case ac where ac.shipment_id = s.id) then 'DONE'$b$);
select pg_temp.patch('public.fn_status_values_save', $a$not exists (select 1 from (values ('COMMERCIAL'), ('LOGISTICS'), ('CUSTOMS'), ('REGULATORY'), ('FINANCIAL'), ('DELIVERY'), ('LIABILITY'), ('RECONCILIATION')) a (area) where a.area = p_area)$a$, $b$p_area is distinct from 'LOGISTICS' and not exists (select 1 from ops.status_value a where a.area = p_area and not a.own)$b$);
-- before the booking: a paper that an authority wants for these goods
select pg_temp.patch('cst.fn_authorize_checks', $a$      union all select 8, 'RULE_LIST'$a$, $b$      union all select 9, 'AUTHORITY_PAPERS', case when w.said is null then 'YES' else 'LOOK' end, w.said from (select string_agg(distinct q.authority || ': ' || coalesce(q.item, q.name), ', ') as said from s cross join lateral cst.fn_authority_lines(s.id) q where q.why <> 'PART' and cardinality(cst.fn_authority_missing(s.tenant_id, q.item, q.authority)) > 0) w
      union all select 8, 'RULE_LIST'$b$);
select pg_temp.patch('public.fn_open_steps', $a$      union all select 'REMIND', 'START_DECLARATION',$a$, $b$      union all select 'REMIND', case w.why when 'PART' then 'ASK_AUTHORITY' else 'OPEN_AUTHORITY' end, 'CUSTOMS', w.shipment, w.authority || ' · ' || string_agg(distinct coalesce(w.item, w.name), ', '), null, 'AUTHORITY', w.shipment_id::text from cst.fn_authority_open(v_t) w join s on s.id = w.shipment_id where v_duty and s.module = 'FIN' group by w.why = 'PART', w.why, w.shipment, w.authority, w.shipment_id
      union all select 'REMIND', 'START_DECLARATION',$b$);
-- a type approval names the brand and the model
select pg_temp.patch('public.fn_permit_save', $a$  v.authority_name := case$a$, $b$  v.brand := left(nullif(btrim(p ->> 'brand'), ''), 100); v.model := left(nullif(btrim(p ->> 'model'), ''), 100);
  v.authority_name := case$b$);
select pg_temp.patch('public.fn_permit_save', 'covers, item_code, quantity, uom)', 'covers, item_code, quantity, uom, brand, model)');
select pg_temp.patch('public.fn_permit_save', 'v.item_code, v.quantity, v.uom) returning', 'v.item_code, v.quantity, v.uom, v.brand, v.model) returning');
select pg_temp.patch('public.fn_permit_save', 'uom = v.uom, updated_at', 'uom = v.uom, brand = v.brand, model = v.model, updated_at');
select pg_temp.patch('public.fn_permit_home', $a$'uom', p.uom,$a$, $b$'uom', p.uom, 'brand', p.brand, 'model', p.model,$b$);

-- 9. Who may call what -----------------------------------------------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('fn_authority_home', 'fn_authority_scope', 'fn_authority_scope_save', 'fn_authority_start', 'fn_authority_step', 'fn_authority_step_back', 'fn_authority_days_save', 'fn_authority_exempt_save', 'fn_authority_units', 'fn_authority_units_save')
        or n.nspname = 'cst' and p.proname in ('fn_case_now', 'fn_authority_missing', 'fn_authority_lines', 'fn_authority_done', 'fn_authority_free', 'fn_authority_released', 'fn_authority_waits', 'trg_authority_first', 'fn_lot_under', 'fn_case_days', 'fn_case_said', 'fn_authority_open', 'fn_case_mine', 'fn_imei_ok', 'fn_authority_short')
        or n.nspname = 'goods_services' and p.proname = 'trg_under_custody' loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'The page GOEIC AND NTRA follows the inspection or approval of an import by an authority, each with its own statuses. The app knows which HS codes each authority looks at; the Portal Super Admin keeps that list. Customs release waits for the answer, also for a part of the goods, and goods under custody cannot be used, sold or moved. Phones have a list of IMEI numbers, and the type approval and the import permit are checked before the booking.');
