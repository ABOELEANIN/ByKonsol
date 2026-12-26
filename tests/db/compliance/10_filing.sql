-- P01 to P30: may this quantity, direction, unit and place be filed? Section 40A.3; the expected decisions are those of the requirement.
create function qa.filing_world() returns void language plpgsql as $$ begin
  perform qa.order('PO', 'QA-PO-01', jsonb_build_array(qa.line(1, 'T-RAW', 1000)));
  perform qa.order('SO', 'QA-SO-01', jsonb_build_array(qa.line(1, 'T-FG', 1000)));
  perform qa.order('SO', 'QA-SO-02', jsonb_build_array(qa.line(1, 'T-FG2', 500)));
  perform qa.ship('QA-IN', 'FIN', qa.take('QA-PO-01', 600));
  perform qa.ship('QA-OUT', 'FOU', qa.take('QA-SO-01', 600));
end $$;
create function qa.p(p_id text) returns void language plpgsql as $$
declare v_lines jsonb; v_too_much text := 'can be declared|are left to declare|more than'; v_unlinked text := 'case of the refusal|under an approved order|which goods|come from';
begin
  perform qa.filing_world();
  -- what was filed before, for the tests that go on from it
  if p_id in ('P11', 'P12', 'P13', 'P26') then perform qa.do('manager', qa.icd_sql('QA-I6', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 400)))); end if;
  if p_id = 'P13' then perform qa.do('manager', qa.icd_sql('QA-I8', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 200)))); end if;
  if p_id in ('P19', 'P20', 'P21') then perform qa.do('manager', qa.ecd_sql('QA-X5', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 400)))); end if;
  if p_id = 'P21' then perform qa.do('manager', qa.ecd_sql('QA-X7', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 200)))); end if;
  case p_id
    when 'P01' then perform qa.refuse('manager', 'Put 401 kg on a second shipment when 400 kg of the order are left', qa.ship_sql('FIN', jsonb_build_array(qa.take('QA-PO-01', 401))), 'Only 400 of this line are left');
    when 'P02' then perform qa.refuse('manager', 'Put 401 kg on a second shipment when 400 kg of the order are left', qa.ship_sql('FOU', jsonb_build_array(qa.take('QA-SO-01', 401))), 'Only 400 of this line are left');
    when 'P03' then perform qa.refuse('manager', 'File an import of T-RAW2 for a shipment of T-RAW', qa.icd_sql('QA-I1', 'QA-IN', jsonb_build_array(qa.dline('T-RAW2', 100))), 'no order line of the shipment');
    when 'P04' then perform qa.accept('manager', 'File 600 kg of 600 kg', qa.icd_sql('QA-I1', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 600))), qa.read_decl('QA-I1'), '{"status": "LODGED", "quantity": 600}');
    when 'P05' then perform qa.refuse('manager', 'File 900 kg of 600 kg', qa.icd_sql('QA-I2', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 900))), v_too_much);
      perform qa.accept('manager', 'The full 600 kg can still be filed', qa.icd_sql('QA-I1', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 600))), qa.read_decl('QA-I1'), '{"status": "LODGED", "quantity": 600}');
    when 'P06' then perform qa.refuse('manager', 'File 601 kg of 600 kg', qa.icd_sql('QA-I3', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 601))), v_too_much);
    when 'P07' then perform qa.refuse('manager', 'File an import without port of discharge', qa.icd_sql('QA-I4', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 100)), '{"discharge_place": null}'), 'port of discharge');
    when 'P08' then perform qa.refuse('manager', 'File an import without port of filing', qa.icd_sql('QA-I4', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 100)), '{"customs_office": null}'), 'port of filing');
    when 'P09' then perform qa.refuse('manager', 'File two lines of 310 kg of 600 kg', qa.icd_sql('QA-I5', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 310), qa.dline('T-RAW', 310))), v_too_much);
    when 'P10' then perform qa.accept('manager', 'File the first 400 kg of 600 kg', qa.icd_sql('QA-I6', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 400))), qa.read_decl('QA-I6'), '{"status": "LODGED", "quantity": 400}');
    when 'P11' then perform qa.refuse('manager', 'File 201 kg when 200 kg are left', qa.icd_sql('QA-I7', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 201))), v_too_much);
    when 'P12' then perform qa.accept('manager', 'File the remaining 200 kg', qa.icd_sql('QA-I8', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 200))), qa.read_decl('QA-I8'), '{"status": "LODGED", "quantity": 200}');
    when 'P13' then perform qa.refuse('manager', 'File 1 kg more after 600 kg of 600 kg', qa.icd_sql('QA-I9', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 1))), v_too_much);
    when 'P14' then perform qa.accept('manager', 'File an export of 600 kg of 600 kg', qa.ecd_sql('QA-X1', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 600))), qa.read_decl('QA-X1'), '{"status": "LODGED", "quantity": 600}');
    when 'P15' then perform qa.refuse('manager', 'File an export of 900 kg of 600 kg', qa.ecd_sql('QA-X2', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 900))), v_too_much);
    when 'P16' then perform qa.refuse('manager', 'File an export without port of loading', qa.ecd_sql('QA-X3', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 100)), '{"loading_place": null}'), 'port of loading');
    when 'P17' then perform qa.refuse('manager', 'File an export without port of filing', qa.ecd_sql('QA-X4', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 100)), '{"customs_office": null}'), 'port of filing');
    when 'P18' then perform qa.accept('manager', 'File an export of the first 400 kg of 600 kg', qa.ecd_sql('QA-X5', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 400))), qa.read_decl('QA-X5'), '{"status": "LODGED", "quantity": 400}');
    when 'P19' then perform qa.refuse('manager', 'File an export of 201 kg when 200 kg are left', qa.ecd_sql('QA-X6', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 201))), v_too_much);
    when 'P20' then perform qa.accept('manager', 'File an export of the remaining 200 kg', qa.ecd_sql('QA-X7', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 200))), qa.read_decl('QA-X7'), '{"status": "LODGED", "quantity": 200}');
    when 'P21' then perform qa.refuse('manager', 'File an export of 1 kg more after 600 kg of 600 kg', qa.ecd_sql('QA-X8', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 1))), v_too_much);
    when 'P22' then
      insert into cst.quality_rejection (tenant_id, case_no, item_code, lot_no, rejected_qty, reason, inspected_on, inspection_ref, ncr_ref, rejected_on, rejection_ref, final_on, final_ref, return_ref)
        values (qa.id('A'), 'QA-OLD', 'C-MAT', 'OLD-1/1', 50, 'Wrong colour', current_date - 90, 'QC-1', 'NCR-1', current_date - 89, 'RJ-1', current_date - 88, 'FR-1', 'RMA-1');
      perform qa.refuse('manager', 'File an export of C-MAT that names no refused lot, while an old refusal of another lot exists', qa.ecd_sql('QA-R1', null, jsonb_build_array(qa.dline('C-MAT', 20))), v_unlinked);
    when 'P23' then perform qa.refuse('manager', 'File an export of T-RAW2 without refusal and without sales order', qa.ecd_sql('QA-R2', null, jsonb_build_array(qa.dline('T-RAW2', 20))), v_unlinked);
    when 'P24' then perform qa.refuse('manager', 'File an import of 0 kg', qa.icd_sql('QA-I10', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 0))), 'quantity');
    when 'P25' then perform qa.refuse('manager', 'File an export of -5 kg', qa.ecd_sql('QA-X9', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', -5))), 'quantity');
    when 'P26' then perform qa.refuse('manager', 'File a second import with the number QA-I6', qa.icd_sql('QA-I6', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 10))), 'already|duplicate');
    when 'P27' then perform qa.refuse('manager', 'File an export of T-FG2 for a shipment of T-FG', qa.ecd_sql('QA-X10', 'QA-OUT', jsonb_build_array(qa.dline('T-FG2', 100))), 'no order line of the shipment');
    when 'P28' then perform qa.refuse('manager', 'File an export for an import shipment', qa.ecd_sql('QA-X11', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 100))), 'import shipment|inbound|sales order');
    when 'P29' then perform qa.refuse('manager', 'File an import for an export shipment', qa.icd_sql('QA-I11', 'QA-OUT', jsonb_build_array(qa.dline('T-FG', 100))), 'export shipment|outbound|purchase order');
    when 'P30' then perform qa.refuse('manager', 'File 1 piece of goods that were ordered in kg, with no conversion', qa.icd_sql('QA-I12', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 1, '{"uom": "PCS"}'))), 'PCS|no conversion');
      insert into goods_services.goods_services_uom_conversion (organization_uid, item_code, alt_uom, factor_to_base) values (qa.org('A'), 'T-RAW', 'PCS', 25);
      perform qa.accept('manager', 'With 25 kg for each piece on record, 4 pieces are 100 kg', qa.icd_sql('QA-I12', 'QA-IN', jsonb_build_array(qa.dline('T-RAW', 4, '{"uom": "PCS"}'))), qa.read_decl('QA-I12'), '{"status": "LODGED", "quantity": 4}');
  end case;
end $$;
select qa.add(id, module, 'V72-01', 'P01-P30', title, 'Only approved and shipped quantities may be declared to customs. A wrong quantity means a wrong duty, a wrong guarantee and a false declaration.', 'QA-PO-01 T-RAW 1,000 kg, 600 kg on QA-IN; QA-SO-01 T-FG 1,000 kg, 600 kg on QA-OUT; ' || what, 'p') from (values
  ('P01', 'ORDERS', 'Purchase order: 401 kg when 400 kg are left', '401 kg on a second shipment'), ('P02', 'ORDERS', 'Sales order: 401 kg when 400 kg are left', '401 kg on a second shipment'), ('P03', 'FNL', 'Import of the wrong goods', 'T-RAW2'), ('P04', 'FNL', 'Import of 600 kg of 600 kg', '600 kg'),
  ('P05', 'FNL', 'Import quantity above the shipment allocation', '900 kg'), ('P06', 'FNL', 'Import of 601 kg of 600 kg', '601 kg'), ('P07', 'FNL', 'Import without port of discharge', 'no POD'), ('P08', 'FNL', 'Import without port of filing', 'no POF'), ('P09', 'FNL', 'Two import lines of 310 kg of 600 kg', '310 + 310 kg'),
  ('P10', 'FNL', 'First 400 kg of 600 kg', 'QA-I6'), ('P11', 'FNL', 'Next 201 kg after 400 kg', 'after QA-I6'), ('P12', 'FNL', 'Remaining 200 kg after 400 kg', 'QA-I8 after QA-I6'), ('P13', 'FNL', '1 kg more after 600 kg', 'after QA-I6 and QA-I8'), ('P14', 'ORDERS', 'Export of 600 kg of 600 kg', '600 kg'),
  ('P15', 'ORDERS', 'Export quantity above the shipment allocation', '900 kg'), ('P16', 'ORDERS', 'Export without port of loading', 'no POL'), ('P17', 'ORDERS', 'Export without port of filing', 'no POF'), ('P18', 'ORDERS', 'Export of the first 400 kg of 600 kg', 'QA-X5'), ('P19', 'ORDERS', 'Export of the next 201 kg after 400 kg', 'after QA-X5'),
  ('P20', 'ORDERS', 'Export of the remaining 200 kg', 'QA-X7 after QA-X5'), ('P21', 'ORDERS', 'Export of 1 kg more after 600 kg', 'after QA-X5 and QA-X7'), ('P22', 'FNL', 'Return without its own refused lot', 'QA-R1, C-MAT 20 kg; refusal QA-OLD is for lot OLD-1/1'), ('P23', 'FNL', 'Return of goods that nobody refused', 'T-RAW2 20 kg'),
  ('P24', 'FNL', 'Import of zero', '0 kg'), ('P25', 'ORDERS', 'Export of a negative quantity', '-5 kg'), ('P26', 'FNL', 'The same declaration number twice', 'QA-I6'), ('P27', 'ORDERS', 'Export of the wrong finished goods', 'T-FG2'), ('P28', 'ORDERS', 'Export for an import shipment', 'QA-IN'), ('P29', 'FNL', 'Import for an export shipment', 'QA-OUT'), ('P30', 'FNL', 'Unit without conversion', '1 PCS')) v (id, module, title, what);
