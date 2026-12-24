-- The Settings cards of an organization: the Portal Super Admin changes them for the organization picked, a Logistics Manager
-- only for the own one.
reset role;
set session_replication_role = replica;
update public.users set portal_role = 'super_admin' where id = t.id('platform');
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.refused('settings', 'a Logistics Manager does not change the order entry of another', format('select public.fn_order_entry_save(''MANUAL'', ''BOTH'', %L)', t.id('DELTA')), 'Only the Logistics Manager');
select t.refused('settings', 'nor its modules', format('select public.fn_module_save(''CST'', false, %L)', t.id('DELTA')), 'Only the Logistics Manager');
select t.refused('settings', 'nor its mail', format('select public.fn_feature_save(''MAIL'', false, %L)', t.id('DELTA')), 'Only the Logistics Manager');
select t.as_person('platform');
select t.ok('settings', 'the Super Admin may change every card', (public.fn_order_entry_get(t.id('DELTA'))->>'can_edit')::boolean
  and (public.fn_modules_get(t.id('DELTA'))->>'can_edit')::boolean and (public.fn_features_get(t.id('DELTA'))->>'can_edit')::boolean);
select t.ok('settings', 'the change is for the organization picked', public.fn_order_entry_save('SOURCE', 'BOTH', t.id('DELTA'))->>'po_mode' = 'SOURCE'
  and public.fn_order_entry_get(t.id('NILE'))->>'po_mode' = 'BOTH');
select public.fn_order_entry_save('BOTH', 'BOTH', t.id('DELTA'));
select t.ok('settings', 'mail off for one is not off for another', jsonb_path_exists(public.fn_feature_save('MAIL', false, t.id('DELTA')), '$.features[*] ? (@.code == "MAIL" && @.saved == false)')
  and jsonb_path_exists(public.fn_features_get(t.id('NILE')), '$.features[*] ? (@.code == "MAIL" && @.saved == true)'));
select public.fn_feature_save('MAIL', true, t.id('DELTA'));
select t.refused('settings', 'an organization that does not use the portal has none', format('select public.fn_feature_save(''MAIL'', false, %L)', gen_random_uuid()), 'Only the Logistics Manager');
reset role;
set session_replication_role = replica;
update public.users set portal_role = 'portal_admin' where id = t.id('platform');
set session_replication_role = origin;
set role authenticated;
select t.as_person('platform');
select t.refused('settings', 'a Portal Admin does not', format('select public.fn_feature_save(''MAIL'', false, %L)', t.id('DELTA')), 'Only the Logistics Manager');
reset role;
