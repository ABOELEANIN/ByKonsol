-- Exported goods pay no import duty and their VAT rate is zero: VAT Law 67 of 2016, article 3; Customs Law 207 of 2020, article 12.
-- The estimate never asked for the direction and put both on every export. And three places showed amounts in the currency of the
-- declaration under the name of the currency of customs: the paper, the list of declarations and the numbers by place.

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. What a tax comes to in the currency of customs; not known without an exchange rate
create function cst.fn_tax_due(t cst.declaration_tax, d cst.declaration) returns numeric language sql stable set search_path to '' as $$
  select coalesce(t.local_amount, round(t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end, 2)) $$;
revoke all on function cst.fn_tax_due(cst.declaration_tax, cst.declaration) from public, anon;
grant execute on function cst.fn_tax_due(cst.declaration_tax, cst.declaration) to authenticated, service_role;

-- 2. No estimate on an export. What somebody paid or customs assessed stays.
select pg_temp.patch('cst.fn_estimate_taxes', $a$  for r in select * from cst.declaration_line where declaration_id = p_declaration loop$a$, $b$  if exists (select 1 from cst.declaration q where q.id = p_declaration and q.direction = 'EXPORT') then
    delete from cst.declaration_tax t using cst.declaration_line l where l.id = t.line_id and l.declaration_id = p_declaration and t.is_estimate and t.paid_amount is null;
    return 0;
  end if;
  for r in select * from cst.declaration_line where declaration_id = p_declaration loop$b$);

-- 3. The paper, the list, the window and the numbers by place say the amounts in the currency of customs
select pg_temp.patch('public.fn_shipment_papers', 'sum(coalesce(t.paid_amount, t.amount)) as amount', 'sum(coalesce(t.paid_amount, cst.fn_tax_due(t, d))) as amount');
select pg_temp.patch('public.fn_shipment_papers', $a$'tax_currency', d.tax_currency, 'lodged_at'$a$, $b$'tax_currency', d.tax_currency, 'fx_rate', case when d.currency <> d.tax_currency then d.fx_rate end, 'lodged_at'$b$);
select pg_temp.patch('public.fn_cst_declaration_get', 'jsonb_agg(to_jsonb(t) order by t.tax_type)', $b$jsonb_agg(to_jsonb(t) || jsonb_build_object('due', cst.fn_tax_due(t, d)) order by t.tax_type)$b$);
select pg_temp.patch('public.fn_cst_places_report', 'select sum(t.amount) from cst.declaration_tax t', 'select sum(cst.fn_tax_due(t, x)) from cst.declaration x cross join cst.declaration_tax t');
select pg_temp.patch('public.fn_cst_places_report', 'where l.declaration_id = d.id and t.tax_type', 'where x.id = d.id and l.declaration_id = d.id and t.tax_type');

do $do$
declare v text := pg_get_viewdef('cst.v_declaration_list'::regclass);
begin
  if (length(v) - length(replace(v, 'COALESCE(sum(t.amount), (0)::numeric)', ''))) / length('COALESCE(sum(t.amount), (0)::numeric)') <> 2 then raise exception 'The list of declarations changed'; end if;
  v := replace(v, 'COALESCE(sum(t.amount), (0)::numeric)', 'sum(cst.fn_tax_due(t.*, d.*))');
  v := regexp_replace(v, '(AS missing)(\s+FROM)', E'\\1,\n    d.tax_currency\\2');
  if strpos(v, 'd.tax_currency') = 0 then raise exception 'The list of declarations changed'; end if;
  execute 'create or replace view cst.v_declaration_list with (security_invoker = on) as ' || v;
end $do$;

-- 4. The estimates that stand on exports go
delete from cst.declaration_tax t using cst.declaration_line l, cst.declaration d
  where l.id = t.line_id and d.id = l.declaration_id and d.direction = 'EXPORT' and t.is_estimate and t.paid_amount is null;

-- 5. Where it is written
do $$
begin
  -- an empty database has no country list and no sources
  if not exists (select 1 from md.cnt where cnt_code = 'EG') then return; end if;
  insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says, evidence, note) values
    ('CST', 'EG', 'Egyptian Tax Authority', 'VAT Law 67 of 2016: exports', '3', 'Goods and services exported under the conditions of the executive regulation have a VAT rate of zero.', 'OFFICIAL',
      'Read on 1 January 2027 in the English text of the tax authority: https://eta.gov.eg/sites/default/files/2024-02/Law-english-no.67-2016.pdf.pdf'),
    ('CST', 'EG', 'Egyptian Customs Authority', 'Customs Law 207 of 2020: duty on exports', '12', 'Goods that leave the country pay no customs duty, except where a text says so.', 'SECONDARY',
      'Read on 1 January 2027 in the copy of a law firm. The app does not work out the export duty that single decisions put on some goods.');
  perform public.fn_app_change_note('Customs', 'Export declarations no longer show import duty and VAT: exported goods pay no import duty and their VAT rate is zero. Duty and VAT of an import are shown in the currency of customs, with the exchange rate of the declaration, on the paper, in the list, in the declaration and in the numbers by place. The declaration shows the price of one unit.');
end $$;
