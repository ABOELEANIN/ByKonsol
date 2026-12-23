-- The check of codes read the list of units (md.uom) also when it checked a port, a currency or an Incoterm. People may not
-- read md.uom, so a shipment or an order was refused now and then ("permission denied for table uom"): only when the
-- database kept its plan for the check, after a few uses. Each list is now read only for its own codes; the rules are the same.
create or replace function public.trg_iso_codes()
 returns trigger
 language plpgsql
 set search_path to 'public', 'goods_services', 'md'
as $function$
declare
  a text; c text; k text; v text; patch jsonb := '{}'; j jsonb := to_jsonb(new); o jsonb;
  lbl text;
begin
  if tg_op = 'UPDATE' then o := to_jsonb(old); end if;
  foreach a in array tg_argv loop
    c := split_part(a, ':', 1); k := split_part(a, ':', 2);
    v := nullif(upper(btrim(coalesce(j->>c, ''))), '');
    if k = 'uom' then v := public.fn_iso_uom(v); end if;
    patch := patch || jsonb_build_object(c, v);
    continue when v is null;
    continue when o is not null and (o->>c) is not distinct from v;
    lbl := initcap(replace(c, '_', ' '));
    if k = 'cur' then
      if not exists (select 1 from md.cur where cur_code = v) then
        raise exception '% "%" is not an ISO 4217 currency code in Master Data', lbl, j->>c using errcode = '23503';
      end if;
    elsif k = 'inc' then
      if not exists (select 1 from md.inc where inc_code = v) then
        raise exception '% "%" is not an Incoterm in Master Data', lbl, j->>c using errcode = '23503';
      end if;
    elsif k = 'unl' then
      if not exists (select 1 from md.unl where unl_code = v) then
        raise exception '% "%" is not a UN/LOCODE (choose the port from the list)', lbl, j->>c using errcode = '23503';
      end if;
    elsif k = 'uom' then
      if not exists (select 1 from md.uom where uom_code = v) then
        raise exception 'Unit "%" is not a UN/ECE unit code in Master Data', j->>c using errcode = '23503';
      end if;
    end if;
  end loop;
  new := jsonb_populate_record(new, patch);
  return new;
end $function$;
