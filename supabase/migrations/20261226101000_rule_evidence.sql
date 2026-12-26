-- Release 39 (V7.1, section 32), second part: the register of legal sources keeps for every rule what the law is, for whom and how it counts, how far
-- the evidence goes, who signed, and every earlier version. What is still missing from an authority stands in a list of its own.
create or replace function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if length(d) - length(replace(d, was, '')) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. What a rule says, for whom, and who signed for it ------------------------------------------------------------------------------------------------------------
alter table cst.reg_source
  add official_title text check (length(official_title) <= 500), add source_document text check (length(source_document) <= 500), add published_on date,
  add organization_type text check (length(organization_type) <= 200), add regime text check (length(regime) <= 200), add product_category text check (length(product_category) <= 200),
  add basis text check (length(basis) <= 500), add formula text check (length(formula) <= 500), add rate text check (length(rate) <= 200),
  add exceptions text check (length(exceptions) <= 2000), add date_convention text check (length(date_convention) <= 500),
  add stated text check (stated in ('UNDER_REVIEW', 'SUPERSEDED', 'DISPUTED')),
  add approved_on date, add approved_name text check (length(approved_name) <= 200), add approved_as text check (length(approved_as) <= 200), add approval_ref text check (length(approval_ref) <= 300),
  add constraint reg_source_signed check (num_nonnulls(approved_on, approved_name, approved_as, approval_ref) in (0, 4));
comment on column cst.reg_source.stated is 'What a person says about the source beside its confirmation; the status that people see is cst.fn_source_status';
comment on column cst.reg_source.approved_name is 'The professional who signed (approved_on, approved_as, approval_ref: the paper with the signature)';

-- One status, worked out from the facts, so that no source is confirmed and disputed at once
create function cst.fn_source_status(s cst.reg_source) returns text language sql stable set search_path = '' as $$
  select case when s.stated in ('SUPERSEDED', 'DISPUTED') then s.stated when s.effective_to < current_date then 'EXPIRED'
    when s.verified_on is not null and s.evidence = 'OFFICIAL' then case when s.approved_on is not null then 'APPROVED' else 'VERIFIED' end
    when s.stated = 'UNDER_REVIEW' or s.verified_on is not null then 'UNDER_REVIEW' when s.url is not null then 'LOCATED' else 'UNVERIFIED' end
$$;
select pg_temp.splice(f, $a$s.evidence = 'OFFICIAL'$a$, $b$s.evidence = 'OFFICIAL' and s.stated is distinct from 'DISPUTED' and s.stated is distinct from 'SUPERSEDED'$b$)
  from (values ('cst.fn_source_confirmed(uuid)'::regprocedure)) v (f);
-- a law that was replaced still covers the days on which it was in force
select pg_temp.splice(f, $a$s.evidence = 'OFFICIAL'$a$, $b$s.evidence = 'OFFICIAL' and s.stated is distinct from 'DISPUTED'$b$) from (values ('cst.fn_source_covers(uuid, date)'::regprocedure)) v (f);

-- 2. Every earlier version stays ----------------------------------------------------------------------------------------------------------------------------------
create table cst.reg_source_version (
  id bigint generated always as identity primary key,
  source_id uuid not null references cst.reg_source (id),
  was jsonb not null,
  why text check (length(why) <= 1000),
  changed_at timestamptz not null default now(),
  changed_by uuid
);
create index ix_reg_source_version_source on cst.reg_source_version (source_id);
comment on table cst.reg_source_version is '[Earlier versions of legal sources|Customs|id|why,changed_at] What a legal source said before each change: only the fields that changed, with the reason. Written by a trigger, never changed.';
create function cst.trg_reg_source_version() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_was jsonb;
begin
  select jsonb_object_agg(o.key, o.value) into v_was from jsonb_each(to_jsonb(old)) o
    where o.key not in ('updated_at', 'verified_by', 'note', 'review_on') and o.value is distinct from to_jsonb(new) -> o.key;
  if v_was is not null then
    insert into cst.reg_source_version (source_id, was, why, changed_by) values (old.id, v_was, nullif(current_setting('app.source_why', true), ''), auth.uid());
  end if;
  return null;
end $$;
create trigger reg_source_version after update on cst.reg_source for each row when (old.created_at <> now()) execute function cst.trg_reg_source_version();

-- 3. What an authority still has to say --------------------------------------------------------------------------------------------------------------------------
create table cst.evidence_gap (
  id uuid primary key default gen_random_uuid(),
  module text not null check (module in ('CST', 'FNL', 'TAD', 'DRW', 'TMP', 'QIZ', 'EDF', 'FZN', 'EZN', 'LCM', 'COO', 'ICA', 'IDA')),
  what text not null check (length(trim(what)) between 1 and 500),
  authority text not null check (length(trim(authority)) between 1 and 200),
  effect text check (length(effect) <= 500),
  priority smallint not null default 2 check (priority between 1 and 3),
  status text not null default 'OPEN' check (status in ('OPEN', 'ASKED', 'RECEIVED', 'CLOSED')),
  asked_on date, received_on date,
  reference text check (length(reference) <= 300),
  source_id uuid references cst.reg_source (id) on delete set null,
  note text check (length(note) <= 2000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (module, what),
  check (status <> 'ASKED' or asked_on is not null),
  check (status not in ('RECEIVED', 'CLOSED') or (received_on is not null and reference is not null)),
  check (received_on >= asked_on)
);
create index ix_evidence_gap_source on cst.evidence_gap (source_id);
comment on table cst.evidence_gap is '[Missing official evidence|Customs|what|authority,status] Official evidence that is still missing, apart from what the program can do: what, from which authority, asked and received when, with which paper.';
insert into cst.evidence_gap (module, priority, what, authority, effect) values
  ('FNL', 1, 'Conditions and papers for duty back on goods refused for good (articles 37 and 62 of Law 207 of 2020)', 'Egyptian Customs Authority', 'A claim for refused goods needs an exception'),
  ('DRW', 1, 'Official text of articles 36 and 37 with the regulation: who qualifies and which papers count', 'Egyptian Official Gazette', 'Claims rest on a translation'),
  ('TAD', 1, 'Page of the Official Gazette for the monthly charge of article 33 and how a part of a month counts', 'Egyptian Official Gazette', 'The charge is provisional'),
  ('TAD', 1, 'From which day the charge counts when a declaration was amended or registered again', 'Egyptian Customs Authority', 'The program counts from the first registration'),
  ('CST', 1, 'Whether VAT is due on the monthly charge, and at which rate', 'Egyptian Tax Authority', 'The rate of the declaration line is used and marked as provisional'),
  ('EZN', 2, 'Counts, shortages and taxes beside the duty in economic zones', 'General Authority of the Suez Canal Economic Zone', 'Taxes are entered by hand with their paper'),
  ('FZN', 2, 'Counts, movements and settlement of shortages in free zones', 'General Authority for Investment and Free Zones', 'A shortage is settled by hand'),
  ('TMP', 2, 'How a part of a month or year counts for machines under article 34', 'Egyptian Customs Authority', 'A started month counts as a full month'),
  ('ICA', 1, 'The body that sets the accepted use and waste, and its form', 'Industrial Control Authority', 'Each accepted figure is recorded with its own paper'),
  ('IDA', 2, 'Official text of Law 15 of 2017 and its regulation on industrial licences and the register', 'Industrial Development Authority', 'Licences are recorded, no limit is worked out'),
  ('IDA', 2, 'Rules for the statement of production needs that customs accepts', 'Industrial Development Authority', 'A need counts as its paper says'),
  ('IDA', 2, 'How the share of local content is worked out and certified', 'Industrial Development Authority', 'The share comes from the certificate'),
  ('QIZ', 2, 'Official copy of the protocol and the present list of qualified factories and areas', 'QIZ unit of the Egyptian ministry of trade', 'The list is kept by hand'),
  ('QIZ', 2, 'Confirmation that 10.5 % and 35 % count for the present quarter', 'United States Customs and Border Protection', 'The shares are those since 1 January 2008'),
  ('COO', 2, 'Protocol of origin of the Agadir Agreement in force today', 'Egyptian ministry of trade', 'A result under Agadir is conditional'),
  ('COO', 2, 'Rules of the African free trade area for textiles and garments', 'African Union', 'A result under this agreement is conditional'),
  ('COO', 2, 'List rules for textiles and garments of each agreement: linings, direct transport and the work that counts', 'Egyptian export and import control', 'The program names them and a person checks them'),
  ('EDF', 1, 'Decision of the Fund with rates, conditions, councils and days', 'Export Development Fund', 'The list of programmes is empty');

create function public.fn_evidence_gap_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the legal sources' using errcode = '42501'; end if;
  if nullif(trim(p ->> 'what'), '') is null or nullif(trim(p ->> 'authority'), '') is null then raise exception 'Enter what is missing and which authority has it'; end if;
  if p ->> 'status' = 'ASKED' and nullif(p ->> 'asked_on', '') is null then raise exception 'Enter the day on which the authority was asked'; end if;
  if p ->> 'status' in ('RECEIVED', 'CLOSED') and (nullif(p ->> 'received_on', '') is null or nullif(trim(p ->> 'reference'), '') is null) then raise exception 'Enter the day and the number of the paper that came'; end if;
  if v_id is null then insert into cst.evidence_gap (module, what, authority) values (p ->> 'module', trim(p ->> 'what'), trim(p ->> 'authority')) returning id into v_id; end if;
  update cst.evidence_gap set module = p ->> 'module', what = trim(p ->> 'what'), authority = trim(p ->> 'authority'), effect = nullif(trim(p ->> 'effect'), ''), priority = coalesce(nullif(p ->> 'priority', '')::smallint, 2),
    status = coalesce(nullif(p ->> 'status', ''), 'OPEN'), asked_on = nullif(p ->> 'asked_on', '')::date, received_on = nullif(p ->> 'received_on', '')::date, reference = nullif(trim(p ->> 'reference'), ''),
    source_id = nullif(p ->> 'source_id', '')::uuid, note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  if not found then raise exception 'This line was not found'; end if;
  return v_id;
exception when unique_violation then raise exception 'This is in the list already';
end $$;

-- 4. Saving a source: a confirmed one changes with a reason only, and a signature needs a confirmed source and its paper --------------------------------------------
create or replace function public.fn_reg_source_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_ok boolean := coalesce((p ->> 'verified')::boolean, false); v_why text := nullif(trim(p ->> 'why'), ''); s cst.reg_source; v_sign text := nullif(trim(p ->> 'approved_name'), '');
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the legal sources' using errcode = '42501'; end if;
  if nullif(trim(p ->> 'authority'), '') is null or nullif(trim(p ->> 'regulation'), '') is null or nullif(trim(p ->> 'says'), '') is null then raise exception 'Enter the authority, the law and what it says'; end if;
  if v_ok and nullif(p ->> 'url', '') is null then raise exception 'A source without a link cannot be confirmed'; end if;
  if v_sign is not null and (not v_ok or p ->> 'evidence' is distinct from 'OFFICIAL') then raise exception 'Only a source that was compared with the official text can be signed'; end if;
  if v_sign is not null and (nullif(trim(p ->> 'approved_as'), '') is null or nullif(trim(p ->> 'approval_ref'), '') is null or nullif(p ->> 'approved_on', '') is null) then raise exception 'Enter the profession, the day and the paper of the person who signed'; end if;
  if v_id is null then
    insert into cst.reg_source (module, jurisdiction, authority, regulation, says) values (p ->> 'module', upper(p ->> 'jurisdiction'), trim(p ->> 'authority'), trim(p ->> 'regulation'), trim(p ->> 'says')) returning id into v_id;
  else
    select * into s from cst.reg_source x where x.id = v_id for update;
    if s.id is null then raise exception 'Source not found'; end if;
    if s.verified_on is not null and v_why is null then raise exception 'This source was confirmed. Enter why it changes.'; end if;
  end if;
  perform set_config('app.source_why', coalesce(v_why, ''), true);
  update cst.reg_source set module = p ->> 'module', jurisdiction = upper(p ->> 'jurisdiction'), authority = trim(p ->> 'authority'), regulation = trim(p ->> 'regulation'), article = nullif(trim(p ->> 'article'), ''),
    says = trim(p ->> 'says'), url = nullif(trim(p ->> 'url'), ''), effective_from = nullif(p ->> 'effective_from', '')::date, effective_to = nullif(p ->> 'effective_to', '')::date,
    evidence = coalesce(nullif(p ->> 'evidence', ''), 'NONE'), review_on = nullif(p ->> 'review_on', '')::date, note = nullif(trim(p ->> 'note'), ''),
    official_title = nullif(trim(p ->> 'official_title'), ''), source_document = nullif(trim(p ->> 'source_document'), ''), published_on = nullif(p ->> 'published_on', '')::date,
    organization_type = nullif(trim(p ->> 'organization_type'), ''), regime = nullif(trim(p ->> 'regime'), ''), product_category = nullif(trim(p ->> 'product_category'), ''),
    basis = nullif(trim(p ->> 'basis'), ''), formula = nullif(trim(p ->> 'formula'), ''), rate = nullif(trim(p ->> 'rate'), ''), exceptions = nullif(trim(p ->> 'exceptions'), ''), date_convention = nullif(trim(p ->> 'date_convention'), ''),
    stated = nullif(p ->> 'stated', ''), approved_name = v_sign, approved_as = case when v_sign is not null then trim(p ->> 'approved_as') end, approval_ref = case when v_sign is not null then trim(p ->> 'approval_ref') end,
    approved_on = case when v_sign is not null then (p ->> 'approved_on')::date end,
    verified_on = case when v_ok then coalesce(verified_on, current_date) end, verified_by = case when v_ok then coalesce(verified_by, auth.uid()) end, updated_at = now() where id = v_id;
  perform set_config('app.source_why', '', true);
  return v_id;
end $$;

select pg_temp.splice('public.fn_rcv_home()', $a$to_jsonb(s) - 'created_at' - 'updated_at' - 'verified_by' order by$a$, $b$to_jsonb(s) - 'created_at' - 'updated_at' - 'verified_by' || jsonb_build_object('status', cst.fn_source_status(s), 'versions',
      coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'day', v.changed_at::date, 'why', v.why, 'was', v.was) order by v.id desc) from cst.reg_source_version v where v.source_id = s.id), '[]')) order by$b$);
select pg_temp.splice('public.fn_rcv_home()', $a$from cst.reg_source s), '[]')$a$, $b$from cst.reg_source s), '[]'), 'gaps', coalesce((select jsonb_agg(to_jsonb(g) - 'created_at' - 'updated_at' order by g.status = 'CLOSED', g.priority, g.module, g.what) from cst.evidence_gap g), '[]')$b$);

-- 5. Who reads and who writes -------------------------------------------------------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['cst.reg_source_version', 'cst.evidence_gap'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy managers_read on %s for select to authenticated using ((select public.fn_is_manager()))', t);
  end loop;
end $$;
select audit.fn_attach('cst.evidence_gap'::regclass, '{}');
create trigger reg_source_version_append_only before update or delete on cst.reg_source_version for each row execute function audit.trg_append_only();
revoke all on function public.fn_evidence_gap_save(jsonb) from public, anon;
grant execute on function public.fn_evidence_gap_save(jsonb) to authenticated;
revoke all on function cst.fn_source_status(cst.reg_source), cst.trg_reg_source_version() from public, anon, authenticated;

select public.fn_app_change_note('Customs', 'LEGAL SOURCES on GUARANTEES & CLAIMS (/customs/claims) shows one status for each source: unverified, source located, under review, verified against official source, professionally approved, superseded, expired or disputed. A portal admin also enters the official title, the document, the day of publication, for whom the rule counts, its basis, formula, rate, exceptions and how days count. Every earlier version stays, a confirmed source changes with a reason only, and MISSING EVIDENCE lists what an authority still has to say.');
