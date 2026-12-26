-- Master Data, structure: the database itself keeps the rules of the lists (owner, 26 Dec 2026). The codes were checked
-- and corrected before (20261226141500), so every rule holds for every row from the start.
-- 1. a code that points to another list must exist there (33 foreign keys);
-- 2. codes have the form of their standard (ISO 3166, UN/LOCODE, HS, UN/ECE Rec 20, UN/EDIFACT 1001);
-- 3. dates are real dates, not text; the Incoterm cost rules (md.icr) use true/false in all twelve columns;
-- 4. every list can retire a code (ACTIVE) instead of deleting it; a retired code is no longer offered in a form;
-- 5. a list names the standard and edition it follows, its rows can say from when to when they are valid;
-- 6. the exchange rate of each day is kept (md.cur_rate).
set local lock_timeout = '5s';

-- ---------------------------------------------------------------- how a list writes a value
create or replace function md.col_type(t text) returns text language sql immutable set search_path to 'public', 'extensions', 'pg_temp'
as $$ select case t when 'number' then 'numeric' when 'yesno' then 'boolean' when 'date' then 'date' else 'text' end $$;

-- An empty date or an empty link to another list is no value, never ''.
do $do$
declare f text := pg_get_functiondef('md.write_row(text,uuid,text,jsonb,uuid,uuid[],uuid[],boolean)'::regprocedure); g text;
begin
  if position('when ''date''' in f) > 0 then return; end if;
  g := replace(f, $a$else format('%L', p_data->>(c->>'n')) end;$a$,
    $b$when 'date' then format('nullif(btrim(%L), '''')::date', p_data->>(c->>'n'))
           else format(case when c ? 'ref' then 'nullif(btrim(%L), '''')' else '%L' end, p_data->>(c->>'n')) end;$b$);
  if g = f then raise exception 'md.write_row looks different'; end if;
  execute g;
end $do$;

-- ---------------------------------------------------------------- real dates, true and false
create temp table mdx_rows_before on commit drop as select pg_get_viewdef('public.mdx_rows'::regclass) as sql;
drop view public.mdx_rows;
drop view if exists goods_services.fx_rate;
drop trigger if exists zz_cur_rate on md.cur;

alter table md.unl alter column valid_from type date using nullif(btrim(valid_from::text), '')::date,
                   alter column valid_to type date using nullif(btrim(valid_to::text), '')::date;
alter table md.cnt alter column leaders_checked type date using nullif(btrim(leaders_checked::text), '')::date;
alter table md.cur alter column latest_fx_date type date using nullif(btrim(latest_fx_date::text), '')::date;
alter table md.icr alter column fcs type boolean using md.yn(fcs::text),
                   alter column fcc type boolean using md.yn(fcc::text),
                   alter column fas type boolean using md.yn(fas::text),
                   alter column cfr type boolean using md.yn(cfr::text),
                   alter column cif type boolean using md.yn(cif::text),
                   alter column dpu type boolean using md.yn(dpu::text),
                   alter column ddp type boolean using md.yn(ddp::text);

do $do$ begin execute 'create view public.mdx_rows as ' || (select b.sql from mdx_rows_before b); end $do$;
create trigger mdx_view_write instead of insert or update or delete on public.mdx_rows for each row execute function md.mdx_view_write();
grant select, insert, update, delete on public.mdx_rows to authenticated, service_role;
revoke all on public.mdx_rows from public, anon;
revoke truncate, references, trigger on public.mdx_rows from authenticated;
comment on view public.mdx_rows is 'Read view: rows of master data tables for the master data editor.';

create view goods_services.fx_rate as
  select md5(tenant_id::text || ':' || row_key)::uuid as id, cur_code::character(3) as currency, 'EGP'::character(3) as quote,
         latest_fx_date as rate_date, rate_to_egp as rate, 'PORTAL'::text as source
    from md.cur c
   where tenant_id = 'a1000000-0000-0000-0000-000000000001' and rate_to_egp > 0 and cur_code <> 'EGP';
revoke all on goods_services.fx_rate from public, anon, authenticated, service_role;
grant select on goods_services.fx_rate to authenticated, service_role;
comment on view goods_services.fx_rate is 'Read view: exchange rates from master data.';

-- The functions that compared these dates as text.
do $do$
declare r record; f text; g text;
begin
  for r in select * from (values
      ('cst.fn_place_refused(uuid,text,text,date)', 'p_day::text', 'p_day'),
      ('cst.trg_places_before()', 'v_day::text', 'v_day'),
      ('public.fn_cst_places(text,text,text,integer)', 'current_date::text', 'current_date'),
      ('md.fn_fx_collect()', $a$ and c.latest_fx_date ~ '^\d{4}-\d{2}-\d{2}$')::date$a$, ')'),
      ('md.fn_fx_collect()', 'latest_fx_date = d::text', 'latest_fx_date = d')) x (fn, old, new) loop
    f := pg_get_functiondef(r.fn::regprocedure); g := replace(f, r.old, r.new);
    if g <> f then execute g; end if;
  end loop;
end $do$;

-- ---------------------------------------------------------------- the lists: retire a code, valid dates, standard and edition
alter table public.mdx_tables add column if not exists standard text, add column if not exists edition text, add column if not exists standard_checked date;
comment on column public.mdx_tables.standard is 'The international standard the codes of the list follow';
comment on column public.mdx_tables.edition is 'The edition of that standard in the list';
comment on column public.mdx_tables.standard_checked is 'The day the list was last compared with the standard';

do $do$
declare t text;
begin
  for t in select lower(code) from public.mdx_tables m
            where to_regclass('md.' || lower(code)) is not null and not md.is_view(code) and not cols @> '[{"n": "ACTIVE"}]' loop
    execute format('alter table md.%I add column if not exists active boolean default true', t);
  end loop;
  -- The default fills the rows that are there: every HS code of the list is of HS 2022, every rule of Incoterms 2020.
  foreach t in array array['cnt', 'cur', 'uom', 'doc', 'pym', 'mot', 'hsc', 'inc'] loop
    execute format('alter table md.%I add column if not exists valid_from date default %L, add column if not exists valid_to date', t,
                   case t when 'hsc' then '2022-01-01' when 'inc' then '2020-01-01' end);
    execute format('alter table md.%I alter column valid_from drop default', t);
  end loop;
  alter table md.sub add column if not exists active boolean default true, add column if not exists valid_from date, add column if not exists valid_to date;
  foreach t in array array['cnt', 'cur', 'uom', 'doc', 'pym', 'mot', 'hsc', 'inc', 'sub', 'unl'] loop
    execute format('alter table md.%I drop constraint if exists %I', t, t || '_valid_dates_check');
    execute format('alter table md.%I add constraint %I check (valid_to >= valid_from)', t, t || '_valid_dates_check');
  end loop;
end $do$;

-- Changing the columns of a list builds public.mdx_rows again (trigger md_mdx_tables_changed).
update public.mdx_tables t set cols = (
  select jsonb_agg(case when c ->> 'n' = 'LATEST_FX_DATE' then jsonb_set(c, '{t}', '"date"')
                        when t.code = 'ICR' and c ->> 'n' in ('FCS', 'FCC', 'FAS', 'CFR', 'CIF', 'DPU', 'DDP') then jsonb_set(c, '{t}', '"yesno"')
                        else c end order by i)
    from jsonb_array_elements(t.cols) with ordinality x (c, i))
    || case when t.cols @> '[{"n": "ACTIVE"}]' then '[]' else '[{"n": "ACTIVE", "t": "yesno"}]'::jsonb end
    || case when t.code in ('CNT', 'CUR', 'UOM', 'DOC', 'PYM', 'MOT', 'HSC', 'INC') and not t.cols @> '[{"n": "VALID_FROM"}]'
            then '[{"n": "VALID_FROM", "t": "date"}, {"n": "VALID_TO", "t": "date"}]'::jsonb else '[]' end
 where to_regclass('md.' || lower(t.code)) is not null and not md.is_view(t.code);

update public.mdx_tables t set standard = x.standard, edition = x.edition, standard_checked = date '2026-12-26'
  from (values ('CNT', 'ISO 3166-1', null), ('CUR', 'ISO 4217', 'Amendment 180'), ('UOM', 'UN/ECE Recommendations 20 and 21', null),
               ('UNL', 'UN/LOCODE, ISO 3166-2', null), ('HSC', 'WCO Harmonized System', 'HS 2022'), ('INC', 'ICC Incoterms', 'Incoterms 2020'),
               ('ICR', 'ICC Incoterms', 'Incoterms 2020'), ('MOT', 'UN/ECE Recommendation 19, ISO 6346', null),
               ('DOC', 'UN/EDIFACT 1001', null), ('PYM', 'UN/EDIFACT 4461', null)) x (code, standard, edition)
 where t.code = x.code;

-- A retired code is not offered any more; a record that has it still shows it (p_key). Organizations keep their own rules.
do $do$
declare f text := pg_get_functiondef('public.mdx_lookup(text,text,text,text,text,integer,text)'::regprocedure); g text;
begin
  if position('$14' in f) > 0 then return; end if;
  g := replace(replace(f, $a$or r.data::text ilike '%%'||$10||'%%')$a$, $b$or r.data::text ilike '%%'||$10||'%%')
    and ($6::text is not null or $14 or r.data->>'ACTIVE' is distinct from 'N')$b$),
    $a$q, p_limit, t.code || '_NAME', nullif(p_once, '');$a$, $b$q, p_limit, t.code || '_NAME', nullif(p_once, ''), t.core_sql is not null;$b$);
  if position('or $14 or' in g) = 0 or position('t.core_sql is not null;' in g) = 0 then raise exception 'public.mdx_lookup looks different'; end if;
  execute g;
end $do$;

-- ---------------------------------------------------------------- links between the lists
create unique index if not exists flw_code_unique on md.flw (flw_code);
create unique index if not exists svc_code_unique on md.svc (svc_code);
create unique index if not exists src_code_unique on md.src (src_code);
create unique index if not exists doc_code_unique on md.doc (doc_code);
create unique index if not exists acc_code_unique on md.acc (acc_code);
create unique index if not exists lty_code_unique on md.lty (lty_code);
create unique index if not exists pdt_code_unique on md.pdt (pdt_code);
create unique index if not exists hsc_code_unique on md.hsc (hsc_code);
-- A country or region is looked up by its places when its code changes.
create index if not exists ix_unl_cnt_code on md.unl (cnt_code);
create index if not exists ix_unl_sub_code on md.unl (sub_code);

do $do$
declare r record; v_name text;
begin
  for r in select * from (values
      ('cur', 'main_country', 'md.cnt', 'cnt_code'),
      ('cur', 'pegged_to', 'md.cur', 'cur_code'),
      ('cnt', 'cur_code', 'md.cur', 'cur_code'),
      ('cnt', 'capital_unl', 'md.unl', 'unl_code'),
      ('unl', 'cnt_code', 'md.cnt', 'cnt_code'),
      ('unl', 'sub_code', 'md.sub', 'sub_code'),
      ('tax_code', 'country_code', 'md.cnt', 'cnt_code'),
      ('bty', 'sty_code', 'md.sty', 'sty_code'),
      ('loc', 'sty_code', 'md.sty', 'sty_code'),
      ('loc', 'lty_code', 'md.lty', 'lty_code'),
      ('loc', 'cnt_code', 'md.cnt', 'cnt_code'),
      ('lty', 'parent_lty', 'md.lty', 'lty_code'),
      ('mot', 'uom_code', 'md.uom', 'uom_code'),
      ('mot', 'charge_uom', 'md.uom', 'uom_code'),
      ('svc', 'src_code', 'md.src', 'src_code'),
      ('svc', 'charge_uom', 'md.uom', 'uom_code'),
      ('icr', 'flw_code', 'md.flw', 'flw_code'),
      ('icr', 'svc_code', 'md.svc', 'svc_code'),
      ('prf', 'doc_code', 'md.doc', 'doc_code'),
      ('sgl', 'acc_code', 'md.acc', 'acc_code'),
      ('pct', 'org_type', 'core.org_type', 'code'),
      ('pdp', 'cnt_code', 'md.cnt', 'cnt_code'),
      ('pdp', 'pdt_code', 'md.pdt', 'pdt_code'),
      ('bmk', 'flw_code', 'md.flw', 'flw_code'),
      ('bmk', 'cnt_code', 'md.cnt', 'cnt_code'),
      ('rtl', 'flw_code', 'md.flw', 'flw_code'),
      ('rtl', 'svc_code', 'md.svc', 'svc_code'),
      ('rtl', 'cur_code', 'md.cur', 'cur_code'),
      ('irl', 'hsc_code', 'md.hsc', 'hsc_code'),
      ('irl', 'uom_code', 'md.uom', 'uom_code')) x (tab, col, ref_tab, ref_col) loop
    v_name := r.tab || '_' || r.col || '_fkey';
    execute format('update md.%I set %I = null where btrim(%I) = %L', r.tab, r.col, r.col, '');
    execute format('alter table md.%I drop constraint if exists %I', r.tab, v_name);
    execute format('alter table md.%I add constraint %I foreign key (%I) references %s (%I) on update cascade deferrable',
                   r.tab, v_name, r.col, r.ref_tab, r.ref_col);
  end loop;
end $do$;
-- Between lists that each organization fills for itself, the link stays inside the organization.
alter table md.mc2 drop constraint if exists mc2_mc1_code_fkey, add constraint mc2_mc1_code_fkey foreign key (tenant_id, mc1_code) references md.mc1 (tenant_id, row_key) deferrable;
alter table md.mc3 drop constraint if exists mc3_mc2_code_fkey, add constraint mc3_mc2_code_fkey foreign key (tenant_id, mc2_code) references md.mc2 (tenant_id, row_key) deferrable;
alter table md.mc4 drop constraint if exists mc4_mc3_code_fkey, add constraint mc4_mc3_code_fkey foreign key (tenant_id, mc3_code) references md.mc3 (tenant_id, row_key) deferrable;

-- ---------------------------------------------------------------- the form of a code
do $do$
declare r record;
begin
  for r in select * from (values
      ('cnt', 'cnt_code_form_check', $r$cnt_code ~ '^[A-Z]{2}$' and iso3 ~ '^[A-Z]{3}$' and iso_num ~ '^[0-9]{3}$'$r$),
      ('unl', 'unl_code_form_check', $r$unl_code ~ '^[A-Z]{2}[A-Z0-9]{3}$' and left(unl_code, 2) = cnt_code$r$),
      ('unl', 'unl_airport_form_check', $r$iata ~ '^[A-Z]{3}$' and icao ~ '^[A-Z0-9]{4}$'$r$),
      ('unl', 'unl_position_check', $r$lat between -90 and 90 and lon between -180 and 180$r$),
      ('hsc', 'hsc_code_form_check', $r$hsc_code ~ '^[0-9]{4}/?[0-9]{2}(/?[0-9]{2,4})?$' and hs6 ~ '^[0-9]{4}/?[0-9]{2}$'$r$),
      ('uom', 'uom_code_form_check', $r$uom_code ~ '^[A-Z0-9_]{2,10}$' and unece_code ~ '^[A-Z0-9]{2,3}$'$r$),
      ('doc', 'doc_code_form_check', $r$doc_code ~ '^[A-Z0-9_]{2,10}$' and und_code ~ '^[0-9]{1,3}$'$r$)) x (tab, name, rule) loop
    execute format('alter table md.%I drop constraint if exists %I', r.tab, r.name);
    execute format('alter table md.%I add constraint %I check (%s)', r.tab, r.name, r.rule);
  end loop;
end $do$;

-- ---------------------------------------------------------------- the exchange rate of each day
create table if not exists md.cur_rate (
  cur_code text not null references md.cur (cur_code) on update cascade on delete cascade deferrable,
  rate_date date not null,
  rate_to_egp numeric not null check (rate_to_egp > 0),
  source text,
  saved_at timestamptz not null default now(),
  primary key (cur_code, rate_date)
);
comment on table md.cur_rate is 'Exchange rate of each currency (ISO 4217) to EGP for each day it was saved in the currency list; written by a trigger on md.cur';
alter table md.cur_rate enable row level security;
revoke all on md.cur_rate from public, anon, authenticated;
grant select on md.cur_rate to authenticated;
drop policy if exists cur_rate_read on md.cur_rate;
create policy cur_rate_read on md.cur_rate for select to authenticated using (true);

create or replace function md.trg_cur_rate() returns trigger language plpgsql security definer set search_path to 'pg_temp' as $$
begin
  if new.rate_to_egp > 0 and new.cur_code <> 'EGP' then
    insert into md.cur_rate as r (cur_code, rate_date, rate_to_egp, source)
    values (new.cur_code, coalesce(new.latest_fx_date, current_date), new.rate_to_egp, new.fx_source)
    on conflict (cur_code, rate_date) do update set rate_to_egp = excluded.rate_to_egp, source = excluded.source, saved_at = now()
     where (r.rate_to_egp, r.source) is distinct from (excluded.rate_to_egp, excluded.source);
  end if;
  return null;
end $$;
revoke all on function md.trg_cur_rate() from public, anon, authenticated;
drop trigger if exists zz_cur_rate on md.cur;
create trigger zz_cur_rate after insert or update of rate_to_egp, latest_fx_date on md.cur for each row execute function md.trg_cur_rate();
insert into md.cur_rate (cur_code, rate_date, rate_to_egp, source)
select cur_code, coalesce(latest_fx_date, current_date), rate_to_egp, fx_source from md.cur where rate_to_egp > 0 and cur_code <> 'EGP'
on conflict do nothing;
