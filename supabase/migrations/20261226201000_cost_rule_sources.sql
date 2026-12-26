-- The cost rules (md.icr) name their source: Incoterms 2020 where a rule of the ICC says who pays, else the contract (owner, 26 Dec 2026).
set local lock_timeout = '3s';
with want as (
  select row_key, tenant_id,
         case when exw or fcc or fcs or fas or fob or cfr or cif or cpt or cip or dap or dpu or ddp
              then 'Incoterms 2020' else 'Agreed in the contract' end as source
    from md.icr)
update md.icr r set rule_source = w.source, updated_at = now()
  from want w
 where w.row_key = r.row_key and w.tenant_id = r.tenant_id and r.rule_source is distinct from w.source;

select public.fn_app_change_note('Master Data', 'md.icr, who pays which cost under each Incoterm: the column RULE_SOURCE says Incoterms 2020, or Agreed in the contract for costs that the Incoterms do not decide.')
 where exists (select 1 from md.icr);
