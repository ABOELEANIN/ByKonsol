-- Corrections of the owner to THE PLAN (27 December 2026; docs/adr/0043): the Incoterm belongs to THE SERVICE and not to THE MOVEMENT, so a usual route is for a kind of
-- shipment and a mode of transport only; the quotes of a tender are compared in EGP; contract prices are for the Logistics Manager and Director; who decides on a
-- comparison gets an e-mail besides the notice in the app.
set local lock_timeout = '3s';
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- ---------- THE MOVEMENT without the Incoterm ----------
select pg_temp.splice('public.fn_shipment_plan(uuid)', $a$    -- who arranges what: S = the seller, B = the buyer
    'incoterm', (select jsonb_build_object('code', i.inc_code, 'name', i.inc_name, 'pre', i.pre_carriage, 'main', i.main_carriage, 'on', i.on_carriage, 'export', i.export_customs, 'import', i.import_customs)
      from md.inc i where i.inc_code = s.incoterm limit 1),
$a$, '');
select pg_temp.splice('public.fn_shipment_plan(uuid)', $a$jsonb_build_object('incoterm', r.incoterm, 'mot', r.mot_code$a$, $b$jsonb_build_object('mot', r.mot_code$b$);
select pg_temp.splice('public.fn_shipment_plan(uuid)', $a$(r.incoterm is not distinct from s.incoterm) desc, $a$, '');
comment on function public.fn_shipment_plan(uuid) is 'THE MOVEMENT of a shipment: its route, the facilities to choose from and the usual routes of its vendor or customer';
select pg_temp.splice('public.fn_shipment_plan_save(uuid, jsonb)', $a$module_code, incoterm, mot_code$a$, 'module_code, mot_code');
select pg_temp.splice('public.fn_shipment_plan_save(uuid, jsonb)', $a$v_module, s.incoterm, v_mot$a$, 'v_module, v_mot');
select pg_temp.splice('public.fn_party_routes(uuid)', $a$'incoterm', r.incoterm, $a$, '');
select pg_temp.splice('public.fn_party_routes(uuid)', $a$r.incoterm, r.mot_code)$a$, 'r.mot_code)');
select pg_temp.splice('public.fn_party_route_save(uuid, jsonb)', $a$ v_terms text := nullif(upper(trim(p ->> 'incoterm')), '');$a$, '');
select pg_temp.splice('public.fn_party_route_save(uuid, jsonb)', $a$  if v_terms is not null and not exists (select 1 from md.inc i where i.inc_code = v_terms) then raise exception 'Choose the Incoterm from the list' using errcode = 'BKORD'; end if;
$a$, '');
select pg_temp.splice('public.fn_party_route_save(uuid, jsonb)', $a$ and r.incoterm is not distinct from v_terms$a$, '');
select pg_temp.splice('public.fn_party_route_save(uuid, jsonb)', 'There is already a usual route with this Incoterm and this mode of transport', 'There is already a usual route with this mode of transport');
select pg_temp.splice('public.fn_party_route_save(uuid, jsonb)', $a$module_code, incoterm, mot_code$a$, 'module_code, mot_code');
select pg_temp.splice('public.fn_party_route_save(uuid, jsonb)', $a$v_module, v_terms, v_mot$a$, 'v_module, v_mot');
select pg_temp.splice('public.fn_party_route_save(uuid, jsonb)', $a$ incoterm = v_terms,$a$, '');
-- of several routes for one mode the last one that was saved stays
delete from ops.party_route r using ops.party_route k where (k.tenant_id, k.party_organization_id, k.module_code, k.mot_code) = (r.tenant_id, r.party_organization_id, r.module_code, r.mot_code) and (k.updated_at, k.id) > (r.updated_at, r.id);
alter table ops.party_route drop constraint party_route_one, drop column incoterm;
alter table ops.party_route add constraint party_route_one unique (tenant_id, party_organization_id, module_code, mot_code);
comment on table ops.party_route is '[Usual routes|Shipments|id|mot_code,loading_place,discharge_place] The usual route of a vendor or customer, by kind of shipment and mode of transport; it fills THE MOVEMENT of a new shipment';

-- ---------- the Incoterm stands at THE SERVICE ----------
select pg_temp.splice('public.fn_shipment_services(uuid)', $a$'incoterm', x.plan #> '{incoterm,code}', $a$, $b$-- who arranges what: S = the seller, B = the buyer
      'incoterm', (select jsonb_build_object('code', i.inc_code, 'name', i.inc_name, 'pre', i.pre_carriage, 'main', i.main_carriage, 'on', i.on_carriage, 'export', i.export_customs, 'import', i.import_customs)
        from public.shipments s join md.inc i on i.inc_code = s.incoterm where s.id = p_shipment limit 1),
      $b$);

-- ---------- contract prices are for the Logistics Manager and Director (and the portal admins, who run the app) ----------
create function public.fn_sees_contract_prices() returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce(public.is_platform_admin(), false) or coalesce(public.me_role()::text in ('logistics_manager', 'logistics_director'), false)
$$;
comment on function public.fn_sees_contract_prices() is 'Whether this person may see the prices of contracts: the Logistics Manager, the Logistics Director and the portal admins';
revoke all on function public.fn_sees_contract_prices() from public, anon;
grant execute on function public.fn_sees_contract_prices() to authenticated, service_role;
alter policy "managers: read" on ops.contract_price using ((select public.fn_sees_contract_prices()));
select pg_temp.splice('ops.fn_service_rates(uuid)', $a$      -- prices are for managers only, as on the page of the contracts
      case when public.fn_is_manager() then$a$, $b$      case when public.fn_sees_contract_prices() then$b$);
comment on function ops.fn_service_rates(uuid) is 'The contracts and tariffs that cover the chosen services of a shipment today, at its ports; prices only for the Logistics Manager and Director';

-- ---------- the quotes are compared in EGP ----------
-- every part at once: PostgreSQL checks a function of this kind when it is written
do $do$
declare d text := replace(pg_get_functiondef('ops.fn_tender_offers(uuid)'::regprocedure), chr(13), ''); v text[];
begin
  foreach v slice 1 in array array[
    [$a$  money as (select case when count(distinct p.currency) = 1 then min(p.currency) else 'USD' end as into_currency from priced p),
$a$, ''],
    [$a$x.amount * case when x.currency = m.into_currency then 1 else c.rate_to_egp / nullif(u.rate_to_egp, 0) end as price$a$, $b$x.amount * case when x.currency = 'EGP' then 1 else nullif(c.rate_to_egp, 0) end as price$b$],
    [$a$from priced x cross join money m left join md.cur c on c.cur_code = x.currency left join md.cur u on u.cur_code = m.into_currency)$a$, $b$from priced x left join md.cur c on c.cur_code = x.currency)$b$],
    [$a$'amount', round(p.amount, 2)$a$, $b$'amount', round(p.price, 2)$b$],
    [$a$o.compared, m.into_currency,$a$, $b$o.compared, 'EGP',$b$],
    [$a$from t cross join money m join offer o$a$, $b$from t join offer o$b$]
  ] loop
    if (length(d) - length(replace(d, v[1], ''))) <> length(v[1]) then raise exception 'ops.fn_tender_offers is not as expected: %', v[1]; end if;
    d := replace(d, v[1], v[2]);
  end loop;
  execute d;
end $do$;
comment on function ops.fn_tender_offers(uuid) is 'The offers of a tender, one for each service provider and carrier, compared in EGP with the exchange rates of Master Data, with the better rate and the better transit time';

-- ---------- the Logistics Manager and Director get an e-mail too, written by the server of the app ----------
alter table ops.tender_comparison add column mailed_at timestamptz;
comment on column ops.tender_comparison.mailed_at is 'When the e-mail went to those who decide; the notice in the app is there in any case';
create function ops.fn_comparison_people(p_tenant uuid, p_sender uuid) returns uuid[]
language sql stable security definer set search_path to '' as $$
  select array(select m.user_id from ops.fn_managers(p_tenant) m union select h.to_user from ops.fn_handovers_now(p_tenant) h except select p_sender)
$$;
comment on function ops.fn_comparison_people(uuid, uuid) is 'Who is told that a comparison of quotes waits: the managers and who stands in for them, not the person who sent it';
revoke all on function ops.fn_comparison_people(uuid, uuid) from public, anon, authenticated;
select pg_temp.splice('public.fn_tender_compare_send(uuid, uuid, uuid, text)', $a$  v_people := array(select m.user_id from ops.fn_managers(t.tenant_id) m union select h.to_user from ops.fn_handovers_now(t.tenant_id) h except select auth.uid());
  perform cst.fn_tell(t.tenant_id, v_people,$a$, $b$  perform cst.fn_tell(t.tenant_id, ops.fn_comparison_people(t.tenant_id, auth.uid()),$b$);
select pg_temp.splice('public.fn_tender_compare_send(uuid, uuid, uuid, text)', $a$ v_people uuid[];$a$, '');
select pg_temp.splice('public.fn_tender_comparison(uuid)', $a$'sent', c.sent_at,$a$, $b$'sent', c.sent_at, 'mailed', c.mailed_at,$b$);
select pg_temp.splice('public.fn_tender_comparison(uuid)', $a$ 'into', o.compared_in,$a$, '');

create function public.fn_comparison_mails(p_tender uuid) returns table (comparison uuid, mail_to text, name text, language text, tender_no text, from_name text, sender uuid)
language sql stable security definer set search_path to '' as $$
  select c.id, u.email::text, u.full_name, u.language, t.tender_no, coalesce(o.legal_name_en, o.legal_name_ar), c.sent_by
  from ops.tender_comparison c join ops.tender t on t.id = c.tender_id join core.organizations o on o.organization_id = t.tenant_id
    join public.users u on u.id = any (ops.fn_comparison_people(c.tenant_id, c.sent_by)) and u.is_active and u.removed_at is null and u.email::text not like '%@portal.bykonsol.com'
  -- once for each comparison; the addresses of the demo belong to nobody
  where t.id = p_tender and t.status = 'OPEN' and c.status = 'SENT' and c.mailed_at is null and not exists (select 1 from core.demo_account d where d.organization_id = t.tenant_id)
$$;
comment on function public.fn_comparison_mails(uuid) is 'Whom the e-mail of a comparison that waits for approval goes to, for the server of the app: the Logistics Manager, the Logistics Director and who stands in for them';
create function public.fn_comparison_mailed(p_comparison uuid) returns void
language sql security definer set search_path to '' as $$ update ops.tender_comparison c set mailed_at = now() where c.id = p_comparison and c.mailed_at is null $$;
comment on function public.fn_comparison_mailed(uuid) is 'The server of the app has sent the e-mail of a comparison that waits for approval';
revoke all on function public.fn_comparison_mails(uuid), public.fn_comparison_mailed(uuid) from public, anon, authenticated;
grant execute on function public.fn_comparison_mails(uuid), public.fn_comparison_mailed(uuid) to service_role;

select public.fn_app_change_note('Shipments', 'THE PLAN: THE MOVEMENT no longer asks about the Incoterm, which now stands at THE SERVICE; a usual route is for a kind of shipment and a mode of transport. THE TENDER is one card with the rates, the tender numbers, the requests and the comparison of the quotes. Quotes are compared in EGP. Contract prices are shown to the Logistics Manager and Director only, and both get an e-mail besides the notice when a comparison waits for them.');
