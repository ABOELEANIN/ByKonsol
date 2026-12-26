-- The Tomnya (TMN) carries 600 kg on a bed of 1.6 x 1 m (owner, 26 December 2026). Like the other trucks it is planned with a part of its load.
update md.mot set capacity_kg = 600, util_kg = 600 * util_pct, updated_at = now() where row_key = 'TMN';
update md.mot set capacity_kg = 600, length_cm = 160, width_cm = 100, updated_at = now() where row_key in ('TMN-TMN', 'DRF-TMN');
select public.fn_app_change_note('Master Data', 'The Tomnya (TMN) has its load, 600 kg, and the size of its bed, 1.6 x 1 m, in the list of modes of transport. The four trucks TMN, DBB, JMB and T45 have their own pictures in the lists, on My MAP (/my-map) and in its close-up.');
