-- Y01 to Y11: the other side of the yearly example. Too early, too late, twice, in parts, in the books, and years that are built another way.
create function qa.open_code(p_code text) returns text language plpgsql as $$ begin
  return qa.do('manager', format('select string_agg(o ->> ''code'', '' '' order by n) from jsonb_array_elements(public.fn_fyr_home() -> ''years'') y cross join jsonb_array_elements(y -> ''still_open'') with ordinality x (o, n) where y ->> ''code'' = %L', p_code)); end $$;
create function qa.report_line(p_year text, p_no text, p_line integer default 1) returns jsonb language plpgsql as $$ begin
  return qa.do('manager', format('select l from jsonb_array_elements(public.fn_fyr_report(%L) -> ''lines'') l where l ->> ''declaration_no'' = %L and l ->> ''line_no'' = %L', (select r.id from cst.yearly_report r where r.year_id = qa.id(p_year) and r.status = 'CURRENT'), p_no, p_line::text))::jsonb; end $$;
create function qa.found(p_year text, p_no text, p_line integer default 1) returns jsonb language plpgsql as $$ begin
  return coalesce(qa.do('manager', format('select f from jsonb_array_elements(public.fn_stl_home() -> ''found'') f where f ->> ''year'' = %L and f ->> ''declaration_no'' = %L and f ->> ''line_no'' = %L and f ->> ''kind'' = ''EXCESS''', p_year, p_no, p_line::text))::jsonb, '{"qty": 0, "duty": 0}'); end $$;
create function qa.ystep(k text, p_step text, p_ref text default null) returns void language plpgsql as $$ begin
  perform qa.call_as(k, 'fn_fyr_step', jsonb_strip_nulls(jsonb_build_object('report_id', (select r.id from cst.yearly_report r where r.year_id = qa.id('2019') and r.status = 'CURRENT'), 'step', p_step, 'reference', p_ref))); end $$;
create function qa.unpay_sql(p_no text, p_receipt text) returns text language sql stable security definer as $$ select format('select public.fn_stl_pay_undo(%s, ''The bank sent it back'')', (select max(y.id) from cst.settlement_payment y where y.settlement_id = qa.stl(p_no) and y.receipt = p_receipt)) $$;
create function qa.adj_step(k text, p_settlement text, p_action text, p_more jsonb default '{}') returns void language plpgsql as $$ begin perform qa.call_as(k, 'fn_lca_step', jsonb_build_object('id', (qa.adj(p_settlement)).id, 'action', p_action) || p_more); end $$;

create function qa.y(p_id text) returns void language plpgsql as $$ declare v jsonb; x text; r record; n numeric; begin
  case p_id
    when 'Y01' then
      perform qa.year_run();
      perform qa.see('A difference in the report asks for no money yet', '{"payable_a": 0, "payable_b": 0, "receipts": 0}', jsonb_build_object('payable_a', coalesce(qa.owed('ZY-A', 'payable'), 0), 'payable_b', coalesce(qa.owed('ZY-B', 'payable'), 0), 'receipts', (select count(*) from cst.settlement_payment p where p.settlement_id in (qa.stl('ZS-A'), qa.stl('ZS-B')))));
      perform qa.refuse('manager', 'Pay before customs asked for it', qa.pay_sql('ZS-A', 'ZR-0', '{"duty": 600}'), 'has to be allowed first');
      perform qa.sstep('manager', 'ZS-A', 'REVIEW');
      perform qa.refuse('manager', 'Approve the own settlement', qa.rpc('fn_stl_step', jsonb_build_object('id', qa.stl('ZS-A'), 'action', 'APPROVE', 'day', '2026-01-02')::text), 'Another person');
      perform qa.sstep('second', 'ZS-A', 'APPROVE');
      perform qa.refuse('manager', 'Send it to customs while no official source confirms its rule', qa.rpc('fn_stl_step', jsonb_build_object('id', qa.stl('ZS-A'), 'action', 'SUBMIT', 'day', '2026-01-02', 'reference', 'L')::text), 'confirm|exception');
    when 'Y02' then
      for r in select * from (values ('The day before the first month is over', '2019-01-10'::date, '2019-02-09'::date, 1), ('On the day', '2019-01-10', '2019-02-10', 1), ('The day after', '2019-01-10', '2019-02-11', 2), ('A: 10 January 2019 to 10 January 2026', '2019-01-10', '2026-01-10', 84), ('One day later', '2019-01-10', '2026-01-11', 85), ('One day earlier', '2019-01-10', '2026-01-09', 84),
          ('B: 20 April 2019 to 10 January 2026', '2019-04-20', '2026-01-10', 81), ('B on the 20th', '2019-04-20', '2026-01-20', 81), ('B on the 21st', '2019-04-20', '2026-01-21', 82), ('The end of January to the end of February', '2019-01-31', '2019-02-28', 1), ('and one day more', '2019-01-31', '2019-03-01', 2),
          ('From a leap day, one year', '2020-02-29', '2021-02-28', 12), ('and one day more', '2020-02-29', '2021-03-01', 13), ('The same day', '2019-01-10', '2019-01-10', 0)) c (what, a, b, m) loop
        perform qa.see(r.what || ' (' || r.a || ' to ' || r.b || ')', jsonb_build_object('months', r.m), jsonb_build_object('months', cst.fn_months(r.a, r.b, 'FULL'))); end loop;
    when 'Y03' then
      perform qa.year_run(); perform qa.year_settle(false);
      perform qa.accept('manager', 'Pay 600 of 1,600', qa.pay_sql('ZS-A', 'ZR-1', '{"duty": 600}'), $s$select jsonb_build_object('left', a.amount - a.paid) from cst.fn_settlement_sums(qa.stl('ZS-A')) a where a.code = 'DUTY_PRINCIPAL_DUE'$s$, '{"left": 1000}');
      perform qa.refuse('manager', 'Pay 1,000.01 when 1,000 are open', qa.pay_sql('ZS-A', 'ZR-X', '{"duty": 1000.01}'), 'Only 1000.00 is still open');
      perform qa.refuse('manager', 'Enter the receipt ZR-1 again', qa.pay_sql('ZS-A', 'ZR-1', '{"duty": 1}'), 'already recorded');
      perform qa.refuse('manager', 'Close it while money is open', qa.rpc('fn_stl_step', jsonb_build_object('id', qa.stl('ZS-A'), 'action', 'CLOSE', 'day', '2026-01-12', 'reference', 'CL-1')::text), 'when everything is paid');
      perform qa.accept('manager', 'Pay the rest: 1,000 and 2,016 and 282.24 and 2,464', qa.pay_sql('ZS-A', 'ZR-2', '{"duty": 1000, "charge": 2016, "vat": 282.24, "other_vat": 2464}'), $s$select jsonb_build_object('left', sum(a.amount - a.paid), 'paid', sum(a.paid)) from cst.fn_settlement_sums(qa.stl('ZS-A')) a$s$, '{"left": 0, "paid": 6362.24}');
      perform qa.accept('manager', 'The bank sends the second payment back', qa.unpay_sql('ZS-A', 'ZR-2'), $s$select jsonb_build_object('left', sum(a.amount - a.paid), 'paid', sum(a.paid)) from cst.fn_settlement_sums(qa.stl('ZS-A')) a$s$, '{"left": 5762.24, "paid": 600}');
      perform qa.refuse('manager', 'Take the same payment back twice', qa.unpay_sql('ZS-A', 'ZR-2'), 'does not count any more');
      perform qa.do('manager', qa.pay_sql('ZS-A', 'ZR-3', '{"duty": 1000, "charge": 2016, "vat": 282.24, "other_vat": 2464}')); perform qa.paper('manager', 'SETTLEMENT', qa.stl('ZS-A'));
      perform qa.accept('manager', 'Close it with the decision of customs', qa.rpc('fn_stl_step', jsonb_build_object('id', qa.stl('ZS-A'), 'action', 'CLOSE', 'day', '2026-01-12', 'reference', 'CL-1')::text), $s$select jsonb_build_object('customs', t.customs) from cst.settlement t where t.id = qa.stl('ZS-A')$s$, '{"customs": "CLOSED"}');
      perform qa.refuse('manager', 'Take a payment back after customs closed it', qa.unpay_sql('ZS-A', 'ZR-3'), 'Customs has closed');
      perform qa.see('Each payment is in the ledger once, and the one that came back has its reversal', '{"payments": 9, "reversals": 4}', (select jsonb_build_object('payments', count(*) filter (where m.kind = 'PAYMENT'), 'reversals', count(*) filter (where m.kind = 'REVERSAL')) from cst.obligation_move m where m.line_id = qa.dl('ZY-A')));
    when 'Y04' then
      perform qa.year_run();
      for r in select * from (values ('2026-02-10', 85, 2040.00, 285.60), ('2026-02-11', 86, 2064.00, 288.96)) c (d, m, charge, vat) loop
        perform qa.call_as('manager', 'fn_stl_save', jsonb_build_object('id', qa.stl('ZS-A'), 'settlement_no', 'ZS-A', 'line_id', qa.dl('ZY-A'), 'cause', 'More was used than accepted', 'report_id', (select y.id from cst.yearly_report y where y.year_id = qa.id('2019') and y.status = 'CURRENT'), 'required_on', r.d, 'counts_until', r.d));
        v := qa.sview('ZS-A') -> 'calc'; perform qa.see('Paid on ' || r.d, jsonb_build_object('months', r.m, 'charge', r.charge, 'vat', r.vat), v || jsonb_build_object('months', (select sum((k ->> 'months')::numeric) from jsonb_array_elements(v -> 'parts') k))); end loop;
    when 'Y05' then
      perform qa.year_run(); perform qa.year_settle();
      perform qa.see('Both settlements together', '{"paid": 7708.54}', (select jsonb_build_object('paid', sum(y.duty + y.charge + y.vat + y.other_duty + y.other_vat)) from cst.settlement_payment y where y.tenant_id = qa.id('A') and y.undone_why is null));
      perform qa.see('What went into the cost of the goods', '{"capitalised": 2050}', jsonb_build_object('capitalised', (qa.aview('ZS-A') #>> '{lots,0,capitalised}')::numeric + (qa.aview('ZS-B') #>> '{lots,0,capitalised}')::numeric));
      perform qa.see('VAT of the excess: 14 % on value and duty of the 40 kg and the 7.5 kg', '{"a": 2464, "b": 273}', (select jsonb_build_object('a', max(t.vat_on_duty) filter (where t.settlement_no = 'ZS-A'), 'b', max(t.vat_on_duty) filter (where t.settlement_no = 'ZS-B')) from cst.settlement t where t.tenant_id = qa.id('A')));
      -- 32,000 and 1,600 of A, 27,000 and 450 of B are over: customs gives this part of the guarantee back
      foreach x in array '{ZY-A,ZY-B}'::text[] loop
        perform qa.call_as('manager', 'fn_rcv_guarantee_move_save', jsonb_build_object('guarantee_id', qa.find('guarantee', 'guarantee_no', 'ZG-1'), 'kind', 'RELEASE', 'amount', qa.owed(x, 'discharged') + qa.owed(x, 'paid'), 'component', 'DUTY', 'reference', 'REL-' || x, 'declaration_id', qa.decl(x)));
        perform qa.call_as('second', 'fn_rcv_guarantee_step', jsonb_build_object('id', (select q.id from cst.guarantee_request q where q.guarantee_id = qa.find('guarantee', 'guarantee_no', 'ZG-1') and q.status = 'PROPOSED'), 'action', 'APPROVE')); end loop;
      perform qa.see('The guarantee still in use is the duty that is still suspended', '{"used": 8950, "suspended": 8950}', qa.do('manager', $s$select g from jsonb_array_elements(public.fn_rcv_home() -> 'guarantees') g where g ->> 'guarantee_no' = 'ZG-1'$s$)::jsonb || jsonb_build_object('suspended', qa.owed('ZY-A', 'suspended') + qa.owed('ZY-B', 'suspended')));
    when 'Y06' then
      perform qa.year_run(); perform qa.year_settle(); perform qa.call_as('manager', 'fn_lca_save', jsonb_build_object('id', (qa.adj('ZS-A')).id, 'adjustment_no', (qa.adj('ZS-A')).adjustment_no, 'cause', (qa.adj('ZS-A')).cause, 'reason', 'More was used than accepted', 'booked_on', current_date, 'fiscal_period', to_char(current_date, 'YYYY-MM'), 'finance_person', qa.id('finance')));
      perform qa.adj_step('manager', 'ZS-A', 'REVIEWED');
      perform qa.refuse('manager', 'Approve the own adjustment', qa.rpc('fn_lca_step', jsonb_build_object('id', (qa.adj('ZS-A')).id, 'action', 'APPROVED')::text), 'Another person');
      perform qa.adj_step('second', 'ZS-A', 'APPROVED');
      perform qa.see('Only the duty is cost of the goods; the charge is an expense, VAT comes back', '{"1300": 1600, "6100": 2016, "1400": 2746.24}', (select jsonb_object_agg(q.account, q.amount) from (select coalesce(p.account, t.account) as account, sum(p.amount) as amount from cst.cost_adjustment_part p left join lateral cst.fn_treated(qa.id('A'), p.code, 'ECONOMIC_ZONE', current_date) t on true where p.adjustment_id = (qa.adj('ZS-A')).id and p.amount <> 0 group by 1) q));
      perform qa.adj_step('manager', 'ZS-A', 'NOTIFIED', '{"reference": "MAIL-1"}'); perform qa.adj_step('manager', 'ZS-A', 'ACKNOWLEDGED', '{"reference": "MAIL-2"}'); perform qa.adj_step('manager', 'ZS-A', 'TREATED', '{"reference": "MAIL-3"}'); perform qa.adj_step('manager', 'ZS-A', 'POSTED', '{"reference": "JV-1"}');
      perform qa.refuse('manager', 'Call it reconciled before the books show the entry', qa.rpc('fn_lca_step', jsonb_build_object('id', (qa.adj('ZS-A')).id, 'action', 'RECONCILED')::text), 'not in a file of the accounting program');
      perform qa.call_as('manager', 'fn_books_import', jsonb_build_object('file_name', 'books.csv', 'rows', (select jsonb_agg(jsonb_build_object('entry_no', e, 'day', current_date, 'account', a, d, m, 'currency', 'EGP')) from (values ('JV-1', '1300', 'debit', 3616), ('JV-1', '1400', 'debit', 2746.24), ('JV-1', '2100', 'credit', 6362.24), ('JV-2', '1300', 'debit', 1600), ('JV-2', '6100', 'debit', 2016), ('JV-2', '1400', 'debit', 2746.24), ('JV-2', '2100', 'credit', 6362.24)) j (e, a, d, m))));
      perform qa.refuse('manager', 'Reconcile with an entry that puts the charge into the cost of the goods', qa.rpc('fn_lca_step', jsonb_build_object('id', (qa.adj('ZS-A')).id, 'action', 'RECONCILED')::text), 'on account 1300, but this adjustment needs 1600');
      perform qa.adj_step('manager', 'ZS-A', 'POSTED', '{"reference": "JV-2", "note": "Entry corrected in the books"}');
      perform qa.accept('manager', 'Reconcile with the right entry: 1,600 and 2,016 and 2,746.24', qa.rpc('fn_lca_step', jsonb_build_object('id', (qa.adj('ZS-A')).id, 'action', 'RECONCILED')::text), $s$select jsonb_build_object('status', (qa.adj('ZS-A')).status)$s$, '{"status": "RECONCILED"}');
    when 'Y07' then
      perform qa.year_run();
      v := qa.report_line('2019', 'ZY-B');
      perform qa.see('ZO-2 used 10 kg less, ZO-3 used 7.5 kg more: both stay, nothing is set off', '{"favourable": 10, "excess": 7.5}', v);
      perform qa.see('The settlement asks for the 7.5 kg', '{"qty": 7.5, "duty": 450}', qa.found('2019', 'ZY-B'));
    when 'Y08' then
      perform qa.year_run();
      for r in select p.id from cst.fiscal_period p where p.year_id = qa.id('2019') loop perform qa.do('manager', format('select public.fn_fyr_period_lock(%s, true)', r.id)); end loop;
      foreach x in array '{PRODUCTION_REVIEW,INVENTORY_REVIEW,ICA_EVIDENCE,CUSTOMS_REVIEW,FINANCE_REVIEW}'::text[] loop perform qa.ystep('manager', x); end loop; perform qa.ystep('second', 'APPROVAL');
      perform qa.ystep('manager', 'SUBMITTED', 'V-1'); perform qa.ystep('manager', 'ACKNOWLEDGED', 'V-2');
      perform qa.refuse('manager', 'Say that customs closed the year without its paper', qa.rpc('fn_fyr_step', jsonb_build_object('report_id', (select y.id from cst.yearly_report y where y.year_id = qa.id('2019') and y.status = 'CURRENT'), 'step', 'CUSTOMS_CLOSED', 'reference', 'V-3')::text), 'Add the document');
      perform qa.paper('manager', 'YEARLY_REPORT', (select y.id from cst.yearly_report y where y.year_id = qa.id('2019') and y.status = 'CURRENT'));
      perform qa.ystep('manager', 'CUSTOMS_CLOSED', 'V-3'); perform qa.ystep('manager', 'FINANCE_ACKNOWLEDGED'); perform qa.ystep('manager', 'POSTING_CHECKED');
      perform qa.see('Everybody has confirmed, and the settlements are still named as open', '{"waits": true}', jsonb_build_object('waits', qa.open_code('2019') like '%SETTLEMENTS%', 'open', qa.open_code('2019')));
      perform qa.refuse('second', 'Close the year while settlements are open', format('select public.fn_fyr_close(%L, true)', qa.id('2019')), 'settlement of this year is still open');
    when 'Y09' then
      perform qa.year_run(false); v := qa.report_line('2019', 'ZY-A');
      perform qa.see('Without figures of the authority the material is not judged as 0, but named as missing', '{"named": true}', jsonb_build_object('named', v -> 'flags' ? 'NO_ACCEPTANCE', 'flags', v -> 'flags', 'accepted', v -> 'accepted'));
      perform qa.see('The year waits for them', '{"waits": true}', jsonb_build_object('waits', qa.open_code('2019') like '%GAPS%', 'open', qa.open_code('2019')));
    else
      -- years that are built another way: not from January, no difference at all, and one declaration of two lines in dollars
      perform qa.year_world(); perform qa.year_figures(true);
      perform qa.keep('2021', qa.call_as('manager', 'fn_fyr_save', '{"code": "2021", "starts_on": "2020-07-01", "ends_on": "2021-06-30"}')::uuid);
      if p_id = 'Y10' then
        perform qa.zone_import('N', 1000, 400000, '110100', '2020-08-10'); perform qa.do('manager', format('select public.fn_cmp_icd_receive(null, %L, ''WH1'')', qa.decl('ZY-N')));
        perform qa.zone_make('ZN-1', 200, 210, 'ZY-N/1', '2021-06-30'); perform qa.zone_make('ZN-2', 200, 230, 'ZY-N/1', '2021-07-31');
      else
        perform qa.order('PO', 'ZPO-L', jsonb_build_array(qa.line(1, 'C-MAT', 1000), qa.line(2, 'C-MAT', 500)), '{"order_date": "2020-07-01", "approved_on": "2020-07-05"}'); perform qa.ship('ZIN-L', 'FIN', qa.take('ZPO-L', 1000), qa.take('ZPO-L', 500, 2));
        perform qa.do('manager', qa.icd_sql('ZY-L', 'ZIN-L', jsonb_build_array(qa.dline('C-MAT', 1000, jsonb_build_object('customs_value', 8000, 'sources', jsonb_build_array(jsonb_build_object('shipment_line_id', qa.sl('ZIN-L', 'ZPO-L', 1), 'qty', 1000)))), qa.dline('C-MAT', 500, jsonb_build_object('hs_code', '110311', 'customs_value', 2000, 'sources', jsonb_build_array(jsonb_build_object('shipment_line_id', qa.sl('ZIN-L', 'ZPO-L', 2), 'qty', 500))))),
          '{"regime": "ECONOMIC_ZONE", "currency": "USD", "fx_rate": 50, "status": "RELEASED", "lodged_at": "2020-08-10", "released_at": "2020-08-15"}'));
        perform qa.do('manager', format('select public.fn_cmp_icd_receive(null, %L, ''WH1'')', qa.decl('ZY-L')));
        perform qa.zone_make('ZL-1', 100, 110, 'ZY-L/1', '2021-03-31'); perform qa.zone_make('ZL-2', 100, 120, 'ZY-L/2', '2021-04-30');
      end if;
      perform qa.do('manager', format('select public.fn_fyr_report_make(%L)', qa.id('2021')));
      if p_id = 'Y10' then
        perform qa.see('210 kg for 200 units at 5 % are exactly what was accepted', '{"excess": 0, "favourable": 0}', qa.report_line('2021', 'ZY-N'));
        perform qa.see('Nothing is asked for, and the order of July 2021 belongs to the next year', '{"qty": 0, "duty": 0}', qa.found('2021', 'ZY-N'));
      else
        perform qa.see('Line 1: USD 8,000 at 50, duty 10 %, 40 a kg; 110 kg used, 105 accepted', '{"qty": 5, "duty": 200}', qa.found('2021', 'ZY-L', 1));
        perform qa.see('Line 2: USD 2,000 at 50, duty 30 %, 60 a kg; 120 kg used, 105 accepted', '{"qty": 15, "duty": 900}', qa.found('2021', 'ZY-L', 2));
      end if;
  end case; end $$;
select qa.add(id, 'EZN', 'V72-09', '40A.4', title, purpose, inputs, 'y') from (values
  ('Y01', 'Nothing is payable before customs asks', 'A difference that the organization finds is no debt yet, and nobody approves the own work.', 'The year 2019 before its settlements were sent'),
  ('Y02', 'Started months at every edge', 'One day more is one month more. The count has to be right at the end of a month and on a leap day.', '14 pairs of days, counted by hand'),
  ('Y03', 'Paid in parts, sent back, paid again, closed', 'Each receipt counts once, and after the end nothing moves any more.', 'ZS-A: 600, then the rest of 5,762.24'),
  ('Y04', 'The same settlement paid a month later', 'Whoever pays later pays for the months until then.', 'ZS-A on 10 and on 11 February 2026'),
  ('Y05', 'Both settlements together, and the guarantee', 'What was paid, what became cost and what is still secured have to agree.', 'ZS-A and ZS-B, guarantee ZG-1 of 100,000'),
  ('Y06', 'Up to the entry in the books', 'A number that somebody typed is no proof. The entry has to be there, on the right accounts.', 'ZS-A, entries JV-1 (wrong account) and JV-2'),
  ('Y07', 'Less used in one order does not help another one', 'Without a confirmed rule nothing is set off.', 'ZO-2 used 410 kg of 420, ZO-3 used 60 kg of 52.5'),
  ('Y08', 'The fiscal year waits', 'A closed year with an open settlement hides a debt.', 'The year 2019 with every review done and ZS-A, ZS-B open'),
  ('Y09', 'Figures of the authority are missing', 'Missing is not 0. It has to be named.', 'The year 2019 without ZF-ICA'),
  ('Y10', 'A year from July to June without a difference', 'Not every organization closes in December, and no difference is an answer too.', 'ZY-N: 210 kg for 200 units in June, 230 kg in July 2021'),
  ('Y11', 'One declaration, two lines, two duty rates, dollars', 'Each line keeps its own duty.', 'ZY-L: USD 8,000 at 10 % and USD 2,000 at 30 %, rate 50')) v (id, title, purpose, inputs);
