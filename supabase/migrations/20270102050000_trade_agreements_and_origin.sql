set local lock_timeout = '3s';
-- Trade agreements and proof of origin: short names, change of tariff heading, questions with an answer, checks by the authority,
-- marks on a certificate, one list of agreements for imports and exports, and the page of the qualified zones (docs/adr/0105).

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %: %', p_fn, left(p_old, 60); end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. The agreements ------------------------------------------------------------------------------------------------------------------------

alter table goods_services.origin_scheme
  add column short_code text unique check (short_code ~ '^[A-Z]{2,10}$'),
  add column duty_free boolean,
  add column third_party_invoice boolean,
  add column triangular_trade boolean,
  add column issued_afterwards boolean;
comment on column goods_services.origin_scheme.short_code is 'The short name on screen. The code of the agreement stays in the database, so older checks keep their result.';
comment on column goods_services.origin_scheme.duty_free is 'True when the estimate of an import line counts no customs duty under this agreement. Empty: not confirmed, the normal duty is counted.';
comment on column goods_services.origin_scheme.third_party_invoice is 'Does the agreement accept an invoice of a company in another country? Empty: not confirmed.';
comment on column goods_services.origin_scheme.triangular_trade is 'Does the agreement accept goods that are sold through a third country? Empty: not confirmed.';
comment on column goods_services.origin_scheme.issued_afterwards is 'Does the agreement accept a certificate that is issued after the export? Empty: not confirmed.';

insert into cst.reg_source (module, jurisdiction, authority, regulation, says, url, evidence)
  select 'COO', c.cnt_code, 'United Kingdom and Egypt', 'UK-Egypt Association Agreement, Treaty Series No. 61 (2024)', 'The agreement between the United Kingdom and Egypt. Its rules of origin are not entered in the app yet.',
    'https://assets.publishing.service.gov.uk/media/66c7638807733cc4df618228/TS_61.2024_UK_Egypt_Agreement_Association.pdf', 'OFFICIAL' from md.cnt c where c.cnt_code = 'EG';
insert into goods_services.origin_scheme (scheme_code, name_ar, name_en, value_basis, input_valuation, source_id) values
  ('UK-EG', 'اتفاقية الشراكة بين المملكة المتحدة ومصر', 'UK-Egypt Association Agreement', 'EX_WORKS', 'CUSTOMS_VALUE', (select s.id from cst.reg_source s where s.regulation = 'UK-Egypt Association Agreement, Treaty Series No. 61 (2024)')),
  ('BILATERAL', 'اتفاقيات ثنائية أخرى', 'Other bilateral agreement', 'EX_WORKS', 'CUSTOMS_VALUE', null);
insert into goods_services.origin_group_country (scheme_code, group_code, country_code, cumulation, effective_from)
  select 'UK-EG', 'ORIGINATING', c.cnt_code, 'BILATERAL', '2021-01-01' from md.cnt c where c.cnt_code in ('EG', 'GB');

update goods_services.origin_scheme s set short_code = v.short, duty_free = v.free from (values
    ('EU-EG-PEM', 'EU', true), ('EFTA-EG-PEM', 'EFTA', true), ('TR-EG-PEM', 'TUR', true), ('UK-EG', 'UK', null), ('AGADIR-PEM', 'AGD', true), ('GAFTA', 'GAFTA', true), ('COMESA', 'COMESA', true),
    ('AFCFTA', 'AFCFTA', null), ('MERCOSUR-EG', 'MERCOSUR', null), ('QIZ-US', 'QIZ', null), ('BILATERAL', 'BIL', null), ('NON-PREFERENTIAL', 'NPO', null)) v (code, short, free)
  where s.scheme_code = v.code;

-- 2. Change of tariff heading --------------------------------------------------------------------------------------------------------------

alter table goods_services.origin_rule add column hs_digits smallint check (hs_digits in (2, 4, 6)), add check (hs_digits is null or measure = 'MAX_PCT' and group_code = 'NON_ORIGINATING');
comment on column goods_services.origin_rule.hs_digits is 'Foreign material counts against the limit only when the first 2, 4 or 6 digits of its HS code are those of the goods: a change of chapter, heading or subheading is enough for the rest. Empty: all foreign material counts.';
update goods_services.origin_rule set hs_digits = 4 where scheme_code = 'AFCFTA' and measure = 'MAX_PCT' and group_code = 'NON_ORIGINATING' and input_hs_prefixes is null and requirement = 'Manufacture from materials of any heading other than that of the goods';
select pg_temp.patch('goods_services.origin_check', 'r.input_hs_prefixes, r.protocol_version', 'coalesce(r.input_hs_prefixes, case when r.hs_digits is not null then array[left(v_hs, r.hs_digits)] end), r.protocol_version');

-- a rule can look at the heading, and an agreement without any rule can get its first one
select pg_temp.patch('public.fn_coo_rule_save', $a$  if o.scheme_code is null then raise exception 'Rule not found'; end if;$a$, $b$  if nullif(k ->> 'rule_code', '') is null and exists (select 1 from goods_services.origin_scheme s where s.scheme_code = k ->> 'scheme_code') then
    o.scheme_code := k ->> 'scheme_code'; o.group_code := 'NON_ORIGINATING'; o.measure := 'MAX_PCT'; o.basis := 'VALUE'; o.rule_set := 'A'; v_copy := true;
  end if;
  if o.scheme_code is null then raise exception 'Rule not found'; end if;$b$);
select pg_temp.patch('public.fn_coo_rule_save', $a$n.source := nullif(trim(p ->> 'source'), '');$a$, $b$n.hs_digits := nullif(p ->> 'hs_digits', '')::smallint; n.source := nullif(trim(p ->> 'source'), '');$b$);
select pg_temp.patch('public.fn_coo_rule_save', $a$  if n.source is null then$a$, $b$  if n.hs_digits is not null and not (n.measure = 'MAX_PCT' and n.group_code = 'NON_ORIGINATING') then raise exception 'Only a limit for foreign material can look at the HS code of the material'; end if;
  if n.source is null then$b$);
select pg_temp.patch('public.fn_coo_rule_save', 'condition = n.condition, source = n.source', 'condition = n.condition, hs_digits = n.hs_digits, source = n.source');

-- 3. Questions about a proof, answered by a person -----------------------------------------------------------------------------------------

create table cst.origin_answer (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), proof_id uuid not null references cst.origin_proof (id) on delete cascade,
  topic text not null check (topic in ('WHOLLY_OBTAINED', 'PROCESSING', 'ENOUGH_WORK', 'DIRECT_TRANSPORT')), answer text not null check (answer in ('YES', 'NO', 'OPEN')), paper text check (length(paper) <= 200), note text check (length(note) <= 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), check (answer <> 'YES' or paper is not null), check (answer = 'YES' or note is not null));
create index on cst.origin_answer (proof_id, topic, id desc);
create index on cst.origin_answer (tenant_id);
comment on table cst.origin_answer is '[Questions about a proof of origin|Customs|id|topic,answer,paper] Wholly obtained, specific processing, enough work and direct transport: a person answers with a paper. The newest answer counts; the older ones stay.';

-- 4. The authority checks a proof ----------------------------------------------------------------------------------------------------------

create table cst.origin_verification (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), proof_id uuid not null references cst.origin_proof (id) on delete cascade,
  asked_on date not null, asked_by text not null check (length(btrim(asked_by)) between 1 and 200), reference text not null check (length(btrim(reference)) between 1 and 200), last_day date check (last_day >= asked_on), note text check (length(note) <= 2000),
  answered_on date check (answered_on >= asked_on), answer text check (answer in ('CONFIRMED', 'NOT_CONFIRMED')), answer_ref text check (length(btrim(answer_ref)) between 1 and 200), answer_note text check (length(answer_note) <= 2000), created_by uuid default auth.uid(), answered_by uuid, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), check (num_nonnulls(answered_on, answer, answer_ref) in (0, 3)));
create unique index on cst.origin_verification (proof_id) where answered_on is null;
create index on cst.origin_verification (proof_id, asked_on desc);
create index on cst.origin_verification (tenant_id, last_day) where answered_on is null;
comment on table cst.origin_verification is '[Checks of a proof of origin|Customs|id|asked_on,asked_by,reference,last_day,answer] An authority asks about a proof of origin: who asked, the last day for the answer, and the answer. A proof that is not confirmed is suspended.';

-- 5. Marks on a certificate ----------------------------------------------------------------------------------------------------------------

alter table cst.origin_proof
  add column third_party_invoice boolean not null default false,
  add column third_party text check (length(third_party) <= 200),
  add column triangular_trade boolean not null default false,
  add column issued_afterwards boolean not null default false;
comment on column cst.origin_proof.third_party is 'The company that wrote the invoice, when it is not the exporter.';

-- 6. The qualified zones -------------------------------------------------------------------------------------------------------------------

create table cst.qiz_product (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), item_code text not null check (length(item_code) between 1 and 60), basis text not null check (length(btrim(basis)) between 1 and 500),
  valid_from date not null, valid_to date check (valid_to >= valid_from), note text check (length(note) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (tenant_id, item_code));
comment on table cst.qiz_product is '[Eligible products of qualified zones|Customs|id|item_code,basis,valid_from,valid_to] The products that may go to the United States under the qualified zones, why, and on which days.';
create table cst.qiz_address (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), facility_id uuid not null references cst.qiz_facility (id) on delete cascade, address text not null check (length(btrim(address)) between 1 and 300),
  approval_ref text not null check (length(btrim(approval_ref)) between 1 and 200), approved_on date not null, ended_on date check (ended_on >= approved_on), note text check (length(note) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index on cst.qiz_address (facility_id, lower(btrim(address)));
create index on cst.qiz_address (tenant_id);
comment on table cst.qiz_address is '[Production addresses of qualified zones|Customs|id|address,approval_ref,approved_on,ended_on] The addresses where a factory of a qualified zone is approved to produce.';
alter table cst.qiz_entry
  add column item_code text check (length(item_code) between 1 and 60),
  add column address_id uuid references cst.qiz_address (id),
  add column maker_ref text check (length(maker_ref) <= 200),
  add column maker_on date,
  add check (kind = 'EXPORT' or num_nonnulls(item_code, address_id, maker_ref, maker_on) = 0);
create index on cst.qiz_entry (address_id);
comment on column cst.qiz_entry.maker_ref is 'The declaration of the manufacturer for this export.';
create table cst.qiz_invoice (entry_id uuid not null references cst.qiz_entry (id) on delete cascade, step smallint not null check (step between 1 and 20), tenant_id uuid not null references core.organizations (organization_id), seller text not null check (length(btrim(seller)) between 1 and 200),
  buyer text not null check (length(btrim(buyer)) between 1 and 200), invoice_no text not null check (length(btrim(invoice_no)) between 1 and 200), day date not null, amount numeric(18, 2) not null check (amount > 0), currency text not null, created_by uuid default auth.uid(), created_at timestamptz not null default now(), primary key (entry_id, step));
create index on cst.qiz_invoice (tenant_id);
comment on table cst.qiz_invoice is '[Invoices of a qualified zone export|Customs|step|seller,buyer,invoice_no,day,amount,currency] The invoices from the factory to the importer, one after the other. The buyer of one is the seller of the next.';
alter table cst.qiz_rule add column method text not null default 'ALL' check (method in ('ALL', 'EXPORT_VALUE', 'PRODUCTION_COST'));
comment on column cst.qiz_rule.method is 'ALL: a share of the export value, for every period. EXPORT_VALUE: the same, only for periods worked out by export value. PRODUCTION_COST: a share of the cost of production, only for periods worked out by it.';
alter table cst.qiz_period
  add column method text not null default 'EXPORT_VALUE' check (method in ('EXPORT_VALUE', 'PRODUCTION_COST')),
  add column production_cost numeric(18, 2) check (production_cost > 0),
  add column production_cost_ref text check (length(production_cost_ref) <= 200);
comment on column cst.qiz_period.production_cost is 'The whole cost of production of the exports of this period, without profit, in the currency of the period.';

do $$
declare t text;
begin
  foreach t in array '{origin_answer,origin_verification,qiz_product,qiz_address,qiz_invoice}'::text[] loop
    t := 'cst.' || t;
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(t::regclass);
  end loop;
end $$;
select ops.fn_text_fields_add(array['cst.origin_answer|tenant_id|note', 'cst.origin_verification|tenant_id|note,answer_note', 'cst.qiz_product|tenant_id|basis,note', 'cst.qiz_address|tenant_id|note']);

-- 7. How a proof stands --------------------------------------------------------------------------------------------------------------------

create function cst.fn_origin_answers(p_proof uuid) returns table (topic text, answer text, paper text, note text, answered_on date, by_name text) language sql stable set search_path to '' as $$
  select distinct on (a.topic) a.topic, a.answer, a.paper, a.note, a.created_at::date, (select u.full_name from public.users u where u.id = a.created_by) from cst.origin_answer a where a.proof_id = p_proof order by a.topic, a.id desc
$$;
-- goods that are wholly obtained need no rule; a clear no to one of the other questions ends the matter
create function cst.fn_origin_said(p_proof uuid) returns text[] language sql stable set search_path to '' as $$
  select array_remove(array[case when bool_or(a.answer = 'NO' and a.topic <> 'WHOLLY_OBTAINED') then 'NO' end, case when bool_or(a.answer = 'OPEN') then 'OPEN' end, case when bool_or(a.answer = 'YES' and a.topic = 'WHOLLY_OBTAINED') then 'WHOLLY' end], null) from cst.fn_origin_answers(p_proof) a
$$;
-- the marks of a certificate against its agreement: true when one of them is refused, or when one of them is not confirmed
create function cst.fn_origin_mark(p_proof uuid, p_refused boolean) returns boolean language sql stable set search_path to '' as $$
  select coalesce(bool_or(m.marked and case when p_refused then m.allowed is false else m.allowed is null end), false) from cst.origin_proof p join goods_services.origin_scheme s on s.scheme_code = p.scheme_code
    cross join lateral (values (p.third_party_invoice, s.third_party_invoice), (p.triangular_trade, s.triangular_trade), (p.issued_afterwards, s.issued_afterwards)) m (marked, allowed) where p.id = p_proof
$$;

create or replace function cst.fn_proof_state(p_id uuid) returns text language sql stable set search_path to '' as $$
  select case when p.status in ('SUSPENDED', 'REVOKED', 'REPLACED') then p.status
    when p.valid_until < public.fn_today() then 'EXPIRED'
    when p.status = 'DRAFT' then 'UNDER_REVIEW'
    when 'NO' = any (q.said) or cst.fn_origin_mark(p.id, true) then 'NOT_QUALIFIED'
    when p.direction = 'RECEIVED' or p.scheme_code is null then case when p.verified_ref is null or 'OPEN' = any (q.said) or cst.fn_origin_mark(p.id, false) then 'CONDITIONAL' else 'QUALIFIED' end
    when exists (select 1 from cst.origin_proof_line l left join goods_services.origin_determination d on d.organization_uid = core.tenant_org(p.tenant_id) and d.id = l.determination_id
      where l.proof_id = p.id and (d.qualifies is not true and not 'WHOLLY' = any (q.said) or exists (select 1 from goods_services.export_consumption r where r.organization_uid = core.tenant_org(p.tenant_id) and r.reverses_id = l.consumption_id))) then 'NOT_QUALIFIED'
    when not 'WHOLLY' = any (q.said) and exists (select 1 from cst.origin_proof_line l join goods_services.origin_determination d on d.organization_uid = core.tenant_org(p.tenant_id) and d.id = l.determination_id
      where l.proof_id = p.id and cst.fn_origin_word(d.qualifies, d.rules, 0) = 'CONDITIONAL') then 'CONDITIONAL'
    when 'OPEN' = any (q.said) or cst.fn_origin_mark(p.id, false) or cst.fn_scheme_waits(p.scheme_code) then 'CONDITIONAL'
    else 'QUALIFIED' end
  from cst.origin_proof p cross join lateral (select cst.fn_origin_said(p.id) as said) q where p.id = p_id
$$;

-- an agreement counts without a condition only when its text was confirmed: one that names no source is not confirmed either
create or replace function cst.fn_scheme_waits(p_scheme text) returns boolean language sql stable set search_path to '' as $$
  select exists (select 1 from goods_services.origin_scheme o left join cst.reg_source s on s.id = o.source_id where o.scheme_code = p_scheme and s.verified_on is null and (o.source_id is not null or o.short_code <> 'NPO'))
$$;

-- a draft under an agreement without a rule can be written down; it waits for a rule or for the answer that the goods are wholly obtained
select pg_temp.patch('public.fn_coo_proof_save', $a$        v_check := public.fn_cmp_origin_check(v_t, e.consumption_id, v_scheme, nullif(x ->> 'ex_works', '')::numeric, true, v_no);
        v_det := (v_check ->> 'determination_id')::bigint;$a$, $b$        begin
          v_check := public.fn_cmp_origin_check(v_t, e.consumption_id, v_scheme, nullif(x ->> 'ex_works', '')::numeric, true, v_no);
          v_det := (v_check ->> 'determination_id')::bigint;
        exception when no_data_found then v_det := null; end;$b$);
select pg_temp.patch('public.fn_coo_proof_save', $a$  if v_no is null then raise exception 'Enter the number of the proof'; end if;$a$, $b$  if v_no is null then raise exception 'Enter the number of the proof'; end if;
  if v_scheme is not null and not exists (select 1 from goods_services.origin_scheme s where s.scheme_code = v_scheme) then raise exception 'Choose the agreement from the list'; end if;
  if coalesce((p ->> 'third_party_invoice')::boolean, false) and nullif(trim(p ->> 'third_party'), '') is null then raise exception 'Enter the company that wrote the invoice'; end if;$b$);
select pg_temp.patch('public.fn_coo_proof_save', $a$replaces_id = v_old, note =$a$, $b$replaces_id = v_old, third_party_invoice = coalesce((p ->> 'third_party_invoice')::boolean, false), triangular_trade = coalesce((p ->> 'triangular_trade')::boolean, false), issued_afterwards = coalesce((p ->> 'issued_afterwards')::boolean, false),
    third_party = case when (p ->> 'third_party_invoice')::boolean then nullif(trim(p ->> 'third_party'), '') end, note =$b$);

select pg_temp.patch('public.fn_coo_proof_step', $a$    if c.direction = 'ISSUED' and c.scheme_code is not null and exists$a$, $b$    if 'NO' = any (cst.fn_origin_said(c.id)) then raise exception 'A question about this proof is answered with no'; end if;
    if cst.fn_origin_mark(c.id, true) then raise exception 'This agreement does not accept a mark of this certificate: an invoice of another company, a sale through a third country, or an issue after the export'; end if;
    if c.direction = 'ISSUED' and c.scheme_code is not null and not 'WHOLLY' = any (cst.fn_origin_said(c.id)) and exists (select 1 from cst.origin_proof_line l where l.proof_id = c.id and l.determination_id is null) then
      raise exception 'This agreement has no rule for these goods yet. They qualify only when a person answers that they are wholly obtained.'; end if;
    if c.direction = 'ISSUED' and c.scheme_code is not null and exists$b$);
select pg_temp.patch('public.fn_coo_proof_step', $a$(d.qualifies is not true or exists (select 1 from goods_services.export_consumption r where r.organization_uid = d.organization_uid and r.reverses_id = l.consumption_id))$a$,
  $b$(d.qualifies is not true and not 'WHOLLY' = any (cst.fn_origin_said(c.id)) or exists (select 1 from goods_services.export_consumption r where r.organization_uid = core.tenant_org(v_t) and r.reverses_id = l.consumption_id))$b$);
select pg_temp.patch('public.fn_coo_proof_step', $a$  if act = 'CONFIRM' then
    perform$a$, $b$  if act = 'RESUME' and (select v.answer from cst.origin_verification v where v.proof_id = c.id and v.answer is not null order by v.answered_on desc, v.updated_at desc limit 1) = 'NOT_CONFIRMED' then
    raise exception 'The authority did not confirm this proof. Write down a new check with its answer first.'; end if;
  if act = 'CONFIRM' then
    perform$b$);

create function public.fn_coo_answer_save(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ORIGIN', 'PREPARE', 'COO'); v_id uuid := nullif(p ->> 'proof_id', '')::uuid; v_answer text := p ->> 'answer'; v_paper text := nullif(trim(p ->> 'paper'), ''); v_note text := nullif(trim(p ->> 'note'), ''); c cst.origin_proof;
begin
  perform public.fn_need_module('COO');
  select * into c from cst.origin_proof where id = v_id and tenant_id = v_t for update;
  if c.id is null then raise exception 'Proof not found'; end if;
  if c.status in ('REVOKED', 'REPLACED') then raise exception 'This proof has ended'; end if;
  if coalesce(p ->> 'topic', '') not in ('WHOLLY_OBTAINED', 'PROCESSING', 'ENOUGH_WORK', 'DIRECT_TRANSPORT') then raise exception 'Choose the question'; end if;
  if coalesce(v_answer, '') not in ('YES', 'NO', 'OPEN') then raise exception 'Choose the answer'; end if;
  if v_answer = 'YES' and v_paper is null then raise exception 'Enter the paper that shows it'; end if;
  if v_answer <> 'YES' and v_note is null then raise exception 'Enter the reason'; end if;
  insert into cst.origin_answer (tenant_id, proof_id, topic, answer, paper, note) values (v_t, v_id, p ->> 'topic', v_answer, v_paper, v_note);
  -- a draft is prepared by whoever answers: another person confirms it
  if c.status = 'DRAFT' then update cst.origin_proof set prepared_by = auth.uid(), updated_at = now() where id = v_id; end if;
end $$;

create function public.fn_coo_check_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ORIGIN', 'PREPARE', 'COO'); v_id uuid := nullif(p ->> 'id', '')::uuid; v_by text := nullif(trim(p ->> 'asked_by'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); v_on date := nullif(p ->> 'asked_on', '')::date; v_last date := nullif(p ->> 'last_day', '')::date; c cst.origin_proof;
begin
  perform public.fn_need_module('COO');
  select * into c from cst.origin_proof where id = nullif(p ->> 'proof_id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Proof not found'; end if;
  if c.status not in ('CONFIRMED', 'SUSPENDED') then raise exception 'Only a confirmed or suspended proof is checked by an authority'; end if;
  if v_by is null then raise exception 'Enter who asked'; end if;
  if v_ref is null then raise exception 'Enter the number of the letter'; end if;
  if v_on is null or v_on > public.fn_today() then raise exception 'Enter the day of the letter, not in the future'; end if;
  if v_last < v_on then raise exception 'The last day is before the first day'; end if;
  if exists (select 1 from cst.origin_verification v where v.proof_id = c.id and v.answered_on is null and v.id is distinct from v_id) then raise exception 'A check of this proof is still open. Write down its answer first.'; end if;
  if v_id is null then
    insert into cst.origin_verification (tenant_id, proof_id, asked_on, asked_by, reference) values (v_t, c.id, v_on, v_by, v_ref) returning id into v_id;
  end if;
  update cst.origin_verification set asked_on = v_on, asked_by = v_by, reference = v_ref, last_day = v_last, note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id and proof_id = c.id and answered_on is null;
  if not found then raise exception 'This check has its answer already'; end if;
  return v_id;
end $$;

create function public.fn_coo_check_answer(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ORIGIN', ops.fn_step_level('VERIFY'), 'COO'); v cst.origin_verification; v_answer text := p ->> 'answer'; v_ref text := nullif(trim(p ->> 'answer_ref'), ''); v_on date := nullif(p ->> 'answered_on', '')::date; v_note text := nullif(trim(p ->> 'answer_note'), '');
begin
  perform public.fn_need_module('COO');
  select * into v from cst.origin_verification x where x.id = nullif(p ->> 'id', '')::uuid and x.tenant_id = v_t;
  if v.id is null then raise exception 'Check not found'; end if;
  perform 1 from cst.origin_proof o where o.id = v.proof_id for update;
  select * into v from cst.origin_verification x where x.id = v.id for update;
  if v.answered_on is not null then raise exception 'This check has its answer already'; end if;
  if coalesce(v_answer, '') not in ('CONFIRMED', 'NOT_CONFIRMED') then raise exception 'Choose the answer'; end if;
  if v_ref is null then raise exception 'Enter the reference of the answer of the authority'; end if;
  if v_on is null or v_on > public.fn_today() or v_on < v.asked_on then raise exception 'Enter the day of the answer, not before the letter and not in the future'; end if;
  if v_answer = 'NOT_CONFIRMED' and v_note is null then raise exception 'Enter the reason'; end if;
  update cst.origin_verification set answer = v_answer, answer_ref = v_ref, answered_on = v_on, answer_note = v_note, answered_by = auth.uid(), updated_at = now() where id = v.id;
  if v_answer = 'CONFIRMED' then
    update cst.origin_proof set verified_ref = v_ref, updated_at = now() where id = v.proof_id;
  else
    update cst.origin_proof set verified_ref = null, status = case when status = 'CONFIRMED' then 'SUSPENDED' else status end, reason = v_note, updated_at = now() where id = v.proof_id;
  end if;
end $$;

create function public.fn_coo_agreement_save(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform public.fn_need_module('COO');
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the rules of the agreements' using errcode = '42501'; end if;
  perform 1 from goods_services.origin_scheme s where s.scheme_code = p ->> 'scheme_code' for update;
  if not found then raise exception 'Choose the agreement from the list'; end if;
  if p ->> 'scheme_code' = 'NON-PREFERENTIAL' then raise exception 'This is not an agreement: it has no marks'; end if;
  update goods_services.origin_scheme set third_party_invoice = nullif(p ->> 'third_party_invoice', '')::boolean, triangular_trade = nullif(p ->> 'triangular_trade', '')::boolean, issued_afterwards = nullif(p ->> 'issued_afterwards', '')::boolean where scheme_code = p ->> 'scheme_code';
end $$;

select pg_temp.patch('public.fn_coo_home', $a$jsonb_build_object('scheme_code', s.scheme_code, 'name', coalesce(s.name_en, s.name_ar)) order by s.scheme_code)$a$,
  $b$jsonb_build_object('scheme_code', s.scheme_code, 'short', s.short_code, 'name', coalesce(s.name_en, s.name_ar), 'marks', jsonb_build_object('third_party_invoice', s.third_party_invoice, 'triangular_trade', s.triangular_trade, 'issued_afterwards', s.issued_afterwards)) order by coalesce(s.short_code, s.scheme_code))$b$);
select pg_temp.patch('public.fn_coo_home', $a$        'lines', coalesce((select$a$, $b$        'answers', coalesce((select jsonb_agg(to_jsonb(a)) from cst.fn_origin_answers(p.id) a), '[]'),
        'checks', coalesce((select jsonb_agg(to_jsonb(v) - 'tenant_id' - 'proof_id' - 'created_by' - 'answered_by' - 'created_at' - 'updated_at' order by v.asked_on desc, v.created_at desc) from cst.origin_verification v where v.proof_id = p.id), '[]'),
        'lines', coalesce((select$b$);
select pg_temp.patch('public.fn_coo_compare', $a$select o.scheme_code, coalesce(o.name_en, o.name_ar) as name,$a$, $b$select o.scheme_code, o.short_code, coalesce(o.name_en, o.name_ar) as name,$b$);
select pg_temp.patch('public.fn_coo_compare', $a$order by o.scheme_code loop$a$, $b$order by coalesce(o.short_code, o.scheme_code) loop$b$);
select pg_temp.patch('public.fn_coo_compare', $a$jsonb_build_object('scheme_code', s.scheme_code, 'name', s.name,$a$, $b$jsonb_build_object('scheme_code', s.scheme_code, 'short', s.short_code, 'name', s.name,$b$);
select pg_temp.patch('public.fn_coo_rules', $a$jsonb_build_object('scheme_code', o.scheme_code, 'name',$a$, $b$jsonb_build_object('scheme_code', o.scheme_code, 'short', o.short_code, 'marks', jsonb_build_object('third_party_invoice', o.third_party_invoice, 'triangular_trade', o.triangular_trade, 'issued_afterwards', o.issued_afterwards), 'name',$b$);
select pg_temp.patch('public.fn_coo_rules', $a$order by o.scheme_code)
$a$, $b$order by coalesce(o.short_code, o.scheme_code))
$b$);

-- the last day of an open check, and the words of the last days that had none in the message
select pg_temp.patch('cst.fn_paper_days', $a$  union all select 'PERMIT', p.permit_no,$a$, $b$  union all select 'ORIGIN_CHECK', o.proof_no || ' · ' || v.reference, v.last_day from cst.origin_verification v join cst.origin_proof o on o.id = v.proof_id where v.tenant_id = p_tenant and v.answered_on is null and v.last_day is not null and public.fn_module_on(p_tenant, 'COO')
  union all select 'PERMIT', p.permit_no,$b$);
select pg_temp.patch('cst.fn_last_days_tell', $a$when 'LICENCE' then 'Licence of a zone ends'$a$, $b$when 'LICENCE' then 'Licence of a free zone ends'$b$);
select pg_temp.patch('cst.fn_last_days_tell', $a$when 'AUTHORIZATION' then 'Customs authorization ends' end)$a$, $b$when 'AUTHORIZATION' then 'Customs authorization ends' when 'ORIGIN_CHECK' then 'Check of a proof of origin: answer by' when 'EZ_LICENCE' then 'Licence of an economic zone ends'
      when 'ZONE_ENTRY' then 'Entry permit of a free zone ends' when 'EZ_ENTRY' then 'Entry permit of an economic zone ends' when 'ZONE_APPROVAL' then 'Approval of a free zone ends' when 'EZ_APPROVAL' then 'Approval of an economic zone ends'
      when 'ZONE_OUTSIDE' then 'Goods have to be back in the free zone' when 'EZ_OUTSIDE' then 'Goods have to be back in the economic zone' end)$b$);

-- 8. One list of agreements for imports and exports ----------------------------------------------------------------------------------------

alter table cst.declaration_line drop constraint declaration_line_preference_check;
comment on column cst.declaration_line.preference is 'NONE, or the agreement of goods_services.origin_scheme. Lines from before keep the short word they were written with.';
create function cst.trg_line_preference() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.preference not in ('NONE', 'EUR1', 'EUR_MED', 'AGADIR', 'COMESA', 'GAFTA', 'QIZ', 'MERCOSUR', 'OTHER') and not exists (select 1 from goods_services.origin_scheme s where s.scheme_code = new.preference and s.short_code <> 'NPO') then
    raise exception 'Choose the preference from the list of agreements'; end if;
  return new;
end $$;
create trigger trg_12_preference before insert or update of preference on cst.declaration_line for each row when (new.preference is distinct from 'NONE') execute function cst.trg_line_preference();
create function cst.fn_duty_free(p_preference text) returns boolean language sql stable security definer set search_path to '' as $$
  select p_preference in ('EUR1', 'EUR_MED', 'AGADIR', 'COMESA', 'GAFTA', 'QIZ') or exists (select 1 from goods_services.origin_scheme s where s.scheme_code = p_preference and s.duty_free)
$$;
select pg_temp.patch('cst.fn_estimate_taxes', $a$r.preference in ('EUR1','EUR_MED','AGADIR','COMESA','GAFTA','QIZ')$a$, $b$cst.fn_duty_free(r.preference)$b$);

-- 9. Qualified zones: products, addresses, cost of production, invoices, exceptions --------------------------------------------------------

select pg_temp.patch('public.fn_qiz_rule_save', $a$v_source uuid := nullif(p ->> 'source_id', '')::uuid;$a$, $b$v_source uuid := nullif(p ->> 'source_id', '')::uuid; v_method text := coalesce(nullif(p ->> 'method', ''), 'ALL');$b$);
select pg_temp.patch('public.fn_qiz_rule_save', $a$  if cardinality(v_counts) = 0 then$a$, $b$  if v_method not in ('ALL', 'EXPORT_VALUE', 'PRODUCTION_COST') then raise exception 'Choose what the share is taken of'; end if;
  if cardinality(v_counts) = 0 then$b$);
select pg_temp.patch('public.fn_qiz_rule_save', '(o.rule_code, o.counts, o.min_pct, o.effective_from) is distinct from (v_code, v_counts, v_pct, v_from)', '(o.rule_code, o.counts, o.min_pct, o.effective_from, o.method) is distinct from (v_code, v_counts, v_pct, v_from, v_method)');
select pg_temp.patch('public.fn_qiz_rule_save', 'effective_to = v_to, note =', 'effective_to = v_to, method = v_method, note =');

select pg_temp.patch('public.fn_qiz_period_save', $a$c cst.qiz_period;
begin$a$, $b$c cst.qiz_period; v_method text := coalesce(nullif(p ->> 'method', ''), 'EXPORT_VALUE'); v_cost numeric := nullif(p ->> 'production_cost', '')::numeric;
begin$b$);
select pg_temp.patch('public.fn_qiz_period_save', $a$  if exists (select 1 from cst.qiz_period x$a$, $b$  if v_method not in ('EXPORT_VALUE', 'PRODUCTION_COST') then raise exception 'Choose how the period is worked out'; end if;
  if v_cost <= 0 then raise exception 'Enter an amount above 0'; end if;
  if v_cost is not null and nullif(trim(p ->> 'production_cost_ref'), '') is null then raise exception 'Enter the paper that shows the cost of production'; end if;
  if exists (select 1 from cst.qiz_period x$b$);
select pg_temp.patch('public.fn_qiz_period_save', 'currency = v_cur, note =', $b$currency = v_cur, method = v_method, production_cost = case when v_method = 'PRODUCTION_COST' then v_cost end, production_cost_ref = case when v_method = 'PRODUCTION_COST' then nullif(trim(p ->> 'production_cost_ref'), '') end, note =$b$);

select pg_temp.patch('cst.fn_qiz_result', $a$select q.*, s.verified_on is not null as confirmed,$a$, $b$select q.*, case when q.method = 'PRODUCTION_COST' then p.production_cost else (select t.exports from t) end as base, s.verified_on is not null as confirmed,$b$);
select pg_temp.patch('cst.fn_qiz_result', 'from p join cst.qiz_rule q on q.effective_from', $b$from p join cst.qiz_rule q on q.method in ('ALL', p.method) and q.effective_from$b$);
select pg_temp.patch('cst.fn_qiz_result', $a$then 'NOT_ASSESSED' when r.counted * 100 >= r.min_pct * t.exports$a$, $b$then 'NOT_ASSESSED' when r.base is null then 'COST_MISSING' when r.counted * 100 >= r.min_pct * r.base$b$);
select pg_temp.patch('cst.fn_qiz_result', '(r.counted + r.open) * 100 >= r.min_pct * t.exports', '(r.counted + r.open) * 100 >= r.min_pct * r.base');
select pg_temp.patch('cst.fn_qiz_result', $a$'needed', round(w.min_pct * w.exports / 100, 2),$a$, $b$'method', w.method, 'base', round(w.base, 2), 'needed', round(w.min_pct * w.base / 100, 2),$b$);
select pg_temp.patch('cst.fn_qiz_result', $a$w.counted - w.min_pct * w.exports / 100, 2), 'share', case when w.exports > 0 then round(w.counted * 100 / w.exports, 4) end$a$, $b$w.counted - w.min_pct * w.base / 100, 2), 'share', case when w.base > 0 then round(w.counted * 100 / w.base, 4) end$b$);
select pg_temp.patch('cst.fn_qiz_result', $a$or not exists (select 1 from w) then 'NOT_ASSESSED' when t.outside > 0 then 'FACILITY'$a$, $b$or not exists (select 1 from w) or exists (select 1 from p where p.method = 'PRODUCTION_COST') and not exists (select 1 from w where w.method = 'PRODUCTION_COST') then 'NOT_ASSESSED' when t.outside > 0 then 'FACILITY' when exists (select 1 from w where w.state = 'COST_MISSING') then 'COST_MISSING'$b$);
select pg_temp.patch('cst.fn_tower_counts', $a$in ('NOT_MET', 'EVIDENCE_MISSING', 'FACILITY')$a$, $b$in ('NOT_MET', 'EVIDENCE_MISSING', 'FACILITY', 'COST_MISSING')$b$);

-- the invoices hang together: the buyer of one sells the next, and the last buyer is the importer
create function cst.fn_qiz_chain_holds(p_entry uuid) returns boolean language sql stable set search_path to '' as $$
  select count(*) > 1 and coalesce(bool_and(i.next_seller is null or lower(btrim(i.buyer)) = lower(btrim(i.next_seller))), false)
    and coalesce((select lower(btrim(l.buyer)) = lower(btrim(e.importer)) from cst.qiz_entry e, cst.qiz_invoice l where e.id = p_entry and l.entry_id = p_entry and e.importer is not null order by l.step desc limit 1), true)
  from (select x.buyer, lead(x.seller) over (order by x.step) as next_seller from cst.qiz_invoice x where x.entry_id = p_entry) i
$$;
-- what the file of an export still lacks; none of it decides about the shares
create function cst.fn_qiz_missing(p_entry uuid) returns text[] language sql stable set search_path to '' as $$
  select array_remove(array[case when e.transport_ref is null then 'TRANSPORT' end, case when e.direct_shipment is not true then 'DIRECT' end, case when e.intermediary is not null and e.sale_ref is null then 'SALE' end, case when e.importer is null then 'IMPORTER' end,
    case when e.maker_ref is null then 'MAKER' end,
    case when not exists (select 1 from cst.qiz_product p where p.tenant_id = e.tenant_id and p.item_code = e.item_code and e.day >= p.valid_from and (p.valid_to is null or e.day <= p.valid_to)) then 'PRODUCT' end,
    case when not exists (select 1 from cst.qiz_address a where a.id = e.address_id and e.day >= a.approved_on and (a.ended_on is null or e.day <= a.ended_on)) then 'ADDRESS' end,
    case when e.intermediary is not null and not cst.fn_qiz_chain_holds(e.id) then 'CHAIN' end,
    case when (select count(*) from (select distinct on (k.topic) k.answer from cst.qiz_check k where k.entry_id = e.id order by k.topic, k.id desc) q where q.answer = 'YES') < 5 then 'QUESTIONS' end], null)
  from cst.qiz_entry e where e.id = p_entry and e.kind = 'EXPORT'
$$;
select pg_temp.patch('public.fn_qiz_entries', $a$array_remove(array[case when e.transport_ref is null then 'TRANSPORT' end, case when e.direct_shipment is not true then 'DIRECT' end, case when e.intermediary is not null and e.sale_ref is null then 'SALE' end, case when e.importer is null then 'IMPORTER' end], null) end$a$,
  $b$cst.fn_qiz_missing(e.id) end, 'invoices', case when e.kind = 'EXPORT' then coalesce((select jsonb_agg(to_jsonb(i) - 'tenant_id' - 'entry_id' - 'created_by' - 'created_at' order by i.step) from cst.qiz_invoice i where i.entry_id = e.id), '[]') end$b$);
-- exports made before this release take the product of their declaration
update cst.qiz_entry e set item_code = l.item_code from cst.declaration_line l where l.id = e.declaration_line_id and e.kind = 'EXPORT' and l.item_code is not null;

select pg_temp.patch('public.fn_qiz_entry_save', $a$v_other text;
begin$a$, $b$v_other text; v_item text := nullif(trim(p ->> 'item_code'), ''); v_address uuid := nullif(p ->> 'address_id', '')::uuid;
begin$b$);
select pg_temp.patch('public.fn_qiz_entry_save', $a$  if v_id is null then$a$, $b$  if v_item is null and v_line is not null then select l.item_code into v_item from cst.declaration_line l where l.id = v_line; end if;
  if v_kind = 'EXPORT' and v_item is not null and not exists (select 1 from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = v_item) then raise exception 'Choose the product from Goods & Services'; end if;
  if v_kind = 'EXPORT' and v_address is not null and not exists (select 1 from cst.qiz_address a where a.id = v_address and a.tenant_id = v_t and a.facility_id = c.facility_id) then raise exception 'Choose an approved address of this factory'; end if;
  if v_id is null then$b$);
select pg_temp.patch('public.fn_qiz_entry_save', $a$    update cst.qiz_entry set intermediary =$a$, $b$    update cst.qiz_entry set item_code = v_item, address_id = v_address, maker_ref = nullif(trim(p ->> 'maker_ref'), ''), maker_on = nullif(p ->> 'maker_on', '')::date, intermediary =$b$);

create function public.fn_qiz_product_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ORIGIN', 'PREPARE', 'QIZ'); v_id uuid := nullif(p ->> 'id', '')::uuid; v_item text := nullif(trim(p ->> 'item_code'), ''); v_basis text := nullif(trim(p ->> 'basis'), ''); v_from date := nullif(p ->> 'valid_from', '')::date; v_to date := nullif(p ->> 'valid_to', '')::date;
begin
  perform public.fn_need_module('QIZ');
  if v_item is null or not exists (select 1 from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = v_item) then raise exception 'Choose the product from Goods & Services'; end if;
  if v_basis is null then raise exception 'Enter why this product is eligible'; end if;
  if v_from is null then raise exception 'Enter the first day'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  if exists (select 1 from cst.qiz_product x where x.tenant_id = v_t and x.item_code = v_item and x.id is distinct from v_id) then raise exception 'This product is already in the list'; end if;
  if v_id is null then insert into cst.qiz_product (tenant_id, item_code, basis, valid_from) values (v_t, v_item, v_basis, v_from) returning id into v_id; end if;
  update cst.qiz_product set item_code = v_item, basis = v_basis, valid_from = v_from, valid_to = v_to, note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id and tenant_id = v_t;
  if not found then raise exception 'Product not found'; end if;
  return v_id;
end $$;

create function public.fn_qiz_address_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ORIGIN', 'PREPARE', 'QIZ'); v_id uuid := nullif(p ->> 'id', '')::uuid; v_f uuid := nullif(p ->> 'facility_id', '')::uuid; v_address text := nullif(trim(p ->> 'address'), ''); v_ref text := nullif(trim(p ->> 'approval_ref'), ''); v_from date := nullif(p ->> 'approved_on', '')::date; v_to date := nullif(p ->> 'ended_on', '')::date;
begin
  perform public.fn_need_module('QIZ');
  perform 1 from cst.qiz_facility f where f.id = v_f and f.tenant_id = v_t for update;
  if not found then raise exception 'Choose a factory'; end if;
  if v_address is null then raise exception 'Enter the address'; end if;
  if v_ref is null then raise exception 'Enter the number of the approval'; end if;
  if v_from is null then raise exception 'Enter the day of the approval'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  if exists (select 1 from cst.qiz_address x where x.facility_id = v_f and lower(btrim(x.address)) = lower(v_address) and x.id is distinct from v_id) then raise exception 'This address is already in the list'; end if;
  if v_id is null then insert into cst.qiz_address (tenant_id, facility_id, address, approval_ref, approved_on) values (v_t, v_f, v_address, v_ref, v_from) returning id into v_id; end if;
  update cst.qiz_address set address = v_address, approval_ref = v_ref, approved_on = v_from, ended_on = v_to, note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id and facility_id = v_f;
  if not found then raise exception 'Address not found'; end if;
  return v_id;
end $$;

create function public.fn_qiz_invoices_save(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ORIGIN', 'PREPARE', 'QIZ'); v_entry uuid := nullif(p ->> 'entry_id', '')::uuid; e record; x jsonb; i int := 0;
begin
  perform public.fn_need_module('QIZ');
  select q.kind, c.status into e from cst.qiz_entry q join cst.qiz_period c on c.id = q.period_id where q.id = v_entry and q.tenant_id = v_t for update of q;
  if e.kind is null then raise exception 'Entry not found'; end if;
  if e.kind <> 'EXPORT' then raise exception 'Only an export has these invoices'; end if;
  if e.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  if jsonb_array_length(coalesce(p -> 'invoices', '[]')) > 20 then raise exception 'An export has at most 20 invoices'; end if;
  delete from cst.qiz_invoice where entry_id = v_entry;
  for x in select * from jsonb_array_elements(coalesce(p -> 'invoices', '[]')) loop
    i := i + 1;
    if nullif(trim(x ->> 'seller'), '') is null or nullif(trim(x ->> 'buyer'), '') is null then raise exception 'Line %: enter who sold and who bought', i; end if;
    if nullif(trim(x ->> 'invoice_no'), '') is null then raise exception 'Line %: enter the number of the invoice', i; end if;
    if nullif(x ->> 'day', '') is null then raise exception 'Line %: enter the day', i; end if;
    if coalesce(nullif(x ->> 'amount', '')::numeric, 0) <= 0 then raise exception 'Line %: enter an amount above 0', i; end if;
    if not exists (select 1 from md.cur c where c.cur_code = upper(trim(x ->> 'currency'))) then raise exception 'Line %: enter a currency, for example EGP', i; end if;
    insert into cst.qiz_invoice (entry_id, step, tenant_id, seller, buyer, invoice_no, day, amount, currency) values (v_entry, i, v_t, trim(x ->> 'seller'), trim(x ->> 'buyer'), trim(x ->> 'invoice_no'), (x ->> 'day')::date, (x ->> 'amount')::numeric, upper(trim(x ->> 'currency')));
  end loop;
end $$;

-- one list of what stands in the way, worked out from the open periods
create function cst.fn_qiz_exceptions(p_tenant uuid) returns jsonb language sql stable set search_path to '' as $$
  with p as (select c.id, c.facility_id, f.name as facility, c.first_day, c.last_day, cst.fn_qiz_result(c.id) ->> 'state' as state from cst.qiz_period c join cst.qiz_facility f on f.id = c.facility_id where c.tenant_id = p_tenant and c.status = 'OPEN'),
  x as (
    select p.*, 'PERIOD_' || p.state as kind, null::text as document_ref, null::date as day from p where p.state in ('NOT_MET', 'COST_MISSING')
    union all select p.*, 'FACILITY', e.document_ref, e.day from p join cst.qiz_entry e on e.period_id = p.id where e.kind = 'EXPORT' and cst.fn_qiz_facility_state(p.facility_id, e.day) <> 'QUALIFIED'
    union all select p.*, m.kind, e.document_ref, e.day from p join cst.qiz_entry e on e.period_id = p.id cross join lateral unnest(cst.fn_qiz_missing(e.id)) m (kind) where e.kind = 'EXPORT'
    union all select p.*, case when e.evidence_ref is null then 'NO_EVIDENCE' else 'EXPIRED' end, e.document_ref, e.day from p join cst.qiz_entry e on e.period_id = p.id where e.kind = 'INPUT' and e.content <> 'OTHER' and (e.evidence_ref is null or e.evidence_until < e.day)
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'period_id', x.id, 'facility', x.facility, 'first_day', x.first_day, 'last_day', x.last_day, 'document_ref', x.document_ref, 'day', x.day) order by x.last_day, x.facility, x.day nulls first, x.document_ref, x.kind), '[]') from x
$$;
select pg_temp.patch('public.fn_qiz_home', $a$    'rules', coalesce((select$a$, $b$    'products', coalesce((select jsonb_agg(to_jsonb(q) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' order by q.item_code) from cst.qiz_product q where q.tenant_id = v_t), '[]'),
    'addresses', coalesce((select jsonb_agg(to_jsonb(a) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' order by a.address) from cst.qiz_address a where a.tenant_id = v_t), '[]'),
    'exceptions', cst.fn_qiz_exceptions(v_t),
    'rules', coalesce((select$b$);
select pg_temp.patch('public.fn_qiz_home', $a$'currency', p.currency, 'status', p.status,$a$, $b$'currency', p.currency, 'method', p.method, 'production_cost', p.production_cost, 'production_cost_ref', p.production_cost_ref, 'status', p.status,$b$);

-- 10. The list of agreements for the lines of a declaration --------------------------------------------------------------------------------

do $$
declare v text := pg_get_functiondef('public.fn_cst_home'::regproc);
begin
  if strpos(v, $a$'invoice_lines',$a$) = 0 then raise exception 'The part to change is not in fn_cst_home'; end if;
  execute replace(v, $a$'invoice_lines',$a$, $b$'agreements', coalesce((select jsonb_agg(jsonb_build_object('code', s.scheme_code, 'short', s.short_code, 'name', coalesce(s.name_en, s.name_ar)) order by s.short_code) from goods_services.origin_scheme s where s.short_code <> 'NPO'), '[]'::jsonb),
    'invoice_lines',$b$);
end $$;

-- 11. Who may call what --------------------------------------------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('fn_coo_answer_save', 'fn_coo_check_save', 'fn_coo_check_answer', 'fn_coo_agreement_save', 'fn_qiz_product_save', 'fn_qiz_address_save', 'fn_qiz_invoices_save')
        or n.nspname = 'cst' and p.proname in ('fn_origin_answers', 'fn_origin_said', 'fn_origin_mark', 'trg_line_preference', 'fn_duty_free', 'fn_qiz_chain_holds', 'fn_qiz_missing', 'fn_qiz_exceptions') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' or r.proname = 'fn_duty_free' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'Trade agreements have short names and two new entries, UK and BIL, which are not confirmed yet. A rule can look at the HS heading of foreign material. A proof of origin has questions with an answer and a paper, checks by an authority with a last day, and marks for an invoice of another company, a sale through a third country and an issue after the export. The line of a declaration uses the same agreements. Qualified zones have their own page /customs/qiz with eligible products, production addresses, cost of production, a declaration of the manufacturer, the chain of invoices and one list of exceptions.');
