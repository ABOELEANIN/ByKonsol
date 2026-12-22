-- "Organization" instead of "company" in every message the database shows (owner 22 Dec: "fix companies to organization").
-- Only the wording of the messages changes. Each function keeps its logic, owner and rights (create or replace).
set local lock_timeout = '3s';

do $do$
declare
  pairs text[][] := array[
    [$m$' cross-company benchmarks rebuilt'$m$, $m$' cross-organization benchmarks rebuilt'$m$],
    [$m$'" has no recipients; everyone in the company will see it.'$m$, $m$'" has no recipients; everyone in the organization will see it.'$m$],
    [$m$'% % is for another company, not for %'$m$, $m$'% % is for another organization, not for %'$m$],
    [$m$'A Logistics Director belongs to a Portal Client company'$m$, $m$'A Logistics Director belongs to a Portal Client organization'$m$],
    [$m$'A Logistics Director must belong to a Portal Client company'$m$, $m$'A Logistics Director must belong to a Portal Client organization'$m$],
    [$m$'A company cannot be its own partner'$m$, $m$'An organization cannot be its own partner'$m$],
    [$m$'A company with Tax ID % already exists'$m$, $m$'An organization with Tax ID % already exists'$m$],
    [$m$'A company with Tax ID %s already exists: %s'$m$, $m$'An organization with Tax ID %s already exists: %s'$m$],
    [$m$'Choose Portal Client companies only'$m$, $m$'Choose Portal Client organizations only'$m$],
    [$m$'Choose a company first'$m$, $m$'Choose an organization first'$m$],
    [$m$'Choose a person of this company (a Director takes the seat with MAKE ME ITS LOGISTICS MANAGER)'$m$, $m$'Choose a person of this organization (a Director takes the seat with MAKE ME ITS LOGISTICS MANAGER)'$m$],
    [$m$'Choose at least one company'$m$, $m$'Choose at least one organization'$m$],
    [$m$'Company % has no organization record'$m$, $m$'Organization % has no organization record'$m$],
    [$m$'Company name is required'$m$, $m$'Organization name is required'$m$],
    [$m$'Company not found'$m$, $m$'Organization not found'$m$],
    [$m$'Company not linked to the data layer'$m$, $m$'Organization not linked to the data layer'$m$],
    [$m$'Customs is switched off for this company. The Logistics Manager can switch it on in Settings.'$m$, $m$'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'$m$],
    [$m$'Department belongs to another company'$m$, $m$'Department belongs to another organization'$m$],
    [$m$'External Admins can only manage their own company''s users'$m$, $m$'External Admins can only manage their own organization''s users'$m$],
    [$m$'File path must be inside the company''s items folder'$m$, $m$'File path must be inside the organization''s items folder'$m$],
    [$m$'MANDATORY_DEPARTMENT: % is a mandatory department for this company and cannot be deleted.'$m$, $m$'MANDATORY_DEPARTMENT: % is a mandatory department for this organization and cannot be deleted.'$m$],
    [$m$'MANDATORY_DEPARTMENT: % is a mandatory department for this company and cannot be renamed or moved.'$m$, $m$'MANDATORY_DEPARTMENT: % is a mandatory department for this organization and cannot be renamed or moved.'$m$],
    [$m$'MANDATORY_DEPARTMENT: % is a mandatory department for this company and cannot be switched off.'$m$, $m$'MANDATORY_DEPARTMENT: % is a mandatory department for this organization and cannot be switched off.'$m$],
    [$m$'No company selected'$m$, $m$'No organization selected'$m$],
    [$m$'Only a Portal Admin can change this company'$m$, $m$'Only a Portal Admin can change this organization'$m$],
    [$m$'Only a Portal Admin can create a portal company'$m$, $m$'Only a Portal Admin can create a portal organization'$m$],
    [$m$'Only a Portal Admin can make a portal company'$m$, $m$'Only a Portal Admin can make a portal organization'$m$],
    [$m$'Only a Portal Admin or the company''s Logistics Manager can create templates'$m$, $m$'Only a Portal Admin or the organization''s Logistics Manager can create templates'$m$],
    [$m$'Only platform admins or the company''s Logistics Director can assign logistics managers'$m$, $m$'Only platform admins or the organization''s Logistics Director can assign logistics managers'$m$],
    [$m$'Only platform admins, or a Logistics Director of this company, can assign its Logistics Manager'$m$, $m$'Only platform admins, or a Logistics Director of this organization, can assign its Logistics Manager'$m$],
    [$m$'Only the Logistics Manager of this company can change how orders are entered'$m$, $m$'Only the Logistics Manager of this organization can change how orders are entered'$m$],
    [$m$'Only the Logistics Manager of this company can change its document settings'$m$, $m$'Only the Logistics Manager of this organization can change its document settings'$m$],
    [$m$'Only the Logistics Manager of this company can switch modules on or off'$m$, $m$'Only the Logistics Manager of this organization can switch modules on or off'$m$],
    [$m$'Only the Logistics Manager of this company can switch this on or off'$m$, $m$'Only the Logistics Manager of this organization can switch this on or off'$m$],
    [$m$'Only the Logistics Manager or Logistics Director of this company can act as its Internal Users'$m$, $m$'Only the Logistics Manager or Logistics Director of this organization can act as its Internal Users'$m$],
    [$m$'Only the Portal Super Admin can set a Director''s companies'$m$, $m$'Only the Portal Super Admin can set a Director''s organizations'$m$],
    [$m$'Only the Portal Super Admin or Portal Admin can act for another company'$m$, $m$'Only the Portal Super Admin or Portal Admin can act for another organization'$m$],
    [$m$'Only the company admin can connect shared mailboxes'$m$, $m$'Only the organization admin can connect shared mailboxes'$m$],
    [$m$'Only the company that made the link can remove it'$m$, $m$'Only the organization that made the link can remove it'$m$],
    [$m$'Only the company that owns the order can reject the link'$m$, $m$'Only the organization that owns the order can reject the link'$m$],
    [$m$'Only the company that was asked can answer this request'$m$, $m$'Only the organization that was asked can answer this request'$m$],
    [$m$'Only the company''s External Admin can ask for an upgrade'$m$, $m$'Only the organization''s External Admin can ask for an upgrade'$m$],
    [$m$'Only the company''s Logistics Manager can change partners'$m$, $m$'Only the organization''s Logistics Manager can change partners'$m$],
    [$m$'Only the company''s Logistics Manager can remove partners'$m$, $m$'Only the organization''s Logistics Manager can remove partners'$m$],
    [$m$'Only the owner company''s Logistics Manager can add companies to this shipment'$m$, $m$'Only the owner organization''s Logistics Manager can add organizations to this shipment'$m$],
    [$m$'Only your company''s Logistics Manager can copy a process'$m$, $m$'Only your organization''s Logistics Manager can copy a process'$m$],
    [$m$'Only your company''s Logistics Manager or portal admin can add columns'$m$, $m$'Only your organization''s Logistics Manager or portal admin can add columns'$m$],
    [$m$'Only your company''s Logistics Manager or portal admin can remove columns'$m$, $m$'Only your organization''s Logistics Manager or portal admin can remove columns'$m$],
    [$m$'Only your company''s own columns can be removed; ByKonsol columns are mandatory'$m$, $m$'Only your organization''s own columns can be removed; ByKonsol columns are mandatory'$m$],
    [$m$'Order %: that partner is not linked to your company'$m$, $m$'Order %: that partner is not linked to your organization'$m$],
    [$m$'Phase 1 not active: cross-company benchmarks are not built yet'$m$, $m$'Phase 1 not active: cross-organization benchmarks are not built yet'$m$],
    [$m$'Table % keeps rows per company: choose the company to import into'$m$, $m$'Table % keeps rows per organization: choose the organization to import into'$m$],
    [$m$'That company has no portal account'$m$, $m$'That organization has no portal account'$m$],
    [$m$'That function belongs to another company'$m$, $m$'That function belongs to another organization'$m$],
    [$m$'That function is not part of your company'$m$, $m$'That function is not part of your organization'$m$],
    [$m$'That order is not shared with your company'$m$, $m$'That order is not shared with your organization'$m$],
    [$m$'That workflow belongs to another company'$m$, $m$'That workflow belongs to another organization'$m$],
    [$m$'The manager must work in the same company'$m$, $m$'The manager must work in the same organization'$m$],
    [$m$'This Tax ID is the company''s own — use internal departments instead'$m$, $m$'This Tax ID is the organization''s own — use internal departments instead'$m$],
    [$m$'This company already has a function called %'$m$, $m$'This organization already has a function called %'$m$],
    [$m$'This company already has a function with that name or code'$m$, $m$'This organization already has a function with that name or code'$m$],
    [$m$'This company already has a template called %'$m$, $m$'This organization already has a template called %'$m$],
    [$m$'This company enters purchase orders by hand only. The Logistics Manager can change this in Settings.'$m$, $m$'This organization enters purchase orders by hand only. The Logistics Manager can change this in Settings.'$m$],
    [$m$'This company enters sales orders by hand only. The Logistics Manager can change this in Settings.'$m$, $m$'This organization enters sales orders by hand only. The Logistics Manager can change this in Settings.'$m$],
    [$m$'This company has a portal account. Remove it under Platform › Companies instead.'$m$, $m$'This organization has a portal account. Remove it under Platform › Organizations instead.'$m$],
    [$m$'This company is already a partner (%)'$m$, $m$'This organization is already a partner (%)'$m$],
    [$m$'This company is not assigned to this Logistics Director'$m$, $m$'This organization is not assigned to this Logistics Director'$m$],
    [$m$'This company reads purchase orders from a source only. The Logistics Manager can change this in Settings.'$m$, $m$'This organization reads purchase orders from a source only. The Logistics Manager can change this in Settings.'$m$],
    [$m$'This company reads sales orders from a source only. The Logistics Manager can change this in Settings.'$m$, $m$'This organization reads sales orders from a source only. The Logistics Manager can change this in Settings.'$m$],
    [$m$'This partner is not in that company''s list'$m$, $m$'This partner is not in that organization''s list'$m$],
    [$m$'This partner is not in your company''s data'$m$, $m$'This partner is not in your organization''s data'$m$],
    [$m$'This process already belongs to your company'$m$, $m$'This process already belongs to your organization'$m$],
    [$m$'User does not belong to this company'$m$, $m$'User does not belong to this organization'$m$],
    [$m$'You are not a partner of that company'$m$, $m$'You are not a partner of that organization'$m$],
    [$m$'You can act only for partners of your own companies'$m$, $m$'You can act only for partners of your own organizations'$m$],
    [$m$'You can act only for partners of your own company'$m$, $m$'You can act only for partners of your own organization'$m$],
    [$m$'You can only add partners for your own company'$m$, $m$'You can only add partners for your own organization'$m$],
    [$m$'You can only add partners to your own company'$m$, $m$'You can only add partners to your own organization'$m$],
    [$m$'You can only change your own company''s partners'$m$, $m$'You can only change your own organization''s partners'$m$],
    [$m$'You can only edit people of your own company'$m$, $m$'You can only edit people of your own organization'$m$],
    [$m$'You can only manage users of your own company. Once a partner has its own admin, that admin manages its users.'$m$, $m$'You can only manage users of your own organization. Once a partner has its own admin, that admin manages its users.'$m$],
    [$m$'You can only remove people of your own company'$m$, $m$'You can only remove people of your own organization'$m$],
    [$m$'You can only see your own company''s columns'$m$, $m$'You can only see your own organization''s columns'$m$],
    [$m$'You can only see your own company''s partners'$m$, $m$'You can only see your own organization''s partners'$m$],
    [$m$'You can only set managers for people of your own company'$m$, $m$'You can only set managers for people of your own organization'$m$],
    [$m$'You can only use your own company''s partners'$m$, $m$'You can only use your own organization''s partners'$m$],
    [$m$'You cannot add items for this company'$m$, $m$'You cannot add items for this organization'$m$],
    [$m$'You cannot change the document settings of one of these companies'$m$, $m$'You cannot change the document settings of one of these organizations'$m$],
    [$m$'You cannot open this company''s items'$m$, $m$'You cannot open this organization''s items'$m$],
    [$m$'You cannot see the document settings of this company'$m$, $m$'You cannot see the document settings of this organization'$m$],
    [$m$'You cannot see the document types of this company'$m$, $m$'You cannot see the document types of this organization'$m$],
    [$m$'You cannot see this company''s settings'$m$, $m$'You cannot see this organization''s settings'$m$],
    [$m$'You cannot use the settings of this company'$m$, $m$'You cannot use the settings of this organization'$m$],
    [$m$'You cannot verify partners for this company'$m$, $m$'You cannot verify partners for this organization'$m$],
    [$m$'You do not direct this company'$m$, $m$'You do not direct this organization'$m$],
    [$m$'Your company already runs its process on this shipment'$m$, $m$'Your organization already runs its process on this shipment'$m$],
    [$m$'Your company is not a party to this shipment'$m$, $m$'Your organization is not a party to this shipment'$m$],
    [$m$'consume: company % has no item settings'$m$, $m$'consume: organization % has no item settings'$m$],
    [$m$'consume: company % picks lots by hand (lot_allocation = MANUAL); record lot_consumption directly'$m$, $m$'consume: organization % picks lots by hand (lot_allocation = MANUAL); record lot_consumption directly'$m$],
    [$m$'duty: no rate for HS % on % (enter it in item.duty_rate or as a company override)'$m$, $m$'duty: no rate for HS % on % (enter it in item.duty_rate or as an organization override)'$m$],
    [$m$'function does not belong to this company'$m$, $m$'function does not belong to this organization'$m$],
    [$m$'item %: attribute % is not defined for this company'$m$, $m$'item %: attribute % is not defined for this organization'$m$],
    [$m$'origin and entitlement results are for the company''s Logistics Manager and admins only'$m$, $m$'origin and entitlement results are for the organization''s Logistics Manager and admins only'$m$],
    [$m$'shipment belongs to another company'$m$, $m$'shipment belongs to another organization'$m$],
    [$m$'user does not belong to this company'$m$, $m$'user does not belong to this organization'$m$]
  ];
  fn record;
  def text;
  i int;
begin
  for fn in
    select p.oid
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    join pg_catalog.pg_language l on l.oid = p.prolang
    where n.nspname in ('public', 'core', 'cst', 'item', 'intel', 'ops', 'md', 'audit')
      and p.prokind in ('f', 'p') and l.lanname in ('plpgsql', 'sql')
      and p.prosrc ~* '\mcompan(y|ies)\M'
  loop
    def := pg_catalog.pg_get_functiondef(fn.oid);
    for i in 1 .. array_length(pairs, 1) loop
      def := replace(def, pairs[i][1], pairs[i][2]);
    end loop;
    if def is distinct from pg_catalog.pg_get_functiondef(fn.oid) then
      execute def;
    end if;
  end loop;
end $do$;

-- The side menu: the Organizations screen moved to /platform/organizations.
update public.nav_menu_nodes set href = '/platform/organizations' where href = '/platform/companies';
update public.nav_menu_nodes set label = 'MY ORGANIZATION DATA' where label = 'MY COMPANY DATA';

select public.fn_app_change_note('Organizations', 'Every screen, menu and message now says organization instead of company, in 12 languages. The Organizations screen is at /platform/organizations; old links to /platform/companies still open it.');
