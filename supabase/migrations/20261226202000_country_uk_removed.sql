-- The country code UK is removed; the ISO 3166 code of the United Kingdom is GB (owner, 26 Dec 2026).
-- Its five express hubs stand under GB already (GBARX, GBDH1, GBFDX, GBJNT, GBUP1). A row that is still in use stops the deletion.
set local lock_timeout = '3s';
delete from md.unl where unl_code in ('UKARX', 'UKDHL', 'UKFDX', 'UKJNT', 'UKUPS');
delete from md.cnt where cnt_code = 'UK';

select public.fn_app_change_note('Master Data', 'The country code UK is removed from md.cnt with its five express hubs in md.unl. Use GB for the United Kingdom.')
 where exists (select 1 from md.cnt);
