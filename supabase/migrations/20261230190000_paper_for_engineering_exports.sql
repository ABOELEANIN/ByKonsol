-- The paper of the Ministry of Investment and Foreign Trade on export support of engineering industries, read on 30 December 2026.
-- It states the 1 % for an Egyptian trademark from 1 November 2026, for engineering only. The 2 % before that day and every other
-- sector stay without a paper. The rates do not change. No source becomes confirmed: the paper has no decision number and no signature.
do $$
declare v_old uuid; v_new uuid;
begin
  -- an empty database has no country list and no sources of this kind
  if not exists (select 1 from md.cnt where cnt_code = 'EG') then return; end if;
  if exists (select 1 from cst.reg_source where module = 'EDF' and regulation = 'New export rebate programme: engineering industries') then return; end if;

  insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says, evidence, note, official_title, effective_from, product_category, basis, rate, exceptions)
    values ('EDF', 'EG', 'Ministry of Investment and Foreign Trade', 'New export rebate programme: engineering industries', 'Point 5, Egyptian trademarks',
      'Goods exported under an Egyptian trademark get 1 % in addition to the basic support rate, for shipments from 1 November 2026. Papers: the certificate of the trademark office; customs invoices that show the trademark, with the customs inspection certificate or the certificate of an inspection company accredited by the Fund; the registration in the country of the importer, legalized by the Egyptian embassy or the Ministry of Foreign Affairs.',
      'SECONDARY',
      'The owner of the app sent the paper on 30 December 2026. It covers engineering industries only: the app uses its 1 % for every sector, and the papers of the other sectors are missing. It shows no decision number, date or signature, its annex 2 with the payment rules is missing, and it says nothing about exports before 1 November 2026. So it is not confirmed.',
      'البرنامج الجديد لرد الأعباء التصديرية: الصناعات الهندسية', date '2026-11-01', 'Engineering industries, final products only', 'Added to the basic support rate', '1 %',
      'Only final products. Subsidiaries and companies of a group count like the owner of the trademark when they prove it.')
    returning id into v_new;

  select id into v_old from cst.reg_source where module = 'EDF' and regulation = 'Export rebate programme: incentive for own trademarks';
  update cst.trademark_rate set source_id = v_new where source_id = v_old and rate_pct = 1 and exports_from = date '2026-11-01' and exports_to is null;
  update cst.reg_source set
    note = 'The rates and their days are as the owner of the app gave them on 27 December 2026. A paper of the ministry for engineering industries, read on 30 December 2026, states the 1 % from 1 November 2026. No paper states the 2 % for exports released up to 31 October 2026, and newspapers say 1 % for that time. Missing: the decision of the Fund on the 2 %, and the papers of the other sectors.'
    where id = v_old;
  update cst.evidence_gap set note = 'Received on 30 December 2026: the paper for engineering industries, without a decision number or signature. Still missing: the decision itself, annex 2 with the payment rules, the papers of the other sectors such as textiles and clothing, and the trademark rate before 1 November 2026.'
    where module = 'EDF' and what = 'Decision of the Fund with rates, conditions, councils and days' and status = 'OPEN' and note is null;
  perform public.fn_app_change_note('Customs', 'The incentive of 1 % for goods exported under an own trademark from 1 November 2026 now names its paper: the new export support programme of the ministry for engineering industries. The paper covers final products of engineering only, so the rate stays not confirmed, and so does the 2 % for exports released up to 31 October 2026. No rate changed.');
end $$;
