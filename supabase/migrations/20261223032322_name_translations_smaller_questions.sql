-- 20 longer texts in 11 languages did not fit in one answer: it was cut off and asked again. Now 8 texts at a time.
select cron.schedule('name-translations', '* * * * *', 'select public.fn_name_translate_collect(); select public.fn_name_translate_send(8);');
