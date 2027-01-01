set local lock_timeout = '3s';
-- Customs finance (docs/adr/0111): estimate, broker, customs and payment stay side by side for each tax; the value of a line with its method,
-- additions and deductions; anti-dumping and safeguard duty; tariff versions, decisions about HS codes and versions of a declaration.

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %: %', p_fn, left(p_old, 60); end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. Tables ----------------------------------------------------------------------------------------------------------------------------------

alter table cst.declaration_tax drop constraint declaration_tax_tax_type_check,
  add constraint declaration_tax_tax_type_check check (tax_type in ('DUTY', 'VAT', 'SALES_TAX', 'SERVICE_FEE', 'DEVELOPMENT_FEE', 'EXCISE', 'ANTI_DUMPING', 'SAFEGUARD', 'OTHER'));
alter table cst.declaration_tax add column local_amount numeric(18, 2) check (local_amount >= 0);
comment on column cst.declaration_tax.local_amount is 'What customs assessed, in the currency customs is paid in, exactly as on its paper. Empty while the amount is an estimate.';

create table cst.tax_figure (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), line_id uuid not null references cst.declaration_line (id) on delete cascade, tax_type text not null,
  stage text not null check (stage in ('ESTIMATE', 'BROKER', 'CUSTOMS')), base numeric(18, 2) check (base >= 0), rate_pct numeric(9, 4) check (rate_pct >= 0), amount numeric(18, 2) not null check (amount >= 0), on_day date not null, reference text check (length(reference) <= 200),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), replaced_at timestamptz, replaced_by uuid,
  check (tax_type in ('DUTY', 'VAT', 'SALES_TAX', 'SERVICE_FEE', 'DEVELOPMENT_FEE', 'EXCISE', 'ANTI_DUMPING', 'SAFEGUARD', 'OTHER')));
create unique index on cst.tax_figure (line_id, tax_type, stage) where replaced_at is null;
create index on cst.tax_figure (tenant_id);
comment on table cst.tax_figure is '[Figures of a tax|Customs finance|id|line_id,tax_type,stage,amount,on_day,reference,replaced_at] What the app estimated, what the broker worked out and what customs assessed for one tax of one declaration line, side by side, in the currency customs is paid in. A figure that is entered again replaces the earlier one, which stays here.';

create table cst.tax_payment (id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), declaration_id uuid not null references cst.declaration (id) on delete cascade, receipt text not null check (length(btrim(receipt)) between 1 and 200), paid_on date, currency text references md.cur (cur_code) on update cascade,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), undone_at timestamptz, undone_by uuid, undone_why text check (length(undone_why) between 1 and 1000), check ((undone_at is null) = (undone_why is null)));
create index on cst.tax_payment (declaration_id);
create index on cst.tax_payment (tenant_id);
comment on table cst.tax_payment is '[Payments to customs|Customs finance|id|declaration_id,receipt,paid_on,currency,undone_at] One payment to customs with its receipt. A declaration can have several. The amounts of all payments that count stand in cst.declaration_tax.paid_amount.';
create table cst.tax_payment_line (payment_id uuid not null references cst.tax_payment (id) on delete cascade, line_id uuid not null references cst.declaration_line (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), tax_type text not null, amount numeric(18, 2) not null check (amount >= 0),
  primary key (payment_id, line_id, tax_type), check (tax_type in ('DUTY', 'VAT', 'SALES_TAX', 'SERVICE_FEE', 'DEVELOPMENT_FEE', 'EXCISE', 'ANTI_DUMPING', 'SAFEGUARD', 'OTHER')));
create index on cst.tax_payment_line (line_id);
create index on cst.tax_payment_line (tenant_id);
comment on table cst.tax_payment_line is '[Amounts of a payment to customs|Customs finance|tax_type|line_id,tax_type,amount] How much of one payment is for which tax of which declaration line.';

create table cst.line_value (id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), line_id uuid not null references cst.declaration_line (id) on delete cascade, method smallint not null check (method between 1 and 6), method_why text check (length(method_why) between 1 and 1000), note text check (length(note) between 1 and 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) between 1 and 1000), check ((removed_at is null) = (removed_why is null)), check (method = 1 or method_why is not null));
create unique index on cst.line_value (line_id) where removed_at is null;
create index on cst.line_value (tenant_id);
comment on table cst.line_value is '[Customs value of a line|Customs finance|id|line_id,method,method_why,note] How the customs value of one declaration line is built: one of the six methods, and why the methods before it do not apply.';
create table cst.line_value_part (value_id uuid not null references cst.line_value (id) on delete cascade, place smallint not null, tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('PRICE', 'FREIGHT', 'INSURANCE', 'PACKING', 'ASSISTS', 'ROYALTIES', 'COMMISSIONS', 'OTHER_ADDITION', 'DISCOUNT', 'OTHER_DEDUCTION')), amount numeric(18, 2) not null check (amount >= 0), paper text check (length(paper) between 1 and 200),
  signed numeric(18, 2) generated always as (case when kind in ('DISCOUNT', 'OTHER_DEDUCTION') then -amount else amount end) stored, primary key (value_id, place), check (kind = 'PRICE' or paper is not null));
create index on cst.line_value_part (tenant_id);
comment on table cst.line_value_part is '[Parts of a customs value|Customs finance|kind|kind,amount,paper] The price of the goods, and every addition and deduction with its paper.';

create table cst.trade_remedy (id uuid primary key default gen_random_uuid(), country_code text not null default 'EG' check (country_code ~ '^[A-Z]{2}$'), kind text not null check (kind in ('ANTI_DUMPING', 'SAFEGUARD')), hs_code text not null check (hs_code ~ '^[0-9]{2,12}$'), origin_country text check (origin_country ~ '^[A-Z]{2}$'),
  rate_pct numeric(9, 4) not null check (rate_pct > 0), whole boolean not null default true, goods text not null check (length(btrim(goods)) between 1 and 500), decision text not null check (length(btrim(decision)) between 1 and 200), source text check (length(source) <= 500), starts_on date not null, ends_on date, check (ends_on >= starts_on),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on cst.trade_remedy (hs_code);
comment on table cst.trade_remedy is '[Anti-dumping and safeguard duty|Customs finance|id|kind,hs_code,origin_country,rate_pct,goods,decision,starts_on,ends_on] Extra duty on goods of one HS code, from one country or from all, for a limited time. One list for everybody, kept by the Portal Super Admin.';
comment on column cst.trade_remedy.whole is 'True: every good of this code and origin pays it, so the estimate counts it. False: only some goods or producers, so the app only says it.';

create table cst.tariff_version (id uuid primary key default gen_random_uuid(), country_code text not null default 'EG' check (country_code ~ '^[A-Z]{2}$'), name text not null check (length(btrim(name)) between 1 and 200), source text check (length(source) <= 500), starts_on date not null, note text check (length(note) between 1 and 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (country_code, starts_on));
comment on table cst.tariff_version is '[Versions of the customs tariff|Customs finance|id|country_code,name,source,starts_on] Which edition of the customs tariff counts from which day. Each edition counts until the next one begins.';
insert into cst.tariff_version (country_code, name, starts_on, source) select r.country_code, r.country_code || ' ' || r.effective_from, r.effective_from, 'Duty rates loaded in the app' from goods_services.duty_rate r group by r.country_code, r.effective_from;

create table cst.hs_decision (id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), item_code text not null check (length(item_code) between 1 and 100), hs_code text not null references md.hsc (hs_code), rule smallint not null check (rule between 1 and 6), made_by text not null check (made_by in ('OWN', 'BROKER', 'CUSTOMS', 'RULING')),
  reason text not null check (length(btrim(reason)) between 1 and 1000), evidence text not null check (length(btrim(evidence)) between 1 and 200), decided_on date not null, valid_until date, check (valid_until >= decided_on),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), approved_by uuid, approved_at timestamptz, ended_at timestamptz, ended_by uuid, ended_why text check (length(ended_why) between 1 and 1000), check ((ended_at is null) = (ended_why is null)));
create unique index on cst.hs_decision (tenant_id, item_code) where approved_at is not null and ended_at is null;
comment on table cst.hs_decision is '[Decisions about an HS code|Customs finance|id|item_code,hs_code,rule,made_by,reason,evidence,decided_on,valid_until] Why an item has its HS code: the general rule of interpretation, who decided, the reason and the evidence. One approved decision counts for an item at a time.';
comment on column cst.hs_decision.rule is 'General rule 1 to 6 for the interpretation of the Harmonized System.';

create table cst.declaration_version (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), declaration_id uuid not null references cst.declaration (id) on delete cascade, no smallint not null, correction_id uuid references cst.declaration_correction (id) on delete set null,
  said jsonb not null, created_by uuid default auth.uid(), created_at timestamptz not null default now(), unique (declaration_id, no));
create index on cst.declaration_version (tenant_id);
create index on cst.declaration_version (correction_id);
comment on table cst.declaration_version is '[Versions of a declaration|Customs finance|no|declaration_id,no,correction_id,created_at] The whole declaration as it was submitted, and again after every correction that customs accepted.';

do $$
declare t text;
begin
  foreach t in array '{tax_figure,tax_payment,tax_payment_line,line_value,line_value_part,hs_decision,declaration_version}'::text[] loop
    t := 'cst.' || t;
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(t::regclass);
  end loop;
  foreach t in array '{trade_remedy,tariff_version}'::text[] loop
    t := 'cst.' || t;
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy everyone_reads on %s for select to authenticated using (true)', t);
    perform audit.fn_attach(t::regclass);
  end loop;
end $$;
select ops.fn_text_fields_add(array['cst.trade_remedy||goods', 'cst.line_value|tenant_id|method_why,note,removed_why', 'cst.hs_decision|tenant_id|reason,ended_why', 'cst.tax_payment|tenant_id|undone_why']);

-- 2. Every reader takes the exact amount of customs ------------------------------------------------------------------------------------------

select pg_temp.patch('cst.fn_obligations', 'sum(round(t.amount * x.fx, 2)) as assessed, bool_or(x.fx is null) as unknown', 'sum(coalesce(t.local_amount, round(t.amount * x.fx, 2))) as assessed, bool_or(x.fx is null and t.local_amount is null) as unknown');
select pg_temp.patch('cst.fn_regime_move_ready', 'round(t.amount * d.fx, 2)', 'coalesce(t.local_amount, round(t.amount * d.fx, 2))');
select pg_temp.patch('public.fn_rgm_home', 'round(t.amount * case when nd.currency = nd.tax_currency then 1 else nd.fx_rate end, 2)', 'coalesce(t.local_amount, round(t.amount * case when nd.currency = nd.tax_currency then 1 else nd.fx_rate end, 2))');
select pg_temp.patch('cst.fn_lot_duty', 't.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end', 't.local_amount, t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end');
select pg_temp.patch('cst.fn_machines', 't.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end', 'coalesce(t.local_amount, t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end)');

-- 3. The estimate ----------------------------------------------------------------------------------------------------------------------------

create function cst.fn_remedies(p_country text, p_hs text, p_origin text, p_on date) returns setof cst.trade_remedy language sql stable set search_path to '' as $$
  -- of each kind the longest code, and a rule for one country before a rule for all
  select distinct on (r.kind) r.* from cst.trade_remedy r
    where r.country_code = p_country and p_hs like r.hs_code || '%' and (r.origin_country is null or r.origin_country = p_origin) and p_on >= r.starts_on and p_on <= coalesce(r.ends_on, 'infinity')
    order by r.kind, r.whole desc, length(r.hs_code) desc, r.origin_country is null, r.starts_on desc, r.id $$;
create function cst.fn_tariff_version(p_country text, p_on date) returns text language sql stable set search_path to '' as $$
  select v.name from cst.tariff_version v where v.country_code = p_country and v.starts_on <= p_on order by v.starts_on desc limit 1 $$;

create or replace function cst.fn_estimate_taxes(p_declaration uuid, p_vat_pct numeric default 14) returns integer language plpgsql set search_path to '' as $$
declare r record; d numeric; v_more numeric; n int := 0; v_country text; v_on date; x record;
begin
  select q.country_code, coalesce(q.lodged_at::date, public.fn_today()) into v_country, v_on from cst.declaration q where q.id = p_declaration;
  if v_country is null then raise exception 'Declaration not found'; end if;
  for r in select * from cst.declaration_line where declaration_id = p_declaration loop
    d := case when cst.fn_duty_free(r.preference) or r.treatment = 'FULL_EXEMPTION' then 0
              else coalesce(cst.fn_duty_pct(r.organization_uid, v_country, r.hs_code), 0) * case when r.treatment = 'PARTIAL_EXEMPTION' then (100 - r.treatment_share) / 100 else 1 end end;
    v_more := 0;
    -- a preference frees from the customs duty, not from anti-dumping or safeguard duty
    for x in select k.kind, m.rate_pct from unnest('{ANTI_DUMPING,SAFEGUARD}'::text[]) k (kind) left join cst.fn_remedies(v_country, r.hs_code, r.origin_country, v_on) m on m.kind = k.kind and m.whole and r.treatment is distinct from 'FULL_EXEMPTION' loop
      if x.rate_pct is null then
        delete from cst.declaration_tax t where t.line_id = r.id and t.tax_type = x.kind and t.is_estimate and t.paid_amount is null;
      else
        v_more := v_more + x.rate_pct;
        insert into cst.declaration_tax as t (line_id, tenant_id, tax_type, base, rate_pct, amount, is_estimate) values (r.id, r.tenant_id, x.kind, r.customs_value, x.rate_pct, round(r.customs_value * x.rate_pct / 100, 2), true)
          on conflict (line_id, tax_type) do update set base = excluded.base, rate_pct = excluded.rate_pct, amount = excluded.amount where t.is_estimate;
      end if;
    end loop;
    insert into cst.declaration_tax(line_id, tenant_id, tax_type, base, rate_pct, amount, is_estimate)
      values (r.id, r.tenant_id, 'DUTY', r.customs_value, d, round(r.customs_value * d / 100, 2), true)
      on conflict (line_id, tax_type) do update set base = excluded.base, rate_pct = excluded.rate_pct, amount = excluded.amount
      where cst.declaration_tax.is_estimate;
    insert into cst.declaration_tax(line_id, tenant_id, tax_type, base, rate_pct, amount, is_estimate)
      values (r.id, r.tenant_id, 'VAT', r.customs_value * (1 + (d + v_more) / 100), p_vat_pct,
              round(r.customs_value * (1 + (d + v_more) / 100) * p_vat_pct / 100, 2), true)
      on conflict (line_id, tax_type) do update set base = excluded.base, rate_pct = excluded.rate_pct, amount = excluded.amount
      where cst.declaration_tax.is_estimate;
    n := n + 1;
  end loop;
  return n;
end $$;

-- 4. Versions of a declaration ---------------------------------------------------------------------------------------------------------------

create function cst.fn_declaration_said(d cst.declaration) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('regime', d.regime, 'currency', d.currency, 'office', d.customs_office, 'loading', d.loading_place, 'discharge', d.discharge_place, 'lines', coalesce((select jsonb_agg(jsonb_build_object('line', l.line_no, 'item', l.item_code, 'description', l.description, 'hs', l.hs_code, 'origin', l.origin_country,
      'quantity', trim_scale(l.quantity), 'uom', l.uom, 'gross', trim_scale(l.gross_kg), 'net', trim_scale(l.net_kg), 'value', trim_scale(l.customs_value), 'preference', l.preference, 'purpose', l.import_purpose, 'treatment', l.treatment) order by l.line_no) from cst.declaration_line l where l.declaration_id = d.id), '[]')) $$;
create function cst.trg_version() returns trigger language plpgsql security definer set search_path to '' as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); d cst.declaration; v_said jsonb; o cst.declaration_version;
begin
  select * into d from cst.declaration x where x.id = (case when tg_table_name = 'declaration' then r ->> 'id' else r ->> 'declaration_id' end)::uuid;
  if d.id is null or d.status in ('DRAFT', 'CANCELLED') then return null; end if;
  v_said := cst.fn_declaration_said(d);
  select * into o from cst.declaration_version x where x.declaration_id = d.id order by x.no desc limit 1;
  if o.said = v_said then return null; end if;
  insert into cst.declaration_version (tenant_id, declaration_id, no, correction_id, said)
    values (d.tenant_id, d.id, coalesce(o.no, 0) + 1, case when o.id is not null then (select c.id from cst.declaration_correction c where c.declaration_id = d.id and c.used_in = pg_current_xact_id() order by c.answered_at desc limit 1) end, v_said);
  return null;
end $$;
create constraint trigger trg_96_version after insert or update of status, regime, currency, customs_office, loading_place, discharge_place on cst.declaration deferrable initially deferred for each row when (new.status not in ('DRAFT', 'CANCELLED')) execute function cst.trg_version();
create constraint trigger trg_96_version after insert or delete or update of line_no, item_code, description, hs_code, origin_country, quantity, uom, gross_kg, net_kg, customs_value, preference, import_purpose, treatment on cst.declaration_line deferrable initially deferred for each row execute function cst.trg_version();
-- what customs has today is the first version the app knows
insert into cst.declaration_version (tenant_id, declaration_id, no, said, created_by) select d.tenant_id, d.id, 1, cst.fn_declaration_said(d), null from cst.declaration d where d.status not in ('DRAFT', 'CANCELLED');

-- 5. The figures side by side ----------------------------------------------------------------------------------------------------------------

create function cst.fn_tax_currency(d cst.declaration) returns text language sql stable set search_path to '' as $$ select coalesce(d.tax_currency, cst.fn_base_currency(core.tenant_org(d.tenant_id))) $$;
create function cst.fn_tax_fx(d cst.declaration) returns numeric language sql stable set search_path to '' as $$ select case when d.currency = cst.fn_tax_currency(d) then 1 else d.fx_rate end $$;
/* one row for each tax of each line, in the currency customs is paid in */
create function cst.fn_figures(p_tenant uuid, p_declaration uuid default null) returns table (declaration_id uuid, line_id uuid, tax text, estimate numeric, broker numeric, customs numeric, paid numeric, base numeric, rate numeric, broker_row jsonb, customs_row jsonb) language sql stable set search_path to '' as $$
  with l as (select x.id, x.declaration_id, cst.fn_tax_fx(d) as fx from cst.declaration d join cst.declaration_line x on x.declaration_id = d.id where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status <> 'CANCELLED' and (p_declaration is null or d.id = p_declaration)),
  f as (select g.* from cst.tax_figure g join l on l.id = g.line_id where g.replaced_at is null),
  k as (select t.line_id, t.tax_type from cst.declaration_tax t join l on l.id = t.line_id union select f.line_id, f.tax_type from f)
  select l.declaration_id, l.id, k.tax_type, coalesce(e.amount, case when t.is_estimate then round(t.amount * l.fx, 2) end), b.amount, coalesce(c.amount, case when not t.is_estimate then coalesce(t.local_amount, round(t.amount * l.fx, 2)) end), t.paid_amount, t.base, t.rate_pct,
    case when b.id is not null then jsonb_build_object('base', b.base, 'rate', b.rate_pct, 'on', b.on_day, 'reference', b.reference) end, case when c.id is not null then jsonb_build_object('base', c.base, 'rate', c.rate_pct, 'on', c.on_day, 'reference', c.reference) end
  from k join l on l.id = k.line_id left join cst.declaration_tax t on t.line_id = k.line_id and t.tax_type = k.tax_type
    left join f e on e.line_id = k.line_id and e.tax_type = k.tax_type and e.stage = 'ESTIMATE' left join f b on b.line_id = k.line_id and b.tax_type = k.tax_type and b.stage = 'BROKER' left join f c on c.line_id = k.line_id and c.tax_type = k.tax_type and c.stage = 'CUSTOMS' $$;
comment on function cst.fn_figures(uuid, uuid) is 'Estimate, broker, customs and payment of every tax of every import line, never one in place of another.';

create function public.fn_finance_home() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_module_on(v_t, 'CST') then return jsonb_build_object('super', coalesce(public.is_super_admin(), false)); end if;
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'may_approve', cst.fn_approves_rules(), 'super', coalesce(public.is_super_admin(), false),
    'rows', coalesce((with f as (select * from cst.fn_figures(v_t)), o as (select x.line_id, sum(x.suspended) as suspended from cst.fn_obligations(v_t) x group by 1), b as (select x.line_id, sum(x.entitled) as entitled from (select w.line_id, w.entitled from cst.fn_drawback(v_t) w union all select w.line_id, w.entitled from cst.fn_home_refund(v_t) w) x group by 1),
        s as (select f.declaration_id, sum(f.estimate) as estimate, sum(f.broker) as broker, sum(f.customs) as customs, sum(f.paid) as paid, bool_and(f.customs is not null) as assessed, sum(f.estimate) filter (where coalesce(f.paid, f.customs) is not null) as known_estimate, sum(coalesce(f.paid, f.customs)) as known from f group by 1)
      select jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'shipment_id', p.id, 'shipment', p.reference, 'status', d.status, 'regime', d.regime, 'currency', cst.fn_tax_currency(d), 'on', d.lodged_at::date, 'estimate', s.estimate, 'broker', s.broker, 'customs', s.customs, 'paid', s.paid, 'assessed', coalesce(s.assessed, false),
          'suspended', (select sum(o.suspended) from o join cst.declaration_line l on l.id = o.line_id where l.declaration_id = d.id), 'recoverable', (select sum(b.entitled) from b join cst.declaration_line l on l.id = b.line_id where l.declaration_id = d.id),
          -- the estimate against what was paid, and where nothing is paid against what customs assessed
          'variance', s.known - s.known_estimate) order by coalesce(d.lodged_at, d.created_at) desc, d.id)
        from (select x.* from cst.declaration x where x.tenant_id = v_t and x.direction = 'IMPORT' and x.status <> 'CANCELLED' order by coalesce(x.lodged_at, x.created_at) desc limit 500) d left join s on s.declaration_id = d.id left join public.shipments p on p.id = d.shipment_id
        where (s.declaration_id is not null or d.status <> 'DRAFT' and exists (select 1 from cst.declaration_line y where y.declaration_id = d.id)) and (d.shipment_id is null or not public.fn_shipment_module_off(d.shipment_id))), '[]'),
    'decisions', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'item', h.item_code, 'name', g.description, 'hs', h.hs_code, 'rule', h.rule, 'made_by', h.made_by, 'reason', h.reason, 'evidence', h.evidence, 'on', h.decided_on, 'until', h.valid_until, 'by', (select u.full_name from public.users u where u.id = h.approved_by),
          'state', case when h.ended_at is not null then 'ENDED' when h.approved_at is null then 'DRAFT' when h.valid_until < public.fn_today() then 'EXPIRED' else 'APPROVED' end, 'ended_why', h.ended_why,
          'other', case when h.ended_at is null then (select jsonb_agg(distinct q.hs) from (select i.hs_code as hs from cst.fn_item_profile(v_t, h.item_code) i union all select l.hs_code from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where d.tenant_id = v_t and d.status = 'DRAFT' and l.item_code = h.item_code) q where q.hs <> h.hs_code) end)
          order by h.ended_at is not null, h.item_code, h.created_at desc) from cst.hs_decision h left join goods_services.goods_services g on g.organization_uid = core.tenant_org(v_t) and g.item_code = h.item_code where h.tenant_id = v_t), '[]'));
end $$;

create function public.fn_finance_rules() returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('remedies', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'hs', r.hs_code, 'origin', r.origin_country, 'rate', r.rate_pct, 'whole', r.whole, 'goods', r.goods, 'decision', r.decision, 'source', r.source, 'from', r.starts_on, 'to', r.ends_on) order by r.kind, r.hs_code, r.starts_on) from cst.trade_remedy r), '[]'),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'source', v.source, 'from', v.starts_on, 'note', v.note) order by v.starts_on desc) from cst.tariff_version v), '[]')) where public.me_role() is not null $$;

create function cst.fn_finance_declaration(p_declaration uuid, p_level text, out d cst.declaration) language plpgsql set search_path to '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', p_level);
  select * into d from cst.declaration x where x.id = p_declaration and x.tenant_id = v_t;
  if d.id is null or d.direction <> 'IMPORT' or public.fn_shipment_module_off(d.shipment_id) then raise exception 'Declaration not found'; end if;
end $$;
create function cst.fn_line_values(p_declaration uuid) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'line', l.id, 'line_no', l.line_no, 'item', l.item_code, 'name', l.description, 'method', v.method, 'method_why', v.method_why, 'note', v.note, 'currency', d.currency, 'declared', l.customs_value, 'total', (select sum(x.signed) from cst.line_value_part x where x.value_id = v.id),
      'parts', (select jsonb_agg(jsonb_build_object('kind', x.kind, 'amount', x.amount, 'paper', x.paper) order by x.place) from cst.line_value_part x where x.value_id = v.id)) order by l.line_no), '[]')
    from cst.line_value v join cst.declaration_line l on l.id = v.line_id join cst.declaration d on d.id = l.declaration_id where l.declaration_id = p_declaration and v.removed_at is null $$;

create function public.fn_finance_file(p_declaration uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare d cst.declaration := cst.fn_finance_declaration(p_declaration, 'SEE'); v_on date := coalesce(d.lodged_at::date, public.fn_today());
begin
  return jsonb_build_object('id', d.id, 'no', d.declaration_no, 'status', d.status, 'regime', d.regime, 'currency', cst.fn_tax_currency(d), 'value_currency', d.currency, 'fx', cst.fn_tax_fx(d), 'shipment_id', d.shipment_id, 'shipment', (select s.reference from public.shipments s where s.id = d.shipment_id),
    'tariff', cst.fn_tariff_version(d.country_code, v_on), 'suspended', d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED', 'TRANSIT'), 'whole_value', (select w.id from cst.valuation w where w.declaration_id = d.id and w.removed_at is null limit 1),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'line', l.line_no, 'item', l.item_code, 'name', l.description, 'hs', l.hs_code, 'origin', l.origin_country, 'value', l.customs_value,
        'remedies', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'rate', r.rate_pct, 'whole', r.whole, 'goods', r.goods, 'decision', r.decision) order by r.kind) from cst.fn_remedies(d.country_code, l.hs_code, l.origin_country, v_on) r), '[]'),
        'taxes', coalesce((select jsonb_agg(jsonb_build_object('tax', f.tax, 'estimate', f.estimate, 'broker', f.broker, 'customs', f.customs, 'paid', f.paid, 'base', f.base, 'rate', f.rate, 'broker_row', f.broker_row, 'customs_row', f.customs_row) order by f.tax) from cst.fn_figures(d.tenant_id, d.id) f where f.line_id = l.id), '[]')) order by l.line_no) from cst.declaration_line l where l.declaration_id = d.id), '[]'),
    'values', cst.fn_line_values(d.id),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'receipt', y.receipt, 'on', y.paid_on, 'currency', coalesce(y.currency, cst.fn_tax_currency(d)), 'amount', (select sum(z.amount) from cst.tax_payment_line z where z.payment_id = y.id), 'by', (select u.full_name from public.users u where u.id = y.created_by), 'undone_why', y.undone_why) order by y.paid_on, y.created_at) from cst.tax_payment y where y.declaration_id = d.id), '[]'),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('no', v.no, 'at', v.created_at, 'by', (select u.full_name from public.users u where u.id = v.created_by), 'paper', c.authority_ref, 'reason', c.reason, 'said', v.said) order by v.no) from cst.declaration_version v left join cst.declaration_correction c on c.id = v.correction_id where v.declaration_id = d.id), '[]'));
end $$;

-- 6. What a person does ----------------------------------------------------------------------------------------------------------------------

-- the figures of the broker or of customs, as on their paper; a figure left empty is taken out again
create function public.fn_finance_figures_save(p jsonb) returns integer language plpgsql security definer set search_path to '' as $$
declare d cst.declaration := cst.fn_finance_declaration((p ->> 'declaration')::uuid, 'PREPARE'); v_stage text := p ->> 'stage'; v_on date := nullif(p ->> 'on', '')::date; v_ref text := nullif(btrim(p ->> 'reference'), ''); v_fx numeric; x record; o cst.tax_figure; t cst.declaration_tax; n integer := 0;
begin
  if v_stage is null or v_stage not in ('BROKER', 'CUSTOMS') then raise exception 'Choose the broker or customs'; end if;
  if v_on is null then raise exception 'Enter the day'; end if;
  if v_on > public.fn_today() then raise exception 'This day is in the future'; end if;
  if v_ref is null then raise exception 'Enter the number of the paper'; end if;
  if v_stage = 'CUSTOMS' and d.status = 'DRAFT' then raise exception 'Customs assesses a declaration after it was submitted' using errcode = 'BKORD'; end if;
  v_fx := cst.fn_tax_fx(d);
  if v_stage = 'CUSTOMS' and coalesce(v_fx, 0) <= 0 then raise exception 'Enter the customs exchange rate on the declaration first' using errcode = 'BKORD'; end if;
  perform 1 from cst.declaration q where q.id = d.id for update;
  for x in select (e ->> 'line')::uuid as line, e ->> 'tax' as tax, nullif(e ->> 'base', '')::numeric as base, nullif(e ->> 'rate', '')::numeric as rate, nullif(e ->> 'amount', '')::numeric as amount from jsonb_array_elements(case jsonb_typeof(p -> 'rows') when 'array' then p -> 'rows' else '[]' end) e loop
    if not exists (select 1 from cst.declaration_line l where l.id = x.line and l.declaration_id = d.id) then raise exception 'Declaration not found'; end if;
    if x.tax is null or x.tax not in ('DUTY', 'VAT', 'SALES_TAX', 'SERVICE_FEE', 'DEVELOPMENT_FEE', 'EXCISE', 'ANTI_DUMPING', 'SAFEGUARD', 'OTHER') then raise exception 'Choose the tax'; end if;
    if least(x.amount, x.base, x.rate) < 0 then raise exception 'An amount cannot be below 0'; end if;
    select * into o from cst.tax_figure f where f.line_id = x.line and f.tax_type = x.tax and f.stage = v_stage and f.replaced_at is null;
    continue when o.id is null and x.amount is null;
    continue when (o.amount, o.base, o.rate_pct, o.on_day, o.reference) is not distinct from (round(x.amount, 2), round(x.base, 2), round(x.rate, 4), v_on, left(v_ref, 200));
    update cst.tax_figure f set replaced_at = now(), replaced_by = auth.uid() where f.id = o.id;
    if x.amount is not null then insert into cst.tax_figure (tenant_id, line_id, tax_type, stage, base, rate_pct, amount, on_day, reference) values (d.tenant_id, x.line, x.tax, v_stage, x.base, x.rate, x.amount, v_on, left(v_ref, 200)); end if;
    n := n + 1;
    continue when v_stage = 'BROKER';
    select * into t from cst.declaration_tax q where q.line_id = x.line and q.tax_type = x.tax;
    if x.amount is not null then
      -- the estimate stays beside the assessment that takes its place
      if t.is_estimate and not exists (select 1 from cst.tax_figure f where f.line_id = x.line and f.tax_type = x.tax and f.stage = 'ESTIMATE' and f.replaced_at is null) then
        insert into cst.tax_figure (tenant_id, line_id, tax_type, stage, base, rate_pct, amount, on_day) values (d.tenant_id, x.line, x.tax, 'ESTIMATE', t.base, t.rate_pct, round(t.amount * v_fx, 2), public.fn_today()); end if;
      insert into cst.declaration_tax as q (line_id, tenant_id, tax_type, base, rate_pct, amount, local_amount, is_estimate) values (x.line, d.tenant_id, x.tax, coalesce(round(x.base / v_fx, 2), t.base, 0), coalesce(x.rate, t.rate_pct), round(x.amount / v_fx, 2), x.amount, false)
        on conflict (line_id, tax_type) do update set base = excluded.base, rate_pct = excluded.rate_pct, amount = excluded.amount, local_amount = excluded.local_amount, is_estimate = false;
    else
      select * into o from cst.tax_figure f where f.line_id = x.line and f.tax_type = x.tax and f.stage = 'ESTIMATE' and f.replaced_at is null;
      if o.id is null and t.paid_amount is null then delete from cst.declaration_tax q where q.id = t.id;
      else
        update cst.declaration_tax q set base = coalesce(o.base, 0), rate_pct = o.rate_pct, amount = coalesce(round(o.amount / v_fx, 2), 0), local_amount = null, is_estimate = true where q.id = t.id;
        update cst.tax_figure f set replaced_at = now(), replaced_by = auth.uid() where f.id = o.id;
      end if;
    end if;
  end loop;
  if v_stage = 'CUSTOMS' and n > 0 then update cst.declaration q set tax_currency = cst.fn_tax_currency(q) where q.id = d.id and q.tax_currency is null; end if;
  return n;
end $$;

-- payments: each has its receipt; the paid amount of a tax is the sum of those that count
create function cst.fn_payment_first(d cst.declaration) returns void language plpgsql set search_path to '' as $$
declare v_id uuid := gen_random_uuid();
begin
  -- an amount that was entered before there was one record for each payment
  if exists (select 1 from cst.tax_payment y where y.declaration_id = d.id and y.undone_at is null) or not exists (select 1 from cst.declaration_tax t join cst.declaration_line l on l.id = t.line_id where l.declaration_id = d.id and t.paid_amount is not null) then return; end if;
  insert into cst.tax_payment (id, tenant_id, declaration_id, receipt, paid_on, currency, created_by) values (v_id, d.tenant_id, d.id, coalesce(nullif(btrim(left(d.payment_ref, 200)), ''), '-'), d.paid_at::date, d.tax_currency, null);
  insert into cst.tax_payment_line (payment_id, line_id, tenant_id, tax_type, amount) select v_id, l.id, d.tenant_id, t.tax_type, t.paid_amount from cst.declaration_tax t join cst.declaration_line l on l.id = t.line_id where l.declaration_id = d.id and t.paid_amount is not null;
end $$;
create function cst.fn_payment_sum(p_declaration uuid) returns void language plpgsql set search_path to '' as $$
declare v_last cst.tax_payment;
begin
  insert into cst.declaration_tax (line_id, tenant_id, tax_type) select distinct z.line_id, z.tenant_id, z.tax_type from cst.tax_payment_line z join cst.tax_payment y on y.id = z.payment_id and y.undone_at is null where y.declaration_id = p_declaration on conflict (line_id, tax_type) do nothing;
  update cst.declaration_tax t set paid_amount = q.amount from (select k.id, sum(z.amount) as amount from cst.declaration_tax k join cst.declaration_line l on l.id = k.line_id and l.declaration_id = p_declaration left join cst.tax_payment y on y.declaration_id = p_declaration and y.undone_at is null left join cst.tax_payment_line z on z.payment_id = y.id and z.line_id = k.line_id and z.tax_type = k.tax_type group by k.id) q
    where q.id = t.id and t.paid_amount is distinct from q.amount;
  select * into v_last from cst.tax_payment y where y.declaration_id = p_declaration and y.undone_at is null order by y.paid_on desc nulls last, y.created_at desc limit 1;
  update cst.declaration d set paid_at = v_last.paid_on, payment_ref = (select left(string_agg(y.receipt, ', ' order by y.paid_on, y.created_at), 200) from cst.tax_payment y where y.declaration_id = d.id and y.undone_at is null), tax_currency = coalesce(v_last.currency, d.tax_currency),
    status = case when v_last.id is not null and d.status in ('LODGED', 'INSPECTION', 'ASSESSED') then 'PAID' when v_last.id is null and d.status = 'PAID' then 'ASSESSED' else d.status end where d.id = p_declaration;
end $$;
create function public.fn_finance_pay(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare d cst.declaration := cst.fn_finance_declaration((p ->> 'declaration')::uuid, 'PREPARE'); v_id uuid := (p ->> 'id')::uuid; v_on date := nullif(p ->> 'on', '')::date; v_receipt text := nullif(btrim(p ->> 'receipt'), ''); v_n integer;
begin
  if v_id is null then raise exception 'Unknown step'; end if;
  if exists (select 1 from cst.tax_payment y where y.id = v_id and y.declaration_id = d.id) then return v_id; end if;
  if d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED', 'TRANSIT') then raise exception 'Duty is suspended under this regime, not paid'; end if;
  if d.status = 'DRAFT' then raise exception 'Enter the payment after the declaration is lodged'; end if;
  if v_receipt is null then raise exception 'Enter the number of the customs receipt'; end if;
  if v_on is null then raise exception 'Enter the day'; end if;
  if v_on > public.fn_today() then raise exception 'This day is in the future'; end if;
  perform 1 from cst.declaration q where q.id = d.id for update;
  if exists (select 1 from cst.tax_payment y where y.id = v_id and y.declaration_id = d.id) then return v_id; end if;
  perform cst.fn_payment_first(d);
  if exists (select 1 from cst.tax_payment y where y.declaration_id = d.id and y.undone_at is null and lower(y.receipt) = lower(v_receipt)) then raise exception 'This receipt is entered already'; end if;
  insert into cst.tax_payment (id, tenant_id, declaration_id, receipt, paid_on, currency) values (v_id, d.tenant_id, d.id, left(v_receipt, 200), v_on, cst.fn_tax_currency(d));
  if exists (select 1 from jsonb_array_elements(case jsonb_typeof(p -> 'rows') when 'array' then p -> 'rows' else '[]' end) e where nullif(e ->> 'amount', '')::numeric < 0) then raise exception 'An amount cannot be below 0'; end if;
  insert into cst.tax_payment_line (payment_id, line_id, tenant_id, tax_type, amount) select v_id, l.id, d.tenant_id, e ->> 'tax', sum((e ->> 'amount')::numeric) from jsonb_array_elements(case jsonb_typeof(p -> 'rows') when 'array' then p -> 'rows' else '[]' end) e join cst.declaration_line l on l.id = (e ->> 'line')::uuid and l.declaration_id = d.id
    where nullif(e ->> 'amount', '')::numeric > 0 group by l.id, e ->> 'tax';
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Enter what was paid'; end if;
  perform cst.fn_payment_sum(d.id);
  return v_id;
end $$;
create function public.fn_finance_pay_undo(p_payment uuid, p_why text) returns void language plpgsql security definer set search_path to '' as $$
declare d cst.declaration := cst.fn_finance_declaration((select y.declaration_id from cst.tax_payment y where y.id = p_payment), 'PREPARE');
begin
  if nullif(btrim(p_why), '') is null then raise exception 'Enter the reason'; end if;
  perform 1 from cst.declaration q where q.id = d.id for update;
  update cst.tax_payment y set undone_at = now(), undone_by = auth.uid(), undone_why = left(btrim(p_why), 1000) where y.id = p_payment and y.undone_at is null;
  if not found then raise exception 'This payment was taken back already' using errcode = 'BKORD'; end if;
  perform cst.fn_payment_sum(d.id);
end $$;
-- PAID DUTY of the claims corrects the one payment there is
select pg_temp.patch('public.fn_rcv_payment_save', $a$  update cst.declaration set paid_at = v_on,$a$, $b$  if (select count(*) from cst.tax_payment y where y.declaration_id = d.id and y.undone_at is null) > 1 then raise exception 'This declaration has several payments. Change them on the page CUSTOMS FINANCE' using errcode = 'BKORD'; end if;
  update cst.declaration set paid_at = v_on,$b$);
select pg_temp.patch('public.fn_rcv_payment_save', $a$    on conflict (line_id, tax_type) do update set paid_amount = excluded.paid_amount;
  end loop;$a$, $b$    on conflict (line_id, tax_type) do update set paid_amount = excluded.paid_amount;
  end loop;
  select * into d from cst.declaration q where q.id = d.id;
  update cst.tax_payment y set undone_at = now(), undone_by = auth.uid(), undone_why = 'Corrected' where y.declaration_id = d.id and y.undone_at is null;
  perform cst.fn_payment_first(d);$b$);

-- the customs value of one line
create function public.fn_finance_value_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); l cst.declaration_line; d cst.declaration; v_id uuid := (v ->> 'id')::uuid; m smallint := coalesce(v ->> 'method', '1')::smallint; v_total numeric;
begin
  select * into l from cst.declaration_line x where x.id = (v ->> 'line')::uuid;
  d := cst.fn_finance_declaration(l.declaration_id, 'PREPARE');
  if v_id is null then raise exception 'Unknown step'; end if;
  if v ->> 'remove' = 'true' then
    if v ->> 'why' is null then raise exception 'Enter the reason'; end if;
    update cst.line_value x set removed_at = now(), removed_by = auth.uid(), removed_why = left(v ->> 'why', 1000) where x.id = v_id and x.line_id = l.id and x.removed_at is null;
    if not found then raise exception 'This line was not found'; end if;
    return v_id;
  end if;
  if m not between 1 and 6 then raise exception 'Choose the method'; end if;
  if m > 1 and v ->> 'method_why' is null then raise exception 'Say why the methods before this one do not apply'; end if;
  perform 1 from cst.declaration q where q.id = d.id for update;
  if exists (select 1 from cst.valuation w where w.declaration_id = d.id and w.removed_at is null) then raise exception 'This declaration has one valuation for all its lines. Remove that one first' using errcode = 'BKORD'; end if;
  if exists (select 1 from cst.line_value x where x.line_id = l.id and x.removed_at is null and x.id <> v_id) then raise exception 'This line has its valuation already. Change that one'; end if;
  if exists (select 1 from cst.line_value x where x.id = v_id and (x.line_id <> l.id or x.removed_at is not null)) then raise exception 'This line was not found'; end if;
  insert into cst.line_value as x (id, tenant_id, line_id, method, method_why, note) values (v_id, d.tenant_id, l.id, m, case when m > 1 then left(v ->> 'method_why', 1000) end, left(v ->> 'note', 1000))
    on conflict (id) do update set method = excluded.method, method_why = excluded.method_why, note = excluded.note, updated_at = now();
  delete from cst.line_value_part x where x.value_id = v_id;
  if exists (select 1 from jsonb_array_elements(case jsonb_typeof(p -> 'parts') when 'array' then p -> 'parts' else '[]' end) e where nullif(e ->> 'amount', '')::numeric < 0) then raise exception 'An amount cannot be below 0'; end if;
  if exists (select 1 from jsonb_array_elements(case jsonb_typeof(p -> 'parts') when 'array' then p -> 'parts' else '[]' end) e where nullif(e ->> 'amount', '')::numeric > 0 and e ->> 'kind' is distinct from 'PRICE' and nullif(btrim(e ->> 'paper'), '') is null) then raise exception 'Every addition and deduction needs its paper'; end if;
  insert into cst.line_value_part (value_id, place, tenant_id, kind, amount, paper) select v_id, e.n, d.tenant_id, e.x ->> 'kind', (e.x ->> 'amount')::numeric, left(nullif(btrim(e.x ->> 'paper'), ''), 200) from jsonb_array_elements(case jsonb_typeof(p -> 'parts') when 'array' then p -> 'parts' else '[]' end) with ordinality e (x, n) where nullif(e.x ->> 'amount', '')::numeric > 0;
  if not exists (select 1 from cst.line_value_part x where x.value_id = v_id and x.kind = 'PRICE') then raise exception 'Enter the price of the goods'; end if;
  select sum(x.signed) into v_total from cst.line_value_part x where x.value_id = v_id;
  if v_total < 0 then raise exception 'The deductions are more than the value'; end if;
  if v ->> 'use' = 'true' and l.customs_value <> v_total then
    if not cst.fn_declared_open(d.id) then raise exception 'This declaration is at customs. Its goods and values change only with a correction that customs accepted.' using errcode = 'BKORD', hint = 'Open the declaration and choose CORRECTION.'; end if;
    update cst.declaration_line x set customs_value = v_total where x.id = l.id;
    perform cst.fn_estimate_taxes(d.id, coalesce((select max(t.rate_pct) from cst.declaration_tax t where t.line_id = l.id and t.tax_type = 'VAT'), 14));
  end if;
  return v_id;
end $$;
select pg_temp.patch('cst.fn_valuation_write', $a$  insert into cst.valuation as t$a$, $b$  if exists (select 1 from cst.line_value x join cst.declaration_line l on l.id = x.line_id where l.declaration_id = d.id and x.removed_at is null) then raise exception 'The lines of this declaration have their own valuation. Change them on the page CUSTOMS FINANCE' using errcode = 'BKORD'; end if;
  insert into cst.valuation as t$b$);

-- decisions about HS codes
create function public.fn_finance_hs_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_t uuid; v_id uuid := (v ->> 'id')::uuid; h cst.hs_decision; v_do text := coalesce(v ->> 'action', 'SAVE'); v_on date := (v ->> 'on')::date;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  if v_id is null or v_do not in ('SAVE', 'APPROVE', 'END') then raise exception 'Unknown step'; end if;
  select * into h from cst.hs_decision x where x.id = v_id and x.tenant_id = v_t for update;
  if v_do <> 'SAVE' then
    if h.id is null or h.ended_at is not null then raise exception 'This decision was not found'; end if;
    if (v_do = 'APPROVE' or h.approved_at is not null) and not cst.fn_approves_rules() then raise exception 'The Customs Manager, the Logistics Director or the Logistics Manager decides about an HS code' using errcode = '42501'; end if;
    if v_do = 'END' then
      if v ->> 'why' is null then raise exception 'Enter the reason'; end if;
      update cst.hs_decision x set ended_at = now(), ended_by = auth.uid(), ended_why = left(v ->> 'why', 1000) where x.id = v_id;
    elsif h.approved_at is null then
      if h.valid_until < public.fn_today() then raise exception 'The last day of this decision has passed'; end if;
      update cst.hs_decision x set ended_at = now(), ended_by = auth.uid(), ended_why = 'Replaced by a newer decision' where x.tenant_id = v_t and x.item_code = h.item_code and x.approved_at is not null and x.ended_at is null;
      update cst.hs_decision x set approved_at = now(), approved_by = auth.uid() where x.id = v_id;
    end if;
    return v_id;
  end if;
  if h.approved_at is not null or h.ended_at is not null then raise exception 'An approved decision stays as it is. Enter a new one' using errcode = 'BKORD'; end if;
  if h.id is null and exists (select 1 from cst.hs_decision x where x.id = v_id) then raise exception 'This decision was not found'; end if;
  if not exists (select 1 from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = v ->> 'item') then raise exception 'Choose the goods'; end if;
  if not exists (select 1 from md.hsc c where c.hs_code = v ->> 'hs') then raise exception 'This HS code is not in the list'; end if;
  if v ->> 'rule' is null or v ->> 'rule' !~ '^[1-6]$' then raise exception 'Choose the general rule'; end if;
  if v ->> 'made_by' is null or v ->> 'made_by' not in ('OWN', 'BROKER', 'CUSTOMS', 'RULING') then raise exception 'Choose who decided'; end if;
  if v ->> 'reason' is null then raise exception 'Enter the reason'; end if;
  if v ->> 'evidence' is null then raise exception 'Enter the evidence, for example the number of the ruling or the data sheet'; end if;
  if v_on is null then raise exception 'Enter the day'; end if;
  if v_on > public.fn_today() then raise exception 'This day is in the future'; end if;
  if (v ->> 'until')::date < v_on then raise exception 'The last day is before the first day'; end if;
  insert into cst.hs_decision as x (id, tenant_id, item_code, hs_code, rule, made_by, reason, evidence, decided_on, valid_until) values (v_id, v_t, v ->> 'item', v ->> 'hs', (v ->> 'rule')::smallint, v ->> 'made_by', left(v ->> 'reason', 1000), left(v ->> 'evidence', 200), v_on, (v ->> 'until')::date)
    on conflict (id) do update set item_code = excluded.item_code, hs_code = excluded.hs_code, rule = excluded.rule, made_by = excluded.made_by, reason = excluded.reason, evidence = excluded.evidence, decided_on = excluded.decided_on, valid_until = excluded.valid_until, updated_at = now();
  return v_id;
end $$;

-- the lists that count for everybody
create function public.fn_finance_rule_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_hs text := regexp_replace(v ->> 'hs', '[ .]', '', 'g'); v_id uuid := (v ->> 'id')::uuid; v_rate numeric := (v ->> 'rate')::numeric; v_from date := (v ->> 'from')::date;
begin
  if not coalesce(public.is_super_admin(), false) then raise exception 'Only the Portal Super Admin can change this' using errcode = '42501'; end if;
  if v_from is null then raise exception 'Enter the first day'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.trade_remedy', 0));
  if v ->> 'list' = 'TARIFF' then
    if v ->> 'name' is null then raise exception 'Enter a name'; end if;
    if exists (select 1 from cst.tariff_version t where t.country_code = 'EG' and t.starts_on = v_from and t.id is distinct from v_id) then raise exception 'A version of the tariff begins on this day already'; end if;
    if v_id is null then insert into cst.tariff_version (name, source, starts_on, note) values (left(v ->> 'name', 200), left(v ->> 'source', 500), v_from, left(v ->> 'note', 1000)) returning id into v_id;
    else update cst.tariff_version t set name = left(v ->> 'name', 200), source = left(v ->> 'source', 500), starts_on = v_from, note = left(v ->> 'note', 1000), updated_at = now() where t.id = v_id returning t.id into v_id; end if;
  elsif v ->> 'list' = 'REMEDY' then
    if v ->> 'kind' is null or v ->> 'kind' not in ('ANTI_DUMPING', 'SAFEGUARD') then raise exception 'Choose the tax'; end if;
    if v_hs is null or v_hs !~ '^[0-9]{2,12}$' then raise exception 'Enter the first 2 to 12 digits of the HS code'; end if;
    if not exists (select 1 from md.hsc h where h.hs_code like v_hs || '%') then raise exception 'This HS code is not in the list'; end if;
    if v ->> 'origin' is not null and not exists (select 1 from md.cnt c where c.cnt_code = upper(v ->> 'origin')) then raise exception 'Choose the country'; end if;
    if coalesce(v_rate, 0) <= 0 then raise exception 'Enter a rate above 0'; end if;
    if v ->> 'goods' is null then raise exception 'Enter the goods that the rule means'; end if;
    if v ->> 'decision' is null then raise exception 'Enter the number of the decision'; end if;
    if (v ->> 'to')::date < v_from then raise exception 'The last day is before the first day'; end if;
    if exists (select 1 from cst.trade_remedy r where r.country_code = 'EG' and r.kind = v ->> 'kind' and r.hs_code = v_hs and r.origin_country is not distinct from upper(v ->> 'origin') and r.decision = left(v ->> 'decision', 200) and r.starts_on = v_from and r.id is distinct from v_id) then raise exception 'This HS code stands in the list already, with the same rule'; end if;
    if v_id is null then
      insert into cst.trade_remedy (kind, hs_code, origin_country, rate_pct, whole, goods, decision, source, starts_on, ends_on) values (v ->> 'kind', v_hs, upper(v ->> 'origin'), v_rate, coalesce((v ->> 'whole')::boolean, true), left(v ->> 'goods', 500), left(v ->> 'decision', 200), left(v ->> 'source', 500), v_from, (v ->> 'to')::date) returning id into v_id;
    else
      update cst.trade_remedy r set kind = v ->> 'kind', hs_code = v_hs, origin_country = upper(v ->> 'origin'), rate_pct = v_rate, whole = coalesce((v ->> 'whole')::boolean, true), goods = left(v ->> 'goods', 500), decision = left(v ->> 'decision', 200), source = left(v ->> 'source', 500), starts_on = v_from, ends_on = (v ->> 'to')::date, updated_at = now() where r.id = v_id returning r.id into v_id;
    end if;
  else raise exception 'Unknown step'; end if;
  if v_id is null then raise exception 'This line was not found'; end if;
  return v_id;
end $$;

-- 7. Costs of a declaration or of an invoice -------------------------------------------------------------------------------------------------

-- A cost of one declaration or one invoice is divided over its lots only, each with its own share
select pg_temp.patch('goods_services.fn_lcm_add', $a$  select array_agg(distinct x) into v_refs from$a$, $b$  if p ->> 'of' in ('DECLARATION', 'INVOICE') then return goods_services.fn_lcm_add_part(p_org, p, p_source); end if;
  select array_agg(distinct x) into v_refs from$b$);
select pg_temp.patch('goods_services.fn_lcm_add', 'parts := array[v_amount];', $b$parts := array[v_amount];
  v_group := nullif(p ->> 'group', '')::uuid;$b$);
create function goods_services.fn_lcm_lots(p_org text, p_of text, p_id uuid) returns table (consignment text, item text, lot text) language sql stable set search_path to '' as $$
  select z.consignment_ref, z.item_code, z.lot_no from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id where z.organization_uid = p_org and z.consignment_ref is not null and l.tenant_id = core.tenant_of(p_org)
    and case p_of when 'DECLARATION' then l.declaration_id = p_id when 'INVOICE' then exists (select 1 from cst.declaration_line_invoice x join ops.commercial_invoice_line i on i.id = x.invoice_line_id where x.declaration_line_id = l.id and i.invoice_id = p_id) else false end $$;
create function goods_services.fn_lcm_add_part(p_org text, p jsonb, p_source text default null) returns bigint language plpgsql set search_path to '' as $$
declare v_of uuid := nullif(p ->> 'of_id', '')::uuid; v_total numeric := nullif(p ->> 'amount', '')::numeric; ct goods_services.charge_type; v_refs text[]; v_items text[]; v_lots text[]; v_cons text[]; w numeric[]; parts numeric[]; i integer; v_id bigint; v_new bigint; v_group uuid := gen_random_uuid(); v_day date := nullif(p ->> 'charge_date', '')::date; v_inv text := nullif(trim(p ->> 'invoice_ref'), '');
begin
  if nullif(p ->> 'lot_no', '') is not null or jsonb_array_length(coalesce(nullif(p -> 'also', 'null'), '[]')) > 0 then raise exception 'Choose one way to divide the cost'; end if;
  if coalesce(v_total, 0) = 0 then raise exception 'Enter an amount'; end if;
  if v_day is null then raise exception 'Enter the day of the cost'; end if;
  select array_agg(distinct x.consignment) into v_refs from goods_services.fn_lcm_lots(p_org, p ->> 'of', v_of) x;
  if v_refs is null or not (p ->> 'consignment') = any (v_refs) then raise exception 'No received goods of this consignment belong to it yet'; end if;
  ct := goods_services.charge_rule(p_org, p ->> 'charge_code', v_day);
  if ct.behaviour is distinct from 'APPORTIONED' then raise exception 'Choose a kind of cost that is valid on this day'; end if;
  if v_inv is not null and exists (select 1 from goods_services.landed_charge c where c.organization_uid = p_org and c.consignment_ref = any (v_refs) and c.charge_code = p ->> 'charge_code' and c.stage = p ->> 'stage' and lower(c.invoice_ref) = lower(v_inv) and c.reverses_id is null
      and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = p_org and b.reverses_id = c.id)) then raise exception 'This invoice is already entered for this kind of cost'; end if;
  select array_agg(m.w order by m.consignment_ref, m.item_code, m.lot_no), array_agg(m.consignment_ref order by m.consignment_ref, m.item_code, m.lot_no), array_agg(m.item_code order by m.consignment_ref, m.item_code, m.lot_no), array_agg(m.lot_no order by m.consignment_ref, m.item_code, m.lot_no) into w, v_cons, v_items, v_lots
    from goods_services.fn_measure(p_org, v_refs, ct.basis, ct.volumetric_kg_per_m3, ct.mix) m join goods_services.fn_lcm_lots(p_org, p ->> 'of', v_of) x on x.consignment = m.consignment_ref and x.item = m.item_code and x.lot = m.lot_no;
  if array_position(w, null) is not null or (select sum(x) from unnest(w) x) = 0 then raise exception 'The cost cannot be divided over these goods: something is not known for them. Enter it at PACKING first, or choose a kind of cost that is divided another way.'; end if;
  parts := goods_services.spread(v_total, w);
  for i in 1 .. cardinality(w) loop
    continue when parts[i] = 0;
    v_new := goods_services.fn_lcm_add(p_org, p - 'of' - 'of_id' || jsonb_build_object('consignment', v_cons[i], 'item_code', v_items[i], 'lot_no', v_lots[i], 'amount', parts[i]::text, 'group', v_group), p_source);
    if v_id is null or v_cons[i] = p ->> 'consignment' then v_id := v_new; end if;
  end loop;
  return v_id;
end $$;
-- what a cost of this consignment can belong to
select pg_temp.patch('public.fn_lcm_file', $a$    'shipments', coalesce(($a$, $b$    'parts', coalesce((select jsonb_agg(jsonb_build_object('of', q.kind, 'id', q.id, 'no', q.no) order by q.kind, q.no) from (select distinct 'DECLARATION' as kind, d.id, coalesce(d.declaration_no, d.decl_type) as no from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id where z.organization_uid = v_co and z.consignment_ref = p_consignment
        union select 'INVOICE', i.id, i.invoice_no from goods_services.lot z join cst.declaration_line_invoice x on x.declaration_line_id = z.declaration_line_id join ops.commercial_invoice_line y on y.id = x.invoice_line_id join ops.commercial_invoice i on i.id = y.invoice_id where z.organization_uid = v_co and z.consignment_ref = p_consignment) q), '[]'),
    'shipments', coalesce(($b$);

-- the kinds of cost an import usually has: added where an organization already keeps kinds of cost, never changed
create function goods_services.fn_usual_kinds(p_org text) returns integer language plpgsql set search_path to '' as $$
declare n integer;
begin
  insert into goods_services.charge_type (organization_uid, charge_code, name_ar, name_en, behaviour, basis, treatment, recoverable, effective_from)
    select p_org, k.code, k.name, k.name, 'APPORTIONED', 'VALUE', k.how, k.how = 'RECOVERABLE', '2020-01-01' from (values ('CLEARANCE', 'Customs clearance', 'STOCK'), ('IMPORT_VAT', 'Import VAT', 'RECOVERABLE'), ('THC_IMPORT', 'Terminal handling fees, import', 'STOCK'), ('PORT_FEES_IMPORT', 'Port charges, import', 'STOCK'),
        ('PORT_STORAGE', 'Port storage', 'EXPENSE'), ('DEMURRAGE', 'Demurrage', 'EXPENSE'), ('DETENTION', 'Detention', 'EXPENSE'), ('INSPECTION', 'Inspection fees', 'STOCK'), ('ILAC_TEST', 'Lab testing, ILAC', 'STOCK'), ('DOCUMENTS', 'Documentation fees', 'STOCK'), ('INLAND_TRUCK', 'Inland transport', 'STOCK'),
        ('GUARANTEE_FEE', 'Guarantee commission', 'EXPENSE'), ('PENALTIES', 'Penalties', 'EXPENSE')) k (code, name, how)
      where not exists (select 1 from goods_services.charge_type t where t.organization_uid = p_org and t.charge_code = k.code);
  get diagnostics n = row_count;
  return n;
end $$;
create function public.fn_finance_usual_kinds() returns integer language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('COST', 'APPROVE', 'LCM');
begin
  perform public.fn_need_module('LCM');
  return goods_services.fn_usual_kinds(core.tenant_org(v_t));
end $$;
select count(goods_services.fn_usual_kinds(q.uid)) from (select distinct t.organization_uid::text as uid from goods_services.charge_type t where t.behaviour = 'APPORTIONED') q;

-- 8. The page of a shipment ------------------------------------------------------------------------------------------------------------------

select pg_temp.patch('cst.fn_tab_values', $a$    'corrections', coalesce(($a$, $b$    'line_values', coalesce((select jsonb_agg(x || jsonb_build_object('no', d.declaration_no, 'declaration', d.id) order by d.created_at, d.id) from cst.declaration d cross join lateral jsonb_array_elements(cst.fn_line_values(d.id)) x where d.shipment_id = s.id and d.status <> 'CANCELLED'), '[]'),
    'corrections', coalesce(($b$);
CREATE OR REPLACE FUNCTION cst.fn_tab_assessment(s shipments)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', q.id || q.tax_type, 'declaration', q.id, 'no', q.declaration_no, 'channel', q.channel, 'tax', q.tax_type, 'estimated', q.estimated, 'broker', q.broker, 'amount', q.amount, 'paid', q.paid, 'currency', q.currency, 'receipt', q.payment_ref) order by q.created_at, q.id, q.tax_type)
      from (select d.id, d.declaration_no, d.channel, cst.fn_tax_currency(d) as currency, d.payment_ref, d.created_at, f.tax as tax_type, sum(f.estimate) as estimated, sum(f.broker) as broker, sum(f.customs) as amount, sum(f.paid) as paid from cst.declaration d cross join lateral cst.fn_figures(d.tenant_id, d.id) f
        where d.shipment_id = s.id and d.status <> 'CANCELLED' group by d.id, f.tax) q), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'on', e.happened_on, 'reference', e.reference, 'note', e.note) order by e.happened_on, e.id) from cst.customs_file f join cst.customs_file_event e on e.file_id = f.id
      where f.shipment_id = s.id and e.kind in ('SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED') and not exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)), '[]'))
$function$;

-- 9. Who may call what -----------------------------------------------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('fn_finance_home', 'fn_finance_rules', 'fn_finance_file', 'fn_finance_figures_save', 'fn_finance_pay', 'fn_finance_pay_undo', 'fn_finance_value_save', 'fn_finance_hs_save', 'fn_finance_rule_save', 'fn_finance_usual_kinds')
        or n.nspname = 'cst' and p.proname in ('fn_remedies', 'fn_tariff_version', 'fn_declaration_said', 'trg_version', 'fn_tax_currency', 'fn_tax_fx', 'fn_figures', 'fn_finance_declaration', 'fn_line_values', 'fn_payment_first', 'fn_payment_sum')
        or n.nspname = 'goods_services' and p.proname in ('fn_lcm_lots', 'fn_lcm_add_part', 'fn_usual_kinds') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
-- the estimate runs with the rights of the person who saves a declaration
grant execute on function cst.fn_remedies(text, text, text, date) to authenticated;

select public.fn_app_change_note('Customs finance', 'The page CUSTOMS FINANCE (CFN) shows for every import declaration what the app estimated, what the broker worked out, what customs assessed and what was paid, side by side, with the suspended amount, the amount to get back and the variance. Each payment to customs has its own receipt. The customs value is built line by line with one of the six methods, and every addition and deduction has its paper. Anti-dumping and safeguard duty are taxes of their own. Decisions about HS codes, versions of the tariff and all versions of a declaration after a correction are kept. A cost can be divided over one declaration or one invoice.');
