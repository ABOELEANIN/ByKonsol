-- In-app documentation: at most 20 translations at the same time, asked for every 15 seconds (about 80 a minute).
-- The AI key also has a limit on requests at the same time, about 25 for the whole app. With 150 at once (20261223190100) most were
-- refused, and other AI features would have been refused too in those seconds. 20 leaves them room.
-- Undo: select cron.schedule('doc-translations', '*/5 * * * *', '... send(15, 15);').
do $$
begin
  if exists (select 1 from cron.job where jobname = 'doc-translations') then
    perform cron.schedule('doc-translations', '15 seconds',
      'select public.fn_app_doc_translate_collect(); select public.fn_app_doc_translate_send(20, 20);');
  end if;
end $$;
