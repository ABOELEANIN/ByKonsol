-- In the standard tariff of demurrage and storage a container of 45 feet costs the same as one of 40 feet (owner, 30 December 2026; docs/adr/0067).
do $$
declare x record; v uuid;
begin
  for x in select l.* from ops.tariff_line l join ops.contract c on c.id = l.contract_id and c.is_standard where l.container_size = '40'
      and not exists (select 1 from ops.tariff_line o where o.contract_id = l.contract_id and o.svc_code = l.svc_code and o.container_size = '45') loop
    insert into ops.tariff_line (contract_id, tenant_id, svc_code, port_code, container_size, basis, free_days, valid_from, valid_to)
      values (x.contract_id, x.tenant_id, x.svc_code, x.port_code, '45', x.basis, x.free_days, x.valid_from, x.valid_to) returning id into v;
    insert into ops.tariff_step (line_id, tenant_id, from_day, per_day) select v, s.tenant_id, s.from_day, s.per_day from ops.tariff_step s where s.line_id = x.id;
  end loop;
end $$;

select public.fn_app_change_note('Contracts and tariffs', 'In the standard tariff for FCL imports a container of 45 feet counts as one of 40 feet: 14 free days, then 80 USD a day for demurrage, and 400 EGP a day for storage from the first day.');
