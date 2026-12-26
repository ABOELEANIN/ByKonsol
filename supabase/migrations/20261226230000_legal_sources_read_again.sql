-- Release 42 (programme V7.2, V72-06). Every reading of a legal source is kept: the day, where it was read, and whether it still says the same. A reading confirms nothing: the confirmation of the owner and the signature of a professional stay apart.

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

create table cst.reg_check (
  id bigint generated always as identity primary key,
  source_id uuid not null references cst.reg_source (id),
  read_on date not null default current_date,
  outcome text not null check (outcome in ('SAME', 'CHANGED', 'CHANGE_AHEAD', 'NOT_FOUND', 'NOT_REACHED')),
  url text check (url ~ '^https://' and length(url) <= 500),
  found text not null check (length(trim(found)) between 1 and 2000),
  reader text not null default 'PERSON' check (reader in ('PERSON', 'ASSISTANT')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.reg_check is '[Readings of legal sources|Customs|read_on|read_on,outcome,url,found,reader] Each time a legal source was read again: the day, the page, and whether it still says the same. It confirms nothing.';
comment on column cst.reg_check.reader is 'Who read it: a person, or the AI assistant that builds the app.';
create index ix_reg_check_source on cst.reg_check (source_id, read_on desc);
create index ix_reg_check_created_by on cst.reg_check (created_by);
alter table cst.reg_check enable row level security;
revoke all on cst.reg_check from public, anon, authenticated;
grant select on cst.reg_check to authenticated;
create policy managers_read on cst.reg_check for select to authenticated using ((select public.is_platform_admin()) or (select public.fn_is_manager()));
create trigger reg_check_append_only before update or delete on cst.reg_check for each row execute function audit.trg_append_only();
select audit.fn_attach('cst.reg_check'::regclass, '{}');

create function public.fn_reg_check_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_source uuid := nullif(p ->> 'source_id', '')::uuid; v_day date := coalesce(nullif(p ->> 'read_on', '')::date, current_date); v_found text := left(nullif(trim(p ->> 'found'), ''), 2000);
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the legal sources' using errcode = '42501'; end if;
  if not exists (select 1 from cst.reg_source s where s.id = v_source) then raise exception 'Source not found'; end if;
  if coalesce(p ->> 'outcome', '') not in ('SAME', 'CHANGED', 'CHANGE_AHEAD', 'NOT_FOUND', 'NOT_REACHED') then raise exception 'Choose what the reading showed'; end if;
  if v_found is null then raise exception 'Enter what the source says now'; end if;
  if v_day > current_date then raise exception 'The day of the reading lies in the future'; end if;
  perform pg_advisory_xact_lock(hashtextextended('reg check ' || v_source, 0));
  if exists (select 1 from cst.reg_check c where c.source_id = v_source and c.read_on = v_day and c.found = v_found) then raise exception 'This reading is written down already'; end if;
  insert into cst.reg_check (source_id, read_on, outcome, url, found) values (v_source, v_day, p ->> 'outcome', nullif(trim(p ->> 'url'), ''), v_found) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.fn_reg_check_save(jsonb) from public, anon;
grant execute on function public.fn_reg_check_save(jsonb) to authenticated;

select pg_temp.splice('public.fn_rcv_home()', $a$from cst.reg_source_version v where v.source_id = s.id), '[]'))$a$, $b$from cst.reg_source_version v where v.source_id = s.id), '[]'),
      'checks', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'read_on', k.read_on, 'outcome', k.outcome, 'url', k.url, 'found', k.found, 'reader', k.reader) order by k.read_on desc, k.id desc) from cst.reg_check k where k.source_id = s.id), '[]'))$b$);

-- What was read again on 26 December 2026. Only the sources of the register that were really opened again are named here.
insert into cst.reg_check (source_id, read_on, outcome, url, found, reader)
select s.id, date '2026-12-26', k.outcome, k.url, k.found, 'ASSISTANT' from (values
  ('EDF', 'Export rebate programme approved by the Cabinet', null, 'SAME', 'https://sis.gov.eg/en/media-center/news/cabinet-approves-new-export-subsidy-rebate-program/', 'Cabinet of 5 November 2026; for shipments from November 2026; first phase until the end of 2026, second from July 2027. Free zones have no part in the rise of 35 %. No rate for a sector, no ceiling, no last day to apply, no share of local content.'),
  ('EDF', 'Export rebate programme 2026/2027: figures in newspapers', null, 'SAME', 'https://gate.ahram.org.eg/News/5985277.aspx', 'The ministers and the head of the Fund on 15 November 2026: basic support up by 35 % on average, free zones unchanged, sea and land transport 50 %, transport in Egypt 25 % and at most EGP 250,000 a year for each company, cargo insurance 25 %. Reports of 8, 15, 22 and 24 November were compared; they still disagree on free zones. No number of a decision was found. The app keeps these figures out of its amounts.'),
  ('EDF', 'Export rebate programme: local content', null, 'NOT_FOUND', null, 'Five reports of November 2026 about the present programme name an incentive for added value, but no smallest share. Whether the 40 % of the programme before still hold is open: ask the Export Development Fund.'),
  ('QIZ', 'Qualifying Industrial Zones in Egypt', null, 'SAME', 'https://www.trade.gov/qiz-egypt', '35 % of the appraised value, 11.7 % from Egypt, 10.5 % from Israel. Reports of February and August 2026 name talks about a smaller Israeli share; nothing was changed. See the new source on the duty of July 2026.'),
  ('COO', 'EU-Egypt Association Agreement: revised rules of the pan-Euro-Mediterranean convention', null, 'SAME', 'https://taxation-customs.ec.europa.eu/customs/preferential-arrangements/pan-euro-mediterranean-cumulation-and-pem-convention_en', 'The revised rules hold between the EU and Egypt since 11 March 2025. The newest table of the Commission is of 28 August 2026.'),
  ('COO', 'EFTA-Egypt Free Trade Agreement, Protocol B', '6, 15, 16, 24, 29', 'SAME', 'https://www.bazg.admin.ch/en/revised-pem-convention', 'Swiss customs names EFTA-Egypt among the agreements where only the old rules of origin go on. No decision on the revised rules was found.'),
  ('CST', 'Ministerial Decision 548 of 2025', null, 'SAME', 'https://www.pwc.com/m1/en/services/tax/middle-east-tax-news-alerts/2026/amendments-egypt-customs-law.html', 'ACID six months from its issue, storage one year instead of nine months, EGP 10,000 for issuing or changing a circular guarantee. The page does not say from which day.'),
  ('CST', 'Customs Law 207 of 2020', '1, 33', 'CHANGE_AHEAD', 'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'Still 1.5 % for each month or part of it. The Cabinet approved a bill on 23 December 2026 that changes this law; Parliament has not passed it. Nothing changes in the app before the law is published.'),
  ('TAD', 'Customs Law 207 of 2020', '33', 'CHANGE_AHEAD', 'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'Still one year and six months, and at most one year more. A bill that changes the law is before Parliament (Cabinet of 23 December 2026) and is not in force.'),
  ('DRW', 'Customs Law 207 of 2020', '36', 'SAME', 'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'One year and six months from the release, and one year more by the Minister.'),
  ('DRW', 'Customs Law 207 of 2020', '37', 'SAME', 'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'One year from the day the duty was paid.'),
  ('FNL', 'Customs Law 207 of 2020', '37, 62', 'SAME', 'https://eg.andersen.com/wp-content/uploads/2025/09/Law-207-of-2020.pdf', 'Goods refused for good: duty back when they leave within one year of the payment. Article 62 names no period and leaves it to the regulation.'),
  ('TAD', 'Customs Law 207 of 2020', '34', 'NOT_REACHED', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=8', 'The site of the Customs Authority did not answer.'),
  ('FZN', 'Free zones: shortages and movements', null, 'NOT_REACHED', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=5', 'The site of the Customs Authority did not answer.'),
  ('EZN', 'Economic zones: counts and shortages', null, 'NOT_REACHED', 'https://customs.gov.eg/Legislations/SpecialSystem?SpecialSystemsTypeId=6', 'The site of the Customs Authority did not answer.')
) k (module, regulation, article, outcome, url, found) join cst.reg_source s on s.module = k.module and s.regulation = k.regulation and s.article is not distinct from k.article;

-- A duty of the United States that was not in the register. It is not confirmed, and the app works nothing out with it.
insert into cst.reg_source (module, jurisdiction, authority, regulation, says, url, effective_from, evidence, note)
select 'QIZ', 'US', 'United States Trade Representative', 'Section 301 duties of July 2026 on goods of 60 economies', 'Since 24 July 2026 goods of Egypt pay an additional 12.5 % on entering the United States. By a report, goods with special tariff treatment pay it too unless they are exempted, so goods of the QIZ may not be free of every duty.',
  'https://taxnews.ey.com/news/2026-1607-ustr-finalizes-section-301-forced-labor-tariffs-on-60-economies-additional-tariffs-of-10-percent-or-125-percent-take-effect-24-july-2026', date '2026-07-24', 'SECONDARY',
  'Read on 26 December 2026 in a summary of an audit firm and in Enterprise (28 July 2026). The notice in the Federal Register (document 2026-15181) could not be opened: read there which goods are exempted and what holds for the QIZ. The app adds no such duty to an amount.'
where exists (select 1 from cst.reg_source s where s.url = 'https://www.trade.gov/qiz-egypt') and exists (select 1 from md.cnt c where c.cnt_code = 'US');
insert into cst.evidence_gap (module, what, authority, effect, priority, source_id)
select 'QIZ', 'Whether goods of the qualified zones pay the additional 12.5 % of July 2026 in the United States', 'United States Customs and Border Protection', 'The QIZ page shows whether goods qualify. It does not say that they enter free of every duty.', 1, s.id from cst.reg_source s where s.regulation = 'Section 301 duties of July 2026 on goods of 60 economies'
on conflict (module, what) do nothing;
select public.fn_app_change_note('Customs', 'LEGAL SOURCES (/customs/claims) shows when each source was read again, where, and whether it still says the same. A portal admin writes a reading down with READ AGAIN. A reading confirms nothing: that stays with the owner and a professional.');
