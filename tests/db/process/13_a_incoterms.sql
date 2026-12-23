-- Incoterms: the list shows the details of Incoterms 2020. Runs before 13_fast_lists and 21_role_lists, which leave only some lists in the view.
set session_replication_role = replica;
insert into md.inc (tenant_id, row_key, inc_code, inc_name, description, description_ko, icc_rule, container_ok, use_instead)
values ('a1000000-0000-0000-0000-000000000001', 'XTI', 'XTI', 'Test rule', 'What it means', '설명', 'FCA', false, 'CPT');
reset session_replication_role;

select t.ok('incoterms', 'the list shows the description and the official code', (select data->>'DESCRIPTION' = 'What it means' and data->>'DESCRIPTION_KO' = '설명' and data->>'ICC_RULE' = 'FCA' from public.mdx_rows where row_key = 'XTI'));
select t.ok('incoterms', 'a rule that does not suit containers shows N and the rule to use instead', (select data->>'CONTAINER_OK' = 'N' and data->>'USE_INSTEAD' = 'CPT' from public.mdx_rows where row_key = 'XTI'));
select t.ok('incoterms', 'the columns of before are still shown', (select data->>'INC_NAME' = 'Test rule' from public.mdx_rows where row_key = 'XTI'));
