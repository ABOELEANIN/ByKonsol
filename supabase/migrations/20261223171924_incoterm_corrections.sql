-- Incoterms: who unloads under DAP and DDP (md.inc), and the cost rules that were empty or wrong (md.icr), after the rules Incoterms 2020.
-- In md.icr Y = our organization pays this cost under the rule: as buyer in FIN and LIN, as seller in FOU and LOU.
-- Changed: the seven empty rules (FCS, FCC, FAS, CFR, CIF, DPU, DDP), the rule DAP, and the insurance rows. EXW, FOB, CPT and CIP of
-- the other rows stay as they were typed.
set local lock_timeout = '3s';

-- 1. The seller unloads only under DPU. Under DAP and DDP the goods arrive ready for unloading, and the buyer unloads.
update md.inc set unloading_at_buyer = 'B', updated_at = now()
 where inc_code in ('DAP', 'DDP') and unloading_at_buyer in ('S', 'S/B') and tenant_id = 'a1000000-0000-0000-0000-000000000001';

-- 2. Each cost rule follows the step of md.inc that causes the cost. A cost that does not depend on the Incoterm (samples, documents,
--    commission...) has no step here: N in the empty rules, as in the rules that were typed.
with step(flw, svc, col) as (values
  ('FIN', 'iFRT', 'main_carriage'), ('FIN', 'iORG', 'origin_loading'), ('FIN', 'INSU', 'cargo_insurance'),
  ('FIN', 'DCDZ', 'import_customs'), ('FIN', 'NFZA', 'import_customs'), ('FIN', 'DDOR', 'destination_handling'),
  ('FIN', 'DHND', 'destination_handling'), ('FIN', 'DTHC', 'destination_handling'), ('FIN', 'IXXX', 'destination_handling'),
  ('FIN', 'DPRT', 'destination_port_dues'), ('FIN', 'DSTG', 'destination_storage'), ('FIN', 'DTRK', 'on_carriage'), ('FIN', 'DTOL', 'on_carriage'),
  ('FOU', 'EFRT', 'main_carriage'), ('FOU', 'INSU', 'cargo_insurance'), ('FOU', 'ECDZ', 'export_customs'), ('FOU', 'NFZA', 'export_customs'),
  ('FOU', 'ADMN', 'export_customs'), ('FOU', 'EEDF', 'export_customs'), ('FOU', 'ECOO', 'export_licence'), ('FOU', 'EHND', 'origin_handling'),
  ('FOU', 'ETHC', 'origin_handling'), ('FOU', 'EPRT', 'origin_port_dues'), ('FOU', 'ETRK', 'pre_carriage'), ('FOU', 'ETOL', 'pre_carriage'),
  ('LIN', 'dLOD', 'loading_at_seller'), ('LIN', 'dTRK', 'main_carriage'), ('LIN', 'dUNL', 'unloading_at_buyer'), ('LIN', 'INSU', 'cargo_insurance'),
  ('LOU', 'dLOD', 'loading_at_seller'), ('LOU', 'dTRK', 'main_carriage'), ('LOU', 'dUNL', 'unloading_at_buyer'), ('LOU', 'INSU', 'cargo_insurance')
), pays as (
  select r.tenant_id, r.row_key, s.svc is not null as has_step,
         jsonb_object_agg(i.inc_code, coalesce(to_jsonb(i) ->> s.col like case when r.flw_code in ('FIN', 'LIN') then '%B%' else '%S%' end, false)) p
    from md.icr r
    join md.inc i on i.tenant_id = r.tenant_id
    left join step s on s.flw = r.flw_code and s.svc = r.svc_code
   where r.tenant_id = 'a1000000-0000-0000-0000-000000000001'
   group by 1, 2, 3
), yn as (
  select p.*, (select jsonb_object_agg(k, case when v::boolean then 'Y' else 'N' end) from jsonb_each_text(p.p) e(k, v)) t from pays p
)
update md.icr r
   set fcs = coalesce(r.fcs, y.t ->> 'FCS'), fcc = coalesce(r.fcc, y.t ->> 'FCC'), fas = coalesce(r.fas, y.t ->> 'FAS'),
       cfr = coalesce(r.cfr, y.t ->> 'CFR'), cif = coalesce(r.cif, y.t ->> 'CIF'), dpu = coalesce(r.dpu, y.t ->> 'DPU'),
       ddp = coalesce(r.ddp, y.t ->> 'DDP'),
       dap = case when y.has_step then (y.p ->> 'DAP')::boolean else r.dap end,
       exw = case when r.svc_code = 'INSU' then (y.p ->> 'EXW')::boolean else r.exw end,
       fob = case when r.svc_code = 'INSU' then (y.p ->> 'FOB')::boolean else r.fob end,
       cpt = case when r.svc_code = 'INSU' then (y.p ->> 'CPT')::boolean else r.cpt end,
       cip = case when r.svc_code = 'INSU' then (y.p ->> 'CIP')::boolean else r.cip end,
       updated_at = now()
  from yn y
 where r.tenant_id = y.tenant_id and r.row_key = y.row_key;
comment on table md.icr is 'INCOTERM COST RULES (master-data list ICR). Y = our organization pays the cost under this rule: as buyer in FIN and LIN, as seller in FOU and LOU.';

-- 3. One Chinese text that read badly.
update public.name_translations set zh_cn = 'F：主运费不由卖方支付', updated_at = now()
 where en = 'F: main carriage not paid by the seller' and edited_at is null;

select public.fn_app_change_note('Master Data', 'Incoterm cost rules (list ICR): all 12 rules are filled, Y means that our organization pays the cost. The rules for DAP and for insurance are corrected after Incoterms 2020, and the list Incoterm now says that the buyer unloads under DAP and DDP.')
 where exists (select 1 from public.mdx_tables where code = 'ICR');
