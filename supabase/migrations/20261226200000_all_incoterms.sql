-- Every flow allows all 11 rules of Incoterms 2020 (owner, 26 Dec 2026). The app warns when FAS, FOB, CFR or CIF is chosen for containers, air or road.
set local lock_timeout = '3s';
update md.flw set allowed_inc = 'EXW,FCA,FAS,FOB,CFR,CIF,CPT,CIP,DAP,DPU,DDP', updated_at = now()
 where flw_code in ('FIN', 'FOU', 'LIN', 'LOU') and allowed_inc is distinct from 'EXW,FCA,FAS,FOB,CFR,CIF,CPT,CIP,DAP,DPU,DDP';

select public.fn_app_change_note('Shipments', 'All 11 Incoterms are allowed in every flow (md.flw). The page New shipment warns when FAS, FOB, CFR or CIF is chosen for containers, air or road and names the rule to use instead. A new shipment starts with FCA.')
 where exists (select 1 from md.flw);
