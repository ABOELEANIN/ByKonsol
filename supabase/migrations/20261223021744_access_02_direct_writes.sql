-- Access rules: people change these records through the functions of the app, or only the columns the app writes.

-- Mailboxes change only through the fn_email_* functions; where a password is kept is not readable
revoke all on public.user_mailboxes, public.organization_mailboxes from anon, authenticated;
grant select (id, user_id, company_id, email_address, display_name, provider, imap_host, imap_port, imap_use_ssl, smtp_host, smtp_port, smtp_use_ssl, username,
  last_synced_at, sync_status, sync_error, is_active, connected_at) on public.user_mailboxes to authenticated;
grant select (id, company_id, function_id, email_address, display_name, provider, imap_host, imap_port, imap_use_ssl, smtp_host, smtp_port, smtp_use_ssl, username,
  last_synced_at, sync_status, sync_error, is_active, connected_by, connected_at) on public.organization_mailboxes to authenticated;

-- E-mail conversations of the assistant are written by the server
revoke insert, update, delete on public.agent_email_threads from anon, authenticated;

-- Steps change only through fn_set_my_step_status, which checks the person, the workflow and the answer
revoke insert, update, delete on public.shipment_steps from anon, authenticated;

-- Shipments: the fields of the new-shipment form, and the status. The workflow writes the rest.
revoke insert, update on public.shipments from anon, authenticated;
grant insert (tenant_id, module_id, template_id, reference, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, status)
  on public.shipments to authenticated;
grant update (status) on public.shipments to authenticated;

-- ID numbers of people are read with fn_people_ids
revoke select on public.users from anon, authenticated;
grant select (id, tenant_id, role, full_name, email, nationality, phone, is_active, created_at, updated_at, portal_role, department_id, is_protected, 
must_change_password, created_by_manager_id, username, removed_at, removed_by, manager_id, function_ids, language) on public.users to authenticated;

-- Helpers that other functions call; nobody calls them directly
revoke execute on function core.org_tax(uuid), core.orgs_by_tax(text, text), core.portal_account(uuid), core.resolve_org_uid(text), core.tenant_org(uuid),
  public.fn_feature_on(uuid, text), public.fn_pair_approved(uuid, uuid), public.fn_pair_exists(uuid, uuid), public.fn_partner_mandatory_departments(uuid),
  public.fn_partner_types(uuid), public.fn_party_department(uuid, text), public.fn_pv2_next_code(uuid, text), public.fn_step_routed_to(uuid, uuid)
  from public, anon, authenticated;
