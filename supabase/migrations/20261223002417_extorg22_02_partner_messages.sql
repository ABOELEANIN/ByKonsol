-- "Partner" -> "External organization" in the messages people read. Only texts change: no rights, no checks, no names of
-- tables, columns or functions. Stops with an error when a message is not found, so nothing is skipped silently.
do $$
declare
  f record;
  m record;
  d text;
  seen int;
begin
  create temp table _msg on commit drop as
  select * from (values
      ('core.no_overlapping_partner_roles', 'partner role % for % overlaps an existing validity period', 'external organization role % for % overlaps an existing validity period'),
      ('core.ts_view_write', 'An organization cannot be its own partner', 'An organization cannot be its own external organization'),
      ('core.ts_view_write', 'Partner % has no organization record', 'External organization % has no organization record'),
      ('core.vw_relationship_roles_w', 'Partner relationship % not found', 'External organization relationship % not found'),
      ('md.apply_upsert', 'Partner % already has a % code. Edit that row instead.', 'External organization % already has a % code. Edit that row instead.'),
      ('md.apply_upsert', 'Partner % not found. Add the partner first.', 'External organization % not found. Add the external organization first.'),
      ('public.fn_act_as_external_start', 'Only the Portal Super Admin, Portal Admin, Logistics Director or Logistics Manager can act as a partner', 'Only the Portal Super Admin, Portal Admin, Logistics Director or Logistics Manager can act as an external organization'),
      ('public.fn_act_as_external_start', 'This partner is not in that client', 'This external organization is not in that client'),
      ('public.fn_act_as_external_start', 'You can act only for partners of your own organization', 'You can act only for external organizations of your own organization'),
      ('public.fn_act_as_external_start', 'You can act only for partners of your own organizations', 'You can act only for external organizations of your own organizations'),
      ('public.fn_act_as_start', 'This partner is not in your organization', 'This external organization is not in your organization'),
      ('public.fn_act_as_start_for', 'This partner is not in that client', 'This external organization is not in that client'),
      ('public.fn_assign_step', 'Department must be internal or belong to a linked partner', 'Department must be internal or belong to a linked external organization'),
      ('public.fn_company_create', 'Choose client or partner', 'Choose client or external organization'),
      ('public.fn_decide_stakeholder', 'Only the Logistics Manager approves new partners', 'Only the Logistics Manager approves new external organizations'),
      ('public.fn_decide_stakeholder', 'This partner request was not found', 'This external organization request was not found'),
      ('public.fn_director_partner_add', 'An organization cannot be its own partner', 'An organization cannot be its own external organization'),
      ('public.fn_director_partner_add', 'Bank, government, NGO and embassy partners are managed by the Portal Team', 'Bank, government, NGO and embassy organizations are managed by the Portal Team'),
      ('public.fn_director_partner_add', 'Choose a partner type', 'Choose an external organization type'),
      ('public.fn_director_partner_add', 'Unknown partner type', 'Unknown external organization type'),
      ('public.fn_ensure_stakeholder_company', 'Partner not found', 'External organization not found'),
      ('public.fn_make_portal_company', '% already has a partner account', '% already has an external organization account'),
      ('public.fn_make_portal_company', 'Choose client or partner', 'Choose client or external organization'),
      ('public.fn_partner_delete_row', 'You are not a partner of that organization', 'Your organization is not linked to that organization'),
      ('public.fn_partner_rows', 'You are not a partner of that organization', 'Your organization is not linked to that organization'),
      ('public.fn_partner_save_row', 'You are not a partner of that organization', 'Your organization is not linked to that organization'),
      ('public.fn_partner_stakeholder', 'Partner % has no organization record', 'External organization % has no organization record'),
      ('public.fn_partner_stakeholder', 'Partner % is not in Master Data', 'External organization % is not in Master Data'),
      ('public.fn_partner_tree', 'This partner is managed by the Portal Team', 'This external organization is managed by the Portal Team'),
      ('public.fn_pv2_request_connection', 'This partner does not use ByKONSOL yet', 'This external organization does not use ByKONSOL yet'),
      ('public.fn_pv2_save_partner', 'Bank, government, NGO and embassy partners are managed by the Portal Team', 'Bank, government, NGO and embassy organizations are managed by the Portal Team'),
      ('public.fn_pv2_save_partner', 'This organization is already a partner (%)', 'This organization is already an external organization (%)'),
      ('public.fn_request_stakeholder', 'A partner needs at least a name or a tax ID', 'An external organization needs at least a name or a tax ID'),
      ('public.fn_request_stakeholder', 'Only Sales, Purchasing and Logistics can request a new partner; ask your Logistics Manager', 'Only Sales, Purchasing and Logistics can request a new external organization; ask your Logistics Manager'),
      ('public.fn_request_stakeholder', 'The partner name is required for a new partner (tax ID %)', 'The external organization name is required for a new external organization (tax ID %)'),
      ('public.fn_request_stakeholder', 'You can only add partners for your own organization', 'You can only add external organizations for your own organization'),
      ('public.fn_save_orders', 'Order %: choose a partner', 'Order %: choose an external organization'),
      ('public.fn_save_orders', 'Order %: that partner is not linked to your organization', 'Order %: that external organization is not linked to your organization'),
      ('public.fn_save_orders', 'Order %: this partner already has an order with that number', 'Order %: this external organization already has an order with that number'),
      ('public.fn_stakeholder_create_or_link_for', 'Government and port authority partners are managed by the Portal Team', 'Government and port authority organizations are managed by the Portal Team'),
      ('public.fn_stakeholder_create_or_link_for', 'You can only add partners to your own organization', 'You can only add external organizations to your own organization'),
      ('public.fn_stakeholder_unlink', '% open shipment step(s) are still with this partner. Finish them or assign those steps to someone else first.', '% open shipment step(s) are still with this external organization. Finish them or assign those steps to someone else first.'),
      ('public.fn_stakeholder_unlink', 'Only your Logistics Manager can remove partners', 'Only your Logistics Manager can remove external organizations'),
      ('public.fn_stakeholder_unlink', 'This partner is not in your list', 'This external organization is not in your list'),
      ('public.fn_stakeholder_unlink_for', '% open shipment step(s) are still with this partner. Finish them or assign those steps to someone else first.', '% open shipment step(s) are still with this external organization. Finish them or assign those steps to someone else first.'),
      ('public.fn_stakeholder_unlink_for', 'This partner is not in that organization', 'This external organization is not in that organization'),
      ('public.fn_stakeholder_unlink_for', 's Logistics Manager can remove partners', 's Logistics Manager can remove external organizations'),
      ('public.fn_stakeholder_update_local', 'Only your Logistics Manager can change partners', 'Only your Logistics Manager can change external organizations'),
      ('public.fn_stakeholder_update_local', 'This partner is not in your list', 'This external organization is not in your list'),
      ('public.fn_stakeholder_update_local_for', 'This partner is not in that organization', 'This external organization is not in that organization'),
      ('public.fn_stakeholder_update_local_for', 's Logistics Manager can change partners', 's Logistics Manager can change external organizations'),
      ('public.fn_verify_stakeholder', 'Order % exists under both partners; cancel or renumber one first', 'Order % exists under both external organizations; cancel or renumber one first'),
      ('public.fn_verify_stakeholder', 'Partner not found', 'External organization not found'),
      ('public.fn_verify_stakeholder', 'You cannot verify partners for this organization', 'You cannot verify external organizations for this organization'),
      ('public.trg_users_guard', 'You can only manage users of your own organization. Once a partner has its own admin, that admin manages its users.', 'You can only manage users of your own organization. Once an external organization has its own admin, that admin manages its users.'),
      ('core.ts_view_write', 'You can only change your own organization''''s partners', 'You can only change your own organization''''s external organizations'),
      ('public.fn_my_partner_companies', 'You can only see your own organization''''s partners', 'You can only see your own organization''''s external organizations'),
      ('public.fn_partner_list_v2', 'You can only see your own organization''''s partners', 'You can only see your own organization''''s external organizations'),
      ('public.fn_partner_list_v2_build', 'You can only see your own organization''''s partners', 'You can only see your own organization''''s external organizations'),
      ('public.fn_partner_stakeholder', 'You can only use your own organization''''s partners', 'You can only use your own organization''''s external organizations'),
      ('public.fn_partner_tree', 'You can only see your own organization''''s partners', 'You can only see your own organization''''s external organizations')
  ) v(fn, old, new);
  for m in select distinct fn, old from _msg loop
    select count(*) into seen from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname = m.fn and position(m.old in p.prosrc) > 0;
    if seen = 0 then raise exception 'message not found in %: %', m.fn, m.old; end if;
  end loop;
  for f in
    select p.oid, n.nspname || '.' || p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname in (select fn from _msg)
  loop
    d := pg_get_functiondef(f.oid);
    for m in select old, new from _msg where fn = f.fn order by length(old) desc loop
      d := replace(d, m.old, m.new);
    end loop;
    if d <> pg_get_functiondef(f.oid) then execute d; end if;
  end loop;
end $$;

-- Master Data lists and the names of the rights
update public.mdx_tables set title = replace(title, 'PARTNER', 'EXTERNAL ORGANIZATION') where title ~ '\mPARTNERS?\M';
update public.mdx_tables set grp = 'External organizations' where grp = 'Partners';
update public.permissions set name = replace(name, 'partner', 'external organization') where name ~ '\mpartners?\M';
