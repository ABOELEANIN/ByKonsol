-- Release 39 (programme V7.1, scenario 22). The question of every minute whether the app answers went to an old address and counted the
-- answer after the redirect. It asks the address of the app itself now, so that it no longer depends on the old one.
update audit.uptime_state set url = 'https://mylogistics.bykonsol.app/login' where url in ('https://bykonsol.vercel.app/login', 'https://bykonsol.app/login');
select public.fn_app_change_note('Monitoring', 'The check that runs every minute asks https://mylogistics.bykonsol.app itself, no longer an old address.');
