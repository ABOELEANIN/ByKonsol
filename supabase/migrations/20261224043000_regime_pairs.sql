-- One export can carry several regimes, claims and assessments (owner's programme V5.0, section 21 and scenario 9). This says which of them go
-- together, with the legal source of each answer, shows every export that is used more than once, and refuses what excludes each other.

-- 1. The list of pairs ------------------------------------------------------------------------------------------------------------
create table cst.regime_pair (
  id uuid primary key default gen_random_uuid(),
  module_a text not null check (module_a in ('TAD', 'DRW', 'QIZ', 'EDF', 'FZN', 'EZN', 'LCM', 'COO')),
  module_b text not null check (module_b in ('TAD', 'DRW', 'QIZ', 'EDF', 'FZN', 'EZN', 'LCM', 'COO')),
  answer text not null default 'REVIEW' check (answer in ('COMPATIBLE', 'CONDITIONAL', 'EXCLUSIVE', 'INDEPENDENT', 'REVIEW', 'NOT_APPLICABLE')),
  why text not null check (length(trim(why)) between 1 and 2000),
  source_id uuid references cst.reg_source (id),
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (module_a < module_b),
  unique (module_a, module_b),
  constraint regime_pair_source check (answer not in ('COMPATIBLE', 'CONDITIONAL', 'EXCLUSIVE') or source_id is not null)
);
comment on table cst.regime_pair is 'May two regimes, claims or assessments use the same export? An answer in law needs a legal source; without one it is REVIEW. The same for every organization.';
create index ix_regime_pair_source on cst.regime_pair (source_id);
alter table cst.regime_pair enable row level security;
revoke all on cst.regime_pair from public, anon, authenticated;
grant select on cst.regime_pair to authenticated;
create policy tenant_read on cst.regime_pair for select to authenticated using (true);
create policy "managers: read" on cst.regime_pair as restrictive for select to authenticated using ((select public.fn_is_manager()));
select audit.fn_attach('cst.regime_pair'::regclass, '{updated_at}');

-- Landed cost only works something out. For every other pair no legal text was read that answers it.
insert into cst.regime_pair (module_a, module_b, answer, why)
select a, b, case when 'LCM' in (a, b) then 'INDEPENDENT' else 'REVIEW' end,
  case when 'LCM' in (a, b) then 'Landed cost works out what goods cost. It uses no goods and claims nothing.'
    when (a, b) = ('DRW', 'TAD') then 'One export can have material of both. The same duty cannot: a duty that is suspended cannot be recorded as paid, so nothing of it can be claimed. No text was read about both in one export.'
    when a = 'COO' and b = 'DRW' then 'Some agreements refuse duty back for material without origin. The text of each agreement has to be read.'
    else 'No legal source was read that answers this.' end
from unnest('{TAD,DRW,QIZ,EDF,FZN,EZN,LCM,COO}'::text[]) a, unnest('{TAD,DRW,QIZ,EDF,FZN,EZN,LCM,COO}'::text[]) b where a < b;

-- 2. What uses an export --------------------------------------------------------------------------------------------------------------
create function cst.fn_export_uses(p_tenant uuid, p_line uuid default null)
returns table (line_id uuid, module text, refs text[])
language sql stable security invoker set search_path to ''
as $$
  with used as (
    select c.declaration_line_id as id, c.consumption_id, z.organization_uid, z.lot_no, z.customs_regime, z.declaration_line_id as import_line, z.consignment_ref
    from goods_services.export_consumption c
    join goods_services.export_consumption_alloc a on a.organization_uid = c.organization_uid and a.consumption_id = c.consumption_id
    join goods_services.lot z on z.organization_uid = a.organization_uid and z.item_code = a.input_item and z.lot_no = a.input_lot
    where c.organization_uid = core.tenant_org(p_tenant) and c.kind = 'BUILD' and c.declaration_line_id is not null and (p_line is null or c.declaration_line_id = p_line)
      and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id)
  ), u as (
    select id, case customs_regime when 'TEMPORARY_ADMISSION' then 'TAD' when 'FREE_ZONE' then 'FZN' else 'EZN' end as module, lot_no as ref from used where customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE')
    union all select x.id, 'DRW', c.claim_no from used x join cst.claim_line l on l.declaration_line_id = x.import_line join cst.claim c on c.id = l.claim_id where c.module = 'DRW' and c.status not in ('CANCELLED', 'REJECTED')
    union all select l.declaration_line_id, 'EDF', c.claim_no from cst.claim_line l join cst.claim c on c.id = l.claim_id where c.tenant_id = p_tenant and c.module = 'EDF' and c.status not in ('CANCELLED', 'REJECTED') and (p_line is null or l.declaration_line_id = p_line)
    union all select e.declaration_line_id, 'QIZ', e.document_ref from cst.qiz_entry e where e.tenant_id = p_tenant and e.declaration_line_id is not null and (p_line is null or e.declaration_line_id = p_line)
    union all select x.id, 'COO', o.proof_no from (select distinct id, consumption_id from used) x join cst.origin_proof_line l on l.consumption_id = x.consumption_id join cst.origin_proof o on o.id = l.proof_id where o.tenant_id = p_tenant and o.status in ('DRAFT', 'CONFIRMED', 'SUSPENDED')
    union all select x.id, 'LCM', g.consignment_ref from used x join goods_services.landed_charge g on g.organization_uid = x.organization_uid and g.consignment_ref = x.consignment_ref
  )
  select u.id, u.module, array_agg(distinct u.ref order by u.ref) from u group by 1, 2
$$;

create function cst.fn_pairs_hold(p_tenant uuid, p_line uuid)
returns void
language plpgsql stable security invoker set search_path to ''
as $$
declare r record;
begin
  if p_line is null or not exists (select 1 from cst.regime_pair where answer = 'EXCLUSIVE') then return; end if;
  for r in
    with u as (select * from cst.fn_export_uses(p_tenant, p_line))
    select x.module as a, x.refs as ra, y.module as b, y.refs as rb from cst.regime_pair p join u x on x.module = p.module_a join u y on y.module = p.module_b where p.answer = 'EXCLUSIVE' limit 1
  loop
    raise exception 'One export cannot use both: % (%) and % (%)', r.a, array_to_string(r.ra, ', '), r.b, array_to_string(r.rb, ', ') using errcode = '23514';
  end loop;
end $$;

-- Whatever comes second is refused, from whichever side it comes
create function cst.trg_pairs_hold()
returns trigger
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid; v_line uuid;
begin
  if not exists (select 1 from cst.regime_pair where answer = 'EXCLUSIVE') then return null; end if;
  if tg_table_name = 'export_consumption_alloc' then
    select k.tenant_id into v_t from core.org_tenant_link k where k.org_uid = new.organization_uid limit 1;
    select c.declaration_line_id into v_line from goods_services.export_consumption c where c.organization_uid = new.organization_uid and c.consumption_id = new.consumption_id;
  elsif tg_table_name = 'origin_proof_line' then
    v_t := new.tenant_id;
    select c.declaration_line_id into v_line from goods_services.export_consumption c where c.consumption_id = new.consumption_id and c.organization_uid = core.tenant_org(v_t);
  else
    v_t := new.tenant_id; v_line := new.declaration_line_id;
  end if;
  perform cst.fn_pairs_hold(v_t, v_line);
  if tg_table_name = 'claim_line' then
    -- duty back is claimed on the import: every export that its goods went into
    perform cst.fn_pairs_hold(v_t, x.id) from (select distinct c.declaration_line_id as id from goods_services.lot z
      join goods_services.export_consumption_alloc a on a.organization_uid = z.organization_uid and a.input_item = z.item_code and a.input_lot = z.lot_no
      join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id
      where z.declaration_line_id = v_line and c.declaration_line_id is not null) x;
  end if;
  return null;
end $$;
create trigger trg_80_pairs_hold after insert on cst.claim_line for each row execute function cst.trg_pairs_hold();
create trigger trg_80_pairs_hold after insert or update of declaration_line_id on cst.qiz_entry for each row execute function cst.trg_pairs_hold();
create trigger trg_80_pairs_hold after insert on cst.origin_proof_line for each row execute function cst.trg_pairs_hold();
create trigger trg_80_pairs_hold after insert on goods_services.export_consumption_alloc for each row execute function cst.trg_pairs_hold();

-- 3. The page ----------------------------------------------------------------------------------------------------------------------
create function public.fn_pair_home()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return jsonb_build_object('is_admin', public.is_platform_admin(),
    'pairs', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'module_a', p.module_a, 'module_b', p.module_b, 'answer', p.answer, 'why', p.why, 'source_id', p.source_id,
      'source', concat_ws(', ', s.regulation, s.article), 'verified_on', s.verified_on) order by p.module_a, p.module_b) from cst.regime_pair p left join cst.reg_source s on s.id = p.source_id), '[]'),
    'exports', coalesce((
      with u as (select * from cst.fn_export_uses(v_t)),
      e as (select u.line_id, jsonb_agg(jsonb_build_object('module', u.module, 'refs', u.refs) order by u.module) as uses from u group by 1 having count(*) > 1)
      select jsonb_agg(to_jsonb(x) - 'day' order by x.day desc) from (
        select e.line_id as id, d.declaration_no, l.item_code, coalesce(d.released_at, d.lodged_at, d.created_at) as day, e.uses,
          (select coalesce(jsonb_agg(jsonb_build_object('module_a', p.module_a, 'module_b', p.module_b, 'answer', p.answer) order by p.module_a, p.module_b), '[]') from cst.regime_pair p join u a on a.line_id = e.line_id and a.module = p.module_a
            join u b on b.line_id = e.line_id and b.module = p.module_b where p.answer <> 'INDEPENDENT') as pairs
        from e join cst.declaration_line l on l.id = e.line_id join cst.declaration d on d.id = l.declaration_id order by 4 desc limit 200) x), '[]'));
end $$;

create function public.fn_pair_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_answer text := p ->> 'answer'; v_why text := nullif(trim(p ->> 'why'), ''); v_source uuid := nullif(p ->> 'source_id', '')::uuid;
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change which regimes go together' using errcode = '42501'; end if;
  if v_answer is null or v_answer not in ('COMPATIBLE', 'CONDITIONAL', 'EXCLUSIVE', 'INDEPENDENT', 'REVIEW', 'NOT_APPLICABLE') then raise exception 'Choose an answer'; end if;
  if v_why is null then raise exception 'Enter the reason'; end if;
  if v_answer in ('COMPATIBLE', 'CONDITIONAL', 'EXCLUSIVE') and not exists (select 1 from cst.reg_source s where s.id = v_source) then raise exception 'Choose the legal source of the answer'; end if;
  update cst.regime_pair set answer = v_answer, why = v_why, source_id = v_source, updated_by = auth.uid(), updated_at = now() where id = (p ->> 'id')::uuid;
  if not found then raise exception 'This pair was not found'; end if;
end $$;

-- 4. Rights and form fields ----------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  foreach f in array array['cst.fn_export_uses(uuid, uuid)', 'cst.fn_pairs_hold(uuid, uuid)', 'cst.trg_pairs_hold()', 'public.fn_pair_home()', 'public.fn_pair_save(jsonb)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^cst\.' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
do $$
declare f text := pg_get_functiondef('public.fn_app_tables(text)'::regprocedure); a text := '    (''cst.valuation_rule'',';
begin
  if position(a in f) = 0 then raise exception 'fn_app_tables is not as expected'; end if;
  execute replace(f, a, '    (''cst.regime_pair'', ''Which regimes go together'', ''Customs'', ''id'', ''module_a,module_b,answer''),
' || a);
end $$;
