-- The number of a shipment starts with the operating regime when the trade name does: MNLD TEXTILE COMPANY gives MNLD-FIN-OFCL-0083 (owner, 2 January 2027).
-- Every other organization keeps the first three letters or digits of its trade name.
create or replace function ops.fn_ref_prefix(p_tenant uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select coalesce((select r.code from core.operating_regime r where r.code = upper(split_part(n.v, ' ', 1))), nullif(upper(left(regexp_replace(n.v, '[^A-Za-z0-9]', '', 'g'), 3)), ''))
    from core.organizations o, lateral (select coalesce(nullif(trim(o.trade_name_en), ''), regexp_replace(o.legal_name_en, '^DEMO ', ''), '') v) n where o.organization_id = p_tenant), 'ORG')
$$;

select public.fn_app_change_note('Shipments', 'The sign of an organization on the mainland is (MNLD) instead of (MNL), behind its name on every page and on My MAP. The number of a shipment starts with the operating regime when the trade name starts with it, such as MNLD-FIN-OFCL-0083; other organizations keep the first three letters of their trade name. The numbers of the sample shipments were changed to the new codes of the modes of transport.');
