-- public.fn_companies: same columns, same rows and same visibility as before, less work.
-- Called with ids (nearly every page does) it looks up only those organizations and checks only them. Before, it read
-- all organizations and first built the list of everything the person may see. Called without ids it reads the roles,
-- partner links and tax numbers once for all rows instead of once per organization.
create or replace function public.fn_companies(p_ids uuid[] default null::uuid[])
 returns table(id uuid, name text, legal_name_local text, tax_id text, country_code text, account_type text, company_type text, is_platform boolean, is_active boolean, plan text, verification text, tax_id_verified boolean, contact_email text, contact_phone text, created_by_tenant uuid, created_at timestamp with time zone, updated_at timestamp with time zone)
 language plpgsql
 stable security definer
 set search_path to 'core', 'public', 'pg_temp'
as $function$
#variable_conflict use_column
declare
  v_all boolean := coalesce(auth.role() = 'service_role', false) or public.is_platform_admin();
  v_tenant uuid;
  v_own uuid[];
  v_orgs text[];
begin
  if p_ids is not null and cardinality(p_ids) <= 500 then
    if not v_all then
      v_tenant := public.current_tenant_id();
      v_own := array_remove(array_append(coalesce(public.fn_director_companies(), '{}'), v_tenant), null);
      v_orgs := array(select l.org_uid::text from core.org_tenant_link l where l.tenant_id = any(v_own));
    end if;
    return query
    select o.company_id, o.legal_name_en,
           case when o.legal_name_ar is distinct from o.legal_name_en then o.legal_name_ar end,
           coalesce(case when o.tax_id !~ '^X[0-9]+$' then o.tax_id end,
                    case when o.tax_id ~ '^X[0-9]+$' then
                      (select i.id_value from core.org_identifiers i
                        where i.org_uid = o.org_uid and i.id_scheme in ('TAX', 'VAT', 'LEGACY')
                        order by case i.id_scheme when 'TAX' then 1 when 'VAT' then 2 else 3 end, i.created_at limit 1) end),
           o.country_code::text, a.acct,
           case when a.acct in ('client', 'platform') then 'client' when a.acct = 'partner' then 'stakeholder' end,
           a.acct = 'platform', o.is_active, o.plan,
           case when o.status = 'VERIFIED' then 'verified' else 'unverified' end,
           o.tax_id_verified, o.contact_email::text, o.contact_phone, o.created_by_company_id, o.created_at, o.updated_at
      from (select distinct x.id from unnest(p_ids) x(id)) w
      join core.organizations o on o.company_id = w.id
      cross join lateral (select case
          when exists (select 1 from core.org_role r where r.org_uid = o.org_uid and r.role = 'PLT' and r.active) then 'platform'
          when exists (select 1 from core.org_role r where r.org_uid = o.org_uid and r.role = 'PCL' and r.active) then 'client'
          when exists (select 1 from core.partner_code_link l where l.partner_uid = o.org_uid and l.prt_type in ('VND', 'CUS', 'LSP')) then 'partner'
          else 'none' end as acct) a
     where v_all
        -- the same rules as public.fn_visible_company_ids, asked for one organization
        or w.id = any(v_own)
        or exists (select 1 from core.org_tenant_link lp
                    where lp.tenant_id = w.id
                      and exists (select 1 from core.organization_partners cp
                                   where cp.partner_uid = lp.org_uid::text and cp.company_uid = any(v_orgs)))
        or exists (select 1 from public.tenant_entities e where e.tenant_id = v_tenant and e.org_id = w.id)
        or exists (select 1 from public.tenant_connections tc
                    where tc.partner_tenant_id = v_tenant and tc.tenant_id = w.id and tc.status = 'accepted')
        or exists (select 1 from public.organization_connections cc
                    where (cc.from_tenant = v_tenant and cc.to_tenant = w.id) or (cc.to_tenant = v_tenant and cc.from_tenant = w.id));
    return;
  end if;

  return query
  with rl as materialized (
    select r.org_uid, bool_or(r.role = 'PLT') plt from core.org_role r where r.role in ('PLT', 'PCL') and r.active group by r.org_uid),
  pl as materialized (
    select distinct l.partner_uid from core.partner_code_link l where l.prt_type in ('VND', 'CUS', 'LSP')),
  tx as materialized (
    select distinct on (i.org_uid) i.org_uid, i.id_value from core.org_identifiers i
     where i.id_scheme in ('TAX', 'VAT', 'LEGACY')
     order by i.org_uid, case i.id_scheme when 'TAX' then 1 when 'VAT' then 2 else 3 end, i.created_at)
  select o.company_id, o.legal_name_en,
         case when o.legal_name_ar is distinct from o.legal_name_en then o.legal_name_ar end,
         case when o.tax_id ~ '^X[0-9]+$' then tx.id_value else o.tax_id end,
         o.country_code::text, a.acct,
         case when a.acct in ('client', 'platform') then 'client' when a.acct = 'partner' then 'stakeholder' end,
         a.acct = 'platform', o.is_active, o.plan,
         case when o.status = 'VERIFIED' then 'verified' else 'unverified' end,
         o.tax_id_verified, o.contact_email::text, o.contact_phone, o.created_by_company_id, o.created_at, o.updated_at
    from core.organizations o
    left join rl on rl.org_uid = o.org_uid
    left join pl on pl.partner_uid = o.org_uid
    left join tx on tx.org_uid = o.org_uid
    cross join lateral (select case when rl.plt then 'platform' when rl.org_uid is not null then 'client'
                                    when pl.partner_uid is not null then 'partner' else 'none' end as acct) a
   where (p_ids is null or o.company_id = any(p_ids))
     and (v_all or o.company_id in (select public.fn_visible_company_ids()));
end
$function$;

-- Links between tables (foreign keys) that had no index: deleting or renumbering the record they point to read the
-- whole table each time. Links to code lists whose rows are not deleted (countries, currencies, units, HS codes, ports, tax codes)
-- stay without one: an index there costs work on every save and is never used.
set local lock_timeout = '3s';
create index if not exists ix_step_form_fields_save_to on public.step_form_fields (save_to) where save_to is not null;
create index if not exists ix_organization_upgrade_requests_company_id on public.organization_upgrade_requests (company_id) where company_id is not null;
create index if not exists ix_leg_tenant_id on ops.leg (tenant_id) where tenant_id is not null;
create index if not exists ix_leg_carrier_org_uid on ops.leg (carrier_org_uid) where carrier_org_uid is not null;
create index if not exists ix_charge_shipment_id on ops.charge (shipment_id) where shipment_id is not null;
create index if not exists ix_charge_leg_id on ops.charge (leg_id) where leg_id is not null;
create index if not exists ix_charge_payee_org_uid on ops.charge (payee_org_uid) where payee_org_uid is not null;
create index if not exists ix_commercial_invoice_shipment_id on ops.commercial_invoice (shipment_id) where shipment_id is not null;
create index if not exists ix_commercial_invoice_sales_order_id on ops.commercial_invoice (sales_order_id) where sales_order_id is not null;
create index if not exists ix_commercial_invoice_purchase_order_id on ops.commercial_invoice (purchase_order_id) where purchase_order_id is not null;
create index if not exists ix_commercial_invoice_buyer_org_uid on ops.commercial_invoice (buyer_org_uid) where buyer_org_uid is not null;
create index if not exists ix_commercial_invoice_seller_org_uid on ops.commercial_invoice (seller_org_uid) where seller_org_uid is not null;
create index if not exists ix_commercial_invoice_line_purchase_order_line_id on ops.commercial_invoice_line (purchase_order_line_id) where purchase_order_line_id is not null;
create index if not exists ix_commercial_invoice_line_sales_order_line_id on ops.commercial_invoice_line (sales_order_line_id) where sales_order_line_id is not null;
create index if not exists ix_commercial_invoice_line_item_code on ops.commercial_invoice_line (company_uid, item_code) where item_code is not null;
create index if not exists ix_shipment_cargo_tenant_id on ops.shipment_cargo (tenant_id) where tenant_id is not null;
create index if not exists ix_shipment_reference_tenant_id on ops.shipment_reference (tenant_id) where tenant_id is not null;
create index if not exists ix_shipment_line_tenant_id on ops.shipment_line (tenant_id) where tenant_id is not null;
create index if not exists ix_shipment_line_unit_id on ops.shipment_line (unit_id) where unit_id is not null;
create index if not exists ix_acid_shipment_id on cst.acid (shipment_id) where shipment_id is not null;
create index if not exists ix_acid_exporter_org_uid on cst.acid (exporter_org_uid) where exporter_org_uid is not null;
create index if not exists ix_declaration_acid_id on cst.declaration (acid_id) where acid_id is not null;
create index if not exists ix_declaration_broker_org_uid on cst.declaration (broker_org_uid) where broker_org_uid is not null;
create index if not exists ix_declaration_line_shipment_line_id on cst.declaration_line (shipment_line_id) where shipment_line_id is not null;
create index if not exists ix_declaration_line_item_code on cst.declaration_line (company_uid, item_code) where item_code is not null;
create index if not exists ix_lot_declaration_line_id on item.lot (declaration_line_id) where declaration_line_id is not null;
create index if not exists ix_recipe_line_matrix_component_code on item.recipe_line_matrix (company_uid, component_code) where component_code is not null;
create index if not exists ix_recipe_line_rule_effect_component on item.recipe_line_rule (company_uid, effect_component) where effect_component is not null;
create index if not exists ix_export_consumption_line_input_item on item.export_consumption_line (company_uid, input_item) where input_item is not null;
create index if not exists ix_export_consumption_recipe_id on item.export_consumption (company_uid, recipe_id) where recipe_id is not null;
create index if not exists ix_export_consumption_approval_id on item.export_consumption (company_uid, approval_id) where approval_id is not null;
create index if not exists ix_export_consumption_alloc_lot_consumption_id on item.export_consumption_alloc (lot_consumption_id) where lot_consumption_id is not null;
create index if not exists ix_recipe_approval_recipe_id on item.recipe_approval (company_uid, recipe_id) where recipe_id is not null;
create index if not exists ix_item_category_parent_code on item.item_category (company_uid, parent_code) where parent_code is not null;
create index if not exists ix_size_pack_pack_item_code on item.size_pack (company_uid, pack_item_code) where pack_item_code is not null;
create index if not exists ix_size_pack_parent_code on item.size_pack (company_uid, parent_code) where parent_code is not null;
create index if not exists ix_size_pack_line_variant_code on item.size_pack_line (company_uid, variant_code) where variant_code is not null;
create index if not exists ix_stock_move_item_code_lot_no on item.stock_move (company_uid, item_code, lot_no) where item_code is not null;
create index if not exists ix_stock_move_site_code on item.stock_move (company_uid, site_code) where site_code is not null;
create index if not exists ix_sales_price_price_list_code on item.sales_price (company_uid, price_list_code) where price_list_code is not null;
create index if not exists ix_sales_price_partner_uid on item.sales_price (company_uid, partner_uid) where partner_uid is not null;
create index if not exists ix_item_trade_default_price_list on item.item_trade (company_uid, default_price_list) where default_price_list is not null;
create index if not exists ix_item_manfacture_routing_code on item.item_manfacture (company_uid, routing_code) where routing_code is not null;
create index if not exists ix_variant_axis_scale_code on item.variant_axis (company_uid, scale_code) where scale_code is not null;
