set local lock_timeout = '3s';
-- The menu has five areas (docs/adr/0113), and OPEN STEPS names the last three steps of customs that nobody was reminded of:
-- pay what customs assessed, take a new invoice into the customs value, enter the costs of an import that customs released.
-- A person does each step; nothing is written here.

create function pg_temp.patch(f text, a text, b text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f::regproc);
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'patch: % is not there once in %', left(a, 60), f; end if;
  execute replace(d, a, b);
end $$;

select pg_temp.patch('public.fn_open_steps', $a$      union all select 'DRAWBACK', 'OPEN_RIGHT'$a$, $b$      union all select 'REMIND', 'PAY_ASSESSMENT', 'FINANCE', coalesce(d.declaration_no, d.decl_type), (select x.reference from s x where x.id = d.shipment_id), null, 'TAX', d.id::text from cst.declaration d where v_duty and d.tenant_id = v_t and d.direction = 'IMPORT' and d.status = 'ASSESSED'
      union all select 'REMIND', 'USE_INVOICE', 'CUSTOMS', s.reference, i.invoice_no, null, 'DECLARE', s.id::text from s join ops.commercial_invoice i on i.shipment_id = s.id and i.tenant_id = v_t where v_duty and s.module = 'FIN'
        and exists (select 1 from ops.commercial_invoice_line y where y.invoice_id = i.id) and exists (select 1 from cst.fn_ship_declarations(s.id) d where d.status = 'DRAFT')
        and not exists (select 1 from ops.commercial_invoice_line y join cst.declaration_line_invoice x on x.invoice_line_id = y.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id where y.invoice_id = i.id and d.status <> 'CANCELLED')
      union all select distinct 'REMIND', 'ENTER_COSTS', 'FINANCE', z.consignment_ref, d.declaration_no, null::date, 'COST', z.consignment_ref from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where v_cost and z.organization_uid = core.tenant_org(v_t) and z.consignment_ref is not null and d.tenant_id = v_t and d.status = 'RELEASED' and d.released_at > now() - interval '90 days'
          and not exists (select 1 from goods_services.landed_charge c where c.organization_uid = z.organization_uid and c.consignment_ref = z.consignment_ref and c.stage in ('ACCRUED', 'ACTUAL'))
      union all select 'DRAWBACK', 'OPEN_RIGHT'$b$);
select pg_temp.patch('public.fn_open_steps', 'v_duty boolean;', 'v_duty boolean; v_cost boolean;');
select pg_temp.patch('public.fn_open_steps', $a$v_store := v_ships or public.fn_can_work_warehouse();$a$, $b$v_store := v_ships or public.fn_can_work_warehouse();
  v_cost := v_customs and public.fn_module_on(v_t, 'LCM') and not public.fn_my_module_off('LCM') and ops.fn_may('COST', 'SEE');$b$);

select public.fn_app_change_note('Menu', 'The side menu has five areas: SHARED DATA, MYLOGISTICS, MYCUSTOMS, MYCOMPLIANCE and MYFINANCES, each with its groups inside. Import and export have lines of their own for shipments, customs files and declarations, and temporary admission, drawback, machinery, refused goods and export support open from their own line. A module that is switched off takes its lines away. OPEN STEPS also reminds of paying an assessment, of taking a new invoice into the customs value, and of entering the costs of a released import.');
