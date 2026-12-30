-- The standard tariff of FCL exports has 10 free days for storage and 10 for detention, side by side, both from the day the containers entered the port until they are loaded on the vessel
-- (owner, 30 December 2026; docs/adr/0076). The prices a day stay. Imports keep 14 free days for demurrage and detention, and no free day for storage.
set local lock_timeout = '3s';

alter table ops.contract add column standard_for text constraint contract_standard_for_check check (standard_for in ('IMPORT', 'EXPORT'));
comment on column ops.contract.standard_for is 'Which FCL shipments a standard tariff counts for; empty for every other contract';
comment on column ops.contract.is_standard is 'The published tariff that counts for every FCL import or export (standard_for) without a contract, a chosen tariff or a typed value of its own';

do $$
declare c record; l record; v uuid; w uuid;
begin
  update ops.contract set standard_for = 'IMPORT', note = 'Counts for every FCL import without a contract, a chosen tariff or typed days and prices.' where is_standard;
  for c in select * from ops.contract where is_standard loop
    insert into ops.contract (tenant_id, party_kind, party_name, contract_no, valid_from, valid_to, currency, is_tariff, is_standard, standard_for, note)
      values (null, c.party_kind, c.party_name, case when c.contract_no like '%STORAGE' then 'STD-FCL-EXPORT-STORAGE' else 'STD-FCL-EXPORT-DETENTION' end, c.valid_from, c.valid_to, c.currency, true, true, 'EXPORT',
        'Counts for every FCL export without a contract, a chosen tariff or typed days and prices.') returning id into v;
    for l in select * from ops.tariff_line x where x.contract_id = c.id loop
      insert into ops.tariff_line (contract_id, tenant_id, svc_code, port_code, container_size, basis, free_days, valid_from, valid_to)
        values (v, null, l.svc_code, l.port_code, l.container_size, l.basis, 10, l.valid_from, l.valid_to) returning id into w;
      insert into ops.tariff_step (line_id, tenant_id, from_day, per_day) select w, null, s.from_day - l.free_days + 10, s.per_day from ops.tariff_step s where s.line_id = l.id;
    end loop;
  end loop;
end $$;
alter table ops.contract add constraint contract_standard_has_flow check (is_standard = (standard_for is not null));

-- each old text must stand there exactly once
create function pg_temp.swap(f regprocedure, variadic pairs text[]) returns void language plpgsql as $$
declare v text := pg_get_functiondef(f); begin
  for i in 1 .. array_length(pairs, 1) by 2 loop
    if length(v) - length(replace(v, pairs[i], '')) <> length(pairs[i]) then raise exception '%: this place was not found once: %', f, pairs[i]; end if;
    v := replace(v, pairs[i], pairs[i + 1]);
  end loop;
  execute v;
end $$;
select pg_temp.swap('ops.fn_tariff_or_standard(uuid, uuid, text, text, text, date)', 'join ops.contract c on c.is_standard cross join', $q$join ops.contract c on c.standard_for = case m.direction::text when 'OUTBOUND' then 'EXPORT' else 'IMPORT' end cross join$q$),
  -- THE TENDER offers the standard of the same direction only
  pg_temp.swap('ops.fn_service_rates(uuid)', $q$x.mot_code = 'FCL' and m.scope::text <> 'LOCAL')$q$, $q$x.mot_code = 'FCL' and m.scope::text <> 'LOCAL' and c.standard_for = case m.direction::text when 'OUTBOUND' then 'EXPORT' else 'IMPORT' end)$q$);

select public.fn_app_change_note('My MAP', 'For an FCL export storage and detention have 10 free days each, side by side. Both count from the day the containers entered the port of loading until they are loaded on the vessel. After that the standard prices a day count: detention 50 USD for 20 feet and 80 USD for 40 or 45 feet, storage 250 EGP and 400 EGP. My MAP, the card of the shipment and the landed cost now call the charge of the shipping line for an export detention, not demurrage.');
