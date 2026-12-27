-- The owner decided on 27 December 2026: 2 % for exports released up to 31 October 2026, 1 % from 1 November 2026.
-- The rates of 20261227080000 were the other way round. Rates that a portal admin changed since then stay as they are.
do $$
declare v_source uuid;
begin
  select s.id into v_source from cst.reg_source s
    where s.module = 'EDF' and s.regulation = 'Export rebate programme: incentive for own trademarks'
      and exists (select 1 from cst.trademark_rate r where r.source_id = s.id and r.rate_pct = 1 and r.exports_from is null and r.exports_to = date '2026-10-31')
      and exists (select 1 from cst.trademark_rate r where r.source_id = s.id and r.rate_pct = 2 and r.exports_from = date '2026-11-01' and r.exports_to is null);
  if v_source is null then return; end if;

  update cst.trademark_rate set rate_pct = case when exports_from is null then 2 else 1 end where source_id = v_source;
  update cst.reg_source set
    says = 'Exports under a registered trademark of the exporter get an incentive on top of the basic support. It is 2 % for exports released up to 31 October 2026 and 1 % from 1 November 2026.',
    note = 'The rates and their days are as the owner of the app gave them on 27 December 2026. Newspapers say it differently: 1 % on top of the basic rate in January 2026, and on 15 November 2026 the head of the Fund said that 1 % was added. The decision of the Fund was not read. It has to confirm the rates, what they are a percentage of, and the papers that prove the trademark.'
    where id = v_source;
  perform public.fn_app_change_note('Customs', 'Correction of the incentive for goods exported under a registered trademark of the organization: it is 2 % of the value for exports released up to 31 October 2026 and 1 % from 1 November 2026. This replaces the earlier note, which had the two rates the other way round.');
end $$;
