-- A jumbo truck carries 5,000 kg (owner, 26 Dec 2026). The units list said 1,500 kg, the load of a dababa; the transport modes said 5,000 already.
set local lock_timeout = '3s';
update md.uom set kg_per_unit = 5000, updated_at = now() where uom_code = 'JMB' and kg_per_unit = 1500;

select public.fn_app_change_note('Master Data', 'The unit Jumbo truck (JMB) in md.uom now says 5,000 kg, the same as in the transport modes (md.mot). It said 1,500 kg before.')
 where exists (select 1 from public.mdx_tables where code = 'UOM');
