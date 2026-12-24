-- The taxes beside the duty when a zone sells a product in the country. The app knows no rate: the person enters each tax with its rate,
-- what it is worked out on, and the paper it rests on.

-- 1. The taxes of a certificate ----------------------------------------------------------------------------------------------------------
create table cst.component_tax (
  id bigint generated always as identity primary key,
  certificate_id uuid not null references cst.component_certificate (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  place int not null check (place > 0),
  tax_type text not null check (tax_type in ('VAT', 'SALES_TAX', 'SERVICE_FEE', 'DEVELOPMENT_FEE', 'EXCISE', 'OTHER')),
  base text not null check (base in ('CUSTOMS_VALUE', 'WITH_DUTY', 'WITH_DUTY_AND_TAXES', 'SELLING_PRICE')),
  rate_pct numeric(9, 4) not null check (rate_pct between 0 and 3000),
  paper text not null check (length(trim(paper)) between 1 and 200),
  amount numeric(18, 2) check (amount >= 0),
  unique (certificate_id, place)
);
comment on table cst.component_tax is 'Taxes beside the duty on a component certificate, in the order in which they are worked out';
comment on column cst.component_tax.base is 'WITH_DUTY_AND_TAXES = value for customs, duty and the taxes that stand before this one';
comment on column cst.component_tax.paper is 'Where the rate was read: a law, a letter or a declaration';
comment on column cst.component_tax.amount is 'Kept at the approval; empty before';
create index ix_component_tax_tenant on cst.component_tax (tenant_id);
alter table cst.component_tax enable row level security;
revoke all on cst.component_tax from public, anon, authenticated;
grant select on cst.component_tax to authenticated;
create policy tenant_read on cst.component_tax for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.component_tax as restrictive for select to authenticated using ((select public.fn_is_manager()));
select audit.fn_attach('cst.component_tax'::regclass, '{}');

-- 2. What each tax comes to: empty while the value it is worked out on is unknown --------------------------------------------------------
create function cst.fn_certificate_taxes(p_id uuid)
returns table (place int, tax_type text, base text, rate_pct numeric, paper text, base_amount numeric, amount numeric)
language plpgsql stable set search_path to ''
as $$
declare m record; v_price numeric; v_before numeric := 0; x cst.component_tax;
begin
  select * into m from cst.fn_certificate_money(p_id);
  select c.selling_price into v_price from cst.component_certificate c where c.id = p_id;
  for x in select * from cst.component_tax t where t.certificate_id = p_id order by t.place loop
    base_amount := case x.base when 'CUSTOMS_VALUE' then m.customs_basis when 'WITH_DUTY' then m.customs_basis + m.duty when 'SELLING_PRICE' then v_price else m.customs_basis + m.duty + v_before end;
    amount := coalesce(x.amount, round(base_amount * x.rate_pct / 100, 2));
    -- an unknown tax makes every tax that counts it unknown too
    v_before := v_before + amount;
    place := x.place; tax_type := x.tax_type; base := x.base; rate_pct := x.rate_pct; paper := x.paper;
    return next;
  end loop;
end $$;
comment on function cst.fn_certificate_taxes(uuid) is 'The taxes beside the duty on a certificate, each with the value it is worked out on';
revoke all on function cst.fn_certificate_taxes(uuid) from public, anon, authenticated;

create function cst.fn_certificate_taxes_put(p_id uuid, p_tenant uuid, p_taxes jsonb)
returns void
language plpgsql set search_path to ''
as $$
declare x jsonb; i int := 0;
begin
  delete from cst.component_tax where certificate_id = p_id;
  for x in select * from jsonb_array_elements(p_taxes) loop
    i := i + 1;
    if nullif(x ->> 'tax_type', '') is null then raise exception 'Tax %: choose which tax it is', i; end if;
    if nullif(x ->> 'base', '') is null then raise exception 'Tax %: choose what it is worked out on', i; end if;
    if nullif(x ->> 'rate_pct', '') is null then raise exception 'Tax %: enter the rate', i; end if;
    if (x ->> 'rate_pct')::numeric not between 0 and 3000 then raise exception 'Tax %: the rate is not possible', i; end if;
    if nullif(trim(x ->> 'paper'), '') is null then raise exception 'Tax %: enter the law or paper that gives the rate', i; end if;
    insert into cst.component_tax (certificate_id, tenant_id, place, tax_type, base, rate_pct, paper) values (p_id, p_tenant, i, x ->> 'tax_type', x ->> 'base', (x ->> 'rate_pct')::numeric, left(trim(x ->> 'paper'), 200));
  end loop;
end $$;
comment on function cst.fn_certificate_taxes_put(uuid, uuid, jsonb) is 'Writes the taxes of a certificate that is still a draft';
revoke all on function cst.fn_certificate_taxes_put(uuid, uuid, jsonb) from public, anon, authenticated;

-- 3. The certificate saves, approves and shows them ---------------------------------------------------------------------------------------
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
do $$ begin
  -- a page that is still open from before sends no taxes: then they stay as they are
  perform pg_temp.splice('public.fn_zone_certificate_save(jsonb)', '  return v_id;', '  if p ? ''taxes'' then perform cst.fn_certificate_taxes_put(v_id, v_t, p -> ''taxes''); end if;
  return v_id;');
  perform pg_temp.splice('public.fn_zone_certificate_step(jsonb)', '    update cst.component_certificate set status = ''APPROVED''', '    if exists (select 1 from cst.fn_certificate_taxes(c.id) t where t.amount is null) then raise exception ''A tax is worked out on the selling price. Enter the selling price first.''; end if;
    update cst.component_tax x set amount = t.amount from cst.fn_certificate_taxes(c.id) t where x.certificate_id = c.id and x.place = t.place;
    update cst.component_certificate set status = ''APPROVED''');
  perform pg_temp.splice('public.fn_zone_certificate_step(jsonb)', '    update cst.component_line set release_id = null where certificate_id = c.id;', '    update cst.component_line set release_id = null where certificate_id = c.id;
    update cst.component_tax set amount = null where certificate_id = c.id;');
  perform pg_temp.splice('public.fn_zone_home()', '''recipe_version'', (select r.version', '''taxes'', coalesce((select jsonb_agg(to_jsonb(t) order by t.place) from cst.fn_certificate_taxes(c.id) t), ''[]''), ''recipe_version'', (select r.version');
  perform pg_temp.splice('public.fn_app_tables(text)', '    (''cst.component_line'',', '    (''cst.component_tax'', ''Taxes of component certificates'', ''Customs'', ''tax_type'', ''base,rate_pct,paper,amount''),
    (''cst.component_line'',');
end $$;
