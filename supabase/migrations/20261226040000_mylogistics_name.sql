-- The product is called MyLogistics (owner, 26 December 2026). ByKonsol stays the name of the company behind it.
-- Only words change: what the database writes in e-mails, messages and refusals, and the saved sign-in page and website.

-- 1. Functions: the same bodies with the new product name. fn_signup_decide and fn_template_copy speak of the company and stay.
do $$
declare
  f regprocedure;
  was text;
  now_ text;
begin
  foreach f in array array[
    'public.fn_outage_mail_take(uuid)',
    'public.fn_app_doc_translate_send(integer,integer)',
    'public.fn_app_doc_watch_send(integer)',
    'public.fn_table_column_save(text,text,text,jsonb,boolean,uuid,integer)',
    'public.fn_table_column_remove(uuid)',
    'public.fn_flow_dispatch(uuid,uuid)',
    'public.fn_flow_ai_tool(text,uuid,uuid,text,jsonb)',
    'public.fn_email_save_google(text,uuid,text,text,text)',
    'public.fn_pv2_request_connection(uuid)',
    'public.trg_wa_workflow_notice()'
  ]::regprocedure[] loop
    was := pg_get_functiondef(f);
    now_ := replace(was, 'the product name ByKonsol, other company', 'the product name MyLogistics, the company name By~Konsol, other company');
    now_ := replace(replace(now_, 'ByKonsol', 'MyLogistics'), 'ByKONSOL', 'MyLogistics');
    now_ := replace(now_, 'By~Konsol', 'ByKonsol');
    now_ := replace(now_, '(MyLogistics is a logistics orchestration web platform', '(MyLogistics is a logistics orchestration web platform made by the company ByKonsol');
    if now_ = was then raise exception 'the old name is not in %', f; end if;
    execute now_;
  end loop;
end $$;

-- 2. The saved sign-in page, website and website assistant. The footer of the website names the company and stays.
update public.site_content
   set content = replace(replace(content::text, '"brand": "ByKONSOL"', '"brand": "MyLogistics"'),
                         'BYKONSOL · LOGISTICS ORCHESTRATION', 'MYLOGISTICS · LOGISTICS ORCHESTRATION')::jsonb
 where key = 'login' and content::text ~ 'ByKONSOL|BYKONSOL';

update public.site_content
   set content = replace(content::text, 'subject=ByKONSOL%20demo', 'subject=MyLogistics%20demo')::jsonb
 where key = 'landing' and content::text like '%subject=ByKONSOL\%20demo%';

update public.site_content
   set content = replace(content::text, 'ByKONSOL', 'MyLogistics')::jsonb
 where key = 'assistant' and content::text like '%ByKONSOL%';
