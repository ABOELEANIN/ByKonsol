-- The containers and unit load devices of the owner's lists (owner, 1 January 2027, "do the same for both types"; docs/adr/0126): 36 containers and 41 ULDs, each under its variant code, such as
-- CNDYGP-40HC and ULCAKE-LDQA. FCL and CNS offer the containers, AFR the ULDs beside its weight. 20GP, 40HC and the others are gone: their records take the code of box_was. A document
-- may still say 40HC or 45G1: ops.fn_size_said knows what is meant.
set local lock_timeout = '3s';

create temp table box_was (was text primary key, now text) on commit drop;
insert into box_was (now, was) values ('CNDYGP-20ST', '20GP'), ('CNDYGP-40ST', '40GP'), ('CNDYGP-40HC', '40HC'), ('CNDYGP-45HC', '45HC'), ('CNOPOT-20ST', '20OT'), ('CNOPOT-40ST', '40OT'), ('CNCLRF-20ST', '20RF'), ('CNCLRF-40HC', '40RF'), ('CNFLFR-20ST', '20FR'), ('CNFLFR-40HC', '40FR'), ('CNTKLQ-2024', '20TK');
create function pg_temp.said(p text) returns text language plpgsql stable as $$
declare r record;
begin
  for r in select * from box_was loop p := regexp_replace(p, '\m' || r.was || '\M', r.now, 'g'); end loop;
  return p;
end $$;
-- sizes in cm, weights in kg; a figure the list does not have is null
create temp table box_list (n serial, code text primary key, name text, ar text, size text, iso text, entry text, hatches text, limits text, source text, feet int, outer_length_cm numeric, outer_width_cm numeric, outer_height_cm numeric, length_cm numeric, width_cm numeric, height_cm numeric, util_kg numeric, gross_kg numeric, tare_kg numeric, volume_m3 numeric, end_width_cm numeric, end_height_cm numeric, side_width_cm numeric, side_height_cm numeric, roof_length_cm numeric, roof_width_cm numeric, hatch_mm numeric, bulk_width_cm numeric, bulk_height_cm numeric) on commit drop;
insert into box_list (code, name, ar, size, iso, entry, hatches, limits, source, feet, outer_length_cm, outer_width_cm, outer_height_cm, length_cm, width_cm, height_cm, util_kg, gross_kg, tare_kg, volume_m3, end_width_cm, end_height_cm, side_width_cm, side_height_cm, roof_length_cm, roof_width_cm, hatch_mm, bulk_width_cm, bulk_height_cm) values
  ('CNACDD-20ST', 'Double door', 'أبواب من الطرفين', '20 ft standard', null, 'Both ends', null, 'Matching openings at both ends.', 'Pelican Containers', 20, 605.8, 243.8, 259.1, 589.8, 235.2, 239.3, 28080, 30480, 2400, 33.2, 234.3, 228.6, null, null, null, null, null, null, null),
  ('CNACSO-20HC', 'Side opening', 'فتح جانبي', '20 ft high cube', null, 'End and full side', null, 'Full side access. Volume is the calculated rectangular envelope.', 'IC Containers', 20, 605.8, 243.8, 289.6, 589.8, 228.7, 260.7, 27140, 30480, 3340, 35.2, 222.6, 249.4, 570.2, 249.4, null, null, null, null, null),
  ('CNACSO-20ST', 'Side opening', 'فتح جانبي', '20 ft standard', null, 'End and full side', null, 'Full side access. Volume is the calculated rectangular envelope.', 'IC Containers', 20, 605.8, 243.8, 259.1, 589.8, 228.7, 230.2, 27300, 30480, 3180, 31.1, 222.6, 218.9, 570.2, 218.9, null, null, null, null, null),
  ('CNACSO-40HC', 'Side opening', 'فتح جانبي', '40 ft high cube', null, 'End and full side', null, 'Full side access. Volume is the calculated rectangular envelope.', 'IC Containers', 40, 1219.2, 243.8, 289.6, 1203.2, 228.7, 247.1, 23900, 30480, 6580, 68, 222.6, 238.8, 1155.6, 231.1, null, null, null, null, null),
  ('CNBKDR-20ST', 'Dry bulk', 'حاوية مواد جافة سائبة', '20 ft standard', '22B0', 'End and roof hatches', '3–6', 'Approximate hatch diameter. Gross from tare plus payload. Verify plate.', 'O.T.S. Astracon', 20, 605.8, 243.8, 259.1, 593, 234, 234, 32275, 34905, 2630, 35, 233, 229, null, null, null, null, 450, null, null),
  ('CNBKPW-20PW', 'Pallet-wide dry bulk', 'حاوية بضائع سائبة عريضة', '20 ft pallet wide', null, 'Bulk door and roof hatches', '3 or 4', 'Bulk door dimensions shown.', 'UNIT45', 20, 605.8, 250, 274.3, 589.8, 243.8, 251.8, 29530, 32000, 2470, 36.3, null, null, null, null, null, null, 500, 107.2, 183.2),
  ('CNBKPW-30PW', 'Pallet-wide dry bulk', 'حاوية بضائع سائبة عريضة', '30 ft pallet wide', null, 'End and roof hatches', '4', 'Roof loading hatches. End door dimensions shown.', 'UNIT45', 30, 912.5, 250, 274.3, 891.3, 243.8, 252.6, 27120, 30480, 3360, 54.8, 241.6, 243.2, null, null, null, null, 500, 107.2, 183.2),
  ('CNBKPW-45PW', 'Pallet-wide dry bulk', 'حاوية بضائع سائبة عريضة', '45 ft pallet wide', null, 'End and roof hatches', '7', 'Roof loading hatches. End door dimensions shown.', 'UNIT45', 45, 1371.6, 250, 289.6, 1350.6, 243.8, 267.9, 40000, 45200, 5200, 88.2, 241.6, 258.5, null, null, null, null, 500, null, null),
  ('CNCLRF-20ST', 'Reefer', 'حاوية مبردة', '20 ft standard', '22R1', 'End doors', null, 'Keep cargo below the load line and allow airflow.', 'Hapag-Lloyd', 20, 605.8, 243.8, 259.1, 545, 228, 215.9, 29140, 32000, 2860, 28.1, 229, 226.4, null, null, null, null, null, null, null),
  ('CNCLRF-40HC', 'Reefer', 'حاوية مبردة', '40 ft high cube', '45R1', 'End doors', null, 'Keep cargo below the load line and allow airflow.', 'Hapag-Lloyd', 40, 1219.2, 243.8, 289.6, 1159.9, 229, 242.5, 29580, 34000, 4420, 67.7, 229, 255.7, null, null, null, null, null, null, null),
  ('CNDYDM-53HC', 'Domestic high cube', 'حاوية نقل داخلي مرتفعة', '53 ft high cube', null, 'End doors', null, 'North American domestic equipment.', 'SEA BOX', 53, 1615.4, 259.1, 290.8, 1600.4, 251.5, 277.8, 25460, 30480, 5020, 111.8, 249.6, 277.8, null, null, null, null, null, null, null),
  ('CNDYGP-10ST', 'Dry freight', 'حاوية جافة', '10 ft standard', null, 'End doors', null, 'Confirm carrier acceptance of 10 ft units.', 'Queen Container', 10, 299.1, 243.8, 259.1, 284, 235, 239.3, 8910, 10160, 1250, null, 234.2, 228, null, null, null, null, null, null, null),
  ('CNDYGP-20HC', 'Dry freight', 'حاوية جافة', '20 ft high cube', null, 'End doors', null, 'High cube. Confirm booking availability.', 'CIMC', 20, 605.8, 243.8, 289.6, 589.8, 235.2, 269.8, 28250, 30480, 2230, 37.4, 234, 258.5, null, null, null, null, null, null, null),
  ('CNDYGP-20ST', 'Dry freight', 'حاوية جافة', '20 ft standard', '22G1', 'End doors', null, 'Confirm doorway clearance before stuffing.', 'Hapag-Lloyd', 20, 605.8, 243.8, 259.1, 590, 235.2, 239.5, 28130, 30480, 2350, 33.2, 234, 229.2, null, null, null, null, null, null, null),
  ('CNDYGP-40HC', 'Dry freight', 'حاوية جافة', '40 ft high cube', '45G1', 'End doors', null, 'Confirm doorway clearance before stuffing.', 'Hapag-Lloyd', 40, 1219.2, 243.8, 289.6, 1203.2, 235, 270, 28600, 32500, 3900, 76.3, 234, 259.7, null, null, null, null, null, null, null),
  ('CNDYGP-40ST', 'Dry freight', 'حاوية جافة', '40 ft standard', '42G1', 'End doors', null, 'Confirm doorway clearance before stuffing.', 'Hapag-Lloyd', 40, 1219.2, 243.8, 259.1, 1203.2, 235.2, 239.5, 28750, 32500, 3750, 67.7, 234, 229.2, null, null, null, null, null, null, null),
  ('CNDYGP-45HC', 'Dry freight', 'حاوية جافة', '45 ft high cube', 'L5G1', 'End doors', null, 'Confirm doorway clearance before stuffing.', 'Hapag-Lloyd', 45, 1371.6, 243.8, 289.6, 1355.6, 235.2, 270, 27700, 32500, 4800, 86, 234, 259.7, null, null, null, null, null, null, null),
  ('CNDYPW-45BA', 'Pallet wide HC', 'حاوية عريضة للطبالي', '45 ft, bamboo floor', null, 'End doors', null, 'A+ bamboo floor.', 'UNIT45', 45, 1371.6, 250, 289.6, 1355.6, 243.8, 269.5, 29680, 34000, 4320, 83.1, 241.6, 265.6, null, null, null, null, null, null, null),
  ('CNDYPW-45BI', 'Pallet wide HC', 'حاوية عريضة للطبالي', '45 ft, birch floor', null, 'End doors', null, 'A birch floor.', 'UNIT45', 45, 1371.6, 250, 289.6, 1355.6, 243.8, 269.5, 29740, 34000, 4260, 83.1, 241.6, 265.6, null, null, null, null, null, null, null),
  ('CNDYVT-20ST', 'Ventilated', 'حاوية مهواة', '20 ft standard', '22V0', 'End doors', null, 'Passive ventilation.', 'Dewetra', 20, 605.8, 243.8, 259.1, 589.5, 232.1, 239.2, 27990, 30480, 2490, 33, 234, 229.2, null, null, null, null, null, null, null),
  ('CNFLFR-20ST', 'Folding flat rack', 'منصة بجدران طرفية قابلة للطي', '20 ft standard', '22P3', 'Open sides and top', null, 'Minimum clear width shown. Floor width 2.438 m. Height to top of end frame.', 'Hapag-Lloyd', 20, 605.8, 243.8, 259.1, 563.8, 219.4, 223.3, 42100, 45000, 2900, null, null, null, null, null, null, null, null, null, null),
  ('CNFLFR-40HC', 'Folding flat rack', 'منصة بجدران طرفية قابلة للطي', '40 ft high cube', '45P3', 'Open sides and top', null, 'Minimum clear width shown. Floor width 2.347 m. Height to top of end frame.', 'Hapag-Lloyd', 40, 1219.2, 243.8, 289.6, 1165.2, 224.5, 226.5, 49100, 55000, 5900, null, null, null, null, null, null, null, null, null, null),
  ('CNFLPL-20PL', 'Platform', 'منصة مسطحة', '20 ft platform', null, 'Open deck', null, 'Nominal deck. Verify platform thickness. Gross from tare plus payload.', 'DSV', 20, 605.8, 243.8, null, 605.8, 243.8, null, 31260, 34000, 2740, null, null, null, null, null, null, null, null, null, null),
  ('CNFLPL-40PL', 'Platform', 'منصة مسطحة', '40 ft platform', null, 'Open deck', null, 'Nominal deck. Verify platform thickness. Gross from tare plus payload.', 'DSV', 40, 1219.2, 243.8, null, 1219.2, 243.8, null, 39300, 45000, 5700, null, null, null, null, null, null, null, null, null, null),
  ('CNOPHT-20ST', 'Removable hardtop', 'سقف صلب قابل للإزالة', '20 ft standard', '22U6', 'End and roof', null, 'Check roof opening and overheight acceptance.', 'Hapag-Lloyd', 20, 605.8, 243.8, 259.1, 588.6, 234.2, 231.3, 27780, 30480, 2700, 33, 233.6, 227.6, null, null, 559, 220.8, null, null, null),
  ('CNOPHT-40HC', 'Removable hardtop', 'سقف صلب قابل للإزالة', '40 ft high cube', '45U6', 'End and roof', null, 'Check roof opening and overheight acceptance.', 'Hapag-Lloyd', 40, 1219.2, 243.8, 289.6, 1203.2, 235.2, 262, 27300, 32500, 5200, 76.3, 234, 258.1, null, null, 1172.4, 221.2, null, null, null),
  ('CNOPHT-40ST', 'Removable hardtop', 'سقف صلب قابل للإزالة', '40 ft standard', '42U6', 'End and roof', null, 'Check roof opening and overheight acceptance.', 'Hapag-Lloyd', 40, 1219.2, 243.8, 259.1, 1202, 234.2, 231.3, 25780, 30480, 4700, 67.2, 233.6, 227.6, null, null, 1172.4, 220.8, null, null, null),
  ('CNOPOT-20HC', 'Open top', 'مفتوحة السقف', '20 ft high cube', '25U1', 'End and roof', null, 'Check roof opening and overheight acceptance.', 'Hapag-Lloyd', 20, 605.8, 243.8, 289.6, 589.2, 234.7, 264.8, 27970, 30480, 2510, 36.8, 233.5, 258, null, null, 539.1, 222.7, null, null, null),
  ('CNOPOT-20ST', 'Open top', 'مفتوحة السقف', '20 ft standard', '22U1', 'End and roof', null, 'Check roof opening and overheight acceptance.', 'Hapag-Lloyd', 20, 605.8, 243.8, 259.1, 589.5, 235, 234, 30050, 32500, 2450, 32.5, 233.8, 228, null, null, 533.8, 223, null, null, null),
  ('CNOPOT-40HC', 'Open top', 'مفتوحة السقف', '40 ft high cube', '45U1', 'End and roof', null, 'Check roof opening and overheight acceptance.', 'Hapag-Lloyd', 40, 1219.2, 243.8, 289.6, 1202.9, 235.2, 264.9, 28250, 32500, 4250, 74.9, 235.2, 257, null, null, 1155.2, 219.2, null, null, null),
  ('CNOPOT-40ST', 'Open top', 'مفتوحة السقف', '40 ft standard', '42U1', 'End and roof', null, 'Check roof opening and overheight acceptance.', 'Hapag-Lloyd', 40, 1219.2, 243.8, 259.1, 1202.9, 235, 234.4, 28450, 32500, 4050, 66.8, 234, 227.6, null, null, 1155.2, 223, null, null, null),
  ('CNTKGS-20GA', 'T50 gas tank', 'صهريج غاز', '20 ft, gas service', null, 'Valves and manlid', '1', 'Manlid diameter shown. Use approved transfer valves. Check fill limits.', 'Seaco', 20, 605.8, 243.8, 259.1, null, null, null, 28900, 36000, 7100, 24.6, null, null, null, null, null, null, 500, null, null),
  ('CNTKLQ-2021', 'T11 liquid tank', 'صهريج سوائل', '20 ft, 21 m³', null, 'Valves and manlid', '1', 'Manlid diameter shown. Use approved transfer valves. Check fill limits.', 'Seaco', 20, 605.8, 243.8, 259.1, null, null, null, 32540, 36000, 3460, 21, null, null, null, null, null, null, 500, null, null),
  ('CNTKLQ-2024', 'T11 liquid tank', 'صهريج سوائل', '20 ft, 24 m³', null, 'Valves and manlid', '1', 'Manlid diameter shown. Use approved transfer valves. Check fill limits.', 'Seaco', 20, 605.8, 243.8, 259.1, null, null, null, 32380, 36000, 3620, 24, null, null, null, null, null, null, 500, null, null),
  ('CNTKLQ-2025', 'T11 liquid tank', 'صهريج سوائل', '20 ft, 25 m³', null, 'Valves and manlid', '1', 'Manlid diameter shown. Use approved transfer valves. Check fill limits.', 'Seaco', 20, 605.8, 243.8, 259.1, null, null, null, 32250, 36000, 3750, 25, null, null, null, null, null, null, 500, null, null),
  ('CNTKLQ-2026', 'T11 liquid tank', 'صهريج سوائل', '20 ft, 26 m³', null, 'Valves and manlid', '1', 'Manlid diameter shown. Use approved transfer valves. Check fill limits.', 'Seaco', 20, 605.8, 243.8, 259.1, null, null, null, 32200, 36000, 3800, 26, null, null, null, null, null, null, 500, null, null);
create temp table uld_list (n serial, code text primary key, type text, name text, ar text, size text, deck text, us text, aircraft text, limits text, source text, base_length_cm numeric, base_width_cm numeric, outer_height_cm numeric, util_kg numeric, gross_kg numeric, tare_kg numeric, volume_m3 numeric, door_width_cm numeric, door_height_cm numeric, roof_length_cm numeric, length_cm numeric, width_cm numeric, height_cm numeric) on commit drop;
insert into uld_list (code, type, name, ar, size, deck, us, aircraft, limits, source, base_length_cm, base_width_cm, outer_height_cm, util_kg, gross_kg, tare_kg, volume_m3, door_width_cm, door_height_cm, roof_length_cm, length_cm, width_cm, height_cm) values
  ('ULCAAF-LDQA', 'AAF', 'Aircraft container', 'حاوية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'LD-26', 'A330, A380, B787, B747F', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 223.5, 161.6, 4347, 4626, 279, 13.3, 295, 151.2, 405.7, null, null, null),
  ('ULCQAF-LDQA', 'QAF', 'Fire-resistant container', 'حاوية مقاومة للحريق', 'Lower deck, Qantas', 'Lower deck', 'LD-26', 'A330, A380, B787, B747F', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 223.5, 161.6, 4347, 4626, 279, 13.3, 295, 151.2, 405.7, null, null, null),
  ('ULCAAK-BDQA', 'AAK', 'Aircraft container', 'حاوية شحن جوي', 'Main and lower deck, Qantas', 'Main and lower deck', 'LD-7', 'A330, A380, A321P2F, B787, B747F', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 223.5, 161.8, 6580, 6800, 220, 9.8, 295, 151, 205.3, null, null, null),
  ('ULCQAK-BDQA', 'QAK', 'Fire-resistant container', 'حاوية مقاومة للحريق', 'Main and lower deck, Qantas', 'Main and lower deck', 'LD-7', 'A330, A380, A321P2F, B787, B747F', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 223.5, 161.8, 6580, 6800, 220, 9.8, 295, 151, 205.3, null, null, null),
  ('ULCAAP-BDQA', 'AAP', 'Aircraft container', 'حاوية شحن جوي', 'Main and lower deck, Qantas', 'Main and lower deck', 'LD-9', 'A330, A380, B747F, B787', 'Contoured unit. Verify clearances against the carrier drawing.', 'Qantas Freight', 317.5, 223.5, 161, 5813, 6033, 220, 10.3, 292.8, 147.4, 317.5, null, null, null),
  ('ULCAAV-MDQA', 'AAV', 'Aircraft container', 'حاوية شحن جوي', 'Main deck, Qantas', 'Main deck', 'N/A', 'A330P2F, B747F', 'Contoured unit. Verify clearances against the carrier drawing.', 'Qantas Freight', 317.5, 223.5, 243.8, 5803, 6033, 230, 13.5, 300.2, 209.3, null, null, null, null),
  ('ULCAAY-MDQA', 'AAY', 'Aircraft container', 'حاوية شحن جوي', 'Main deck, Qantas', 'Main deck', 'N/A', 'A321P2F, A330P2F, B747F', 'Contoured unit. Verify clearances against the carrier drawing.', 'Qantas Freight', 317.5, 223.5, 202.4, 5810, 6033, 223, 11.8, 295, 191.7, 123.4, null, null, null),
  ('ULCABB-MDQA', 'ABB', 'Aircraft container', 'حاوية شحن جوي', 'Main deck, Qantas', 'Main deck', 'N/A', 'A321P2F, BaE146F', 'Contoured unit. Verify clearances against the carrier drawing.', 'Qantas Freight', 274, 223.5, 174.7, 3413, 3629, 216, 9.1, 259, 162, 182.8, null, null, null),
  ('ULCABZ-MDQA', 'ABZ', 'Aircraft container', 'حاوية شحن جوي', 'Main deck, Qantas', 'Main deck', 'N/A', 'A321P2F, ATR72F', 'Contoured unit. Verify clearances against the carrier drawing.', 'Qantas Freight', 274, 223.5, 176.5, 3408, 3629, 221, 9, 252.1, 166.6, 273.6, null, null, null),
  ('ULCAKE-LDQA', 'AKE', 'Aircraft container', 'حاوية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'LD-3', 'A330, A380, B747F, B787', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 156.2, 153.4, 161.5, 1515, 1587, 72, 4.3, 140.1, 152.8, 196.6, null, null, null),
  ('ULCQKE-LDQA', 'QKE', 'Fire-resistant container', 'حاوية مقاومة للحريق', 'Lower deck, Qantas', 'Lower deck', 'LD-3', 'A330, A380, B747F, B787', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 156.2, 153.4, 161.5, 1515, 1587, 72, 4.3, 140.1, 152.8, 196.6, null, null, null),
  ('ULCAKH-LDQA', 'AKH', 'Aircraft container', 'حاوية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'LD-45', 'A320, A321', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 156.2, 153.4, 114.3, 1515, 1587, 72, 3.7, 142.2, 109, 243.8, null, null, null),
  ('ULCQKH-LDQA', 'QKH', 'Fire-resistant container', 'حاوية مقاومة للحريق', 'Lower deck, Qantas', 'Lower deck', 'LD-45', 'A320, A321', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 156.2, 153.4, 114.3, 1515, 1587, 72, 3.7, 142.2, 109, 243.8, null, null, null),
  ('ULCALF-LDQA', 'ALF', 'Aircraft container', 'حاوية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'LD-6', 'A330, A380, B747F, B787', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 153.4, 161.6, 2991, 3175, 184, 9, 299.2, 147.9, 405.6, null, null, null),
  ('ULCQLF-LDQA', 'QLF', 'Fire-resistant container', 'حاوية مقاومة للحريق', 'Lower deck, Qantas', 'Lower deck', 'LD-6', 'A330, A380, B747F, B787', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 153.4, 161.6, 2991, 3175, 184, 9, 299.2, 147.9, 405.6, null, null, null),
  ('ULCAMF-LDQA', 'AMF', 'Aircraft container', 'حاوية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'LD-36', 'A330, A380, B747F, B787', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 243.8, 161.6, 4804, 5100, 296, 14.5, 295, 151.2, 405.6, null, null, null),
  ('ULCQMF-LDQA', 'QMF', 'Fire-resistant container', 'حاوية مقاومة للحريق', 'Lower deck, Qantas', 'Lower deck', 'LD-36', 'A330, A380, B747F, B787', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 243.8, 161.6, 4804, 5100, 296, 14.5, 295, 151.2, 405.6, null, null, null),
  ('ULCAMP-BDQA', 'AMP', 'Aircraft container', 'حاوية شحن جوي', 'Main and lower deck, Qantas', 'Main and lower deck', 'N/A', 'A330, A380, B747F, B787', 'Contoured unit. Verify clearances against the carrier drawing.', 'Qantas Freight', 317.5, 243.8, 161.8, 6574, 6803, 229, 11.4, 292.8, 147.4, 161.3, null, null, null),
  ('ULCLAK-BDQA', 'LAK', 'Non-certified container', 'حاوية غير معتمدة', 'Main and lower deck, Qantas', 'Main and lower deck', 'LD-7', 'A321P2F, A330, A330P2F, A380, B787, B747F', 'Contoured unit. Verify clearances against the carrier drawing.', 'Qantas Freight', 317.5, 223.5, 161.8, 6558, 6803, 245, 9.6, 295, 151, 205.3, null, null, null),
  ('ULCLAY-MDQA', 'LAY', 'Non-certified container', 'حاوية غير معتمدة', 'Main deck, Qantas', 'Main deck', 'N/A', 'A321P2F, A330P2F, B747F', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 223.5, 202.4, 5797, 6033, 236, 11.2, 295, 191.7, 123.4, null, null, null),
  ('ULCQAY-MDQA', 'QAY', 'Fire-resistant container', 'حاوية مقاومة للحريق', 'Main deck, Qantas', 'Main deck', 'N/A', 'A321P2F, A330P2F, B747F', 'Shared carrier specification. Confirm actual tare and contour.', 'Qantas Freight', 317.5, 223.5, 202.4, 5797, 6033, 236, 11.2, 295, 191.7, 123.4, null, null, null),
  ('ULPPAG-MDQA', 'PAG', 'Aircraft pallet', 'طبلية شحن جوي', 'Main deck, Qantas', 'Main deck', 'M-1', 'A321P2F, A330P2F, B747F', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 317.5, 223.5, null, 5920, 6033, 113, null, null, null, null, null, null, null),
  ('ULPPAG-LDQA', 'PAG', 'Aircraft pallet', 'طبلية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'LD-7', 'A330, A380, B747F, B787', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 317.5, 223.5, null, 4513, 4626, 113, null, null, null, null, null, null, null),
  ('ULPPBJ-MDQA', 'PBJ', 'Aircraft pallet', 'طبلية شحن جوي', 'Main deck, Qantas', 'Main deck', 'N/A', 'A321P2F, BaE146F, B747F, ATR72F', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 274, 223.5, null, 3534, 3629, 95, null, null, null, null, null, null, null),
  ('ULPPGA-MDQA', 'PGA', 'Aircraft pallet', 'طبلية شحن جوي', 'Main deck, Qantas', 'Main deck', 'M2', 'A330P2F, B747F', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 605.8, 243.8, null, 13073, 13608, 535, null, null, null, null, null, null, null),
  ('ULPPGF-MDQA', 'PGF', 'Aircraft pallet', 'طبلية شحن جوي', 'Main deck, Qantas', 'Main deck', 'M2', 'A330P2F, B747F', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 605.8, 243.8, null, 13053, 13608, 555, null, null, null, null, null, null, null),
  ('ULPPKC-LDQA', 'PKC', 'Aircraft pallet', 'طبلية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'N/A', 'A330, A380, B747F, B787', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 156.14, 153.35, null, 1546, 1587, 41, null, null, null, null, null, null, null),
  ('ULPPKC-LDNB', 'PKC', 'Aircraft pallet', 'طبلية شحن جوي', 'Lower deck, Narrow-body aircraft', 'Lower deck', 'N/A', 'A320, A321', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 156.14, 153.35, null, 1546, 1587, 41, null, null, null, null, null, null, null),
  ('ULPPLA-LDQA', 'PLA', 'Aircraft pallet', 'طبلية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'N/A', 'A330, A380, B747F, B787', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 317.4, 153.3, null, 3066, 3175, 109, null, null, null, null, null, null, null),
  ('ULPPMC-MDQA', 'PMC', 'Aircraft pallet', 'طبلية شحن جوي', 'Main deck, Qantas', 'Main deck', 'M-1', 'A330P2F, B747F', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 317.5, 243.8, null, 6678, 6800, 122, null, null, null, null, null, null, null),
  ('ULPPMC-LDQA', 'PMC', 'Aircraft pallet', 'طبلية شحن جوي', 'Lower deck, Qantas', 'Lower deck', 'Pallet', 'A330, A380, B747F, B787', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 317.5, 243.8, null, 4978, 5100, 122, null, null, null, null, null, null, null),
  ('ULPPYB-MDQA', 'PYB', 'Aircraft pallet', 'طبلية شحن جوي', 'Main deck, Qantas', 'Main deck', 'N/A', 'B747F', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Qantas Freight', 139.7, 243.8, null, 1990, 2045, 55, null, null, null, null, null, null, null),
  ('ULPPRA-MDQA', 'PRA', 'Aircraft pallet', 'طبلية شحن جوي', 'Main deck, Qantas', 'Main deck', 'M2', 'A330P2F, B747F', 'Length requires confirmation. Carrier lists conflicting inch and metric lengths.', 'Qantas Freight', null, 243.8, null, 10887, 11340, 453, null, null, null, null, null, null, null),
  ('ULCAMA-MDCV', 'AMA', 'Aircraft container', 'حاوية شحن جوي', 'Main deck, Cargolux', 'Main deck', null, null, 'Confirm contour and airline loading position.', 'Cargolux', 317.5, 243.8, 244, 6469, 6804, 335, 15.18, 286, 230, null, 298.7, 231, 228.6),
  ('ULCAMD-MDCV', 'AMD', 'Aircraft container', 'حاوية شحن جوي', 'Main deck, Cargolux', 'Main deck', null, null, 'Confirm internal dimensions. Carrier labels the second dimension set as volume.', 'Cargolux', 317.5, 243.8, 299.7, 6444, 6804, 360, 20.1, null, null, null, 301, 228, 283.7),
  ('ULCAMP-MDCV', 'AMP', 'Aircraft container', 'حاوية شحن جوي', 'Main deck, Cargolux', 'Main deck', null, null, 'Metric tare used. Confirm label because the published pound figure differs.', 'Cargolux', 317.5, 243.8, 162, 6474, 6804, 330, 10.85, 286, 139, null, 298.7, 231, 160),
  ('ULCAMP-LDCV', 'AMP', 'Aircraft container', 'حاوية شحن جوي', 'Lower deck, Cargolux', 'Lower deck', null, null, 'Metric tare used. Confirm label because the published pound figure differs.', 'Cargolux', 317.5, 243.8, 162, 4705, 5035, 330, 10.85, 286, 139, null, 298.7, 231, 160),
  ('ULCAKE-MDCV', 'AKE', 'Aircraft container', 'حاوية شحن جوي', 'Main deck, Cargolux', 'Main deck', 'LD-3', null, 'Confirm contour and airline loading position.', 'Cargolux', 156.2, 153.4, 162.6, 1487, 1587, 100, 4.3, null, null, null, 146, 143.2, 152.4),
  ('ULTRKN-E1EN', 'RKN', 'Active container E1', 'حاوية بتحكم حراري نشط', 'Envirotainer E1', 'Confirm', null, null, 'Outer L/W replace base dimensions. Verify airline acceptance and actual tare.', 'Envirotainer', 200, 153.5, 162, 953, 1588, 635, 2.3, 134, 131.5, null, 134, 131.9, 131.5),
  ('ULTRAP-E2EN', 'RAP', 'Active container E2', 'حاوية بتحكم حراري نشط', 'Envirotainer E2', 'Confirm', null, null, 'Outer L/W replace base dimensions. Verify airline acceptance and actual tare.', 'Envirotainer', 317.5, 223.5, 162.6, 4933, 6033, 1100, 6.38, 205.5, 126, null, 246.5, 205.5, 126),
  ('ULTRLP-REEN', 'RLP', 'RelEye active container', 'حاوية بتحكم حراري نشط', 'Envirotainer RelEye', 'Confirm', 'LD-11', null, 'Outer L/W replace base dimensions. Verify airline acceptance and actual tare.', 'Envirotainer', 317.5, 153.4, 162.6, 2295, 3175, 880, 4.4, 135.4, 132, null, 247.5, 135.4, 132);

-- ---------- two lists of Master Data ----------
create table md.ctr (
  tenant_id uuid not null references core.organizations (organization_id) deferrable initially deferred,
  row_key text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  assigned_tenants uuid[],
  assigned_departments uuid[],
  extra jsonb,
  ctr_code text constraint ctr_ctr_code_key unique,
  base_code text not null, ctr_family text not null, feet integer not null, ctr_size text, iso_type text,
  outer_length_cm numeric, outer_width_cm numeric, outer_height_cm numeric, length_cm numeric, width_cm numeric, height_cm numeric, util_kg numeric, gross_kg numeric, tare_kg numeric, volume_m3 numeric,
  entry_points text, end_width_cm numeric, end_height_cm numeric, side_width_cm numeric, side_height_cm numeric, roof_length_cm numeric, roof_width_cm numeric, hatches text, hatch_mm numeric, bulk_width_cm numeric, bulk_height_cm numeric, limits text, source text,
  ctr_name text, ctr_name_ar text, ctr_name_tr text, ctr_name_fr text, ctr_name_es text, ctr_name_zh text, ctr_name_de text, ctr_name_hi text, ctr_name_pt text, ctr_name_ja text, ctr_name_ru text, ctr_name_ko text,
  active boolean default true,
  primary key (tenant_id, row_key)
);
comment on table md.ctr is 'CONTAINER (master-data list CTR)';
comment on column md.ctr.tenant_id is 'Portal client (tenant) that owns the row; row security filters on it.';
comment on column md.ctr.updated_at is 'When the row was last changed (UTC).';
comment on column md.ctr.ctr_code is 'Variant code: CN, family (2 letters), container (2), dash, nominal feet and kind, such as CNDYGP-40HC; the code of the container on shipments, loads and quotes';
comment on column md.ctr.base_code is 'The container without its size, such as CNDYGP; its pictures are found by it';
comment on column md.ctr.feet is 'Nominal length in feet: demurrage, detention, storage and prices per container go by it';
comment on column md.ctr.iso_type is 'Size and type code of ISO 6346; empty when the list has none';
comment on column md.ctr.length_cm is 'Inside length; empty when the list has no figure';
comment on column md.ctr.util_kg is 'Payload in kg: gross less tare. Cargo and road limits may be lower';
comment on column md.ctr.ctr_size is 'Size in words';
comment on column md.ctr.limits is 'What to confirm before loading';
comment on column md.ctr.source is 'Where the figures come from';
alter table md.ctr enable row level security;
create policy ref_read on md.ctr for select to authenticated using (tenant_id = 'a1000000-0000-0000-0000-000000000001'::uuid or tenant_id = (select public.current_tenant_id()));
revoke all on md.ctr from public, anon, authenticated, service_role;
grant select on md.ctr to authenticated;
create table md.uld (
  tenant_id uuid not null references core.organizations (organization_id) deferrable initially deferred,
  row_key text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  assigned_tenants uuid[],
  assigned_departments uuid[],
  extra jsonb,
  uld_code text constraint uld_uld_code_key unique,
  base_code text not null, uld_family text not null, uld_type text not null, uld_size text, deck text,
  base_length_cm numeric, base_width_cm numeric, outer_height_cm numeric, util_kg numeric, gross_kg numeric, tare_kg numeric, volume_m3 numeric, door_width_cm numeric, door_height_cm numeric, roof_length_cm numeric, length_cm numeric, width_cm numeric, height_cm numeric,
  us_code text, aircraft text, limits text, source text,
  uld_name text, uld_name_ar text, uld_name_tr text, uld_name_fr text, uld_name_es text, uld_name_zh text, uld_name_de text, uld_name_hi text, uld_name_pt text, uld_name_ja text, uld_name_ru text, uld_name_ko text,
  active boolean default true,
  primary key (tenant_id, row_key)
);
comment on table md.uld is 'UNIT LOAD DEVICE (master-data list ULD)';
comment on column md.uld.tenant_id is 'Portal client (tenant) that owns the row; row security filters on it.';
comment on column md.uld.updated_at is 'When the row was last changed (UTC).';
comment on column md.uld.uld_code is 'Variant code: UL, C container, P pallet or T temperature control, the IATA type, dash, deck and carrier, such as ULCAKE-LDQA; the code of the unit on air shipments';
comment on column md.uld.base_code is 'The unit without its deck and carrier, such as ULCAKE; its pictures are found by it';
comment on column md.uld.uld_type is 'Type code of IATA, the first three letters of a ULD number';
comment on column md.uld.base_length_cm is 'Length of the base; empty when the list has no figure';
comment on column md.uld.util_kg is 'Payload in kg: gross less the listed tare. The aircraft may allow less';
comment on column md.uld.volume_m3 is 'Cargo volume; empty for a pallet, whose height depends on its position';
comment on column md.uld.limits is 'What to confirm before loading';
comment on column md.uld.source is 'Where the figures come from';
alter table md.uld enable row level security;
create policy ref_read on md.uld for select to authenticated using (tenant_id = 'a1000000-0000-0000-0000-000000000001'::uuid or tenant_id = (select public.current_tenant_id()));
revoke all on md.uld from public, anon, authenticated, service_role;
grant select on md.uld to authenticated;
alter table md.ctr add constraint ctr_code_check check (ctr_code ~ '^CN[A-Z]{4}-[A-Z0-9]{4}$' and base_code = left(ctr_code, 6) and feet = substr(ctr_code, 8, 2)::int);
alter table md.uld add constraint uld_code_check check (uld_code ~ '^UL[CPT][A-Z]{3}-[A-Z0-9]{4}$' and base_code = left(uld_code, 6) and uld_type = substr(uld_code, 4, 3));

do $do$
declare d text := pg_get_functiondef('md.name_lists()'::regprocedure); v_old text := $a$('VHC', 'vhc_name', 'vhc_name', true)$a$;
begin
  if position(v_old in d) = 0 then raise exception 'md.name_lists: % was not found', v_old; end if;
  execute replace(d, v_old, v_old || $a$,
  ('CTR', 'ctr_name', 'ctr_name', true),
  ('ULD', 'uld_name', 'uld_name', true)$a$);
end $do$;

insert into public.mdx_tables (id, code, title, grp, kind, scope, source, access, key_cols, position, cols)
  select 'b1d0c7a2-5f43-4e0e-9d11-6a7f20c4e105', 'CTR', 'CONTAINER', m.grp, m.kind, m.scope, m.source, m.access, array['CTR_CODE'], 22,
    '[{"n": "CTR_CODE", "t": "text"}, {"n": "BASE_CODE", "t": "text"}, {"n": "CTR_FAMILY", "t": "text"}, {"n": "FEET", "t": "number"}, {"n": "CTR_SIZE", "t": "text"}, {"n": "ISO_TYPE", "t": "text"}, {"n": "OUTER_LENGTH_CM", "t": "number"}, {"n": "OUTER_WIDTH_CM", "t": "number"}, {"n": "OUTER_HEIGHT_CM", "t": "number"}, {"n": "LENGTH_CM", "t": "number"}, {"n": "WIDTH_CM", "t": "number"}, {"n": "HEIGHT_CM", "t": "number"}, {"n": "UTIL_KG", "t": "number"}, {"n": "GROSS_KG", "t": "number"}, {"n": "TARE_KG", "t": "number"}, {"n": "VOLUME_M3", "t": "number"}, {"n": "ENTRY_POINTS", "t": "text"}, {"n": "END_WIDTH_CM", "t": "number"}, {"n": "END_HEIGHT_CM", "t": "number"}, {"n": "SIDE_WIDTH_CM", "t": "number"}, {"n": "SIDE_HEIGHT_CM", "t": "number"}, {"n": "ROOF_LENGTH_CM", "t": "number"}, {"n": "ROOF_WIDTH_CM", "t": "number"}, {"n": "HATCHES", "t": "text"}, {"n": "HATCH_MM", "t": "number"}, {"n": "BULK_WIDTH_CM", "t": "number"}, {"n": "BULK_HEIGHT_CM", "t": "number"}, {"n": "LIMITS", "t": "text"}, {"n": "SOURCE", "t": "text"}, {"n": "CTR_NAME", "t": "text"}, {"n": "CTR_NAME_AR", "t": "text"}, {"n": "CTR_NAME_TR", "t": "text"}, {"n": "CTR_NAME_FR", "t": "text"}, {"n": "CTR_NAME_ES", "t": "text"}, {"n": "CTR_NAME_ZH", "t": "text"}, {"n": "CTR_NAME_DE", "t": "text"}, {"n": "CTR_NAME_HI", "t": "text"}, {"n": "CTR_NAME_PT", "t": "text"}, {"n": "CTR_NAME_JA", "t": "text"}, {"n": "CTR_NAME_RU", "t": "text"}, {"n": "CTR_NAME_KO", "t": "text"}, {"n": "ACTIVE", "t": "yesno"}]'::jsonb
  from public.mdx_tables m where m.code = 'MOT';
insert into public.mdx_tables (id, code, title, grp, kind, scope, source, access, key_cols, position, cols)
  select 'b1d0c7a2-5f43-4e0e-9d11-6a7f20c4e107', 'ULD', 'UNIT LOAD DEVICE', m.grp, m.kind, m.scope, m.source, m.access, array['ULD_CODE'], 23,
    '[{"n": "ULD_CODE", "t": "text"}, {"n": "BASE_CODE", "t": "text"}, {"n": "ULD_FAMILY", "t": "text"}, {"n": "ULD_TYPE", "t": "text"}, {"n": "ULD_SIZE", "t": "text"}, {"n": "DECK", "t": "text"}, {"n": "BASE_LENGTH_CM", "t": "number"}, {"n": "BASE_WIDTH_CM", "t": "number"}, {"n": "OUTER_HEIGHT_CM", "t": "number"}, {"n": "UTIL_KG", "t": "number"}, {"n": "GROSS_KG", "t": "number"}, {"n": "TARE_KG", "t": "number"}, {"n": "VOLUME_M3", "t": "number"}, {"n": "DOOR_WIDTH_CM", "t": "number"}, {"n": "DOOR_HEIGHT_CM", "t": "number"}, {"n": "ROOF_LENGTH_CM", "t": "number"}, {"n": "LENGTH_CM", "t": "number"}, {"n": "WIDTH_CM", "t": "number"}, {"n": "HEIGHT_CM", "t": "number"}, {"n": "US_CODE", "t": "text"}, {"n": "AIRCRAFT", "t": "text"}, {"n": "LIMITS", "t": "text"}, {"n": "SOURCE", "t": "text"}, {"n": "ULD_NAME", "t": "text"}, {"n": "ULD_NAME_AR", "t": "text"}, {"n": "ULD_NAME_TR", "t": "text"}, {"n": "ULD_NAME_FR", "t": "text"}, {"n": "ULD_NAME_ES", "t": "text"}, {"n": "ULD_NAME_ZH", "t": "text"}, {"n": "ULD_NAME_DE", "t": "text"}, {"n": "ULD_NAME_HI", "t": "text"}, {"n": "ULD_NAME_PT", "t": "text"}, {"n": "ULD_NAME_JA", "t": "text"}, {"n": "ULD_NAME_RU", "t": "text"}, {"n": "ULD_NAME_KO", "t": "text"}, {"n": "ACTIVE", "t": "yesno"}]'::jsonb
  from public.mdx_tables m where m.code = 'MOT';
select public.fn_ui_queue(array['AIRCRAFT', 'BASE_CODE', 'BASE_LENGTH_CM', 'BASE_WIDTH_CM', 'BULK_HEIGHT_CM', 'BULK_WIDTH_CM', 'CONTAINER', 'CTR_CODE', 'CTR_FAMILY', 'CTR_NAME', 'CTR_SIZE', 'DECK', 'DOOR_HEIGHT_CM', 'DOOR_WIDTH_CM', 'END_HEIGHT_CM', 'END_WIDTH_CM', 'ENTRY_POINTS', 'FEET', 'GROSS_KG', 'HATCHES', 'HATCH_MM', 'HEIGHT_CM', 'ISO_TYPE', 'LENGTH_CM', 'LIMITS', 'OUTER_HEIGHT_CM', 'OUTER_LENGTH_CM', 'OUTER_WIDTH_CM', 'ROOF_LENGTH_CM', 'ROOF_WIDTH_CM', 'SIDE_HEIGHT_CM', 'SIDE_WIDTH_CM', 'SOURCE', 'TARE_KG', 'ULD_CODE', 'ULD_FAMILY', 'ULD_NAME', 'ULD_SIZE', 'ULD_TYPE', 'UNIT LOAD DEVICE', 'US_CODE', 'UTIL_KG', 'VOLUME_M3', 'WIDTH_CM'] || array['10 ft standard', '20 ft high cube', '20 ft pallet wide', '20 ft platform', '20 ft standard', '20 ft, 21 m³', '20 ft, 24 m³', '20 ft, 25 m³', '20 ft, 26 m³', '20 ft, gas service', '30 ft pallet wide', '40 ft high cube', '40 ft platform', '40 ft standard', '45 ft high cube', '45 ft pallet wide', '45 ft, bamboo floor', '45 ft, birch floor', '53 ft high cube', 'A birch floor.', 'A+ bamboo floor.', 'Aircraft container', 'Aircraft pallet', 'Approximate hatch diameter. Gross from tare plus payload. Verify plate.', 'Base dimensions only. Confirm the approved aircraft contour and net.', 'Both ends', 'Bulk door and roof hatches', 'Bulk door dimensions shown.', 'Check roof opening and overheight acceptance.', 'Confirm', 'Confirm carrier acceptance of 10 ft units.', 'Confirm contour and airline loading position.', 'Confirm doorway clearance before stuffing.', 'Confirm internal dimensions. Carrier labels the second dimension set as volume.', 'Contoured unit. Verify clearances against the carrier drawing.', 'Double door and side opening', 'Dry bulk', 'Dry freight', 'End and full side', 'End and roof', 'End and roof hatches', 'End doors', 'Envirotainer E1', 'Envirotainer E2', 'Envirotainer RelEye', 'Flat rack and platform', 'Full side access. Volume is the calculated rectangular envelope.', 'High cube. Confirm booking availability.', 'Keep cargo below the load line and allow airflow.', 'Length requires confirmation. Carrier lists conflicting inch and metric lengths.', 'Lower deck', 'Lower deck, Cargolux', 'Lower deck, Narrow-body aircraft', 'Lower deck, Qantas', 'Main and lower deck', 'Main and lower deck, Qantas', 'Main deck', 'Main deck, Cargolux', 'Main deck, Qantas', 'Manlid diameter shown. Use approved transfer valves. Check fill limits.', 'Matching openings at both ends.', 'Metric tare used. Confirm label because the published pound figure differs.', 'Minimum clear width shown. Floor width 2.347 m. Height to top of end frame.', 'Minimum clear width shown. Floor width 2.438 m. Height to top of end frame.', 'Nominal deck. Verify platform thickness. Gross from tare plus payload.', 'North American domestic equipment.', 'Open deck', 'Open sides and top', 'Open top and hardtop', 'Outer L/W replace base dimensions. Verify airline acceptance and actual tare.', 'Passive ventilation.', 'Reefer', 'Roof loading hatches. End door dimensions shown.', 'Shared carrier specification. Confirm actual tare and contour.', 'Tank', 'Temperature-controlled unit', 'Valves and manlid']) where exists (select 1 from public.mdx_tables where code = 'MOT');
-- a database built from the files has no rows in public.mdx_tables, so there the view gets the same here
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); v_was text := E'           FROM md.vhc\n';
begin
  if exists (select 1 from public.mdx_tables where code = 'MOT') or position('md.vhc' in v) = 0 then return; end if;
  if length(v) - length(replace(v, v_was, '')) <> length(v_was) then raise exception 'public.mdx_rows: md.vhc was not found once'; end if;
  execute 'create or replace view public.mdx_rows as ' || replace(v, v_was, v_was || '        UNION ALL
         SELECT ''b1d0c7a2-5f43-4e0e-9d11-6a7f20c4e105''::uuid AS table_id, ctr.tenant_id, ctr.row_key,
            (COALESCE(ctr.extra, ''{}''::jsonb) || jsonb_strip_nulls(jsonb_build_object(''CTR_CODE'', ctr.ctr_code, ''BASE_CODE'', ctr.base_code, ''CTR_FAMILY'', ctr.ctr_family, ''FEET'', ctr.feet, ''CTR_SIZE'', ctr.ctr_size, ''ISO_TYPE'', ctr.iso_type, ''OUTER_LENGTH_CM'', ctr.outer_length_cm, ''OUTER_WIDTH_CM'', ctr.outer_width_cm, ''OUTER_HEIGHT_CM'', ctr.outer_height_cm, ''LENGTH_CM'', ctr.length_cm, ''WIDTH_CM'', ctr.width_cm, ''HEIGHT_CM'', ctr.height_cm, ''UTIL_KG'', ctr.util_kg, ''GROSS_KG'', ctr.gross_kg, ''TARE_KG'', ctr.tare_kg, ''VOLUME_M3'', ctr.volume_m3, ''ENTRY_POINTS'', ctr.entry_points, ''END_WIDTH_CM'', ctr.end_width_cm, ''END_HEIGHT_CM'', ctr.end_height_cm, ''SIDE_WIDTH_CM'', ctr.side_width_cm, ''SIDE_HEIGHT_CM'', ctr.side_height_cm, ''ROOF_LENGTH_CM'', ctr.roof_length_cm, ''ROOF_WIDTH_CM'', ctr.roof_width_cm, ''HATCHES'', ctr.hatches, ''HATCH_MM'', ctr.hatch_mm, ''BULK_WIDTH_CM'', ctr.bulk_width_cm, ''BULK_HEIGHT_CM'', ctr.bulk_height_cm, ''LIMITS'', ctr.limits, ''SOURCE'', ctr.source, ''CTR_NAME'', ctr.ctr_name, ''CTR_NAME_AR'', ctr.ctr_name_ar, ''CTR_NAME_TR'', ctr.ctr_name_tr, ''CTR_NAME_FR'', ctr.ctr_name_fr, ''CTR_NAME_ES'', ctr.ctr_name_es, ''CTR_NAME_ZH'', ctr.ctr_name_zh, ''CTR_NAME_DE'', ctr.ctr_name_de, ''CTR_NAME_HI'', ctr.ctr_name_hi, ''CTR_NAME_PT'', ctr.ctr_name_pt, ''CTR_NAME_JA'', ctr.ctr_name_ja, ''CTR_NAME_RU'', ctr.ctr_name_ru) || jsonb_build_object(''CTR_NAME_KO'', ctr.ctr_name_ko, ''ACTIVE'', CASE WHEN ctr.active THEN ''Y''::text WHEN (NOT ctr.active) THEN ''N''::text ELSE NULL::text END))) AS data,
            ctr.updated_at, ctr.updated_by, ctr.assigned_tenants, ctr.assigned_departments
           FROM md.ctr
        UNION ALL
         SELECT ''b1d0c7a2-5f43-4e0e-9d11-6a7f20c4e107''::uuid AS table_id, uld.tenant_id, uld.row_key,
            (COALESCE(uld.extra, ''{}''::jsonb) || jsonb_strip_nulls(jsonb_build_object(''ULD_CODE'', uld.uld_code, ''BASE_CODE'', uld.base_code, ''ULD_FAMILY'', uld.uld_family, ''ULD_TYPE'', uld.uld_type, ''ULD_SIZE'', uld.uld_size, ''DECK'', uld.deck, ''BASE_LENGTH_CM'', uld.base_length_cm, ''BASE_WIDTH_CM'', uld.base_width_cm, ''OUTER_HEIGHT_CM'', uld.outer_height_cm, ''UTIL_KG'', uld.util_kg, ''GROSS_KG'', uld.gross_kg, ''TARE_KG'', uld.tare_kg, ''VOLUME_M3'', uld.volume_m3, ''DOOR_WIDTH_CM'', uld.door_width_cm, ''DOOR_HEIGHT_CM'', uld.door_height_cm, ''ROOF_LENGTH_CM'', uld.roof_length_cm, ''LENGTH_CM'', uld.length_cm, ''WIDTH_CM'', uld.width_cm, ''HEIGHT_CM'', uld.height_cm, ''US_CODE'', uld.us_code, ''AIRCRAFT'', uld.aircraft, ''LIMITS'', uld.limits, ''SOURCE'', uld.source, ''ULD_NAME'', uld.uld_name, ''ULD_NAME_AR'', uld.uld_name_ar, ''ULD_NAME_TR'', uld.uld_name_tr, ''ULD_NAME_FR'', uld.uld_name_fr, ''ULD_NAME_ES'', uld.uld_name_es, ''ULD_NAME_ZH'', uld.uld_name_zh, ''ULD_NAME_DE'', uld.uld_name_de, ''ULD_NAME_HI'', uld.uld_name_hi, ''ULD_NAME_PT'', uld.uld_name_pt, ''ULD_NAME_JA'', uld.uld_name_ja, ''ULD_NAME_RU'', uld.uld_name_ru, ''ULD_NAME_KO'', uld.uld_name_ko, ''ACTIVE'', CASE WHEN uld.active THEN ''Y''::text WHEN (NOT uld.active) THEN ''N''::text ELSE NULL::text END))) AS data,
            uld.updated_at, uld.updated_by, uld.assigned_tenants, uld.assigned_departments
           FROM md.uld
');
end $do$;

create trigger trg_names before insert or update of ctr_name, ctr_name_ar, ctr_name_tr, ctr_name_fr, ctr_name_es, ctr_name_zh, ctr_name_de, ctr_name_hi, ctr_name_pt, ctr_name_ja, ctr_name_ru, ctr_name_ko on md.ctr
  for each row execute function md.trg_names('ctr_name', 'ctr_name', 'true');
create trigger trg_names before insert or update of uld_name, uld_name_ar, uld_name_tr, uld_name_fr, uld_name_es, uld_name_zh, uld_name_de, uld_name_hi, uld_name_pt, uld_name_ja, uld_name_ru, uld_name_ko on md.uld
  for each row execute function md.trg_names('uld_name', 'uld_name', 'true');
create function pg_temp.family(p text) returns text language sql immutable as $$ select case when p like 'CNAC%' then 'Double door and side opening' when p like 'CNBK%' then 'Dry bulk' when p like 'CNCL%' then 'Reefer' when p like 'CNDY%' then 'Dry freight' when p like 'CNFL%' then 'Flat rack and platform' when p like 'CNOP%' then 'Open top and hardtop' when p like 'CNTK%' then 'Tank' when p like 'ULC%' then 'Aircraft container' when p like 'ULP%' then 'Aircraft pallet' when p like 'ULT%' then 'Temperature-controlled unit' end $$;
insert into md.ctr (tenant_id, row_key, ctr_code, base_code, ctr_family, feet, ctr_size, iso_type, ctr_name, ctr_name_ar, entry_points, hatches, limits, source, outer_length_cm, outer_width_cm, outer_height_cm, length_cm, width_cm, height_cm, util_kg, gross_kg, tare_kg, volume_m3, end_width_cm, end_height_cm, side_width_cm, side_height_cm, roof_length_cm, roof_width_cm, hatch_mm, bulk_width_cm, bulk_height_cm)
  select o.organization_id, b.code, b.code, left(b.code, 6), pg_temp.family(b.code), b.feet, b.size, b.iso, b.name, b.ar, b.entry, b.hatches, b.limits, b.source, b.outer_length_cm, b.outer_width_cm, b.outer_height_cm, b.length_cm, b.width_cm, b.height_cm, b.util_kg, b.gross_kg, b.tare_kg, b.volume_m3, b.end_width_cm, b.end_height_cm, b.side_width_cm, b.side_height_cm, b.roof_length_cm, b.roof_width_cm, b.hatch_mm, b.bulk_width_cm, b.bulk_height_cm
  from box_list b join core.organizations o on o.organization_id = 'a1000000-0000-0000-0000-000000000001' order by b.n;
insert into md.uld (tenant_id, row_key, uld_code, base_code, uld_family, uld_type, uld_size, deck, uld_name, uld_name_ar, us_code, aircraft, limits, source, base_length_cm, base_width_cm, outer_height_cm, util_kg, gross_kg, tare_kg, volume_m3, door_width_cm, door_height_cm, roof_length_cm, length_cm, width_cm, height_cm)
  select o.organization_id, b.code, b.code, left(b.code, 6), pg_temp.family(b.code), b.type, b.size, b.deck, b.name, b.ar, b.us, b.aircraft, b.limits, b.source, b.base_length_cm, b.base_width_cm, b.outer_height_cm, b.util_kg, b.gross_kg, b.tare_kg, b.volume_m3, b.door_width_cm, b.door_height_cm, b.roof_length_cm, b.length_cm, b.width_cm, b.height_cm
  from uld_list b join core.organizations o on o.organization_id = 'a1000000-0000-0000-0000-000000000001' order by b.n;
create trigger trg_01_text_unchanged before update of ctr_name, ctr_family, ctr_size, entry_points, limits on md.ctr for each row execute function public.trg_text_unchanged('ctr_name', 'ctr_family', 'ctr_size', 'entry_points', 'limits');
create trigger trg_80_text_typed after insert or delete or update of ctr_name, ctr_family, ctr_size, entry_points, limits on md.ctr for each row execute function public.trg_text_typed('', 'ctr_name:list:', 'ctr_family:keep:', 'ctr_size:keep:', 'entry_points:keep:', 'limits:keep:');
create trigger zz_audit after insert or delete or update on md.ctr for each row execute function audit.fn_log('updated_at');
create trigger trg_01_text_unchanged before update of uld_name, uld_family, uld_size, deck, limits on md.uld for each row execute function public.trg_text_unchanged('uld_name', 'uld_family', 'uld_size', 'deck', 'limits');
create trigger trg_80_text_typed after insert or delete or update of uld_name, uld_family, uld_size, deck, limits on md.uld for each row execute function public.trg_text_typed('', 'uld_name:list:', 'uld_family:keep:', 'uld_size:keep:', 'deck:keep:', 'limits:keep:');
create trigger zz_audit after insert or delete or update on md.uld for each row execute function audit.fn_log('updated_at');
do $do$
declare d text := pg_get_functiondef('public.text_fields()'::regprocedure); a text := '(''cst.acid'', ''remark'', ''keep'', ''tenant_id'', null)';
begin
  if position(a in d) = 0 then raise exception 'public.text_fields() was written anew'; end if;
  execute replace(d, a, a || (select string_agg(format(E',\n    (%L, %L, %L, null, null)', t, f, m), '') from (values ('md.ctr', 'ctr_name', 'list'), ('md.ctr', 'ctr_family', 'keep'), ('md.ctr', 'ctr_size', 'keep'), ('md.ctr', 'entry_points', 'keep'), ('md.ctr', 'limits', 'keep'), ('md.uld', 'uld_name', 'list'), ('md.uld', 'uld_family', 'keep'), ('md.uld', 'uld_size', 'keep'), ('md.uld', 'deck', 'keep'), ('md.uld', 'limits', 'keep')) x (t, f, m)));
end $do$;

-- ---------- what a size means ----------
create or replace function goods_services.fn_feet(p_size text) returns integer language sql immutable set search_path to '' as $$
  select case when s ~ '^CN[A-Z]{4}[0-9]{2}' then substr(s, 7, 2)::int when s ~ '^L' then 45 when s ~ '^2[0-9][A-Z][0-9]$' then 20 when s ~ '^4[0-9][A-Z][0-9]$' then 40 when s ~ '^(20|40|45)' then substr(s, 1, 2)::int when s in ('10', '30', '53') then s::int end
  from (select upper(regexp_replace(coalesce(p_size, ''), '[^A-Za-z0-9]', '', 'g'))) x (s) $$;
-- the variant code behind what a document or a person says: the code itself, the short code of before, or the size and type code of ISO 6346
create or replace function ops.fn_size_said(p_size text) returns text language sql immutable set search_path to '' as $$
  select case when p_size ~ '^CN[A-Z]{4}-[A-Z0-9]{4}$' then p_size
    else coalesce(case p_size when '20GP' then 'CNDYGP-20ST' when '40GP' then 'CNDYGP-40ST' when '40HC' then 'CNDYGP-40HC' when '45HC' then 'CNDYGP-45HC' when '20OT' then 'CNOPOT-20ST' when '40OT' then 'CNOPOT-40ST' when '20RF' then 'CNCLRF-20ST' when '40RF' then 'CNCLRF-40HC' when '20FR' then 'CNFLFR-20ST' when '40FR' then 'CNFLFR-40HC' when '20TK' then 'CNTKLQ-2024' end, case p_size when '22B0' then 'CNBKDR-20ST' when '22R1' then 'CNCLRF-20ST' when '45R1' then 'CNCLRF-40HC' when '22G1' then 'CNDYGP-20ST' when '45G1' then 'CNDYGP-40HC' when '42G1' then 'CNDYGP-40ST' when 'L5G1' then 'CNDYGP-45HC' when '22V0' then 'CNDYVT-20ST' when '22P3' then 'CNFLFR-20ST' when '45P3' then 'CNFLFR-40HC' when '22U6' then 'CNOPHT-20ST' when '45U6' then 'CNOPHT-40HC' when '42U6' then 'CNOPHT-40ST' when '25U1' then 'CNOPOT-20HC' when '22U1' then 'CNOPOT-20ST' when '45U1' then 'CNOPOT-40HC' when '42U1' then 'CNOPOT-40ST' end,
      case when p_size ~ '^2.P' then 'CNFLFR-20ST' when p_size ~ '^2.[RH]' then 'CNCLRF-20ST' when p_size ~ '^2.U' then 'CNOPOT-20ST' when p_size ~ '^2.[TK]' then 'CNTKLQ-2024' when p_size ~ '^2.' then 'CNDYGP-20ST'
        when p_size ~ '^4.P' then 'CNFLFR-40HC' when p_size ~ '^4.[RH]' then 'CNCLRF-40HC' when p_size ~ '^4.U' then 'CNOPOT-40ST' when p_size ~ '^45' then 'CNDYGP-40HC' when p_size ~ '^4.' then 'CNDYGP-40ST' when p_size ~ '^L' then 'CNDYGP-45HC' end) end $$;
comment on function ops.fn_size_said(text) is 'The variant code of a container (md.ctr) from what was said: CNDYGP-40HC, 40HC or 45G1';

-- ---------- the equipment of the modes ----------
alter table ops.freight_type drop constraint freight_type_basis_check;
alter table ops.freight_type add constraint freight_type_basis_check check (basis in ('CONTAINER', 'ULD', 'TRUCK', 'M3', 'KG'));
-- an organization can add a tariff of its own for 10, 30 and 53 ft; the standard tariffs have none
alter table ops.shipment_cargo drop constraint shipment_cargo_container_size_check;
alter table ops.shipment_cargo add constraint shipment_cargo_container_size_check check (container_size in ('10', '20', '30', '40', '45', '53'));
alter table ops.tariff_line drop constraint tariff_line_container_size_check;
alter table ops.tariff_line add constraint tariff_line_container_size_check check (container_size in ('10', '20', '30', '40', '45', '53'));
alter table ops.contract_price drop constraint contract_price_feet_check;
alter table ops.contract_price add constraint contract_price_feet_check check (feet in (10, 20, 30, 40, 45, 53));
insert into ops.freight_type (mot_code, code, place, basis, usual)
  select m.mot, b.code, 10 + row_number() over (partition by m.mot order by b.code like 'CNDYGP%' desc, b.n), 'CONTAINER', false from box_list b cross join (values ('FCL'), ('CNS')) m (mot)
  union all select 'AFR', u.code, 20 + row_number() over (order by u.n), 'ULD', false from uld_list u;
update ops.tender_type y set code = w.now from box_was w where w.was = y.code;
delete from ops.freight_type f using box_was w where w.was = f.code;
alter table public.quotations disable trigger zz_learn;
update public.quotations q set freight_code = coalesce((select w.now from box_was w where w.was = q.freight_code), q.freight_code), rate_lines = pg_temp.said(q.rate_lines::text)::jsonb where q.freight_code in (select was from box_was) or q.rate_lines::text ~ '\m(20GP|40GP|40HC|45HC|20OT|40OT|20RF|40RF|20FR|40FR|20TK)\M';
alter table public.quotations enable trigger zz_learn;
update ops.consignment_unit u set size_type = ops.fn_size_said(u.size_type) where u.unit_type = 'CONTAINER' and ops.fn_size_said(u.size_type) <> u.size_type;
alter table ops.load_equipment drop constraint load_equipment_code_check;
update ops.load_equipment e set code = w.now, place = (select min(f.place) from ops.freight_type f where f.code = w.now) from box_was w where w.was = e.code;
alter table ops.load_equipment add constraint load_equipment_code_check check (code ~ '^(CBM|KGM|(PU|VN|RT|TR|CN|UL)[A-Z]{4}-[A-Z0-9]{4})$');
update ops.load_plan l set offer = pg_temp.said(l.offer::text)::jsonb where l.offer::text ~ '\m(20GP|40GP|40HC|45HC|20OT|40OT|20RF|40RF|20FR|40FR|20TK)\M';
comment on table ops.consignment_unit is 'One row for each container, truck or unit load device of a shipment. Of a truck (unit_type TRAILER) container_no is the truck number, of a ULD its number; size_type is the variant code: CNDYGP-40HC, PUEGDB-SC42, ULCAKE-LDQA.';

-- ---------- the functions that read a code ----------
do $do$
declare r record; v text; n int; c_screen text := 'from public.shipments s join ops.freight_type f on f.mot_code = s.mot_code where s.id = p_shipment and f.basis ';
begin
  for r in select * from (values
    ('ops.fn_mode_equipment()', 'f.basis in (''CONTAINER'', ''TRUCK'')', 'f.basis in (''CONTAINER'', ''TRUCK'', ''ULD'')'),
    ('public.fn_shipment_tender(uuid)', c_screen || '<> ''TRUCK''', c_screen || 'in (''M3'', ''KG'')'),
    ('public.fn_lcm_home()', 'from ops.freight_type f where f.basis <> ''TRUCK'')', 'from ops.freight_type f where f.basis in (''M3'', ''KG''))'),
    ('ops.fn_load_make(uuid)', 'select min(left(e.code, 2)) from', 'select min(goods_services.fn_feet(e.code))::text from'),
    ('ops.fn_load_make(uuid)', 'having count(distinct left(e.code, 2)) = 1', 'having count(distinct goods_services.fn_feet(e.code)) = 1'),
    -- a TEU is 20 ft; 40 and 45 ft count as two. Nobody has said what 10, 30 and 53 ft count as
    ('ops.fn_request_offers(uuid)', 'p.basis = ''TEU'' and z.code not like ''20%'' then 2', 'p.basis = ''TEU'' and goods_services.fn_feet(z.code) <> 20 then 2'),
    ('ops.fn_request_offers(uuid)', 'on p.basis = ''TEU'' or p.basis = ''CONTAINER'' and (p.feet is null or p.feet::text = left(z.code, 2))', 'on p.basis = ''TEU'' and goods_services.fn_feet(z.code) in (20, 40, 45) or p.basis = ''CONTAINER'' and (p.feet is null or p.feet = goods_services.fn_feet(z.code))'),
    ('ops.fn_price_times(uuid,text,text,integer)', 'e.code ~ ''^[24]'' and (p_feet is null or left(e.code, 2) = left(p_feet::text, 2))', 'e.code like ''CN%'' and (p_feet is null or goods_services.fn_feet(e.code) = p_feet)'),
    ('ops.fn_provider_job_prices(uuid)', 'e.code ~ ''^[24]'' and (p.feet is null or left(e.code, 2) = left(p.feet::text, 2))', 'e.code like ''CN%'' and (p.feet is null or goods_services.fn_feet(e.code) = p.feet)'),
    ('ops.fn_equipment(uuid)', 'case g.container_size when ''20'' then ''20GP'' when ''40'' then ''40GP'' else ''45HC'' end', 'case g.container_size when ''10'' then ''CNDYGP-10ST'' when ''20'' then ''CNDYGP-20ST'' when ''30'' then ''CNBKPW-30PW'' when ''40'' then ''CNDYGP-40ST'' when ''53'' then ''CNDYDM-53HC'' else ''CNDYGP-45HC'' end'),
    ('ops.fn_unit_fields(text, boolean)', 'p_code !~ ''^[0-9]''', 'p_code !~ ''^(CN|UL)'''),
    ('ops.fn_unit_fields(text, boolean)', 'jsonb_build_object(''kind'', ''CONTAINER'',', 'jsonb_build_object(''kind'', case when p_code like ''UL%'' then ''ULD'' else ''CONTAINER'' end,'),
    ('ops.fn_unit_fields(text, boolean)', '''["no", "seal", "gross", "tare", "vgm"]''::jsonb || case when p_code ~ ''RF$'' then ''["temperature"]'' when p_code ~ ''(OT|FR)$'' then ''["oversize"]'' when p_code ~ ''TK$'' then',
      'case when p_code like ''UL%'' then ''["no", "seal", "gross", "tare"]'' else ''["no", "seal", "gross", "tare", "vgm"]'' end::jsonb || case when p_code ~ ''^(CNCL|ULT)'' then ''["temperature"]'' when p_code ~ ''^CN(OP|FL)'' then ''["oversize"]'' when p_code like ''CNTK%'' then'),
    ('ops.fn_unit_fields(text, boolean)', '''need'', case when p_code ~ ''RF$'' then', '''need'', case when p_code like ''CNCL%'' then'),
    ('ops.fn_booking_units(uuid)', '(e.code ~ ''^[0-9]'' or s.road)', '(e.code ~ ''^(CN|UL)'' or s.road)'),
    ('ops.fn_booking_units(uuid)', 'u.unit_type = case when (select p.code from plan p order by p.n limit 1) ~ ''^[0-9]'' then ''CONTAINER'' else ''TRAILER'' end', 'u.unit_type = (select case left(p.code, 2) when ''CN'' then ''CONTAINER'' when ''UL'' then ''ULD'' else ''TRAILER'' end from plan p order by p.n limit 1)'),
    ('ops.fn_booking_units_write(uuid, jsonb)', '
    if l ->> ''kind'' = ''CONTAINER'' then
      v_no', '
    if l ->> ''kind'' <> ''TRUCK'' then
      v_no'),
    ('ops.fn_booking_units_write(uuid, jsonb)', 'is not null) then raise exception ''Enter the number of the container'' using errcode = ''BKORD''; end if;
      if v_no is not null and not md.fn_iso6346_ok(v_no) then', 'is not null) then raise exception ''%'', case l ->> ''kind'' when ''ULD'' then ''Enter the number of the ULD'' else ''Enter the number of the container'' end using errcode = ''BKORD''; end if;
      if l ->> ''kind'' = ''ULD'' and v_no !~ ''^[A-Z]{3}[0-9]{4,5}[A-Z0-9]{2}$'' then raise exception ''This is not a valid ULD number: three letters, four or five digits and the two signs of its owner'' using errcode = ''BKORD''; end if;
      if l ->> ''kind'' = ''CONTAINER'' and v_no is not null and not md.fn_iso6346_ok(v_no) then'),
    ('ops.fn_booking_units_write(uuid, jsonb)', 'and v_no is null and l ->> ''kind'' = ''CONTAINER'' then continue', 'and v_no is null and l ->> ''kind'' <> ''TRUCK'' then continue'),
    ('ops.fn_booking_units_write(uuid, jsonb)', 'case l ->> ''kind'' when ''TRUCK'' then ''TRAILER'' else ''CONTAINER'' end', 'case l ->> ''kind'' when ''TRUCK'' then ''TRAILER'' else l ->> ''kind'' end'),
    ('public.fn_booking_containers_save(uuid, jsonb)', 'ops.fn_booking_units(p_shipment) #>> ''{0,kind}'' is distinct from ''CONTAINER''', 'coalesce(ops.fn_booking_units(p_shipment) #>> ''{0,kind}'', '''') not in (''CONTAINER'', ''ULD'')'),
    ('ops.fn_apply_form(uuid, jsonb, text, uuid)', '(select nullif(upper(trim(e.value #>> ''{}'')), '''') from jsonb_each(p_data) e join ops.field_alias a on a.alias = lower(e.key) where a.std_field = ''container_type'' limit 1)', '(select coalesce(ops.fn_size_said(upper(trim(e.value #>> ''{}''))), nullif(upper(trim(e.value #>> ''{}'')), '''')) from jsonb_each(p_data) e join ops.field_alias a on a.alias = lower(e.key) where a.std_field = ''container_type'' limit 1)'),
    ('public.fn_lcm_unit_save(jsonb)', 'v_size text := nullif(upper(trim(p ->> ''size_type'')), '''');', 'v_size text := coalesce(ops.fn_size_said(upper(trim(p ->> ''size_type''))), nullif(upper(trim(p ->> ''size_type'')), ''''));'),
    -- air freight is priced by weight, or by the ULD when the offer has a rate for every ULD of the load; a contract rate of a size that is not used stays out of the list
    ('ops.fn_load_offers(uuid[], jsonb, boolean)', '    w as (select r.*, coalesce(z.qty, e.qty) as qty from r left join', '    by_uld as (select k.key, exists (select 1 from e where e.code like ''UL%'') and not exists (select 1 from e where e.code like ''UL%'' and not exists (select 1 from r where r.key = k.key and r.code = e.code and r.egp is not null)) as yes from (select distinct o.key from o) k),
    w as (select r.*, coalesce(z.qty, e.qty) as qty from (select r.* from r join by_uld b on b.key = r.key where b.yes = (r.code like ''UL%'')) r left join'),
    ('ops.fn_load_offers(uuid[], jsonb, boolean)', 'from w where w.key = p.key), ''[]'') end', 'from w where w.key = p.key and (w.qty is not null or w.basis <> ''CONTAINER'' or exists (select 1 from o where o.key = p.key and o.source = ''SPOT''))), ''[]'') end'),
    ('ops.fn_load_offers(uuid[], jsonb, boolean)', 'from p join x on x.key = p.key', 'from p join x on x.key = p.key join by_uld b on b.key = p.key'),
    ('ops.fn_load_offers(uuid[], jsonb, boolean)', '= (select count(*) from e) and exists (select 1 from e) then', '= (select count(*) from e where (e.code like ''UL%'') = b.yes) and exists (select 1 from e where (e.code like ''UL%'') = b.yes) then')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    n := (length(v) - length(replace(v, r.was, ''))) / length(r.was);
    if n <> 1 then raise exception '%: % was found % times', r.fn, r.was, n; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

-- what the screens offer: vehicles, containers and unit load devices in one answer; "find" holds the names in every language for the search
create or replace function public.fn_vehicles() returns jsonb language sql stable security definer set search_path to '' as $$
  with list as (
    select v.base_code, v.vhc_code as code, v.vhc_name as name, v.vhc_use as use, concat_ws(' ', v.egypt_code, v.orig_code, v.vhc_name, v.vhc_use, v.vhc_name_ar, v.vhc_name_tr, v.vhc_name_fr, v.vhc_name_es, v.vhc_name_zh, v.vhc_name_de, v.vhc_name_hi, v.vhc_name_pt, v.vhc_name_ja, v.vhc_name_ru, v.vhc_name_ko) as find,
        v.vhc_config as variant, v.drive, v.util_kg as kg, null::numeric as m3, v.length_cm as l, v.width_cm as w, v.height_cm as h, null::jsonb as base from md.vhc v where v.active
    union all select c.base_code, c.ctr_code, c.ctr_name, c.entry_points, concat_ws(' ', c.ctr_family, c.ctr_name, c.ctr_name_ar, c.ctr_name_tr, c.ctr_name_fr, c.ctr_name_es, c.ctr_name_zh, c.ctr_name_de, c.ctr_name_hi, c.ctr_name_pt, c.ctr_name_ja, c.ctr_name_ru, c.ctr_name_ko),
        c.ctr_size, c.iso_type, c.util_kg, c.volume_m3, c.length_cm, c.width_cm, c.height_cm, null from md.ctr c where c.active
    union all select u.base_code, u.uld_code, u.uld_name, concat_ws(' · ', nullif(u.us_code, 'N/A'), u.aircraft), concat_ws(' ', u.uld_type, u.us_code, u.uld_name, u.uld_name_ar, u.uld_name_tr, u.uld_name_fr, u.uld_name_es, u.uld_name_zh, u.uld_name_de, u.uld_name_hi, u.uld_name_pt, u.uld_name_ja, u.uld_name_ru, u.uld_name_ko),
        u.uld_size, null, u.util_kg, u.volume_m3, u.length_cm, u.width_cm, u.height_cm, case when u.base_length_cm is not null and u.base_width_cm is not null then jsonb_build_array(u.base_length_cm, u.base_width_cm) end from md.uld u where u.active)
  select jsonb_build_object(
    'classes', coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name, 'modes', coalesce((select jsonb_agg(distinct f.mot_code) from ops.freight_type f where left(f.code, 2) = c.code), '[]')) order by c.place)
      from (values ('PU', 'Pickup truck', 1), ('VN', 'Cargo van', 2), ('RT', 'Rigid truck', 3), ('TR', 'Trailer', 4), ('TU', 'Tractor unit', 5), ('CN', 'Container', 6), ('UL', 'Unit load device', 7)) c (code, name, place)), '[]'),
    'families', coalesce((select jsonb_agg(jsonb_build_object('code', f.code, 'name', f.name) order by f.name, f.code) from (select v.vfm_code as code, v.vfm_name as name from md.vfm v where v.active
      union select left(c.base_code, 4), c.ctr_family from md.ctr c where c.active union select left(u.base_code, 3), u.uld_family from md.uld u where u.active) f), '[]'),
    'vehicles', coalesce((select jsonb_agg(jsonb_build_object('code', b.base_code, 'name', b.name, 'use', b.use, 'find', b.find, 'variants', b.variants) order by b.name, b.base_code) from (
        select x.base_code, min(x.name) as name, min(x.use) as use, lower(min(x.find)) as find,
            jsonb_agg(jsonb_strip_nulls(jsonb_build_object('end', right(x.code, 4), 'name', x.variant, 'drive', x.drive, 'kg', x.kg, 'm3', x.m3, 'size', case when x.l is not null and x.w is not null then jsonb_build_array(x.l, x.w, x.h) end, 'base', x.base)) order by x.code) as variants
          from list x group by x.base_code) b), '[]'))
$$;
comment on function public.fn_vehicles() is 'The equipment of Master Data for the window that chooses one: vehicles (md.vhc), containers (md.ctr) and unit load devices (md.uld), their classes with the modes of transport, families, variants, payload and cargo size';

-- ---------- the documentation in the app ----------
create temp table box_doc on commit drop as select s.id, s.heading, s.body from public.app_doc_sections s where s.body ~ '\m(20GP|40GP|40HC|45HC|20OT|40OT|20RF|40RF|20FR|40FR|20TK)\M';
update public.app_doc_sections s set body = pg_temp.said(s.body) from box_doc d where d.id = s.id;
update public.app_doc_section_i18n i set body = pg_temp.said(i.body), src_md5 = case when i.src_md5 = md5(d.heading || d.body) then md5(s.heading || s.body) else i.src_md5 end
  from box_doc d join public.app_doc_sections s on s.id = d.id where i.section_id = d.id;

select public.fn_app_change_note('Shipments', 'Containers and unit load devices are chosen from Master Data by their variant code, such as CNDYGP-40HC and ULCAKE-LDQA: 36 containers for FCL and CNS, 41 ULDs for AFR. Containers of 10, 30 and 53 ft have no standard tariff for demurrage and storage.');
