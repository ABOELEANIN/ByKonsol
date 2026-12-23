-- "client" -> "Portal Customer" (or "customer" in the documents about sales, money and safety) in the in-app documentation.
-- The old text is kept in public.app_doc_section_history, action customer23. Translations follow by the job doc-translations.
-- Technical words (OAuth client, database client) and names of tables and columns stay.
create or replace function pg_temp.cust(t text, w text) returns text language sql immutable as $f$
  select replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
    regexp_replace(regexp_replace(t,
      '\m((?:OAuth|Oauth|oauth|OIDC|DB|database|browser|server-side) [Cc]li)(ents?)\M', '\1¤\2', 'g'),
      '\m(Cli)(ent-side)\M', '\1¤\2', 'g'),
      '\mPORTAL CLIENT', 'PORTAL CUSTOMER', 'g'),
      '\mPortal [Cc]lient(s?)\M', 'Portal Customer\1', 'g'),
      '\mportal client(s?)\M', 'portal customer\1', 'g'),
      '(?<![="/#_.])\mClient Manual\M', 'Portal Customer Manual', 'g'),
      '(?<![="/#_.])\mCLIENT(S?)\M', upper(w) || '\1', 'g'),
      '(?<![=/#_.])\mClient(s?)\M', upper(left(w, 1)) || substr(w, 2) || '\1', 'g'),
      '(?<![="/#_.])\mclient(s?)\M', w || '\1', 'g'),
      '¤', '')
$f$;
with n as (
  select s.id, s.heading, s.body, w.w, pg_temp.cust(s.heading, w.w) as h2, pg_temp.cust(s.body, w.w) as b2
  from public.app_doc_sections s join public.app_docs d on d.id = s.doc_id
  cross join lateral (select case when d.code in ('revenue', 'investor_pitch', 'backup_plan', 'project44', 'incident_plan',
    'security_req', 'problem', 'standards_compliance', 'ceo_cfo_pitch', 'supply_chain_pitch') then 'customer' else 'Portal Customer' end as w) w
  where s.heading || ' ' || s.body ~* '\mclients?\M'
), h as (
  insert into public.app_doc_section_history (section_id, action, old_heading, old_body)
  select id, 'customer23', heading, body from n where (h2, b2) is distinct from (heading, body)
)
update public.app_doc_sections s set heading = n.h2, body = n.b2 from n
where n.id = s.id and (n.h2, n.b2) is distinct from (n.heading, n.body);
update public.app_docs set title = replace(title, 'Portal Clients', 'Portal Customers') where title like '%Portal Clients%';
