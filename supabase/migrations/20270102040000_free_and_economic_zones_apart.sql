set local lock_timeout = '3s';
-- Free zones and economic zones apart: each kind of zone has its own tables, rules, fees, periods and approvals (docs/adr/0104).
-- The tables of today serve the free zones. What belongs to economic zones moves to tables of its own and is compared before it leaves the old ones.

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. The tables of the economic zones ------------------------------------------------------------------------------------------------------

create table cst.ez_valuation_rule (like cst.valuation_rule including all);
create table cst.ez_licence (like cst.zone_licence including all);
create table cst.ez_licence_goods (like cst.zone_licence_goods including all);
create table cst.ez_order (like cst.zone_order including all);
create table cst.ez_move (like cst.zone_move including all);
create table cst.ez_certificate (like cst.component_certificate including all);
create table cst.ez_certificate_line (like cst.component_line including all);
create table cst.ez_certificate_tax (like cst.component_tax including all);
create table cst.ez_period (like cst.custody_period including all);
create table cst.ez_count (like cst.custody_count including all);

-- 2. What belongs to economic zones moves, with its numbers and dates ----------------------------------------------------------------------

do $$
declare r record; v_n bigint; v_same bigint; v_seq text;
begin
  for r in select * from (values
      ('cst.valuation_rule', 'cst.ez_valuation_rule', 'x.regime = ''ECONOMIC_ZONE'''),
      ('cst.zone_licence', 'cst.ez_licence', 'x.regime = ''ECONOMIC_ZONE'''),
      ('cst.zone_licence_goods', 'cst.ez_licence_goods', 'exists (select 1 from cst.zone_licence p where p.id = x.licence_id and p.regime = ''ECONOMIC_ZONE'')'),
      ('cst.zone_order', 'cst.ez_order', 'x.regime = ''ECONOMIC_ZONE'''),
      ('cst.zone_move', 'cst.ez_move', 'x.regime = ''ECONOMIC_ZONE'''),
      ('cst.component_certificate', 'cst.ez_certificate', 'x.regime = ''ECONOMIC_ZONE'''),
      ('cst.component_line', 'cst.ez_certificate_line', 'exists (select 1 from cst.component_certificate p where p.id = x.certificate_id and p.regime = ''ECONOMIC_ZONE'')'),
      ('cst.component_tax', 'cst.ez_certificate_tax', 'exists (select 1 from cst.component_certificate p where p.id = x.certificate_id and p.regime = ''ECONOMIC_ZONE'')'),
      ('cst.custody_period', 'cst.ez_period', 'x.regime = ''ECONOMIC_ZONE'''),
      ('cst.custody_count', 'cst.ez_count', 'exists (select 1 from cst.custody_period p where p.id = x.period_id and p.regime = ''ECONOMIC_ZONE'')')) v (old, new, those) loop
    execute format('insert into %s overriding system value select x.* from %s x where %s', r.new, r.old, r.those);
    get diagnostics v_n = row_count;
    execute format('select count(*) from (select x.* from %s x where %s intersect all select * from %s) z', r.old, r.those, r.new) into v_same;
    if v_same <> v_n then raise exception 'Only % of % rows of % are the same in %', v_same, v_n, r.old, r.new; end if;
    v_seq := (select pg_get_serial_sequence(r.new, a.attname) from pg_attribute a where a.attrelid = r.new::regclass and a.attidentity <> '');
    if v_seq is not null then execute format('select setval(%L, greatest((select coalesce(max(id), 0) from %s), 1))', v_seq, r.new); end if;
  end loop;
end $$;

-- the typed notes keep their words in 12 languages
update public.record_texts t set tbl = m.new from (values ('cst.valuation_rule', 'cst.ez_valuation_rule'), ('cst.zone_licence', 'cst.ez_licence'), ('cst.zone_order', 'cst.ez_order'), ('cst.zone_move', 'cst.ez_move'),
    ('cst.component_certificate', 'cst.ez_certificate'), ('cst.custody_period', 'cst.ez_period'), ('cst.custody_count', 'cst.ez_count')) m (old, new)
  where t.tbl = m.old and case m.old when 'cst.valuation_rule' then exists (select 1 from cst.ez_valuation_rule x where x.id::text = t.pk ->> 'id') when 'cst.zone_licence' then exists (select 1 from cst.ez_licence x where x.id::text = t.pk ->> 'id')
    when 'cst.zone_order' then exists (select 1 from cst.ez_order x where x.id::text = t.pk ->> 'id') when 'cst.zone_move' then exists (select 1 from cst.ez_move x where x.id::text = t.pk ->> 'id')
    when 'cst.component_certificate' then exists (select 1 from cst.ez_certificate x where x.id::text = t.pk ->> 'id') when 'cst.custody_period' then exists (select 1 from cst.ez_period x where x.id::text = t.pk ->> 'id')
    else exists (select 1 from cst.ez_period x where x.id::text = t.pk ->> 'period_id') end;

-- the rows were compared above and stand in their new tables: they leave the old ones without a second entry in the change history
do $$
declare t text;
begin
  foreach t in array '{cst.component_tax,cst.component_line,cst.component_certificate,cst.zone_move,cst.zone_order,cst.zone_licence_goods,cst.zone_licence,cst.custody_count,cst.custody_period,cst.valuation_rule}'::text[] loop
    execute format('alter table %s disable trigger user', t);
  end loop;
  delete from cst.component_tax x using cst.ez_certificate_tax n where n.id = x.id;
  delete from cst.component_line x using cst.ez_certificate_line n where n.id = x.id;
  delete from cst.component_certificate where regime = 'ECONOMIC_ZONE';
  delete from cst.zone_move where regime = 'ECONOMIC_ZONE';
  delete from cst.zone_order where regime = 'ECONOMIC_ZONE';
  delete from cst.zone_licence_goods x using cst.ez_licence_goods n where n.licence_id = x.licence_id;
  delete from cst.zone_licence where regime = 'ECONOMIC_ZONE';
  delete from cst.custody_count x using cst.ez_count n where n.period_id = x.period_id;
  delete from cst.custody_period where regime = 'ECONOMIC_ZONE';
  delete from cst.valuation_rule where regime = 'ECONOMIC_ZONE';
  foreach t in array '{cst.component_tax,cst.component_line,cst.component_certificate,cst.zone_move,cst.zone_order,cst.zone_licence_goods,cst.zone_licence,cst.custody_count,cst.custody_period,cst.valuation_rule}'::text[] loop
    execute format('alter table %s enable trigger user', t);
  end loop;
  -- from now on a row of the other kind of zone cannot come into these tables
  foreach t in array '{valuation_rule,zone_licence,zone_order,zone_move,component_certificate}'::text[] loop
    execute format('alter table cst.%I drop constraint %I, add constraint %I check (regime = ''FREE_ZONE'')', t, t || '_regime_check', t || '_regime_check');
  end loop;
  alter table cst.custody_period drop constraint custody_period_regime_check, add constraint custody_period_regime_check check (regime in ('FREE_ZONE', 'TEMPORARY_ADMISSION', 'BONDED'));
  foreach t in array '{ez_valuation_rule:valuation_rule,ez_licence:zone_licence,ez_order:zone_order,ez_move:zone_move,ez_certificate:component_certificate,ez_period:custody_period}'::text[] loop
    execute format('alter table cst.%I drop constraint %I, add check (regime = ''ECONOMIC_ZONE'')', split_part(t, ':', 1), split_part(t, ':', 2) || '_regime_check');
  end loop;
end $$;

alter table cst.ez_valuation_rule add foreign key (jurisdiction) references md.cnt (cnt_code) on update cascade, add foreign key (source_id) references cst.reg_source (id);
alter table cst.ez_licence add foreign key (tenant_id) references core.organizations (organization_id);
alter table cst.ez_licence_goods add foreign key (tenant_id) references core.organizations (organization_id), add foreign key (licence_id) references cst.ez_licence (id) on delete cascade;
alter table cst.ez_order add foreign key (tenant_id) references core.organizations (organization_id), add foreign key (part_of) references cst.ez_order (id), add foreign key (recipe_id) references goods_services.recipe (recipe_id);
alter table cst.ez_move add foreign key (tenant_id) references core.organizations (organization_id), add foreign key (order_id) references cst.ez_order (id), add foreign key (reverses_id) references cst.ez_move (id);
alter table cst.ez_certificate add foreign key (tenant_id) references core.organizations (organization_id), add foreign key (recipe_id) references goods_services.recipe (recipe_id), add foreign key (rule_id) references cst.ez_valuation_rule (id);
alter table cst.ez_certificate_line add foreign key (tenant_id) references core.organizations (organization_id), add foreign key (certificate_id) references cst.ez_certificate (id) on delete cascade, add foreign key (release_id) references goods_services.custody_release (release_id);
alter table cst.ez_certificate_tax add foreign key (tenant_id) references core.organizations (organization_id), add foreign key (certificate_id) references cst.ez_certificate (id) on delete cascade;
alter table cst.ez_period add foreign key (tenant_id) references core.organizations (organization_id);
alter table cst.ez_count add foreign key (tenant_id) references core.organizations (organization_id), add foreign key (period_id) references cst.ez_period (id) on delete cascade;
create trigger trg_05_period_open before insert or update of finished_on, produced, status on cst.ez_order for each row execute function cst.trg_period_open('finished_on');
create trigger trg_05_period_open before insert on cst.ez_move for each row execute function cst.trg_period_open('moved_on');
create trigger trg_10_append_only before delete or update on cst.ez_move for each row execute function goods_services.guard_append_only();

comment on table cst.ez_valuation_rule is '[Valuation rules of economic zones|Customs|id|basis,effective_from,effective_to] On which value customs works out the duty when goods made in an economic zone are sold in the country. Same for every organization.';
comment on table cst.ez_licence is '[Licences in an economic zone|Customs|id|licence_no,zone_name,activity,valid_to] The licence of an organization in an economic zone: approved activity, supervising customs office and the days it holds.';
comment on table cst.ez_licence_goods is '[Goods of an economic zone licence|Customs|item_code|licence_id] Goods that a licence in an economic zone names. A licence without a line here does not name its goods.';
comment on table cst.ez_order is '[Production orders in an economic zone|Customs|order_no|item_code,planned,produced,status] One batch made in an economic zone. Its material is work in progress until the order is finished; then it is in the products.';
comment on table cst.ez_move is '[Movements in an economic zone|Customs|id|kind,item_code,qty,moved_on] Movements inside an economic zone, never changed: a mistake is taken back by a second row.';
comment on table cst.ez_certificate is '[Component certificates of economic zones|Customs|certificate_no|item_code,quantity,status] What a product made in an economic zone consists of: parts, costs, price, value in the books and value for customs.';
comment on table cst.ez_certificate_line is '[Certificate lines of economic zones|Customs|id|item_code,quantity,value] Parts of a product made in an economic zone. A foreign part names its lot, so its import line, value and duty rate are known.';
comment on table cst.ez_certificate_tax is '[Certificate taxes of economic zones|Customs|tax_type|base,rate_pct,paper,amount] Taxes beside the duty on a component certificate of an economic zone, in the order in which they are worked out.';
comment on table cst.ez_period is '[Periods of economic zones|Customs|id|first_day,last_day,status] A period of goods in customs custody in an economic zone. CLOSED = counted and agreed: no movement may be dated in it any more.';
comment on table cst.ez_count is '[Counts in economic zones|Customs|item_code|lot_no,book,counted,reason] What was found on the shelf at the end of a period in an economic zone.';

-- 3. New records, one set for each kind of zone ------------------------------------------------------------------------------------------
create table cst.zone_entry (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), permit_no text not null check (length(btrim(permit_no)) between 1 and 100), authority text not null check (length(btrim(authority)) between 1 and 200),
  issued_on date not null, last_day date not null, paper text check (length(paper) <= 200), note text check (length(note) <= 2000), ended_on date, ended_why text check (length(ended_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (last_day >= issued_on), check ((ended_on is null) = (ended_why is null)));
create unique index on cst.zone_entry (tenant_id, upper(btrim(permit_no))) where ended_on is null;
comment on table cst.zone_entry is '[Entry permits FREE_ZONE|Customs|id|permit_no,authority,issued_on,last_day] Entry permits of the zone authority: number, goods, quantity and last day. A customs file that names the number uses its quantity.';
create table cst.zone_entry_goods (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), entry_id uuid not null references cst.zone_entry (id) on delete cascade, item_code text not null check (length(item_code) between 1 and 60),
  quantity numeric(28, 10) not null check (quantity > 0), uom text not null, unique (entry_id, item_code));
create index on cst.zone_entry_goods (tenant_id);
comment on table cst.zone_entry_goods is '[Goods of entry permits FREE_ZONE|Customs|id|item_code,quantity,uom] The goods of an entry permit, in their base unit.';
create table cst.zone_approval (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), kind text not null check (kind in ('GOODS', 'OUTSIDE', 'MOVEMENT', 'LEAVE', 'ENTER', 'MOVE')), approval_no text not null check (length(btrim(approval_no)) between 1 and 100),
  authority text not null check (length(btrim(authority)) between 1 and 200), item_code text check (length(item_code) between 1 and 60), file_id uuid references cst.customs_file (id) on delete cascade, granted_on date not null, valid_until date, paper text check (length(paper) <= 200), note text check (length(note) <= 2000),
  undone_on date, undone_why text check (length(undone_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), check (valid_until >= granted_on), check (kind <> 'GOODS' or item_code is not null), check (kind not in ('LEAVE', 'ENTER', 'MOVE') or file_id is not null), check ((undone_on is null) = (undone_why is null)));
create index on cst.zone_approval (tenant_id, item_code);
create unique index on cst.zone_approval (file_id, kind) where undone_on is null and kind in ('LEAVE', 'ENTER', 'MOVE');
create index on cst.zone_approval (file_id);
comment on table cst.zone_approval is '[Approvals of the authority FREE_ZONE|Customs|id|kind,approval_no,item_code,granted_on,valid_until] What the zone authority approved: goods that the licence does not name, goods that leave for a time, one movement, or the transfer to another zone.';
create table cst.zone_outside (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), item_code text not null check (length(item_code) between 1 and 60), lot_no text check (length(lot_no) <= 100), qty numeric(28, 10) not null check (qty > 0), purpose text not null check (purpose in ('PROCESSING', 'REPAIR', 'EXHIBITION', 'TEST')),
  holder text not null check (length(btrim(holder)) between 1 and 200), out_on date not null, last_day date not null, paper_no text not null check (length(btrim(paper_no)) between 1 and 100), note text check (length(note) <= 2000), undone_on date, undone_why text check (length(undone_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  check (last_day >= out_on), check ((undone_on is null) = (undone_why is null)));
create index on cst.zone_outside (tenant_id, item_code, lot_no);
comment on table cst.zone_outside is '[Goods outside for a time FREE_ZONE|Customs|id|item_code,lot_no,qty,holder,out_on,last_day] Goods that leave the zone for processing, repair, an exhibition or a test, and have to be back by a day. They stay in the books of the zone.';
create table cst.zone_outside_move (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), outside_id uuid not null references cst.zone_outside (id) on delete cascade, kind text not null check (kind in ('BACK', 'STAYED', 'NEW_DAY')), qty numeric(28, 10) check (qty > 0),
  moved_on date not null, new_day date, paper_no text not null check (length(btrim(paper_no)) between 1 and 100), undone_why text check (length(undone_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), check ((kind = 'NEW_DAY') = (new_day is not null)), check ((kind = 'NEW_DAY') = (qty is null)));
create index on cst.zone_outside_move (outside_id);
create index on cst.zone_outside_move (tenant_id);
comment on table cst.zone_outside_move is '[What came back FREE_ZONE|Customs|id|kind,qty,moved_on,new_day,paper_no] What came back to the zone, what stayed outside for good under a declaration, and a later last day.';
create table cst.zone_fee (id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 200), jurisdiction text not null references md.cnt (cnt_code) on update cascade, direction text not null check (direction in ('IN', 'OUT', 'BOTH')), basis text not null check (basis in ('VALUE', 'UNIT', 'DECLARATION', 'YEAR')),
  rate numeric(18, 6) not null check (rate > 0), currency text not null check (currency ~ '^[A-Z]{3}$'), uom text check (length(uom) between 1 and 20), least numeric(18, 2) check (least >= 0), most numeric(18, 2) check (most >= 0), source_id uuid not null references cst.reg_source (id), effective_from date not null, effective_to date,
  note text check (length(note) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (effective_to >= effective_from), check (most >= least), check (basis <> 'VALUE' or rate <= 100), check ((basis = 'UNIT') = (uom is not null)), unique (name, jurisdiction, direction, effective_from));
create index on cst.zone_fee (jurisdiction);
create index on cst.zone_fee (source_id);
comment on table cst.zone_fee is '[Fees FREE_ZONE|Customs|id|name,direction,basis,rate,currency,effective_from] Fees of the zone authority with their legal source and the days they hold. Same for every organization.';

create table cst.ez_entry (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), permit_no text not null check (length(btrim(permit_no)) between 1 and 100), authority text not null check (length(btrim(authority)) between 1 and 200),
  issued_on date not null, last_day date not null, paper text check (length(paper) <= 200), note text check (length(note) <= 2000), ended_on date, ended_why text check (length(ended_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (last_day >= issued_on), check ((ended_on is null) = (ended_why is null)));
create unique index on cst.ez_entry (tenant_id, upper(btrim(permit_no))) where ended_on is null;
comment on table cst.ez_entry is '[Entry permits ECONOMIC_ZONE|Customs|id|permit_no,authority,issued_on,last_day] Entry permits of the zone authority: number, goods, quantity and last day. A customs file that names the number uses its quantity.';
create table cst.ez_entry_goods (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), entry_id uuid not null references cst.ez_entry (id) on delete cascade, item_code text not null check (length(item_code) between 1 and 60),
  quantity numeric(28, 10) not null check (quantity > 0), uom text not null, unique (entry_id, item_code));
create index on cst.ez_entry_goods (tenant_id);
comment on table cst.ez_entry_goods is '[Goods of entry permits ECONOMIC_ZONE|Customs|id|item_code,quantity,uom] The goods of an entry permit, in their base unit.';
create table cst.ez_approval (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), kind text not null check (kind in ('GOODS', 'OUTSIDE', 'MOVEMENT', 'LEAVE', 'ENTER', 'MOVE')), approval_no text not null check (length(btrim(approval_no)) between 1 and 100),
  authority text not null check (length(btrim(authority)) between 1 and 200), item_code text check (length(item_code) between 1 and 60), file_id uuid references cst.customs_file (id) on delete cascade, granted_on date not null, valid_until date, paper text check (length(paper) <= 200), note text check (length(note) <= 2000),
  undone_on date, undone_why text check (length(undone_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), check (valid_until >= granted_on), check (kind <> 'GOODS' or item_code is not null), check (kind not in ('LEAVE', 'ENTER', 'MOVE') or file_id is not null), check ((undone_on is null) = (undone_why is null)));
create index on cst.ez_approval (tenant_id, item_code);
create unique index on cst.ez_approval (file_id, kind) where undone_on is null and kind in ('LEAVE', 'ENTER', 'MOVE');
create index on cst.ez_approval (file_id);
comment on table cst.ez_approval is '[Approvals of the authority ECONOMIC_ZONE|Customs|id|kind,approval_no,item_code,granted_on,valid_until] What the zone authority approved: goods that the licence does not name, goods that leave for a time, one movement, or the transfer to another zone.';
create table cst.ez_outside (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), item_code text not null check (length(item_code) between 1 and 60), lot_no text check (length(lot_no) <= 100), qty numeric(28, 10) not null check (qty > 0), purpose text not null check (purpose in ('PROCESSING', 'REPAIR', 'EXHIBITION', 'TEST')),
  holder text not null check (length(btrim(holder)) between 1 and 200), out_on date not null, last_day date not null, paper_no text not null check (length(btrim(paper_no)) between 1 and 100), note text check (length(note) <= 2000), undone_on date, undone_why text check (length(undone_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  check (last_day >= out_on), check ((undone_on is null) = (undone_why is null)));
create index on cst.ez_outside (tenant_id, item_code, lot_no);
comment on table cst.ez_outside is '[Goods outside for a time ECONOMIC_ZONE|Customs|id|item_code,lot_no,qty,holder,out_on,last_day] Goods that leave the zone for processing, repair, an exhibition or a test, and have to be back by a day. They stay in the books of the zone.';
create table cst.ez_outside_move (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), outside_id uuid not null references cst.ez_outside (id) on delete cascade, kind text not null check (kind in ('BACK', 'STAYED', 'NEW_DAY')), qty numeric(28, 10) check (qty > 0),
  moved_on date not null, new_day date, paper_no text not null check (length(btrim(paper_no)) between 1 and 100), undone_why text check (length(undone_why) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), check ((kind = 'NEW_DAY') = (new_day is not null)), check ((kind = 'NEW_DAY') = (qty is null)));
create index on cst.ez_outside_move (outside_id);
create index on cst.ez_outside_move (tenant_id);
comment on table cst.ez_outside_move is '[What came back ECONOMIC_ZONE|Customs|id|kind,qty,moved_on,new_day,paper_no] What came back to the zone, what stayed outside for good under a declaration, and a later last day.';
create table cst.ez_fee (id uuid primary key default gen_random_uuid(), name text not null check (length(btrim(name)) between 1 and 200), jurisdiction text not null references md.cnt (cnt_code) on update cascade, direction text not null check (direction in ('IN', 'OUT', 'BOTH')), basis text not null check (basis in ('VALUE', 'UNIT', 'DECLARATION', 'YEAR')),
  rate numeric(18, 6) not null check (rate > 0), currency text not null check (currency ~ '^[A-Z]{3}$'), uom text check (length(uom) between 1 and 20), least numeric(18, 2) check (least >= 0), most numeric(18, 2) check (most >= 0), source_id uuid not null references cst.reg_source (id), effective_from date not null, effective_to date,
  note text check (length(note) <= 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check (effective_to >= effective_from), check (most >= least), check (basis <> 'VALUE' or rate <= 100), check ((basis = 'UNIT') = (uom is not null)), unique (name, jurisdiction, direction, effective_from));
create index on cst.ez_fee (jurisdiction);
create index on cst.ez_fee (source_id);
comment on table cst.ez_fee is '[Fees ECONOMIC_ZONE|Customs|id|name,direction,basis,rate,currency,effective_from] Fees of the zone authority with their legal source and the days they hold. Same for every organization.';

do $$
declare t text; c text;
begin
  foreach t in array '{ez_licence,ez_licence_goods,ez_order,ez_move,ez_certificate,ez_certificate_line,ez_certificate_tax,ez_period,ez_count,zone_entry,ez_entry,zone_entry_goods,ez_entry_goods,zone_approval,ez_approval,zone_outside,ez_outside,zone_outside_move,ez_outside_move,ez_valuation_rule,zone_fee,ez_fee}'::text[] loop
    t := 'cst.' || t;
    c := obj_description(t::regclass);
    execute format('comment on table %s is %L', t, replace(replace(c, 'FREE_ZONE', 'of free zones'), 'ECONOMIC_ZONE', 'of economic zones'));
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    if exists (select 1 from pg_attribute a where a.attrelid = t::regclass and a.attname = 'tenant_id') then
      execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
      execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
      execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    else
      execute format('create policy managers_read on %s for select to authenticated using ((select public.fn_is_manager()))', t);
    end if;
    perform audit.fn_attach(t::regclass);
  end loop;
end $$;
select ops.fn_text_fields_add(array['cst.ez_valuation_rule||note', 'cst.ez_licence|tenant_id|note', 'cst.ez_order|tenant_id|note,reason', 'cst.ez_move|tenant_id|reason', 'cst.ez_certificate|tenant_id|note,reason', 'cst.ez_period|tenant_id|note', 'cst.ez_count|tenant_id|reason',
  'cst.zone_entry|tenant_id|note,ended_why', 'cst.ez_entry|tenant_id|note,ended_why', 'cst.zone_approval|tenant_id|note,undone_why', 'cst.ez_approval|tenant_id|note,undone_why', 'cst.zone_outside|tenant_id|note,undone_why', 'cst.ez_outside|tenant_id|note,undone_why',
  'cst.zone_outside_move|tenant_id|undone_why', 'cst.ez_outside_move|tenant_id|undone_why', 'cst.zone_fee||name,note', 'cst.ez_fee||name,note']);

-- 4. What looks at both kinds of zone reads them side by side; nothing is written through these views ---------------------------------------

do $$
declare x text;
begin
  foreach x in array '{zone_order:ez_order,zone_move:ez_move,zone_licence:ez_licence,zone_licence_goods:ez_licence_goods,component_certificate:ez_certificate,component_line:ez_certificate_line,valuation_rule:ez_valuation_rule,custody_period:ez_period}'::text[] loop
    execute format('create view cst.%I with (security_invoker = true) as select * from cst.%I union all select * from cst.%I', 'v_' || split_part(x, ':', 1), split_part(x, ':', 1), split_part(x, ':', 2));
    execute format('revoke all on cst.%I from public, anon, authenticated', 'v_' || split_part(x, ':', 1));
    execute format('grant select on cst.%I to authenticated', 'v_' || split_part(x, ':', 1));
  end loop;
end $$;
do $$
declare f regproc; v text; n text;
begin
  foreach f in array '{cst.fn_zone_work,cst.fn_zone_places,cst.fn_zone_goods,cst.fn_zone_parts,cst.fn_made,cst.fn_made_moves,cst.fn_zone_unlicensed,cst.fn_year_open,cst.fn_unconfirmed,ops.fn_module_open_work,cst.fn_tab_company,ops.fn_area_of,public.fn_customs_profile,goods_services.period_open}'::regproc[] loop
    v := pg_get_functiondef(f); n := v;
    foreach n in array '{zone_order,zone_move,zone_licence_goods,zone_licence,component_certificate,component_line,valuation_rule,custody_period}'::text[] loop v := regexp_replace(v, '\mcst\.' || n || '\M', 'cst.v_' || n, 'g'); end loop;
    if v = pg_get_functiondef(f) then raise exception 'No zone table is in %', f; end if;
    execute v;
  end loop;
end $$;
select pg_temp.patch('cst.fn_zone_unlicensed', $a$and b.customs_regime in ('FREE_ZONE', 'ECONOMIC_ZONE') and not k.covered$a$, $b$and b.customs_regime in ('FREE_ZONE', 'ECONOMIC_ZONE') and not k.covered
    and not exists (select 1 from cst.zone_approval a where b.customs_regime = 'FREE_ZONE' and a.tenant_id = p_tenant and a.kind = 'GOODS' and a.item_code = b.item_code and a.undone_on is null and public.fn_today() between a.granted_on and coalesce(a.valid_until, public.fn_today()))
    and not exists (select 1 from cst.ez_approval a where b.customs_regime = 'ECONOMIC_ZONE' and a.tenant_id = p_tenant and a.kind = 'GOODS' and a.item_code = b.item_code and a.undone_on is null and public.fn_today() between a.granted_on and coalesce(a.valid_until, public.fn_today()))$b$);

-- 5. Free zones: what was there, now for free zones alone --------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_zone_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('FZN');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('ZONES', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('is_admin', public.is_platform_admin(), 'on', public.fn_module_on(v_t, 'CST'),
    'periods', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'regime', p.regime, 'first_day', p.first_day, 'last_day', p.last_day, 'status', p.status, 'reference', p.reference, 'note', p.note,
        'prepared_by', (select u.full_name from public.users u where u.id = p.prepared_by), 'closed_by', (select u.full_name from public.users u where u.id = p.closed_by), 'closed_at', p.closed_at::date,
        'last', not exists (select 1 from cst.custody_period n where n.tenant_id = v_t and n.regime = p.regime and n.first_day > p.first_day)) order by p.last_day desc, p.regime)
      from cst.custody_period p where p.tenant_id = v_t), '[]'),
    'certificates', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' - 'approved_by' - 'prepared_by' || jsonb_build_object('money', to_jsonb(m), 'taxes', coalesce((select jsonb_agg(to_jsonb(t) order by t.place) from cst.fn_certificate_taxes(c.id) t), '[]'), 'recipe_version', (select r.version from goods_services.recipe r where r.recipe_id = c.recipe_id),
        'prepared_by', (select u.full_name from public.users u where u.id = c.prepared_by), 'approved_by', (select u.full_name from public.users u where u.id = c.approved_by),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'certificate_id' || jsonb_build_object('declaration_no', d.declaration_no, 'line_no', dl.line_no) order by l.id)
          from cst.component_line l left join goods_services.lot z on z.organization_uid = v_co and z.item_code = l.item_code and z.lot_no = l.lot_no
          left join cst.declaration_line dl on dl.id = z.declaration_line_id left join cst.declaration d on d.id = dl.declaration_id where l.certificate_id = c.id), '[]')) order by c.created_at desc)
      from cst.component_certificate c cross join lateral cst.fn_certificate_money(c.id) m where c.tenant_id = v_t), '[]'),
    'licences', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object(
        'goods', (select coalesce(jsonb_agg(g.item_code order by g.item_code), '[]') from cst.zone_licence_goods g where g.licence_id = l.id)) order by l.valid_to desc nulls first, l.licence_no)
      from cst.zone_licence l where l.tenant_id = v_t), '[]'),
    'unlicensed', coalesce((select jsonb_agg(to_jsonb(u) order by u.regime, u.item_code, u.lot_no) from cst.fn_zone_unlicensed(v_t) u where u.regime = 'FREE_ZONE'), '[]'),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'created_at' - 'updated_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'verified_on', s.verified_on, 'url', s.url) order by r.regime, r.effective_from desc)
      from cst.valuation_rule r join cst.reg_source s on s.id = r.source_id), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'module', s.module, 'regulation', s.regulation, 'article', s.article) order by s.regulation, s.article)
      from cst.reg_source s where s.module in ('FZN', 'CST')), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('regime', b.customs_regime, 'item_code', b.item_code, 'lot_no', b.lot_no, 'left', b.balance_qty, 'uom', g.base_uom,
        'unit_value', v.value, 'rate_pct', v.rate_pct, 'currency', v.currency) order by b.item_code, b.lot_no)
      from goods_services.custody_balance b join goods_services.goods_services g on g.organization_uid = b.organization_uid and g.item_code = b.item_code
      cross join lateral cst.fn_lot_value(v_co, b.item_code, b.lot_no, 1) v
      where b.organization_uid = v_co and b.balance_qty > 0 and b.customs_regime = 'FREE_ZONE'), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_making()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('FZN');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('ZONES', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' - 'finished_by' || jsonb_build_object('description', g.description,
        'recipe_version', (select r.version from goods_services.recipe r where r.recipe_id = o.recipe_id),
        'prepared_by', (select u.full_name from public.users u where u.id = o.prepared_by), 'finished_by', (select u.full_name from public.users u where u.id = o.finished_by),
        'materials', coalesce((select jsonb_agg(to_jsonb(w) - 'order_id' - 'regime' - 'finished_on' || jsonb_build_object('uom', n.base_uom) order by w.item_code, w.lot_no) from cst.fn_zone_work(v_t, public.fn_today()) w
          left join goods_services.goods_services n on n.organization_uid = v_co and n.item_code = w.item_code where w.order_id = o.id), '[]'),
        'expected', cst.fn_zone_recipe(v_co, o.recipe_id, coalesce(o.produced, greatest(o.planned - cst.fn_zone_parts(o.id), 0)), o.started_on), 'in_parts', cst.fn_zone_parts(o.id), 'part_of', o.part_of,
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'item_code', m.item_code, 'lot_no', m.lot_no, 'qty', m.qty, 'moved_on', m.moved_on, 'reason', m.reason, 'reverses_id', m.reverses_id,
            'undone', exists (select 1 from cst.zone_move b where b.reverses_id = m.id), 'by', (select u.full_name from public.users u where u.id = m.created_by)) order by m.id desc)
          from cst.zone_move m where m.order_id = o.id), '[]')) order by o.status = 'OPEN' desc, o.started_on desc, o.created_at desc)
      from cst.zone_order o left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = o.item_code where o.tenant_id = v_t), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('regime', r.regime) || to_jsonb(s) || jsonb_build_object('uom', g.base_uom, 'description', g.description) order by r.regime, s.item_code, s.lot_no)
      from (select 'FREE_ZONE'::text as regime) r cross join lateral cst.fn_zone_places(v_t, r.regime, public.fn_today()) s
      left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = s.item_code where s.book <> 0 or s.in_store <> 0 or s.in_work <> 0), '[]'),
    'goods', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('uom', g.base_uom, 'description', g.description) order by s.regime, s.item_code)
      from cst.fn_zone_goods(v_t, public.fn_today()) s left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = s.item_code where s.regime = 'FREE_ZONE'), '[]'),
    'outside', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'regime', m.regime, 'kind', m.kind, 'item_code', m.item_code, 'qty', m.qty, 'moved_on', m.moved_on, 'reference', m.reference, 'reason', m.reason, 'reverses_id', m.reverses_id,
        'undone', exists (select 1 from cst.zone_move b where b.reverses_id = m.id), 'by', (select u.full_name from public.users u where u.id = m.created_by)) order by m.id desc)
      from cst.zone_move m where m.tenant_id = v_t and m.order_id is null), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_period_lines(p_period uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p cst.custody_period;
begin
  perform public.fn_need_module('FZN');
  if not ops.fn_may('ZONES', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  select * into p from cst.custody_period where id = p_period and tenant_id = public.current_tenant_id();
  if p.id is null then raise exception 'Period not found'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('uom', g.base_uom, 'description', g.description, 'in_store', w.in_store, 'in_work', w.in_work, 'in_products', w.in_products, 'waste', w.waste,
      'accepted_as', a.accepted_as, 'accepted_qty', a.accepted_qty, 'accepted_pct', a.accepted_pct, 'accepted_ref', a.accepted_ref, 'duty_each', v.value * v.rate_pct / 100, 'currency', v.currency) order by x.item_code, x.lot_no) from (
      select l.item_code, l.lot_no, l.opening, l.received, l.used, l.released, l.destroyed, l.book, c.counted, c.reason
        from cst.fn_custody_ledger(p.tenant_id, p.regime, p.first_day, p.last_day) l
        left join cst.custody_count c on c.period_id = p.id and c.item_code = l.item_code and c.lot_no = l.lot_no where p.status = 'OPEN'
      union all
      select c.item_code, c.lot_no, c.opening, c.received, c.used, c.released, c.destroyed, c.book, c.counted, c.reason from cst.custody_count c where c.period_id = p.id and p.status = 'CLOSED') x
    left join cst.custody_count a on a.period_id = p.id and a.item_code = x.item_code and a.lot_no = x.lot_no
    left join lateral cst.fn_lot_value(core.tenant_org(p.tenant_id), x.item_code, x.lot_no, 1) v on p.regime = 'FREE_ZONE'
    left join cst.fn_zone_places(p.tenant_id, p.regime, p.last_day) w on p.regime = 'FREE_ZONE' and w.item_code = x.item_code and w.lot_no = x.lot_no
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(p.tenant_id) and g.item_code = x.item_code), '[]');
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_period_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.custody_period; v_from date := nullif(p ->> 'first_day', '')::date; v_to date := nullif(p ->> 'last_day', '')::date; v_last date; x jsonb;
begin
  perform public.fn_need_module('FZN');
  if v_id is null then
    if p ->> 'regime' is null or p ->> 'regime' not in ('FREE_ZONE', 'TEMPORARY_ADMISSION', 'BONDED') then raise exception 'Choose the zone'; end if;
    if v_from is null or v_to is null then raise exception 'Enter the first and the last day'; end if;
    if v_to < v_from then raise exception 'The last day is before the first day'; end if;
    if v_to > public.fn_today() then raise exception 'A period can be counted when it is over'; end if;
    select max(o.last_day) into v_last from cst.custody_period o where o.tenant_id = v_t and o.regime = p ->> 'regime';
    if v_from <> v_last + 1 then raise exception 'The next period starts on %', v_last + 1; end if;
    if exists (select 1 from cst.custody_period o where o.tenant_id = v_t and o.regime = p ->> 'regime' and o.status = 'OPEN') then raise exception 'Close the period before it first'; end if;
    insert into cst.custody_period (tenant_id, regime, first_day, last_day, note) values (v_t, p ->> 'regime', v_from, v_to, nullif(trim(p ->> 'note'), '')) returning id into v_id;
    return v_id;
  end if;
  select * into c from cst.custody_period where id = v_id and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  for x in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]')) loop
    if nullif(x ->> 'counted', '') is null then
      delete from cst.custody_count where period_id = v_id and item_code = x ->> 'item_code' and lot_no = x ->> 'lot_no';
      continue;
    end if;
    if (x ->> 'counted')::numeric < 0 then raise exception 'A quantity cannot be below 0'; end if;
    if not exists (select 1 from goods_services.lot l where l.organization_uid = core.tenant_org(v_t) and l.item_code = x ->> 'item_code' and l.lot_no = x ->> 'lot_no' and l.customs_regime = c.regime and l.received_on <= c.last_day) then
      raise exception 'Lot % is not in this period', x ->> 'lot_no'; end if;
    insert into cst.custody_count (period_id, tenant_id, item_code, lot_no, counted, reason) values (v_id, v_t, x ->> 'item_code', x ->> 'lot_no', (x ->> 'counted')::numeric, nullif(trim(x ->> 'reason'), ''))
    on conflict (period_id, item_code, lot_no) do update set counted = excluded.counted, reason = excluded.reason;
    perform cst.fn_shortage_save(v_id, c.regime, x);
  end loop;
  -- whoever typed the counts prepared the period
  update cst.custody_period set prepared_by = auth.uid(), note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_period_close(p_period uuid, p_reference text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'APPROVE'); c cst.custody_period; r record;
begin
  perform public.fn_need_module('FZN');
  select * into c from cst.custody_period where id = p_period and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  perform cst.fn_two_people(v_t, c.prepared_by);
  for r in select l.*, n.counted, n.reason, n.accepted_qty from cst.fn_custody_ledger(v_t, c.regime, c.first_day, c.last_day) l
      left join cst.custody_count n on n.period_id = c.id and n.item_code = l.item_code and n.lot_no = l.lot_no loop
    if r.book < 0 then raise exception 'Lot % is below 0 on the last day. Correct its movements first.', r.lot_no; end if;
    if r.counted is null then
      if r.book <> 0 then raise exception 'Lot % is not counted yet', r.lot_no; end if;
      insert into cst.custody_count (period_id, tenant_id, item_code, lot_no, counted) values (c.id, v_t, r.item_code, r.lot_no, 0);
    elsif r.counted <> r.book and r.reason is null then raise exception 'Lot %: enter the reason of the difference', r.lot_no;
    elsif r.accepted_qty > r.book - r.counted then raise exception 'Lot %: more is accepted than is missing', r.lot_no;
    end if;
    update cst.custody_count set opening = r.opening, received = r.received, used = r.used, released = r.released, destroyed = r.destroyed, book = r.book
      where period_id = c.id and item_code = r.item_code and lot_no = r.lot_no;
  end loop;
  update cst.custody_period set status = 'CLOSED', closed_by = auth.uid(), closed_at = now(), reference = nullif(trim(p_reference), ''), updated_at = now() where id = c.id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_period_reopen(p_period uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'APPROVE'); c cst.custody_period;
begin
  perform public.fn_need_module('FZN');
  select * into c from cst.custody_period where id = p_period and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'OPEN' then raise exception 'This period is open'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if exists (select 1 from cst.custody_period n where n.tenant_id = v_t and n.regime = c.regime and n.first_day > c.first_day) then raise exception 'Only the last period can be opened again'; end if;
  update cst.custody_period set status = 'OPEN', prepared_by = auth.uid(), closed_by = null, closed_at = null, note = left(concat_ws(E'\n', c.note, public.fn_today() || ': ' || trim(p_reason)), 2000), updated_at = now() where id = c.id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_licence_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; v_regime text := p ->> 'regime'; v_code text;
begin
  perform public.fn_need_module('FZN');
  if v_regime is distinct from 'FREE_ZONE' then raise exception 'Choose the zone'; end if;
  if not public.fn_module_on(v_t, 'FZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if nullif(trim(p ->> 'licence_no'), '') is null or nullif(trim(p ->> 'zone_name'), '') is null or nullif(trim(p ->> 'activity'), '') is null then raise exception 'Enter the number of the licence, the zone and the approved activity'; end if;
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter from which day the licence holds'; end if;
  if v_id is null then
    insert into cst.zone_licence (tenant_id, regime, licence_no, zone_name, activity, valid_from) values (v_t, v_regime, trim(p ->> 'licence_no'), trim(p ->> 'zone_name'), trim(p ->> 'activity'), (p ->> 'valid_from')::date) returning id into v_id;
  end if;
  update cst.zone_licence set regime = v_regime, licence_no = trim(p ->> 'licence_no'), zone_name = trim(p ->> 'zone_name'), activity = trim(p ->> 'activity'), valid_from = (p ->> 'valid_from')::date,
    zone_kind = nullif(p ->> 'zone_kind', ''), customs_office = nullif(trim(p ->> 'customs_office'), ''), valid_to = nullif(p ->> 'valid_to', '')::date, document_ref = nullif(trim(p ->> 'document_ref'), ''),
    note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id and tenant_id = v_t;
  if not found then raise exception 'Licence not found'; end if;
  delete from cst.zone_licence_goods where licence_id = v_id;
  for v_code in select distinct value from jsonb_array_elements_text(coalesce(p -> 'goods', '[]')) loop
    if not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_code) then raise exception 'The goods % are not in your list', v_code; end if;
    insert into cst.zone_licence_goods (licence_id, tenant_id, item_code) values (v_id, v_t, v_code);
  end loop;
  return v_id;
exception when unique_violation then raise exception 'You already have a licence with this number';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_rule_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; s cst.reg_source;
begin
  perform public.fn_need_module('FZN');
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the valuation rules' using errcode = '42501'; end if;
  if p ->> 'regime' is distinct from 'FREE_ZONE' then raise exception 'Choose the zone'; end if;
  select * into s from cst.reg_source where id = nullif(p ->> 'source_id', '')::uuid;
  if s.id is null then raise exception 'Choose the legal source of the rule'; end if;
  if nullif(p ->> 'effective_from', '') is null then raise exception 'Enter from which day the rule holds'; end if;
  if v_id is not null and exists (select 1 from cst.component_certificate c where c.rule_id = v_id and c.status in ('APPROVED', 'RELEASED')) then
    raise exception 'This rule was used in a certificate. End it and add a new one.'; end if;
  if v_id is null then
    insert into cst.valuation_rule (regime, jurisdiction, basis, source_id, effective_from) values (p ->> 'regime', s.jurisdiction, p ->> 'basis', s.id, (p ->> 'effective_from')::date) returning id into v_id;
  end if;
  update cst.valuation_rule set regime = p ->> 'regime', jurisdiction = s.jurisdiction, with_costs = coalesce((p ->> 'with_costs')::boolean, false) and p ->> 'basis' = 'FOREIGN_PARTS', basis = p ->> 'basis',
    capped = coalesce((p ->> 'capped')::boolean, false), source_id = s.id, effective_from = (p ->> 'effective_from')::date, effective_to = nullif(p ->> 'effective_to', '')::date, note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  if not found then raise exception 'Rule not found'; end if;
  return v_id;
exception when unique_violation then raise exception 'There is already a rule that starts on this day';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_rule_end(p_rule uuid, p_last_day date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.fn_need_module('FZN');
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the valuation rules' using errcode = '42501'; end if;
  if exists (select 1 from cst.component_certificate c where c.rule_id = p_rule and c.status in ('APPROVED', 'RELEASED') and c.made_on > p_last_day) then raise exception 'A certificate after this day uses the rule'; end if;
  update cst.valuation_rule set effective_to = p_last_day, updated_at = now() where id = p_rule;
  if not found then raise exception 'Rule not found'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_certificate_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.component_certificate; x jsonb; v record; i int := 0; v_no text := nullif(trim(p ->> 'certificate_no'), '');
  v_regime text := p ->> 'regime'; v_made date := cst.fn_day(p ->> 'made_on'); v_uom text; v_rule uuid; v_q numeric; v_cur text := coalesce(nullif(upper(p ->> 'currency'), ''), 'EGP');
begin
  perform public.fn_need_module('FZN');
  if not public.fn_module_on(v_t, 'FZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = p ->> 'item_code';
  if v_regime is distinct from 'FREE_ZONE' then raise exception 'Choose the zone'; end if;
  if v_uom is null then raise exception 'Choose the product'; end if;
  if coalesce(nullif(p ->> 'quantity', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'Add at least one part'; end if;
  select r.id into v_rule from cst.valuation_rule r where r.regime = v_regime and r.jurisdiction = coalesce(substring(v_co, 1, 2), 'EG') and r.effective_from <= v_made and (r.effective_to is null or r.effective_to >= v_made) order by r.effective_from desc limit 1;
  if v_id is null then
    if v_no is null then select 'CC-' || to_char(public.fn_today(), 'YYYY') || '-' || (count(*) + 1) into v_no from cst.component_certificate where tenant_id = v_t; end if;
    insert into cst.component_certificate (tenant_id, certificate_no, regime, item_code, quantity, uom, made_on) values (v_t, v_no, v_regime, p ->> 'item_code', (p ->> 'quantity')::numeric, v_uom, v_made) returning id into v_id;
  else
    select * into c from cst.component_certificate where id = v_id and tenant_id = v_t for update;
    if c.id is null then raise exception 'Certificate not found'; end if;
    if c.status <> 'DRAFT' then raise exception 'Only a draft can be changed. Send the certificate back first.'; end if;
    v_no := coalesce(v_no, c.certificate_no);
  end if;
  update cst.component_certificate set certificate_no = v_no, regime = v_regime, item_code = p ->> 'item_code', quantity = (p ->> 'quantity')::numeric, uom = v_uom, made_on = v_made, production_ref = nullif(trim(p ->> 'production_ref'), ''),
    currency = v_cur, manufacturing_cost = nullif(p ->> 'manufacturing_cost', '')::numeric, operating_cost = nullif(p ->> 'operating_cost', '')::numeric, selling_price = nullif(p ->> 'selling_price', '')::numeric,
    stock_value = nullif(p ->> 'stock_value', '')::numeric, product_rate_pct = nullif(p ->> 'product_rate_pct', '')::numeric, rule_id = v_rule,
    -- the version of the bill of material that held on the day it was made
    recipe_id = (select max(r.recipe_id) from goods_services.recipe r where r.organization_uid = v_co and r.item_code = p ->> 'item_code' and r.status <> 'DRAFT' and r.effective_from <= v_made and (r.effective_to is null or r.effective_to >= v_made)),
    note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
  delete from cst.component_line where certificate_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'lines') loop
    i := i + 1; v_q := nullif(x ->> 'quantity', '')::numeric;
    if coalesce(v_q, 0) <= 0 then raise exception 'Line %: enter a quantity above 0', i; end if;
    if x ->> 'kind' = 'FOREIGN' then
      if not exists (select 1 from goods_services.lot l where l.organization_uid = v_co and l.item_code = x ->> 'item_code' and l.lot_no = x ->> 'lot_no' and l.customs_regime = v_regime) then
        raise exception 'Line %: choose a lot that is in custody under this regime', i; end if;
      -- the value and the rate come from the import, never from what is typed
      select * into v from cst.fn_lot_value(v_co, x ->> 'item_code', x ->> 'lot_no', v_q);
      if v.value is null then raise exception 'Line %: the import of lot % has no value or no exchange rate', i, x ->> 'lot_no'; end if;
      if v.currency <> v_cur then raise exception 'Line %: the import was valued in %, the certificate is in %', i, v.currency, v_cur; end if;
      insert into cst.component_line (certificate_id, tenant_id, kind, item_code, lot_no, quantity, value, duty_rate_pct) values (v_id, v_t, 'FOREIGN', x ->> 'item_code', x ->> 'lot_no', v_q, v.value, v.rate_pct);
    else
      if nullif(trim(x ->> 'item_code'), '') is null then raise exception 'Line %: enter the local part', i; end if;
      if nullif(x ->> 'value', '') is null then raise exception 'Line %: enter the value', i; end if;
      if (x ->> 'value')::numeric < 0 then raise exception 'An amount cannot be below 0'; end if;
      insert into cst.component_line (certificate_id, tenant_id, kind, item_code, quantity, value) values (v_id, v_t, 'LOCAL', trim(x ->> 'item_code'), v_q, (x ->> 'value')::numeric);
    end if;
  end loop;
  if p ? 'taxes' then perform cst.fn_certificate_taxes_put(v_id, v_t, p -> 'taxes'); end if;
  return v_id;
exception when unique_violation then raise exception 'You already have a certificate with this number';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_certificate_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', ops.fn_step_level(p ->> 'action')); v_co text := core.tenant_org(v_t); act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); c cst.component_certificate; m record; l record; v_id bigint; v_day date := cst.fn_day(p ->> 'day');
begin
  perform public.fn_need_module('FZN');
  select * into c from cst.component_certificate where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Certificate not found'; end if;
  if not coalesce((act = 'APPROVE' and c.status = 'DRAFT') or (act = 'RELEASE' and c.status = 'APPROVED') or (act = 'BACK' and c.status in ('APPROVED', 'RELEASED')) or (act = 'CANCEL' and c.status in ('DRAFT', 'APPROVED')), false) then
    raise exception 'This step is not possible now. Open the certificate again: it may have changed.'; end if;
  if act in ('BACK', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'APPROVE' then
    perform cst.fn_two_people(v_t, c.prepared_by);
    if c.rule_id is null then raise exception 'There is no valuation rule for this regime and day. A portal admin adds it with its legal source.'; end if;
    if v_note is null and not exists (select 1 from cst.valuation_rule r join cst.reg_source s on s.id = r.source_id where r.id = c.rule_id and s.verified_on is not null) then
      raise exception 'The legal source of the valuation rule is not confirmed. Enter why the certificate may go ahead.'; end if;
    select * into m from cst.fn_certificate_money(c.id);
    if m.customs_basis is null or m.duty is null then raise exception 'The rule needs a value that is missing: a duty rate, the costs or the selling price'; end if;
    if exists (select 1 from cst.fn_certificate_taxes(c.id) t where t.amount is null) then raise exception 'A tax is worked out on the selling price. Enter the selling price first.'; end if;
    update cst.component_tax x set amount = t.amount from cst.fn_certificate_taxes(c.id) t where x.certificate_id = c.id and x.place = t.place;
    update cst.component_certificate set status = 'APPROVED', approved_by = auth.uid(), reason = v_note, foreign_value = m.foreign_value, local_value = m.local_value, customs_basis = m.customs_basis, duty = m.duty, updated_at = now() where id = c.id;
  elsif act = 'RELEASE' then
    if v_ref is null then raise exception 'Enter the number of the customs declaration that releases the goods'; end if;
    perform cst.fn_may_go_out(v_t, c.id, v_day);
    for l in select * from cst.component_line where certificate_id = c.id and kind = 'FOREIGN' order by id loop
      if l.quantity > coalesce((select b.balance_qty from goods_services.custody_balance b where b.organization_uid = v_co and b.item_code = l.item_code and b.lot_no = l.lot_no), 0) then
        raise exception 'Lot % has less in custody than the certificate needs', l.lot_no using errcode = '23514'; end if;
      insert into goods_services.custody_release (organization_uid, item_code, lot_no, reason, qty, released_on, declaration_ref, note)
        values (v_co, l.item_code, l.lot_no, 'LOCAL_USE_DUTY_PAID', l.quantity, v_day, v_ref, c.certificate_no) returning release_id into v_id;
      update cst.component_line set release_id = v_id where id = l.id;
    end loop;
    update cst.component_certificate set status = 'RELEASED', release_ref = v_ref, released_on = v_day, updated_at = now() where id = c.id;
  elsif act = 'BACK' then
    for l in select r.* from cst.component_line x join goods_services.custody_release r on r.release_id = x.release_id where x.certificate_id = c.id
        and not exists (select 1 from goods_services.custody_release b where b.organization_uid = r.organization_uid and b.reverses_id = r.release_id) loop
      insert into goods_services.custody_release (organization_uid, item_code, lot_no, kind, reverses_id, reason, qty, released_on, declaration_ref, note)
        values (l.organization_uid, l.item_code, l.lot_no, 'REVERSAL', l.release_id, l.reason, l.qty, public.fn_today(), l.declaration_ref, v_note);
    end loop;
    update cst.component_line set release_id = null where certificate_id = c.id;
    update cst.component_tax set amount = null where certificate_id = c.id;
    update cst.component_certificate set status = 'DRAFT', approved_by = null, reason = v_note, foreign_value = null, local_value = null, customs_basis = null, duty = null, release_ref = null, released_on = null, updated_at = now() where id = c.id;
  else
    update cst.component_certificate set status = 'CANCELLED', reason = v_note, updated_at = now() where id = c.id;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_order_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; o cst.zone_order; v_no text := nullif(trim(p ->> 'order_no'), ''); v_regime text := p ->> 'regime'; v_item text := p ->> 'item_code';
  v_day date := cst.fn_day(p ->> 'started_on'); v_uom text; v_first date;
begin
  perform public.fn_need_module('FZN');
  if v_regime is distinct from 'FREE_ZONE' then raise exception 'Choose the zone'; end if;
  if not public.fn_module_on(v_t, 'FZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item;
  if v_uom is null then raise exception 'Choose the product'; end if;
  if coalesce(nullif(p ->> 'planned', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_id is null then
    if v_no is null then select 'PRD-' || to_char(public.fn_today(), 'YYYY') || '-' || (count(*) + 1) into v_no from cst.zone_order where tenant_id = v_t; end if;
    insert into cst.zone_order (tenant_id, order_no, regime, item_code, uom, planned, started_on) values (v_t, v_no, v_regime, v_item, v_uom, (p ->> 'planned')::numeric, v_day) returning id into v_id;
  else
    select * into o from cst.zone_order where id = v_id and tenant_id = v_t for update;
    if o.id is null then raise exception 'Order not found'; end if;
    if o.status <> 'OPEN' then raise exception 'Only an open order can be changed'; end if;
    select min(m.moved_on) into v_first from cst.zone_move m where m.order_id = o.id;
    if v_first is not null and (o.regime, o.item_code) is distinct from (v_regime, v_item) then raise exception 'This order has movements: its zone and its product stay'; end if;
    if v_no is distinct from o.order_no and v_no is not null and (o.part_of is not null or exists (select 1 from cst.zone_order x where x.part_of = o.id)) then raise exception 'An order that was delivered in parts keeps its number'; end if;
    if v_day > v_first then raise exception 'The first movement was on %. The order cannot start after it.', v_first; end if;
  end if;
  update cst.zone_order set order_no = coalesce(v_no, order_no), regime = v_regime, item_code = v_item, uom = v_uom, planned = (p ->> 'planned')::numeric, started_on = v_day, note = nullif(trim(p ->> 'note'), ''),
    recipe_id = (select max(r.recipe_id) from goods_services.recipe r where r.organization_uid = v_co and r.item_code = v_item and r.status <> 'DRAFT' and r.effective_from <= v_day and (r.effective_to is null or r.effective_to >= v_day)),
    prepared_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
exception when unique_violation then raise exception 'You already have an order with this number';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_order_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); o cst.zone_order; v_day date := cst.fn_day(p ->> 'day'); v_last date;
begin
  perform public.fn_need_module('FZN');
  select * into o from cst.zone_order where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if not coalesce((act in ('FINISH', 'CANCEL') and o.status = 'OPEN') or (act = 'BACK' and o.status = 'FINISHED'), false) then raise exception 'This step is not possible now. Open the order again: it may have changed.'; end if;
  if act in ('BACK', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'FINISH' then
    if coalesce(nullif(p ->> 'produced', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
    if not exists (select 1 from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and w.used > 0) then raise exception 'No material is in work for this order'; end if;
    select max(m.moved_on) into v_last from cst.zone_move m where m.order_id = o.id;
    if v_day < v_last then raise exception 'The last movement was on %. The order cannot end before it.', v_last; end if;
    perform goods_services.period_open(v_co, o.regime, v_day);
    update cst.zone_order set status = 'FINISHED', produced = (p ->> 'produced')::numeric, finished_on = v_day, finished_by = auth.uid(), reason = v_note, updated_at = now() where id = o.id;
  elsif act = 'BACK' then
    if cst.fn_zone_left(v_t, o.regime, o.item_code, null) < o.produced then raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
    perform goods_services.period_open(v_co, o.regime, o.finished_on);
    update cst.zone_order set status = 'OPEN', produced = null, finished_on = null, finished_by = null, reason = v_note, updated_at = now() where id = o.id;
  else
    if exists (select 1 from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and (w.used, w.scrap, w.loss, w.byproduct) <> (0, 0, 0, 0)) then raise exception 'Take the movements of this order back first'; end if;
    update cst.zone_order set status = 'CANCELLED', reason = v_note, updated_at = now() where id = o.id;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_order_part(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); o cst.zone_order; v_made numeric := nullif(p ->> 'produced', '')::numeric; v_day date := cst.fn_day(p ->> 'day');
  v_last date; v_id uuid; m record; v_left numeric; v_n integer := 0;
begin
  perform public.fn_need_module('FZN');
  select * into o from cst.zone_order where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if o.status <> 'OPEN' then raise exception 'This step is not possible now. Open the order again: it may have changed.'; end if;
  if o.part_of is not null then raise exception 'A part is not divided again. Deliver another part of its order.'; end if;
  if coalesce(v_made, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  select max(x.moved_on) into v_last from cst.zone_move x where x.order_id = o.id;
  if v_day < greatest(v_last, o.started_on) then raise exception 'The last movement was on %. The order cannot end before it.', greatest(v_last, o.started_on); end if;
  perform goods_services.period_open(v_co, o.regime, v_day);
  insert into cst.zone_order (tenant_id, order_no, regime, item_code, uom, planned, started_on, recipe_id, part_of, prepared_by)
    values (v_t, o.order_no || '/' || (select count(*) + 1 from cst.zone_order x where x.part_of = o.id), o.regime, o.item_code, o.uom, v_made, o.started_on, o.recipe_id, o.id, auth.uid()) returning id into v_id;
  for m in select x ->> 'item_code' as item, nullif(x ->> 'lot_no', '') as lot, sum(nullif(x ->> 'qty', '')::numeric) as q from jsonb_array_elements(coalesce(p -> 'materials', '[]')) x group by 1, 2 having coalesce(sum(nullif(x ->> 'qty', '')::numeric), 0) <> 0 loop
    select coalesce(sum(w.used), 0) into v_left from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and w.item_code = m.item and w.lot_no is not distinct from m.lot;
    if m.q < 0 then raise exception 'Quantity must be more than 0'; end if;
    if m.q > v_left then raise exception 'Only % of % is in work', trim_scale(v_left), coalesce(m.lot, m.item) using errcode = '23514'; end if;
    -- out of the work of the order and into its part, on one day: the store never sees it
    insert into cst.zone_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference)
      values (v_t, o.regime, o.id, 'RETURN', m.item, m.lot, m.q, v_day, (select x.order_no from cst.zone_order x where x.id = v_id)), (v_t, o.regime, v_id, 'ISSUE', m.item, m.lot, m.q, v_day, o.order_no);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Enter the material that is in this part'; end if;
  if not exists (select 1 from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and w.used > 0) then raise exception 'This is all the material of the order. Finish the order instead.'; end if;
  update cst.zone_order set status = 'FINISHED', produced = v_made, finished_on = v_day, finished_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_move_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); o cst.zone_order; v_kind text := p ->> 'kind'; v_item text := p ->> 'item_code'; v_lot text := nullif(p ->> 'lot_no', ''); v_regime text := p ->> 'regime';
  v_q numeric := nullif(p ->> 'qty', '')::numeric; v_day date := cst.fn_day(p ->> 'moved_on'); v_ref text := nullif(trim(p ->> 'reference'), ''); v_in date; v_left numeric; v_id bigint; v_inside boolean := v_kind in ('ISSUE', 'RETURN', 'SCRAP', 'LOSS', 'BYPRODUCT');
begin
  perform public.fn_need_module('FZN');
  if v_inside is null or not v_inside and v_kind not in ('LOCAL_IN', 'OUT') then raise exception 'Choose what happened'; end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_inside then
    select * into o from cst.zone_order where id = nullif(p ->> 'order_id', '')::uuid and tenant_id = v_t for update;
    if o.id is null then raise exception 'Order not found'; end if;
    if o.status <> 'OPEN' then raise exception 'Only an open order can be changed'; end if;
    if v_day < o.started_on then raise exception 'The order starts on %', o.started_on; end if;
    v_regime := o.regime;
  else
    if v_regime is distinct from 'FREE_ZONE' then raise exception 'Choose the zone'; end if;
    if v_ref is null then raise exception 'Enter the number of the paper'; end if;
  end if;
  if not public.fn_module_on(v_t, 'FZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_kind in ('LOCAL_IN', 'OUT', 'BYPRODUCT') then v_lot := null; end if;
  if v_lot is not null then
    select l.received_on into v_in from goods_services.lot l where l.organization_uid = v_co and l.item_code = v_item and l.lot_no = v_lot and l.customs_regime = v_regime;
    if v_in is null then raise exception 'Choose a lot that is in custody under this regime'; end if;
    if v_day < v_in then raise exception 'Lot % came in on %', v_lot, v_in; end if;
  elsif not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item) then raise exception 'Choose the goods';
  end if;
  if v_inside and v_kind <> 'BYPRODUCT' and v_item = o.item_code then raise exception 'A product is not made of itself'; end if;
  if v_kind in ('ISSUE', 'OUT') then
    v_left := cst.fn_zone_left(v_t, v_regime, v_item, v_lot);
    if v_q > v_left then raise exception 'Only % of % can be taken', trim_scale(greatest(v_left, 0)), coalesce(v_lot, v_item) using errcode = '23514'; end if;
  elsif v_kind in ('RETURN', 'SCRAP', 'LOSS') then
    select coalesce(sum(w.used), 0) into v_left from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and w.item_code = v_item and w.lot_no is not distinct from v_lot;
    if v_q > v_left then raise exception 'Only % of % is in work', trim_scale(v_left), coalesce(v_lot, v_item) using errcode = '23514'; end if;
  end if;
  if v_kind in ('LOCAL_IN', 'ISSUE') and cst.fn_zone_stop(v_t, v_item, v_day) then raise exception 'The licence of the zone does not cover %. Enter the approval of the zone authority first.', v_item using errcode = '23514'; end if;
  perform goods_services.period_open(v_co, v_regime, v_day);
  insert into cst.zone_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference, reason)
    values (v_t, v_regime, o.id, v_kind, v_item, v_lot, v_q, v_day, v_ref, nullif(trim(p ->> 'reason'), '')) returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_zone_move_undo(p_move bigint, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); m cst.zone_move; v_day date;
begin
  perform public.fn_need_module('FZN');
  select * into m from cst.zone_move where id = p_move and tenant_id = v_t;
  if m.id is null then raise exception 'Movement not found'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if m.reverses_id is not null or exists (select 1 from cst.zone_move b where b.reverses_id = m.id) then raise exception 'This movement was already taken back'; end if;
  if m.order_id is not null and not exists (select 1 from cst.zone_order o where o.id = m.order_id and o.status = 'OPEN') then raise exception 'Only an open order can be changed'; end if;
  if exists (select 1 from cst.zone_order o where o.part_of = m.order_id and o.order_no = m.reference and m.kind = 'RETURN') or m.kind = 'ISSUE' and exists (select 1 from cst.zone_order o join cst.zone_order w on w.id = o.part_of where o.id = m.order_id and w.order_no = m.reference) then
    raise exception 'This movement belongs to a part of the order. Open the part again and send its material back to the store.'; end if;
  v_day := case when exists (select 1 from cst.custody_period c where c.tenant_id = v_t and c.regime = m.regime and c.status = 'CLOSED' and c.last_day >= m.moved_on) then public.fn_today() else m.moved_on end;
  insert into cst.zone_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference, reason, reverses_id)
    values (v_t, m.regime, m.order_id, m.kind, m.item_code, m.lot_no, m.qty, v_day, m.reference, trim(p_reason), m.id);
  if m.kind = 'ISSUE' and (select sum(w.used) from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = m.order_id and w.item_code = m.item_code and w.lot_no is not distinct from m.lot_no) < 0
     or m.kind in ('RETURN', 'BYPRODUCT', 'LOCAL_IN') and cst.fn_zone_left(v_t, m.regime, m.item_code, m.lot_no) < 0 then
    raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_certificate_money(p_id uuid)
 RETURNS TABLE(foreign_value numeric, local_value numeric, margin numeric, basis text, customs_basis numeric, duty numeric, duty_product numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with c as (select x.*, r.basis, r.with_costs, r.capped from cst.component_certificate x left join cst.valuation_rule r on r.id = x.rule_id where x.id = p_id),
  p as (select coalesce(sum(l.value) filter (where l.kind = 'FOREIGN'), 0) as f, coalesce(sum(l.value) filter (where l.kind = 'LOCAL'), 0) as o,
      case when count(*) filter (where l.kind = 'FOREIGN' and l.duty_rate_pct is null) = 0 then coalesce(sum(l.value * l.duty_rate_pct / 100) filter (where l.kind = 'FOREIGN'), 0) end as d
    from cst.component_line l where l.certificate_id = p_id),
  m as (select c.*, p.f, p.o, p.d, c.manufacturing_cost + c.operating_cost as costs, c.selling_price * c.product_rate_pct / 100 as product_duty from c, p),
  n as (select m.*, case m.basis when 'PRODUCT_PRICE' then m.product_duty when 'FOREIGN_PARTS' then m.d + case when m.with_costs then m.costs * m.product_rate_pct / 100 else 0 end end as plain from m)
  select n.f, n.o, n.selling_price - n.f - n.o - n.costs, n.basis,
    round(case n.basis when 'PRODUCT_PRICE' then n.selling_price when 'FOREIGN_PARTS' then n.f + case when n.with_costs then n.costs else 0 end end, 2),
    -- least() leaves out an empty value, so an unknown limit has to make the duty unknown too
    round(case when n.capped then case when n.product_duty is not null and n.plain is not null then least(n.plain, n.product_duty) end else n.plain end, 2), round(n.product_duty, 2)
  from n
$function$;

CREATE OR REPLACE FUNCTION cst.fn_certificate_taxes(p_id uuid)
 RETURNS TABLE(place integer, tax_type text, base text, rate_pct numeric, paper text, base_amount numeric, amount numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare m record; v_price numeric; v_before numeric := 0; x cst.component_tax;
begin
  select * into m from cst.fn_certificate_money(p_id);
  select c.selling_price into v_price from cst.component_certificate c where c.id = p_id;
  for x in select * from cst.component_tax t where t.certificate_id = p_id order by t.place loop
    base_amount := case x.base when 'CUSTOMS_VALUE' then m.customs_basis when 'WITH_DUTY' then m.customs_basis + m.duty when 'SELLING_PRICE' then v_price else m.customs_basis + m.duty + v_before end;
    amount := coalesce(x.amount, round(base_amount * x.rate_pct / 100, 2));
    -- an unknown tax makes every tax that counts it unknown too
    v_before := v_before + amount;
    place := x.place; tax_type := x.tax_type; base := x.base; rate_pct := x.rate_pct; paper := x.paper;
    return next;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_certificate_taxes_put(p_id uuid, p_tenant uuid, p_taxes jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare x jsonb; i int := 0;
begin
  delete from cst.component_tax where certificate_id = p_id;
  for x in select * from jsonb_array_elements(p_taxes) loop
    i := i + 1;
    if nullif(x ->> 'tax_type', '') is null then raise exception 'Tax %: choose which tax it is', i; end if;
    if nullif(x ->> 'base', '') is null then raise exception 'Tax %: choose what it is worked out on', i; end if;
    if nullif(x ->> 'rate_pct', '') is null then raise exception 'Tax %: enter the rate', i; end if;
    if (x ->> 'rate_pct')::numeric not between 0 and 3000 then raise exception 'Tax %: the rate is not possible', i; end if;
    if nullif(trim(x ->> 'paper'), '') is null then raise exception 'Tax %: enter the law or paper that gives the rate', i; end if;
    insert into cst.component_tax (certificate_id, tenant_id, place, tax_type, base, rate_pct, paper) values (p_id, p_tenant, i, x ->> 'tax_type', x ->> 'base', (x ->> 'rate_pct')::numeric, left(trim(x ->> 'paper'), 200));
  end loop;
end $function$;

create function cst.fn_zone_stop(p_tenant uuid, p_item text, p_day date) returns boolean language sql stable set search_path to '' as $$
  -- an organization that wrote down no licence for these days is only told; one that did is stopped by goods which no valid licence and no approval covers
  select exists (select 1 from cst.zone_licence l where l.tenant_id = p_tenant and l.valid_from <= p_day)
    and not exists (select 1 from cst.zone_licence l where l.tenant_id = p_tenant and p_day between l.valid_from and coalesce(l.valid_to, p_day)
      and (not exists (select 1 from cst.zone_licence_goods g where g.licence_id = l.id) or exists (select 1 from cst.zone_licence_goods g where g.licence_id = l.id and g.item_code = p_item)))
    and not exists (select 1 from cst.zone_approval a where a.tenant_id = p_tenant and a.kind = 'GOODS' and a.item_code = p_item and a.undone_on is null and p_day between a.granted_on and coalesce(a.valid_until, p_day))
$$;
create function cst.fn_zone_entry_used(p_tenant uuid, p_permit text, p_item text, p_uom text) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(l.quantity), 0) from cst.zone_permit z join cst.declaration d on d.file_id = z.file_id and d.direction = 'IMPORT' and d.regime = 'FREE_ZONE' and d.status not in ('DRAFT', 'CANCELLED') join cst.declaration_line l on l.declaration_id = d.id
    where z.tenant_id = p_tenant and upper(btrim(z.permit_no)) = upper(btrim(p_permit)) and l.item_code = p_item and l.uom = p_uom
$$;
create function cst.fn_zone_still_out(p_tenant uuid, p_item text, p_lot text) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(o.qty - coalesce((select sum(m.qty) from cst.zone_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)), 0)
    from cst.zone_outside o where o.tenant_id = p_tenant and o.item_code = p_item and o.lot_no is not distinct from p_lot and o.undone_on is null
$$;
create function cst.fn_zone_fees(p_tenant uuid, p_from date, p_to date) returns table (declaration_id uuid, declaration_no text, direction text, released_on date, fee text, basis text, amount numeric, currency text, source_id uuid) language sql stable set search_path to '' as $$
  with d as (select x.id, x.declaration_no, x.direction, x.currency, x.fx_rate, coalesce(x.tax_currency, 'EGP') as home, x.country_code, (x.released_at at time zone 'Africa/Cairo')::date as day from cst.declaration x left join cst.customs_file f on f.id = x.file_id
      where x.tenant_id = p_tenant and x.status = 'RELEASED' and (x.released_at at time zone 'Africa/Cairo')::date between p_from and p_to and (x.direction = 'IMPORT' and x.regime = 'FREE_ZONE' or x.direction = 'EXPORT' and f.from_place = 'FREE_ZONE')),
    v as (select d.*, (select sum(l.customs_value) from cst.declaration_line l where l.declaration_id = d.id) as value from d)
  select v.id, v.declaration_no, v.direction, v.day, r.name, r.basis, round(case r.basis when 'DECLARATION' then r.rate
      when 'UNIT' then r.rate * (select sum(l.quantity) from cst.declaration_line l where l.declaration_id = v.id and l.uom = r.uom)
      else least(greatest(case when r.currency = v.currency then v.value when r.currency = v.home then v.value * v.fx_rate end * r.rate / 100, case when r.currency in (v.currency, v.home) then r.least end), r.most) end, 2), r.currency, r.source_id
    from v join cst.zone_fee r on r.basis <> 'YEAR' and r.jurisdiction = coalesce(v.country_code, 'EG') and r.direction in ('BOTH', case v.direction when 'IMPORT' then 'IN' else 'OUT' end) and v.day between r.effective_from and coalesce(r.effective_to, v.day)
$$;

create function public.fn_zone_register() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid; v_day date := public.fn_today();
begin
  perform public.fn_need_module('FZN');
  v_t := cst.fn_work_tenant('ZONES', 'SEE');
  return jsonb_build_object('may', ops.fn_may('ZONES', 'PREPARE'), 'is_admin', public.is_platform_admin(), 'today', v_day,
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'permit_no', e.permit_no, 'authority', e.authority, 'issued_on', e.issued_on, 'last_day', e.last_day, 'paper', e.paper, 'note', e.note, 'ended_why', e.ended_why,
        'goods', (select coalesce(jsonb_agg(jsonb_build_object('item_code', g.item_code, 'quantity', trim_scale(g.quantity), 'uom', g.uom, 'used', trim_scale(cst.fn_zone_entry_used(v_t, e.permit_no, g.item_code, g.uom))) order by g.item_code), '[]') from cst.zone_entry_goods g where g.entry_id = e.id),
        'shipments', (select coalesce(jsonb_agg(distinct s.reference), '[]') from cst.zone_permit z join cst.customs_file f on f.id = z.file_id join public.shipments s on s.id = f.shipment_id where z.tenant_id = v_t and 'FREE_ZONE' in (f.from_place, f.to_place) and upper(btrim(z.permit_no)) = upper(btrim(e.permit_no))))
      order by e.ended_on is not null, e.last_day, e.permit_no) from cst.zone_entry e where e.tenant_id = v_t), '[]'),
    'approvals', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'approval_no', a.approval_no, 'authority', a.authority, 'item_code', a.item_code, 'shipment', s.reference, 'granted_on', a.granted_on, 'valid_until', a.valid_until, 'paper', a.paper, 'note', a.note, 'undone_why', a.undone_why,
        'by', (select u.full_name from public.users u where u.id = a.created_by)) order by a.undone_on is not null, a.granted_on desc, a.approval_no) from cst.zone_approval a left join cst.customs_file f on f.id = a.file_id left join public.shipments s on s.id = f.shipment_id where a.tenant_id = v_t), '[]'),
    'outside', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'item_code', o.item_code, 'lot_no', o.lot_no, 'qty', trim_scale(o.qty), 'uom', g.base_uom, 'purpose', o.purpose, 'holder', o.holder, 'out_on', o.out_on, 'paper_no', o.paper_no, 'note', o.note, 'undone_why', o.undone_why,
        'last_day', coalesce((select m.new_day from cst.zone_outside_move m where m.outside_id = o.id and m.kind = 'NEW_DAY' and m.undone_why is null order by m.id desc limit 1), o.last_day), 'left', trim_scale(o.qty - coalesce((select sum(m.qty) from cst.zone_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)),
        'moves', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'qty', trim_scale(m.qty), 'moved_on', m.moved_on, 'new_day', m.new_day, 'paper_no', m.paper_no, 'undone_why', m.undone_why) order by m.id desc), '[]') from cst.zone_outside_move m where m.outside_id = o.id))
      order by o.undone_on is not null, o.last_day, o.created_at) from cst.zone_outside o left join goods_services.goods_services g on g.organization_uid = core.tenant_org(v_t) and g.item_code = o.item_code where o.tenant_id = v_t), '[]'),
    'fees', coalesce((select jsonb_agg(to_jsonb(r) - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'verified_on', s.verified_on, 'url', s.url) order by r.name, r.effective_from desc) from cst.zone_fee r join cst.reg_source s on s.id = r.source_id), '[]'),
    'due', coalesce((select jsonb_agg(to_jsonb(x) - 'source_id' || jsonb_build_object('confirmed', cst.fn_source_confirmed(x.source_id)) order by x.released_on desc, x.declaration_no, x.fee) from cst.fn_zone_fees(v_t, v_day - 365, v_day) x), '[]'));
end $$;

create function public.fn_zone_entry_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); e cst.zone_entry; v_id uuid := nullif(p ->> 'id', '')::uuid; v_no text := nullif(btrim(p ->> 'permit_no'), ''); v_from date := nullif(p ->> 'issued_on', '')::date; v_to date := nullif(p ->> 'last_day', '')::date; x jsonb; v_uom text; v_q numeric;
begin
  perform public.fn_need_module('FZN');
  if v_id is not null then
    select * into e from cst.zone_entry where id = v_id and tenant_id = v_t for update;
    if e.id is null then raise exception 'Entry permit not found'; end if;
    if e.ended_on is not null then raise exception 'This entry permit was ended'; end if;
    if p ->> 'action' = 'END' then
      if nullif(btrim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
      update cst.zone_entry set ended_on = public.fn_today(), ended_why = btrim(p ->> 'note'), updated_at = now() where id = v_id;
      return v_id;
    end if;
  end if;
  if v_no is null or nullif(btrim(p ->> 'authority'), '') is null then raise exception 'Enter the number of the permit and the authority'; end if;
  if v_from is null or v_to is null then raise exception 'Enter the first and the last day'; end if;
  if v_from > public.fn_today() then raise exception 'The permit cannot be issued in the future'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  if jsonb_array_length(coalesce(p -> 'goods', '[]')) = 0 then raise exception 'Enter the goods of the permit'; end if;
  if v_id is null then insert into cst.zone_entry (tenant_id, permit_no, authority, issued_on, last_day) values (v_t, v_no, btrim(p ->> 'authority'), v_from, v_to) returning id into v_id;
  elsif upper(v_no) <> upper(btrim(e.permit_no)) and exists (select 1 from cst.zone_entry_goods g where g.entry_id = v_id and cst.fn_zone_entry_used(v_t, e.permit_no, g.item_code, g.uom) > 0) then raise exception 'Goods came in under this permit: its number stays'; end if;
  update cst.zone_entry set permit_no = v_no, authority = btrim(p ->> 'authority'), issued_on = v_from, last_day = v_to, paper = nullif(btrim(p ->> 'paper'), ''), note = nullif(btrim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  delete from cst.zone_entry_goods where entry_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'goods') loop
    v_q := nullif(x ->> 'quantity', '')::numeric;
    select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = x ->> 'item_code';
    if not found then raise exception 'The goods % are not in your list', x ->> 'item_code'; end if;
    if v_uom is null then raise exception 'The goods % have no unit in your list', x ->> 'item_code'; end if;
    if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
    if v_q < cst.fn_zone_entry_used(v_t, v_no, x ->> 'item_code', v_uom) then raise exception 'More of % came in already under this permit', x ->> 'item_code' using errcode = '23514'; end if;
    insert into cst.zone_entry_goods (tenant_id, entry_id, item_code, quantity, uom) values (v_t, v_id, x ->> 'item_code', v_q, v_uom);
  end loop;
  return v_id;
exception when unique_violation then raise exception 'You already have this permit, or the same goods stand in it twice';
end $$;

create function public.fn_zone_approval_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); a cst.zone_approval; v_id uuid := nullif(p ->> 'id', '')::uuid; v_kind text := p ->> 'kind'; v_item text := nullif(p ->> 'item_code', ''); v_file uuid; v_on date := nullif(p ->> 'granted_on', '')::date; v_to date := nullif(p ->> 'valid_until', '')::date;
begin
  perform public.fn_need_module('FZN');
  if v_id is not null then
    select * into a from cst.zone_approval where id = v_id and tenant_id = v_t for update;
    if a.id is null then raise exception 'Approval not found'; end if;
    if a.undone_on is not null then raise exception 'This approval was taken back already'; end if;
    if nullif(btrim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    if a.file_id is not null and a.kind in ('LEAVE', 'ENTER', 'MOVE') and ((select x.submitted from cst.fn_file_facts(a.file_id) x) or exists (select 1 from cst.declaration d where d.file_id = a.file_id and d.status not in ('DRAFT', 'CANCELLED'))) then raise exception 'The declaration was sent already. Its approval does not change any more.'; end if;
    update cst.zone_approval set undone_on = public.fn_today(), undone_why = btrim(p ->> 'note') where id = v_id;
    return v_id;
  end if;
  if v_kind is null or v_kind not in ('GOODS', 'OUTSIDE', 'MOVEMENT') then raise exception 'Choose what was approved'; end if;
  if nullif(btrim(p ->> 'approval_no'), '') is null or nullif(btrim(p ->> 'authority'), '') is null then raise exception 'Enter the number of the approval and the authority'; end if;
  if v_on is null then raise exception 'Enter the day of the approval'; end if;
  if v_on > public.fn_today() then raise exception 'The approval cannot be given in the future'; end if;
  if v_to < v_on then raise exception 'The last day is before the first day'; end if;
  if v_kind = 'GOODS' and v_item is null then raise exception 'Choose the goods'; end if;
  if v_item is not null and not exists (select 1 from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = v_item) then raise exception 'The goods % are not in your list', v_item; end if;
  if nullif(btrim(p ->> 'shipment'), '') is not null then
    select f.id into v_file from cst.customs_file f join public.shipments s on s.id = f.shipment_id where f.tenant_id = v_t and upper(s.reference) = upper(btrim(p ->> 'shipment')) and f.part_no = 1;
    if v_file is null then raise exception 'No customs file of the shipment % was found', btrim(p ->> 'shipment'); end if;
  end if;
  insert into cst.zone_approval (tenant_id, kind, approval_no, authority, item_code, file_id, granted_on, valid_until, paper, note)
    values (v_t, v_kind, btrim(p ->> 'approval_no'), btrim(p ->> 'authority'), v_item, v_file, v_on, v_to, nullif(btrim(p ->> 'paper'), ''), nullif(btrim(p ->> 'note'), '')) returning id into v_id;
  return v_id;
end $$;

create function public.fn_zone_outside_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); o cst.zone_outside; act text := p ->> 'action'; v_id uuid := nullif(p ->> 'id', '')::uuid; v_q numeric := nullif(p ->> 'qty', '')::numeric; v_day date := coalesce(nullif(p ->> 'day', '')::date, public.fn_today()); v_last date := nullif(p ->> 'last_day', '')::date;
  v_paper text := nullif(btrim(p ->> 'paper_no'), ''); v_note text := nullif(btrim(p ->> 'note'), ''); v_left numeric; v_item text := p ->> 'item_code'; v_lot text := nullif(p ->> 'lot_no', '');
begin
  perform public.fn_need_module('FZN');
  if act is null or act not in ('OUT', 'BACK', 'STAYED', 'NEW_DAY', 'UNDO') then raise exception 'Choose what happened'; end if;
  if v_day > public.fn_today() then raise exception 'The day cannot be in the future'; end if;
  if act <> 'UNDO' and v_paper is null then raise exception 'Enter the number of the paper'; end if;
  if act = 'OUT' then
    if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
    if p ->> 'purpose' is null or p ->> 'purpose' not in ('PROCESSING', 'REPAIR', 'EXHIBITION', 'TEST') then raise exception 'Choose why the goods leave'; end if;
    if nullif(btrim(p ->> 'holder'), '') is null then raise exception 'Enter who has the goods'; end if;
    if v_last is null or v_last < v_day then raise exception 'Enter the day by which the goods have to be back'; end if;
    perform pg_advisory_xact_lock(hashtextextended('zone_outside:' || v_t || coalesce(v_item, ''), 0));
    v_left := cst.fn_zone_left(v_t, 'FREE_ZONE', v_item, v_lot);
    if v_q > v_left then raise exception 'Only % of % can be taken', trim_scale(greatest(v_left, 0)), coalesce(v_lot, v_item) using errcode = '23514'; end if;
    insert into cst.zone_outside (tenant_id, item_code, lot_no, qty, purpose, holder, out_on, last_day, paper_no, note) values (v_t, v_item, v_lot, v_q, p ->> 'purpose', btrim(p ->> 'holder'), v_day, v_last, v_paper, v_note) returning id into v_id;
    return v_id;
  end if;
  select * into o from cst.zone_outside where id = v_id and tenant_id = v_t for update;
  if o.id is null then raise exception 'Movement not found'; end if;
  if o.undone_on is not null then raise exception 'This movement was already taken back'; end if;
  if act = 'UNDO' then
    if v_note is null then raise exception 'Enter the reason'; end if;
    if nullif(p ->> 'move', '') is not null then
      update cst.zone_outside_move set undone_why = v_note where id = (p ->> 'move')::bigint and outside_id = v_id and undone_why is null;
      if not found then raise exception 'This movement was already taken back'; end if;
      if (select sum(m.qty) from cst.zone_outside_move m where m.outside_id = v_id and m.undone_why is null) > o.qty or cst.fn_zone_left(v_t, 'FREE_ZONE', o.item_code, o.lot_no) < 0 then raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
    else
      if exists (select 1 from cst.zone_outside_move m where m.outside_id = v_id and m.undone_why is null) then raise exception 'Take back first what came back after it'; end if;
      update cst.zone_outside set undone_on = public.fn_today(), undone_why = v_note where id = v_id;
    end if;
    return v_id;
  end if;
  if v_day < o.out_on then raise exception 'The goods left on %', o.out_on; end if;
  if act = 'NEW_DAY' then
    if v_last is null or v_last < public.fn_today() then raise exception 'Enter the day by which the goods have to be back'; end if;
    insert into cst.zone_outside_move (tenant_id, outside_id, kind, moved_on, new_day, paper_no) values (v_t, v_id, act, v_day, v_last, v_paper);
    return v_id;
  end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  v_left := o.qty - coalesce((select sum(m.qty) from cst.zone_outside_move m where m.outside_id = v_id and m.undone_why is null), 0);
  if v_q > v_left then raise exception 'Only % are still outside', trim_scale(v_left) using errcode = '23514'; end if;
  insert into cst.zone_outside_move (tenant_id, outside_id, kind, qty, moved_on, paper_no) values (v_t, v_id, act, v_q, v_day, v_paper);
  return v_id;
end $$;

create function public.fn_zone_fee_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; s cst.reg_source; v_from date := nullif(p ->> 'effective_from', '')::date;
begin
  perform public.fn_need_module('FZN');
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the fees' using errcode = '42501'; end if;
  select * into s from cst.reg_source where id = nullif(p ->> 'source_id', '')::uuid;
  if s.id is null then raise exception 'Choose the legal source of the rule'; end if;
  if v_from is null then raise exception 'Enter from which day the rule holds'; end if;
  if nullif(btrim(p ->> 'name'), '') is null then raise exception 'Enter the name of the fee'; end if;
  if coalesce(nullif(p ->> 'rate', '')::numeric, 0) <= 0 then raise exception 'Enter the rate'; end if;
  if p ->> 'basis' = 'UNIT' and nullif(btrim(p ->> 'uom'), '') is null then raise exception 'Enter the unit'; end if;
  if v_id is null then insert into cst.zone_fee (name, jurisdiction, direction, basis, rate, currency, uom, source_id, effective_from) values (btrim(p ->> 'name'), s.jurisdiction, p ->> 'direction', p ->> 'basis', (p ->> 'rate')::numeric, upper(p ->> 'currency'), case when p ->> 'basis' = 'UNIT' then upper(btrim(p ->> 'uom')) end, s.id, v_from) returning id into v_id; end if;
  update cst.zone_fee set name = btrim(p ->> 'name'), jurisdiction = s.jurisdiction, direction = p ->> 'direction', basis = p ->> 'basis', rate = (p ->> 'rate')::numeric, currency = upper(p ->> 'currency'), uom = case when p ->> 'basis' = 'UNIT' then upper(btrim(p ->> 'uom')) end, least = nullif(p ->> 'least', '')::numeric, most = nullif(p ->> 'most', '')::numeric,
    source_id = s.id, effective_from = v_from, effective_to = nullif(p ->> 'effective_to', '')::date, note = nullif(btrim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  if not found then raise exception 'Rule not found'; end if;
  return v_id;
exception when unique_violation then raise exception 'There is already a rule that starts on this day';
  when check_violation then raise exception 'Check the direction, the basis, the amounts and the days of the fee';
end $$;

-- 6. Economic zones: the same work on their own tables. A change for one kind of zone is built here too, on purpose ------------------------------
CREATE FUNCTION public.fn_ez_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('EZN');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('ZONES', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('is_admin', public.is_platform_admin(), 'on', public.fn_module_on(v_t, 'CST'),
    'periods', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'regime', p.regime, 'first_day', p.first_day, 'last_day', p.last_day, 'status', p.status, 'reference', p.reference, 'note', p.note,
        'prepared_by', (select u.full_name from public.users u where u.id = p.prepared_by), 'closed_by', (select u.full_name from public.users u where u.id = p.closed_by), 'closed_at', p.closed_at::date,
        'last', not exists (select 1 from cst.ez_period n where n.tenant_id = v_t and n.regime = p.regime and n.first_day > p.first_day)) order by p.last_day desc, p.regime)
      from cst.ez_period p where p.tenant_id = v_t), '[]'),
    'certificates', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' - 'approved_by' - 'prepared_by' || jsonb_build_object('money', to_jsonb(m), 'taxes', coalesce((select jsonb_agg(to_jsonb(t) order by t.place) from cst.fn_ez_certificate_taxes(c.id) t), '[]'), 'recipe_version', (select r.version from goods_services.recipe r where r.recipe_id = c.recipe_id),
        'prepared_by', (select u.full_name from public.users u where u.id = c.prepared_by), 'approved_by', (select u.full_name from public.users u where u.id = c.approved_by),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'certificate_id' || jsonb_build_object('declaration_no', d.declaration_no, 'line_no', dl.line_no) order by l.id)
          from cst.ez_certificate_line l left join goods_services.lot z on z.organization_uid = v_co and z.item_code = l.item_code and z.lot_no = l.lot_no
          left join cst.declaration_line dl on dl.id = z.declaration_line_id left join cst.declaration d on d.id = dl.declaration_id where l.certificate_id = c.id), '[]')) order by c.created_at desc)
      from cst.ez_certificate c cross join lateral cst.fn_ez_certificate_money(c.id) m where c.tenant_id = v_t), '[]'),
    'licences', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object(
        'goods', (select coalesce(jsonb_agg(g.item_code order by g.item_code), '[]') from cst.ez_licence_goods g where g.licence_id = l.id)) order by l.valid_to desc nulls first, l.licence_no)
      from cst.ez_licence l where l.tenant_id = v_t), '[]'),
    'unlicensed', coalesce((select jsonb_agg(to_jsonb(u) order by u.regime, u.item_code, u.lot_no) from cst.fn_zone_unlicensed(v_t) u where u.regime = 'ECONOMIC_ZONE'), '[]'),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'created_at' - 'updated_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'verified_on', s.verified_on, 'url', s.url) order by r.regime, r.effective_from desc)
      from cst.ez_valuation_rule r join cst.reg_source s on s.id = r.source_id), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'module', s.module, 'regulation', s.regulation, 'article', s.article) order by s.regulation, s.article)
      from cst.reg_source s where s.module in ('EZN', 'CST')), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('regime', b.customs_regime, 'item_code', b.item_code, 'lot_no', b.lot_no, 'left', b.balance_qty, 'uom', g.base_uom,
        'unit_value', v.value, 'rate_pct', v.rate_pct, 'currency', v.currency) order by b.item_code, b.lot_no)
      from goods_services.custody_balance b join goods_services.goods_services g on g.organization_uid = b.organization_uid and g.item_code = b.item_code
      cross join lateral cst.fn_lot_value(v_co, b.item_code, b.lot_no, 1) v
      where b.organization_uid = v_co and b.balance_qty > 0 and b.customs_regime = 'ECONOMIC_ZONE'), '[]'));
end $function$;

CREATE FUNCTION public.fn_ez_making()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('EZN');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('ZONES', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(to_jsonb(o) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' - 'finished_by' || jsonb_build_object('description', g.description,
        'recipe_version', (select r.version from goods_services.recipe r where r.recipe_id = o.recipe_id),
        'prepared_by', (select u.full_name from public.users u where u.id = o.prepared_by), 'finished_by', (select u.full_name from public.users u where u.id = o.finished_by),
        'materials', coalesce((select jsonb_agg(to_jsonb(w) - 'order_id' - 'regime' - 'finished_on' || jsonb_build_object('uom', n.base_uom) order by w.item_code, w.lot_no) from cst.fn_zone_work(v_t, public.fn_today()) w
          left join goods_services.goods_services n on n.organization_uid = v_co and n.item_code = w.item_code where w.order_id = o.id), '[]'),
        'expected', cst.fn_zone_recipe(v_co, o.recipe_id, coalesce(o.produced, greatest(o.planned - cst.fn_zone_parts(o.id), 0)), o.started_on), 'in_parts', cst.fn_zone_parts(o.id), 'part_of', o.part_of,
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'item_code', m.item_code, 'lot_no', m.lot_no, 'qty', m.qty, 'moved_on', m.moved_on, 'reason', m.reason, 'reverses_id', m.reverses_id,
            'undone', exists (select 1 from cst.ez_move b where b.reverses_id = m.id), 'by', (select u.full_name from public.users u where u.id = m.created_by)) order by m.id desc)
          from cst.ez_move m where m.order_id = o.id), '[]')) order by o.status = 'OPEN' desc, o.started_on desc, o.created_at desc)
      from cst.ez_order o left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = o.item_code where o.tenant_id = v_t), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('regime', r.regime) || to_jsonb(s) || jsonb_build_object('uom', g.base_uom, 'description', g.description) order by r.regime, s.item_code, s.lot_no)
      from (select 'ECONOMIC_ZONE'::text as regime) r cross join lateral cst.fn_zone_places(v_t, r.regime, public.fn_today()) s
      left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = s.item_code where s.book <> 0 or s.in_store <> 0 or s.in_work <> 0), '[]'),
    'goods', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('uom', g.base_uom, 'description', g.description) order by s.regime, s.item_code)
      from cst.fn_zone_goods(v_t, public.fn_today()) s left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = s.item_code where s.regime = 'ECONOMIC_ZONE'), '[]'),
    'outside', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'regime', m.regime, 'kind', m.kind, 'item_code', m.item_code, 'qty', m.qty, 'moved_on', m.moved_on, 'reference', m.reference, 'reason', m.reason, 'reverses_id', m.reverses_id,
        'undone', exists (select 1 from cst.ez_move b where b.reverses_id = m.id), 'by', (select u.full_name from public.users u where u.id = m.created_by)) order by m.id desc)
      from cst.ez_move m where m.tenant_id = v_t and m.order_id is null), '[]'));
end $function$;

CREATE FUNCTION public.fn_ez_period_lines(p_period uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p cst.ez_period;
begin
  perform public.fn_need_module('EZN');
  if not ops.fn_may('ZONES', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  select * into p from cst.ez_period where id = p_period and tenant_id = public.current_tenant_id();
  if p.id is null then raise exception 'Period not found'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('uom', g.base_uom, 'description', g.description, 'in_store', w.in_store, 'in_work', w.in_work, 'in_products', w.in_products, 'waste', w.waste,
      'accepted_as', a.accepted_as, 'accepted_qty', a.accepted_qty, 'accepted_pct', a.accepted_pct, 'accepted_ref', a.accepted_ref, 'duty_each', v.value * v.rate_pct / 100, 'currency', v.currency) order by x.item_code, x.lot_no) from (
      select l.item_code, l.lot_no, l.opening, l.received, l.used, l.released, l.destroyed, l.book, c.counted, c.reason
        from cst.fn_custody_ledger(p.tenant_id, p.regime, p.first_day, p.last_day) l
        left join cst.ez_count c on c.period_id = p.id and c.item_code = l.item_code and c.lot_no = l.lot_no where p.status = 'OPEN'
      union all
      select c.item_code, c.lot_no, c.opening, c.received, c.used, c.released, c.destroyed, c.book, c.counted, c.reason from cst.ez_count c where c.period_id = p.id and p.status = 'CLOSED') x
    left join cst.ez_count a on a.period_id = p.id and a.item_code = x.item_code and a.lot_no = x.lot_no
    left join lateral cst.fn_lot_value(core.tenant_org(p.tenant_id), x.item_code, x.lot_no, 1) v on p.regime = 'ECONOMIC_ZONE'
    left join cst.fn_zone_places(p.tenant_id, p.regime, p.last_day) w on p.regime = 'ECONOMIC_ZONE' and w.item_code = x.item_code and w.lot_no = x.lot_no
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(p.tenant_id) and g.item_code = x.item_code), '[]');
end $function$;

CREATE FUNCTION public.fn_ez_period_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.ez_period; v_from date := nullif(p ->> 'first_day', '')::date; v_to date := nullif(p ->> 'last_day', '')::date; v_last date; x jsonb;
begin
  perform public.fn_need_module('EZN');
  if v_id is null then
    if p ->> 'regime' is null or p ->> 'regime' not in ('ECONOMIC_ZONE') then raise exception 'Choose the zone'; end if;
    if v_from is null or v_to is null then raise exception 'Enter the first and the last day'; end if;
    if v_to < v_from then raise exception 'The last day is before the first day'; end if;
    if v_to > public.fn_today() then raise exception 'A period can be counted when it is over'; end if;
    select max(o.last_day) into v_last from cst.ez_period o where o.tenant_id = v_t and o.regime = p ->> 'regime';
    if v_from <> v_last + 1 then raise exception 'The next period starts on %', v_last + 1; end if;
    if exists (select 1 from cst.ez_period o where o.tenant_id = v_t and o.regime = p ->> 'regime' and o.status = 'OPEN') then raise exception 'Close the period before it first'; end if;
    insert into cst.ez_period (tenant_id, regime, first_day, last_day, note) values (v_t, p ->> 'regime', v_from, v_to, nullif(trim(p ->> 'note'), '')) returning id into v_id;
    return v_id;
  end if;
  select * into c from cst.ez_period where id = v_id and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  for x in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]')) loop
    if nullif(x ->> 'counted', '') is null then
      delete from cst.ez_count where period_id = v_id and item_code = x ->> 'item_code' and lot_no = x ->> 'lot_no';
      continue;
    end if;
    if (x ->> 'counted')::numeric < 0 then raise exception 'A quantity cannot be below 0'; end if;
    if not exists (select 1 from goods_services.lot l where l.organization_uid = core.tenant_org(v_t) and l.item_code = x ->> 'item_code' and l.lot_no = x ->> 'lot_no' and l.customs_regime = c.regime and l.received_on <= c.last_day) then
      raise exception 'Lot % is not in this period', x ->> 'lot_no'; end if;
    insert into cst.ez_count (period_id, tenant_id, item_code, lot_no, counted, reason) values (v_id, v_t, x ->> 'item_code', x ->> 'lot_no', (x ->> 'counted')::numeric, nullif(trim(x ->> 'reason'), ''))
    on conflict (period_id, item_code, lot_no) do update set counted = excluded.counted, reason = excluded.reason;
    if nullif(x ->> 'accepted_as', '') is not null then raise exception 'Only a shortage in a free zone can be accepted here'; end if;
  end loop;
  -- whoever typed the counts prepared the period
  update cst.ez_period set prepared_by = auth.uid(), note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  return v_id;
end $function$;

CREATE FUNCTION public.fn_ez_period_close(p_period uuid, p_reference text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'APPROVE'); c cst.ez_period; r record;
begin
  perform public.fn_need_module('EZN');
  select * into c from cst.ez_period where id = p_period and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  perform cst.fn_two_people(v_t, c.prepared_by);
  for r in select l.*, n.counted, n.reason, n.accepted_qty from cst.fn_custody_ledger(v_t, c.regime, c.first_day, c.last_day) l
      left join cst.ez_count n on n.period_id = c.id and n.item_code = l.item_code and n.lot_no = l.lot_no loop
    if r.book < 0 then raise exception 'Lot % is below 0 on the last day. Correct its movements first.', r.lot_no; end if;
    if r.counted is null then
      if r.book <> 0 then raise exception 'Lot % is not counted yet', r.lot_no; end if;
      insert into cst.ez_count (period_id, tenant_id, item_code, lot_no, counted) values (c.id, v_t, r.item_code, r.lot_no, 0);
    elsif r.counted <> r.book and r.reason is null then raise exception 'Lot %: enter the reason of the difference', r.lot_no;
    elsif r.accepted_qty > r.book - r.counted then raise exception 'Lot %: more is accepted than is missing', r.lot_no;
    end if;
    update cst.ez_count set opening = r.opening, received = r.received, used = r.used, released = r.released, destroyed = r.destroyed, book = r.book
      where period_id = c.id and item_code = r.item_code and lot_no = r.lot_no;
  end loop;
  update cst.ez_period set status = 'CLOSED', closed_by = auth.uid(), closed_at = now(), reference = nullif(trim(p_reference), ''), updated_at = now() where id = c.id;
end $function$;

CREATE FUNCTION public.fn_ez_period_reopen(p_period uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'APPROVE'); c cst.ez_period;
begin
  perform public.fn_need_module('EZN');
  select * into c from cst.ez_period where id = p_period and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'OPEN' then raise exception 'This period is open'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if exists (select 1 from cst.ez_period n where n.tenant_id = v_t and n.regime = c.regime and n.first_day > c.first_day) then raise exception 'Only the last period can be opened again'; end if;
  update cst.ez_period set status = 'OPEN', prepared_by = auth.uid(), closed_by = null, closed_at = null, note = left(concat_ws(E'\n', c.note, public.fn_today() || ': ' || trim(p_reason)), 2000), updated_at = now() where id = c.id;
end $function$;

CREATE FUNCTION public.fn_ez_licence_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; v_regime text := p ->> 'regime'; v_code text;
begin
  perform public.fn_need_module('EZN');
  if v_regime is distinct from 'ECONOMIC_ZONE' then raise exception 'Choose the zone'; end if;
  if not public.fn_module_on(v_t, 'EZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if nullif(trim(p ->> 'licence_no'), '') is null or nullif(trim(p ->> 'zone_name'), '') is null or nullif(trim(p ->> 'activity'), '') is null then raise exception 'Enter the number of the licence, the zone and the approved activity'; end if;
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter from which day the licence holds'; end if;
  if v_id is null then
    insert into cst.ez_licence (tenant_id, regime, licence_no, zone_name, activity, valid_from) values (v_t, v_regime, trim(p ->> 'licence_no'), trim(p ->> 'zone_name'), trim(p ->> 'activity'), (p ->> 'valid_from')::date) returning id into v_id;
  end if;
  update cst.ez_licence set regime = v_regime, licence_no = trim(p ->> 'licence_no'), zone_name = trim(p ->> 'zone_name'), activity = trim(p ->> 'activity'), valid_from = (p ->> 'valid_from')::date,
    zone_kind = nullif(p ->> 'zone_kind', ''), customs_office = nullif(trim(p ->> 'customs_office'), ''), valid_to = nullif(p ->> 'valid_to', '')::date, document_ref = nullif(trim(p ->> 'document_ref'), ''),
    note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id and tenant_id = v_t;
  if not found then raise exception 'Licence not found'; end if;
  delete from cst.ez_licence_goods where licence_id = v_id;
  for v_code in select distinct value from jsonb_array_elements_text(coalesce(p -> 'goods', '[]')) loop
    if not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_code) then raise exception 'The goods % are not in your list', v_code; end if;
    insert into cst.ez_licence_goods (licence_id, tenant_id, item_code) values (v_id, v_t, v_code);
  end loop;
  return v_id;
exception when unique_violation then raise exception 'You already have a licence with this number';
end $function$;

CREATE FUNCTION public.fn_ez_rule_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; s cst.reg_source;
begin
  perform public.fn_need_module('EZN');
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the valuation rules' using errcode = '42501'; end if;
  if p ->> 'regime' is distinct from 'ECONOMIC_ZONE' then raise exception 'Choose the zone'; end if;
  select * into s from cst.reg_source where id = nullif(p ->> 'source_id', '')::uuid;
  if s.id is null then raise exception 'Choose the legal source of the rule'; end if;
  if nullif(p ->> 'effective_from', '') is null then raise exception 'Enter from which day the rule holds'; end if;
  if v_id is not null and exists (select 1 from cst.ez_certificate c where c.rule_id = v_id and c.status in ('APPROVED', 'RELEASED')) then
    raise exception 'This rule was used in a certificate. End it and add a new one.'; end if;
  if v_id is null then
    insert into cst.ez_valuation_rule (regime, jurisdiction, basis, source_id, effective_from) values (p ->> 'regime', s.jurisdiction, p ->> 'basis', s.id, (p ->> 'effective_from')::date) returning id into v_id;
  end if;
  update cst.ez_valuation_rule set regime = p ->> 'regime', jurisdiction = s.jurisdiction, with_costs = coalesce((p ->> 'with_costs')::boolean, false) and p ->> 'basis' = 'FOREIGN_PARTS', basis = p ->> 'basis',
    capped = coalesce((p ->> 'capped')::boolean, false), source_id = s.id, effective_from = (p ->> 'effective_from')::date, effective_to = nullif(p ->> 'effective_to', '')::date, note = nullif(trim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  if not found then raise exception 'Rule not found'; end if;
  return v_id;
exception when unique_violation then raise exception 'There is already a rule that starts on this day';
end $function$;

CREATE FUNCTION public.fn_ez_rule_end(p_rule uuid, p_last_day date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.fn_need_module('EZN');
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the valuation rules' using errcode = '42501'; end if;
  if exists (select 1 from cst.ez_certificate c where c.rule_id = p_rule and c.status in ('APPROVED', 'RELEASED') and c.made_on > p_last_day) then raise exception 'A certificate after this day uses the rule'; end if;
  update cst.ez_valuation_rule set effective_to = p_last_day, updated_at = now() where id = p_rule;
  if not found then raise exception 'Rule not found'; end if;
end $function$;

CREATE FUNCTION public.fn_ez_certificate_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.ez_certificate; x jsonb; v record; i int := 0; v_no text := nullif(trim(p ->> 'certificate_no'), '');
  v_regime text := p ->> 'regime'; v_made date := cst.fn_day(p ->> 'made_on'); v_uom text; v_rule uuid; v_q numeric; v_cur text := coalesce(nullif(upper(p ->> 'currency'), ''), 'EGP');
begin
  perform public.fn_need_module('EZN');
  if not public.fn_module_on(v_t, 'EZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = p ->> 'item_code';
  if v_regime is distinct from 'ECONOMIC_ZONE' then raise exception 'Choose the zone'; end if;
  if v_uom is null then raise exception 'Choose the product'; end if;
  if coalesce(nullif(p ->> 'quantity', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'Add at least one part'; end if;
  select r.id into v_rule from cst.ez_valuation_rule r where r.regime = v_regime and r.jurisdiction = coalesce(substring(v_co, 1, 2), 'EG') and r.effective_from <= v_made and (r.effective_to is null or r.effective_to >= v_made) order by r.effective_from desc limit 1;
  if v_id is null then
    if v_no is null then select 'CC-' || to_char(public.fn_today(), 'YYYY') || '-' || (count(*) + 1) into v_no from cst.ez_certificate where tenant_id = v_t; end if;
    insert into cst.ez_certificate (tenant_id, certificate_no, regime, item_code, quantity, uom, made_on) values (v_t, v_no, v_regime, p ->> 'item_code', (p ->> 'quantity')::numeric, v_uom, v_made) returning id into v_id;
  else
    select * into c from cst.ez_certificate where id = v_id and tenant_id = v_t for update;
    if c.id is null then raise exception 'Certificate not found'; end if;
    if c.status <> 'DRAFT' then raise exception 'Only a draft can be changed. Send the certificate back first.'; end if;
    v_no := coalesce(v_no, c.certificate_no);
  end if;
  update cst.ez_certificate set certificate_no = v_no, regime = v_regime, item_code = p ->> 'item_code', quantity = (p ->> 'quantity')::numeric, uom = v_uom, made_on = v_made, production_ref = nullif(trim(p ->> 'production_ref'), ''),
    currency = v_cur, manufacturing_cost = nullif(p ->> 'manufacturing_cost', '')::numeric, operating_cost = nullif(p ->> 'operating_cost', '')::numeric, selling_price = nullif(p ->> 'selling_price', '')::numeric,
    stock_value = nullif(p ->> 'stock_value', '')::numeric, product_rate_pct = nullif(p ->> 'product_rate_pct', '')::numeric, rule_id = v_rule,
    -- the version of the bill of material that held on the day it was made
    recipe_id = (select max(r.recipe_id) from goods_services.recipe r where r.organization_uid = v_co and r.item_code = p ->> 'item_code' and r.status <> 'DRAFT' and r.effective_from <= v_made and (r.effective_to is null or r.effective_to >= v_made)),
    note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
  delete from cst.ez_certificate_line where certificate_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'lines') loop
    i := i + 1; v_q := nullif(x ->> 'quantity', '')::numeric;
    if coalesce(v_q, 0) <= 0 then raise exception 'Line %: enter a quantity above 0', i; end if;
    if x ->> 'kind' = 'FOREIGN' then
      if not exists (select 1 from goods_services.lot l where l.organization_uid = v_co and l.item_code = x ->> 'item_code' and l.lot_no = x ->> 'lot_no' and l.customs_regime = v_regime) then
        raise exception 'Line %: choose a lot that is in custody under this regime', i; end if;
      -- the value and the rate come from the import, never from what is typed
      select * into v from cst.fn_lot_value(v_co, x ->> 'item_code', x ->> 'lot_no', v_q);
      if v.value is null then raise exception 'Line %: the import of lot % has no value or no exchange rate', i, x ->> 'lot_no'; end if;
      if v.currency <> v_cur then raise exception 'Line %: the import was valued in %, the certificate is in %', i, v.currency, v_cur; end if;
      insert into cst.ez_certificate_line (certificate_id, tenant_id, kind, item_code, lot_no, quantity, value, duty_rate_pct) values (v_id, v_t, 'FOREIGN', x ->> 'item_code', x ->> 'lot_no', v_q, v.value, v.rate_pct);
    else
      if nullif(trim(x ->> 'item_code'), '') is null then raise exception 'Line %: enter the local part', i; end if;
      if nullif(x ->> 'value', '') is null then raise exception 'Line %: enter the value', i; end if;
      if (x ->> 'value')::numeric < 0 then raise exception 'An amount cannot be below 0'; end if;
      insert into cst.ez_certificate_line (certificate_id, tenant_id, kind, item_code, quantity, value) values (v_id, v_t, 'LOCAL', trim(x ->> 'item_code'), v_q, (x ->> 'value')::numeric);
    end if;
  end loop;
  if p ? 'taxes' then perform cst.fn_ez_certificate_taxes_put(v_id, v_t, p -> 'taxes'); end if;
  return v_id;
exception when unique_violation then raise exception 'You already have a certificate with this number';
end $function$;

CREATE FUNCTION public.fn_ez_certificate_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', ops.fn_step_level(p ->> 'action')); v_co text := core.tenant_org(v_t); act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); c cst.ez_certificate; m record; l record; v_id bigint; v_day date := cst.fn_day(p ->> 'day');
begin
  perform public.fn_need_module('EZN');
  select * into c from cst.ez_certificate where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Certificate not found'; end if;
  if not coalesce((act = 'APPROVE' and c.status = 'DRAFT') or (act = 'RELEASE' and c.status = 'APPROVED') or (act = 'BACK' and c.status in ('APPROVED', 'RELEASED')) or (act = 'CANCEL' and c.status in ('DRAFT', 'APPROVED')), false) then
    raise exception 'This step is not possible now. Open the certificate again: it may have changed.'; end if;
  if act in ('BACK', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'APPROVE' then
    perform cst.fn_two_people(v_t, c.prepared_by);
    if c.rule_id is null then raise exception 'There is no valuation rule for this regime and day. A portal admin adds it with its legal source.'; end if;
    if v_note is null and not exists (select 1 from cst.ez_valuation_rule r join cst.reg_source s on s.id = r.source_id where r.id = c.rule_id and s.verified_on is not null) then
      raise exception 'The legal source of the valuation rule is not confirmed. Enter why the certificate may go ahead.'; end if;
    select * into m from cst.fn_ez_certificate_money(c.id);
    if m.customs_basis is null or m.duty is null then raise exception 'The rule needs a value that is missing: a duty rate, the costs or the selling price'; end if;
    if exists (select 1 from cst.fn_ez_certificate_taxes(c.id) t where t.amount is null) then raise exception 'A tax is worked out on the selling price. Enter the selling price first.'; end if;
    update cst.ez_certificate_tax x set amount = t.amount from cst.fn_ez_certificate_taxes(c.id) t where x.certificate_id = c.id and x.place = t.place;
    update cst.ez_certificate set status = 'APPROVED', approved_by = auth.uid(), reason = v_note, foreign_value = m.foreign_value, local_value = m.local_value, customs_basis = m.customs_basis, duty = m.duty, updated_at = now() where id = c.id;
  elsif act = 'RELEASE' then
    if v_ref is null then raise exception 'Enter the number of the customs declaration that releases the goods'; end if;
    perform cst.fn_may_go_out(v_t, c.id, v_day);
    for l in select * from cst.ez_certificate_line where certificate_id = c.id and kind = 'FOREIGN' order by id loop
      if l.quantity > coalesce((select b.balance_qty from goods_services.custody_balance b where b.organization_uid = v_co and b.item_code = l.item_code and b.lot_no = l.lot_no), 0) then
        raise exception 'Lot % has less in custody than the certificate needs', l.lot_no using errcode = '23514'; end if;
      insert into goods_services.custody_release (organization_uid, item_code, lot_no, reason, qty, released_on, declaration_ref, note)
        values (v_co, l.item_code, l.lot_no, 'LOCAL_USE_DUTY_PAID', l.quantity, v_day, v_ref, c.certificate_no) returning release_id into v_id;
      update cst.ez_certificate_line set release_id = v_id where id = l.id;
    end loop;
    update cst.ez_certificate set status = 'RELEASED', release_ref = v_ref, released_on = v_day, updated_at = now() where id = c.id;
  elsif act = 'BACK' then
    for l in select r.* from cst.ez_certificate_line x join goods_services.custody_release r on r.release_id = x.release_id where x.certificate_id = c.id
        and not exists (select 1 from goods_services.custody_release b where b.organization_uid = r.organization_uid and b.reverses_id = r.release_id) loop
      insert into goods_services.custody_release (organization_uid, item_code, lot_no, kind, reverses_id, reason, qty, released_on, declaration_ref, note)
        values (l.organization_uid, l.item_code, l.lot_no, 'REVERSAL', l.release_id, l.reason, l.qty, public.fn_today(), l.declaration_ref, v_note);
    end loop;
    update cst.ez_certificate_line set release_id = null where certificate_id = c.id;
    update cst.ez_certificate_tax set amount = null where certificate_id = c.id;
    update cst.ez_certificate set status = 'DRAFT', approved_by = null, reason = v_note, foreign_value = null, local_value = null, customs_basis = null, duty = null, release_ref = null, released_on = null, updated_at = now() where id = c.id;
  else
    update cst.ez_certificate set status = 'CANCELLED', reason = v_note, updated_at = now() where id = c.id;
  end if;
end $function$;

CREATE FUNCTION public.fn_ez_order_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; o cst.ez_order; v_no text := nullif(trim(p ->> 'order_no'), ''); v_regime text := p ->> 'regime'; v_item text := p ->> 'item_code';
  v_day date := cst.fn_day(p ->> 'started_on'); v_uom text; v_first date;
begin
  perform public.fn_need_module('EZN');
  if v_regime is distinct from 'ECONOMIC_ZONE' then raise exception 'Choose the zone'; end if;
  if not public.fn_module_on(v_t, 'EZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item;
  if v_uom is null then raise exception 'Choose the product'; end if;
  if coalesce(nullif(p ->> 'planned', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_id is null then
    if v_no is null then select 'PRD-' || to_char(public.fn_today(), 'YYYY') || '-' || (count(*) + 1) into v_no from cst.ez_order where tenant_id = v_t; end if;
    insert into cst.ez_order (tenant_id, order_no, regime, item_code, uom, planned, started_on) values (v_t, v_no, v_regime, v_item, v_uom, (p ->> 'planned')::numeric, v_day) returning id into v_id;
  else
    select * into o from cst.ez_order where id = v_id and tenant_id = v_t for update;
    if o.id is null then raise exception 'Order not found'; end if;
    if o.status <> 'OPEN' then raise exception 'Only an open order can be changed'; end if;
    select min(m.moved_on) into v_first from cst.ez_move m where m.order_id = o.id;
    if v_first is not null and (o.regime, o.item_code) is distinct from (v_regime, v_item) then raise exception 'This order has movements: its zone and its product stay'; end if;
    if v_no is distinct from o.order_no and v_no is not null and (o.part_of is not null or exists (select 1 from cst.ez_order x where x.part_of = o.id)) then raise exception 'An order that was delivered in parts keeps its number'; end if;
    if v_day > v_first then raise exception 'The first movement was on %. The order cannot start after it.', v_first; end if;
  end if;
  update cst.ez_order set order_no = coalesce(v_no, order_no), regime = v_regime, item_code = v_item, uom = v_uom, planned = (p ->> 'planned')::numeric, started_on = v_day, note = nullif(trim(p ->> 'note'), ''),
    recipe_id = (select max(r.recipe_id) from goods_services.recipe r where r.organization_uid = v_co and r.item_code = v_item and r.status <> 'DRAFT' and r.effective_from <= v_day and (r.effective_to is null or r.effective_to >= v_day)),
    prepared_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
exception when unique_violation then raise exception 'You already have an order with this number';
end $function$;

CREATE FUNCTION public.fn_ez_order_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); o cst.ez_order; v_day date := cst.fn_day(p ->> 'day'); v_last date;
begin
  perform public.fn_need_module('EZN');
  select * into o from cst.ez_order where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if not coalesce((act in ('FINISH', 'CANCEL') and o.status = 'OPEN') or (act = 'BACK' and o.status = 'FINISHED'), false) then raise exception 'This step is not possible now. Open the order again: it may have changed.'; end if;
  if act in ('BACK', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'FINISH' then
    if coalesce(nullif(p ->> 'produced', '')::numeric, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
    if not exists (select 1 from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and w.used > 0) then raise exception 'No material is in work for this order'; end if;
    select max(m.moved_on) into v_last from cst.ez_move m where m.order_id = o.id;
    if v_day < v_last then raise exception 'The last movement was on %. The order cannot end before it.', v_last; end if;
    perform goods_services.period_open(v_co, o.regime, v_day);
    update cst.ez_order set status = 'FINISHED', produced = (p ->> 'produced')::numeric, finished_on = v_day, finished_by = auth.uid(), reason = v_note, updated_at = now() where id = o.id;
  elsif act = 'BACK' then
    if cst.fn_zone_left(v_t, o.regime, o.item_code, null) < o.produced then raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
    perform goods_services.period_open(v_co, o.regime, o.finished_on);
    update cst.ez_order set status = 'OPEN', produced = null, finished_on = null, finished_by = null, reason = v_note, updated_at = now() where id = o.id;
  else
    if exists (select 1 from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and (w.used, w.scrap, w.loss, w.byproduct) <> (0, 0, 0, 0)) then raise exception 'Take the movements of this order back first'; end if;
    update cst.ez_order set status = 'CANCELLED', reason = v_note, updated_at = now() where id = o.id;
  end if;
end $function$;

CREATE FUNCTION public.fn_ez_order_part(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); o cst.ez_order; v_made numeric := nullif(p ->> 'produced', '')::numeric; v_day date := cst.fn_day(p ->> 'day');
  v_last date; v_id uuid; m record; v_left numeric; v_n integer := 0;
begin
  perform public.fn_need_module('EZN');
  select * into o from cst.ez_order where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if o.id is null then raise exception 'Order not found'; end if;
  if o.status <> 'OPEN' then raise exception 'This step is not possible now. Open the order again: it may have changed.'; end if;
  if o.part_of is not null then raise exception 'A part is not divided again. Deliver another part of its order.'; end if;
  if coalesce(v_made, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  select max(x.moved_on) into v_last from cst.ez_move x where x.order_id = o.id;
  if v_day < greatest(v_last, o.started_on) then raise exception 'The last movement was on %. The order cannot end before it.', greatest(v_last, o.started_on); end if;
  perform goods_services.period_open(v_co, o.regime, v_day);
  insert into cst.ez_order (tenant_id, order_no, regime, item_code, uom, planned, started_on, recipe_id, part_of, prepared_by)
    values (v_t, o.order_no || '/' || (select count(*) + 1 from cst.ez_order x where x.part_of = o.id), o.regime, o.item_code, o.uom, v_made, o.started_on, o.recipe_id, o.id, auth.uid()) returning id into v_id;
  for m in select x ->> 'item_code' as item, nullif(x ->> 'lot_no', '') as lot, sum(nullif(x ->> 'qty', '')::numeric) as q from jsonb_array_elements(coalesce(p -> 'materials', '[]')) x group by 1, 2 having coalesce(sum(nullif(x ->> 'qty', '')::numeric), 0) <> 0 loop
    select coalesce(sum(w.used), 0) into v_left from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and w.item_code = m.item and w.lot_no is not distinct from m.lot;
    if m.q < 0 then raise exception 'Quantity must be more than 0'; end if;
    if m.q > v_left then raise exception 'Only % of % is in work', trim_scale(v_left), coalesce(m.lot, m.item) using errcode = '23514'; end if;
    -- out of the work of the order and into its part, on one day: the store never sees it
    insert into cst.ez_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference)
      values (v_t, o.regime, o.id, 'RETURN', m.item, m.lot, m.q, v_day, (select x.order_no from cst.ez_order x where x.id = v_id)), (v_t, o.regime, v_id, 'ISSUE', m.item, m.lot, m.q, v_day, o.order_no);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Enter the material that is in this part'; end if;
  if not exists (select 1 from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and w.used > 0) then raise exception 'This is all the material of the order. Finish the order instead.'; end if;
  update cst.ez_order set status = 'FINISHED', produced = v_made, finished_on = v_day, finished_by = auth.uid(), updated_at = now() where id = v_id;
  return v_id;
end $function$;

CREATE FUNCTION public.fn_ez_move_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); o cst.ez_order; v_kind text := p ->> 'kind'; v_item text := p ->> 'item_code'; v_lot text := nullif(p ->> 'lot_no', ''); v_regime text := p ->> 'regime';
  v_q numeric := nullif(p ->> 'qty', '')::numeric; v_day date := cst.fn_day(p ->> 'moved_on'); v_ref text := nullif(trim(p ->> 'reference'), ''); v_in date; v_left numeric; v_id bigint; v_inside boolean := v_kind in ('ISSUE', 'RETURN', 'SCRAP', 'LOSS', 'BYPRODUCT');
begin
  perform public.fn_need_module('EZN');
  if v_inside is null or not v_inside and v_kind not in ('LOCAL_IN', 'OUT') then raise exception 'Choose what happened'; end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if v_inside then
    select * into o from cst.ez_order where id = nullif(p ->> 'order_id', '')::uuid and tenant_id = v_t for update;
    if o.id is null then raise exception 'Order not found'; end if;
    if o.status <> 'OPEN' then raise exception 'Only an open order can be changed'; end if;
    if v_day < o.started_on then raise exception 'The order starts on %', o.started_on; end if;
    v_regime := o.regime;
  else
    if v_regime is distinct from 'ECONOMIC_ZONE' then raise exception 'Choose the zone'; end if;
    if v_ref is null then raise exception 'Enter the number of the paper'; end if;
  end if;
  if not public.fn_module_on(v_t, 'EZN') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_kind in ('LOCAL_IN', 'OUT', 'BYPRODUCT') then v_lot := null; end if;
  if v_lot is not null then
    select l.received_on into v_in from goods_services.lot l where l.organization_uid = v_co and l.item_code = v_item and l.lot_no = v_lot and l.customs_regime = v_regime;
    if v_in is null then raise exception 'Choose a lot that is in custody under this regime'; end if;
    if v_day < v_in then raise exception 'Lot % came in on %', v_lot, v_in; end if;
  elsif not exists (select 1 from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = v_item) then raise exception 'Choose the goods';
  end if;
  if v_inside and v_kind <> 'BYPRODUCT' and v_item = o.item_code then raise exception 'A product is not made of itself'; end if;
  if v_kind in ('ISSUE', 'OUT') then
    v_left := cst.fn_zone_left(v_t, v_regime, v_item, v_lot);
    if v_q > v_left then raise exception 'Only % of % can be taken', trim_scale(greatest(v_left, 0)), coalesce(v_lot, v_item) using errcode = '23514'; end if;
  elsif v_kind in ('RETURN', 'SCRAP', 'LOSS') then
    select coalesce(sum(w.used), 0) into v_left from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = o.id and w.item_code = v_item and w.lot_no is not distinct from v_lot;
    if v_q > v_left then raise exception 'Only % of % is in work', trim_scale(v_left), coalesce(v_lot, v_item) using errcode = '23514'; end if;
  end if;
  if v_kind in ('LOCAL_IN', 'ISSUE') and cst.fn_ez_stop(v_t, v_item, v_day) then raise exception 'The licence of the zone does not cover %. Enter the approval of the zone authority first.', v_item using errcode = '23514'; end if;
  perform goods_services.period_open(v_co, v_regime, v_day);
  insert into cst.ez_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference, reason)
    values (v_t, v_regime, o.id, v_kind, v_item, v_lot, v_q, v_day, v_ref, nullif(trim(p ->> 'reason'), '')) returning id into v_id;
  return v_id;
end $function$;

CREATE FUNCTION public.fn_ez_move_undo(p_move bigint, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); m cst.ez_move; v_day date;
begin
  perform public.fn_need_module('EZN');
  select * into m from cst.ez_move where id = p_move and tenant_id = v_t;
  if m.id is null then raise exception 'Movement not found'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'Enter the reason'; end if;
  if m.reverses_id is not null or exists (select 1 from cst.ez_move b where b.reverses_id = m.id) then raise exception 'This movement was already taken back'; end if;
  if m.order_id is not null and not exists (select 1 from cst.ez_order o where o.id = m.order_id and o.status = 'OPEN') then raise exception 'Only an open order can be changed'; end if;
  if exists (select 1 from cst.ez_order o where o.part_of = m.order_id and o.order_no = m.reference and m.kind = 'RETURN') or m.kind = 'ISSUE' and exists (select 1 from cst.ez_order o join cst.ez_order w on w.id = o.part_of where o.id = m.order_id and w.order_no = m.reference) then
    raise exception 'This movement belongs to a part of the order. Open the part again and send its material back to the store.'; end if;
  v_day := case when exists (select 1 from cst.ez_period c where c.tenant_id = v_t and c.regime = m.regime and c.status = 'CLOSED' and c.last_day >= m.moved_on) then public.fn_today() else m.moved_on end;
  insert into cst.ez_move (tenant_id, regime, order_id, kind, item_code, lot_no, qty, moved_on, reference, reason, reverses_id)
    values (v_t, m.regime, m.order_id, m.kind, m.item_code, m.lot_no, m.qty, v_day, m.reference, trim(p_reason), m.id);
  if m.kind = 'ISSUE' and (select sum(w.used) from cst.fn_zone_work(v_t, public.fn_today()) w where w.order_id = m.order_id and w.item_code = m.item_code and w.lot_no is not distinct from m.lot_no) < 0
     or m.kind in ('RETURN', 'BYPRODUCT', 'LOCAL_IN') and cst.fn_zone_left(v_t, m.regime, m.item_code, m.lot_no) < 0 then
    raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
end $function$;

CREATE FUNCTION cst.fn_ez_certificate_money(p_id uuid)
 RETURNS TABLE(foreign_value numeric, local_value numeric, margin numeric, basis text, customs_basis numeric, duty numeric, duty_product numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with c as (select x.*, r.basis, r.with_costs, r.capped from cst.ez_certificate x left join cst.ez_valuation_rule r on r.id = x.rule_id where x.id = p_id),
  p as (select coalesce(sum(l.value) filter (where l.kind = 'FOREIGN'), 0) as f, coalesce(sum(l.value) filter (where l.kind = 'LOCAL'), 0) as o,
      case when count(*) filter (where l.kind = 'FOREIGN' and l.duty_rate_pct is null) = 0 then coalesce(sum(l.value * l.duty_rate_pct / 100) filter (where l.kind = 'FOREIGN'), 0) end as d
    from cst.ez_certificate_line l where l.certificate_id = p_id),
  m as (select c.*, p.f, p.o, p.d, c.manufacturing_cost + c.operating_cost as costs, c.selling_price * c.product_rate_pct / 100 as product_duty from c, p),
  n as (select m.*, case m.basis when 'PRODUCT_PRICE' then m.product_duty when 'FOREIGN_PARTS' then m.d + case when m.with_costs then m.costs * m.product_rate_pct / 100 else 0 end end as plain from m)
  select n.f, n.o, n.selling_price - n.f - n.o - n.costs, n.basis,
    round(case n.basis when 'PRODUCT_PRICE' then n.selling_price when 'FOREIGN_PARTS' then n.f + case when n.with_costs then n.costs else 0 end end, 2),
    -- least() leaves out an empty value, so an unknown limit has to make the duty unknown too
    round(case when n.capped then case when n.product_duty is not null and n.plain is not null then least(n.plain, n.product_duty) end else n.plain end, 2), round(n.product_duty, 2)
  from n
$function$;

CREATE FUNCTION cst.fn_ez_certificate_taxes(p_id uuid)
 RETURNS TABLE(place integer, tax_type text, base text, rate_pct numeric, paper text, base_amount numeric, amount numeric)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare m record; v_price numeric; v_before numeric := 0; x cst.ez_certificate_tax;
begin
  select * into m from cst.fn_ez_certificate_money(p_id);
  select c.selling_price into v_price from cst.ez_certificate c where c.id = p_id;
  for x in select * from cst.ez_certificate_tax t where t.certificate_id = p_id order by t.place loop
    base_amount := case x.base when 'CUSTOMS_VALUE' then m.customs_basis when 'WITH_DUTY' then m.customs_basis + m.duty when 'SELLING_PRICE' then v_price else m.customs_basis + m.duty + v_before end;
    amount := coalesce(x.amount, round(base_amount * x.rate_pct / 100, 2));
    -- an unknown tax makes every tax that counts it unknown too
    v_before := v_before + amount;
    place := x.place; tax_type := x.tax_type; base := x.base; rate_pct := x.rate_pct; paper := x.paper;
    return next;
  end loop;
end $function$;

CREATE FUNCTION cst.fn_ez_certificate_taxes_put(p_id uuid, p_tenant uuid, p_taxes jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare x jsonb; i int := 0;
begin
  delete from cst.ez_certificate_tax where certificate_id = p_id;
  for x in select * from jsonb_array_elements(p_taxes) loop
    i := i + 1;
    if nullif(x ->> 'tax_type', '') is null then raise exception 'Tax %: choose which tax it is', i; end if;
    if nullif(x ->> 'base', '') is null then raise exception 'Tax %: choose what it is worked out on', i; end if;
    if nullif(x ->> 'rate_pct', '') is null then raise exception 'Tax %: enter the rate', i; end if;
    if (x ->> 'rate_pct')::numeric not between 0 and 3000 then raise exception 'Tax %: the rate is not possible', i; end if;
    if nullif(trim(x ->> 'paper'), '') is null then raise exception 'Tax %: enter the law or paper that gives the rate', i; end if;
    insert into cst.ez_certificate_tax (certificate_id, tenant_id, place, tax_type, base, rate_pct, paper) values (p_id, p_tenant, i, x ->> 'tax_type', x ->> 'base', (x ->> 'rate_pct')::numeric, left(trim(x ->> 'paper'), 200));
  end loop;
end $function$;

create function cst.fn_ez_stop(p_tenant uuid, p_item text, p_day date) returns boolean language sql stable set search_path to '' as $$
  -- an organization that wrote down no licence for these days is only told; one that did is stopped by goods which no valid licence and no approval covers
  select exists (select 1 from cst.ez_licence l where l.tenant_id = p_tenant and l.valid_from <= p_day)
    and not exists (select 1 from cst.ez_licence l where l.tenant_id = p_tenant and p_day between l.valid_from and coalesce(l.valid_to, p_day)
      and (not exists (select 1 from cst.ez_licence_goods g where g.licence_id = l.id) or exists (select 1 from cst.ez_licence_goods g where g.licence_id = l.id and g.item_code = p_item)))
    and not exists (select 1 from cst.ez_approval a where a.tenant_id = p_tenant and a.kind = 'GOODS' and a.item_code = p_item and a.undone_on is null and p_day between a.granted_on and coalesce(a.valid_until, p_day))
$$;
create function cst.fn_ez_entry_used(p_tenant uuid, p_permit text, p_item text, p_uom text) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(l.quantity), 0) from cst.zone_permit z join cst.declaration d on d.file_id = z.file_id and d.direction = 'IMPORT' and d.regime = 'ECONOMIC_ZONE' and d.status not in ('DRAFT', 'CANCELLED') join cst.declaration_line l on l.declaration_id = d.id
    where z.tenant_id = p_tenant and upper(btrim(z.permit_no)) = upper(btrim(p_permit)) and l.item_code = p_item and l.uom = p_uom
$$;
create function cst.fn_ez_still_out(p_tenant uuid, p_item text, p_lot text) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(o.qty - coalesce((select sum(m.qty) from cst.ez_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)), 0)
    from cst.ez_outside o where o.tenant_id = p_tenant and o.item_code = p_item and o.lot_no is not distinct from p_lot and o.undone_on is null
$$;
create function cst.fn_ez_fees(p_tenant uuid, p_from date, p_to date) returns table (declaration_id uuid, declaration_no text, direction text, released_on date, fee text, basis text, amount numeric, currency text, source_id uuid) language sql stable set search_path to '' as $$
  with d as (select x.id, x.declaration_no, x.direction, x.currency, x.fx_rate, coalesce(x.tax_currency, 'EGP') as home, x.country_code, (x.released_at at time zone 'Africa/Cairo')::date as day from cst.declaration x left join cst.customs_file f on f.id = x.file_id
      where x.tenant_id = p_tenant and x.status = 'RELEASED' and (x.released_at at time zone 'Africa/Cairo')::date between p_from and p_to and (x.direction = 'IMPORT' and x.regime = 'ECONOMIC_ZONE' or x.direction = 'EXPORT' and f.from_place = 'ECONOMIC_ZONE')),
    v as (select d.*, (select sum(l.customs_value) from cst.declaration_line l where l.declaration_id = d.id) as value from d)
  select v.id, v.declaration_no, v.direction, v.day, r.name, r.basis, round(case r.basis when 'DECLARATION' then r.rate
      when 'UNIT' then r.rate * (select sum(l.quantity) from cst.declaration_line l where l.declaration_id = v.id and l.uom = r.uom)
      else least(greatest(case when r.currency = v.currency then v.value when r.currency = v.home then v.value * v.fx_rate end * r.rate / 100, case when r.currency in (v.currency, v.home) then r.least end), r.most) end, 2), r.currency, r.source_id
    from v join cst.ez_fee r on r.basis <> 'YEAR' and r.jurisdiction = coalesce(v.country_code, 'EG') and r.direction in ('BOTH', case v.direction when 'IMPORT' then 'IN' else 'OUT' end) and v.day between r.effective_from and coalesce(r.effective_to, v.day)
$$;

create function public.fn_ez_register() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid; v_day date := public.fn_today();
begin
  perform public.fn_need_module('EZN');
  v_t := cst.fn_work_tenant('ZONES', 'SEE');
  return jsonb_build_object('may', ops.fn_may('ZONES', 'PREPARE'), 'is_admin', public.is_platform_admin(), 'today', v_day,
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'permit_no', e.permit_no, 'authority', e.authority, 'issued_on', e.issued_on, 'last_day', e.last_day, 'paper', e.paper, 'note', e.note, 'ended_why', e.ended_why,
        'goods', (select coalesce(jsonb_agg(jsonb_build_object('item_code', g.item_code, 'quantity', trim_scale(g.quantity), 'uom', g.uom, 'used', trim_scale(cst.fn_ez_entry_used(v_t, e.permit_no, g.item_code, g.uom))) order by g.item_code), '[]') from cst.ez_entry_goods g where g.entry_id = e.id),
        'shipments', (select coalesce(jsonb_agg(distinct s.reference), '[]') from cst.zone_permit z join cst.customs_file f on f.id = z.file_id join public.shipments s on s.id = f.shipment_id where z.tenant_id = v_t and 'ECONOMIC_ZONE' in (f.from_place, f.to_place) and upper(btrim(z.permit_no)) = upper(btrim(e.permit_no))))
      order by e.ended_on is not null, e.last_day, e.permit_no) from cst.ez_entry e where e.tenant_id = v_t), '[]'),
    'approvals', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'approval_no', a.approval_no, 'authority', a.authority, 'item_code', a.item_code, 'shipment', s.reference, 'granted_on', a.granted_on, 'valid_until', a.valid_until, 'paper', a.paper, 'note', a.note, 'undone_why', a.undone_why,
        'by', (select u.full_name from public.users u where u.id = a.created_by)) order by a.undone_on is not null, a.granted_on desc, a.approval_no) from cst.ez_approval a left join cst.customs_file f on f.id = a.file_id left join public.shipments s on s.id = f.shipment_id where a.tenant_id = v_t), '[]'),
    'outside', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'item_code', o.item_code, 'lot_no', o.lot_no, 'qty', trim_scale(o.qty), 'uom', g.base_uom, 'purpose', o.purpose, 'holder', o.holder, 'out_on', o.out_on, 'paper_no', o.paper_no, 'note', o.note, 'undone_why', o.undone_why,
        'last_day', coalesce((select m.new_day from cst.ez_outside_move m where m.outside_id = o.id and m.kind = 'NEW_DAY' and m.undone_why is null order by m.id desc limit 1), o.last_day), 'left', trim_scale(o.qty - coalesce((select sum(m.qty) from cst.ez_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)),
        'moves', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'qty', trim_scale(m.qty), 'moved_on', m.moved_on, 'new_day', m.new_day, 'paper_no', m.paper_no, 'undone_why', m.undone_why) order by m.id desc), '[]') from cst.ez_outside_move m where m.outside_id = o.id))
      order by o.undone_on is not null, o.last_day, o.created_at) from cst.ez_outside o left join goods_services.goods_services g on g.organization_uid = core.tenant_org(v_t) and g.item_code = o.item_code where o.tenant_id = v_t), '[]'),
    'fees', coalesce((select jsonb_agg(to_jsonb(r) - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'verified_on', s.verified_on, 'url', s.url) order by r.name, r.effective_from desc) from cst.ez_fee r join cst.reg_source s on s.id = r.source_id), '[]'),
    'due', coalesce((select jsonb_agg(to_jsonb(x) - 'source_id' || jsonb_build_object('confirmed', cst.fn_source_confirmed(x.source_id)) order by x.released_on desc, x.declaration_no, x.fee) from cst.fn_ez_fees(v_t, v_day - 365, v_day) x), '[]'));
end $$;

create function public.fn_ez_entry_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); v_co text := core.tenant_org(v_t); e cst.ez_entry; v_id uuid := nullif(p ->> 'id', '')::uuid; v_no text := nullif(btrim(p ->> 'permit_no'), ''); v_from date := nullif(p ->> 'issued_on', '')::date; v_to date := nullif(p ->> 'last_day', '')::date; x jsonb; v_uom text; v_q numeric;
begin
  perform public.fn_need_module('EZN');
  if v_id is not null then
    select * into e from cst.ez_entry where id = v_id and tenant_id = v_t for update;
    if e.id is null then raise exception 'Entry permit not found'; end if;
    if e.ended_on is not null then raise exception 'This entry permit was ended'; end if;
    if p ->> 'action' = 'END' then
      if nullif(btrim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
      update cst.ez_entry set ended_on = public.fn_today(), ended_why = btrim(p ->> 'note'), updated_at = now() where id = v_id;
      return v_id;
    end if;
  end if;
  if v_no is null or nullif(btrim(p ->> 'authority'), '') is null then raise exception 'Enter the number of the permit and the authority'; end if;
  if v_from is null or v_to is null then raise exception 'Enter the first and the last day'; end if;
  if v_from > public.fn_today() then raise exception 'The permit cannot be issued in the future'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  if jsonb_array_length(coalesce(p -> 'goods', '[]')) = 0 then raise exception 'Enter the goods of the permit'; end if;
  if v_id is null then insert into cst.ez_entry (tenant_id, permit_no, authority, issued_on, last_day) values (v_t, v_no, btrim(p ->> 'authority'), v_from, v_to) returning id into v_id;
  elsif upper(v_no) <> upper(btrim(e.permit_no)) and exists (select 1 from cst.ez_entry_goods g where g.entry_id = v_id and cst.fn_ez_entry_used(v_t, e.permit_no, g.item_code, g.uom) > 0) then raise exception 'Goods came in under this permit: its number stays'; end if;
  update cst.ez_entry set permit_no = v_no, authority = btrim(p ->> 'authority'), issued_on = v_from, last_day = v_to, paper = nullif(btrim(p ->> 'paper'), ''), note = nullif(btrim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  delete from cst.ez_entry_goods where entry_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'goods') loop
    v_q := nullif(x ->> 'quantity', '')::numeric;
    select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = x ->> 'item_code';
    if not found then raise exception 'The goods % are not in your list', x ->> 'item_code'; end if;
    if v_uom is null then raise exception 'The goods % have no unit in your list', x ->> 'item_code'; end if;
    if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
    if v_q < cst.fn_ez_entry_used(v_t, v_no, x ->> 'item_code', v_uom) then raise exception 'More of % came in already under this permit', x ->> 'item_code' using errcode = '23514'; end if;
    insert into cst.ez_entry_goods (tenant_id, entry_id, item_code, quantity, uom) values (v_t, v_id, x ->> 'item_code', v_q, v_uom);
  end loop;
  return v_id;
exception when unique_violation then raise exception 'You already have this permit, or the same goods stand in it twice';
end $$;

create function public.fn_ez_approval_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); a cst.ez_approval; v_id uuid := nullif(p ->> 'id', '')::uuid; v_kind text := p ->> 'kind'; v_item text := nullif(p ->> 'item_code', ''); v_file uuid; v_on date := nullif(p ->> 'granted_on', '')::date; v_to date := nullif(p ->> 'valid_until', '')::date;
begin
  perform public.fn_need_module('EZN');
  if v_id is not null then
    select * into a from cst.ez_approval where id = v_id and tenant_id = v_t for update;
    if a.id is null then raise exception 'Approval not found'; end if;
    if a.undone_on is not null then raise exception 'This approval was taken back already'; end if;
    if nullif(btrim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    if a.file_id is not null and a.kind in ('LEAVE', 'ENTER', 'MOVE') and ((select x.submitted from cst.fn_file_facts(a.file_id) x) or exists (select 1 from cst.declaration d where d.file_id = a.file_id and d.status not in ('DRAFT', 'CANCELLED'))) then raise exception 'The declaration was sent already. Its approval does not change any more.'; end if;
    update cst.ez_approval set undone_on = public.fn_today(), undone_why = btrim(p ->> 'note') where id = v_id;
    return v_id;
  end if;
  if v_kind is null or v_kind not in ('GOODS', 'OUTSIDE', 'MOVEMENT') then raise exception 'Choose what was approved'; end if;
  if nullif(btrim(p ->> 'approval_no'), '') is null or nullif(btrim(p ->> 'authority'), '') is null then raise exception 'Enter the number of the approval and the authority'; end if;
  if v_on is null then raise exception 'Enter the day of the approval'; end if;
  if v_on > public.fn_today() then raise exception 'The approval cannot be given in the future'; end if;
  if v_to < v_on then raise exception 'The last day is before the first day'; end if;
  if v_kind = 'GOODS' and v_item is null then raise exception 'Choose the goods'; end if;
  if v_item is not null and not exists (select 1 from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = v_item) then raise exception 'The goods % are not in your list', v_item; end if;
  if nullif(btrim(p ->> 'shipment'), '') is not null then
    select f.id into v_file from cst.customs_file f join public.shipments s on s.id = f.shipment_id where f.tenant_id = v_t and upper(s.reference) = upper(btrim(p ->> 'shipment')) and f.part_no = 1;
    if v_file is null then raise exception 'No customs file of the shipment % was found', btrim(p ->> 'shipment'); end if;
  end if;
  insert into cst.ez_approval (tenant_id, kind, approval_no, authority, item_code, file_id, granted_on, valid_until, paper, note)
    values (v_t, v_kind, btrim(p ->> 'approval_no'), btrim(p ->> 'authority'), v_item, v_file, v_on, v_to, nullif(btrim(p ->> 'paper'), ''), nullif(btrim(p ->> 'note'), '')) returning id into v_id;
  return v_id;
end $$;

create function public.fn_ez_outside_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('ZONES', 'PREPARE'); o cst.ez_outside; act text := p ->> 'action'; v_id uuid := nullif(p ->> 'id', '')::uuid; v_q numeric := nullif(p ->> 'qty', '')::numeric; v_day date := coalesce(nullif(p ->> 'day', '')::date, public.fn_today()); v_last date := nullif(p ->> 'last_day', '')::date;
  v_paper text := nullif(btrim(p ->> 'paper_no'), ''); v_note text := nullif(btrim(p ->> 'note'), ''); v_left numeric; v_item text := p ->> 'item_code'; v_lot text := nullif(p ->> 'lot_no', '');
begin
  perform public.fn_need_module('EZN');
  if act is null or act not in ('OUT', 'BACK', 'STAYED', 'NEW_DAY', 'UNDO') then raise exception 'Choose what happened'; end if;
  if v_day > public.fn_today() then raise exception 'The day cannot be in the future'; end if;
  if act <> 'UNDO' and v_paper is null then raise exception 'Enter the number of the paper'; end if;
  if act = 'OUT' then
    if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
    if p ->> 'purpose' is null or p ->> 'purpose' not in ('PROCESSING', 'REPAIR', 'EXHIBITION', 'TEST') then raise exception 'Choose why the goods leave'; end if;
    if nullif(btrim(p ->> 'holder'), '') is null then raise exception 'Enter who has the goods'; end if;
    if v_last is null or v_last < v_day then raise exception 'Enter the day by which the goods have to be back'; end if;
    perform pg_advisory_xact_lock(hashtextextended('zone_outside:' || v_t || coalesce(v_item, ''), 0));
    v_left := cst.fn_zone_left(v_t, 'ECONOMIC_ZONE', v_item, v_lot);
    if v_q > v_left then raise exception 'Only % of % can be taken', trim_scale(greatest(v_left, 0)), coalesce(v_lot, v_item) using errcode = '23514'; end if;
    insert into cst.ez_outside (tenant_id, item_code, lot_no, qty, purpose, holder, out_on, last_day, paper_no, note) values (v_t, v_item, v_lot, v_q, p ->> 'purpose', btrim(p ->> 'holder'), v_day, v_last, v_paper, v_note) returning id into v_id;
    return v_id;
  end if;
  select * into o from cst.ez_outside where id = v_id and tenant_id = v_t for update;
  if o.id is null then raise exception 'Movement not found'; end if;
  if o.undone_on is not null then raise exception 'This movement was already taken back'; end if;
  if act = 'UNDO' then
    if v_note is null then raise exception 'Enter the reason'; end if;
    if nullif(p ->> 'move', '') is not null then
      update cst.ez_outside_move set undone_why = v_note where id = (p ->> 'move')::bigint and outside_id = v_id and undone_why is null;
      if not found then raise exception 'This movement was already taken back'; end if;
      if (select sum(m.qty) from cst.ez_outside_move m where m.outside_id = v_id and m.undone_why is null) > o.qty or cst.fn_zone_left(v_t, 'ECONOMIC_ZONE', o.item_code, o.lot_no) < 0 then raise exception 'These goods were moved on since. Take the later movement back first.' using errcode = '23514'; end if;
    else
      if exists (select 1 from cst.ez_outside_move m where m.outside_id = v_id and m.undone_why is null) then raise exception 'Take back first what came back after it'; end if;
      update cst.ez_outside set undone_on = public.fn_today(), undone_why = v_note where id = v_id;
    end if;
    return v_id;
  end if;
  if v_day < o.out_on then raise exception 'The goods left on %', o.out_on; end if;
  if act = 'NEW_DAY' then
    if v_last is null or v_last < public.fn_today() then raise exception 'Enter the day by which the goods have to be back'; end if;
    insert into cst.ez_outside_move (tenant_id, outside_id, kind, moved_on, new_day, paper_no) values (v_t, v_id, act, v_day, v_last, v_paper);
    return v_id;
  end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  v_left := o.qty - coalesce((select sum(m.qty) from cst.ez_outside_move m where m.outside_id = v_id and m.undone_why is null), 0);
  if v_q > v_left then raise exception 'Only % are still outside', trim_scale(v_left) using errcode = '23514'; end if;
  insert into cst.ez_outside_move (tenant_id, outside_id, kind, qty, moved_on, paper_no) values (v_t, v_id, act, v_q, v_day, v_paper);
  return v_id;
end $$;

create function public.fn_ez_fee_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; s cst.reg_source; v_from date := nullif(p ->> 'effective_from', '')::date;
begin
  perform public.fn_need_module('EZN');
  if not public.is_platform_admin() then raise exception 'Only a portal admin can change the fees' using errcode = '42501'; end if;
  select * into s from cst.reg_source where id = nullif(p ->> 'source_id', '')::uuid;
  if s.id is null then raise exception 'Choose the legal source of the rule'; end if;
  if v_from is null then raise exception 'Enter from which day the rule holds'; end if;
  if nullif(btrim(p ->> 'name'), '') is null then raise exception 'Enter the name of the fee'; end if;
  if coalesce(nullif(p ->> 'rate', '')::numeric, 0) <= 0 then raise exception 'Enter the rate'; end if;
  if p ->> 'basis' = 'UNIT' and nullif(btrim(p ->> 'uom'), '') is null then raise exception 'Enter the unit'; end if;
  if v_id is null then insert into cst.ez_fee (name, jurisdiction, direction, basis, rate, currency, uom, source_id, effective_from) values (btrim(p ->> 'name'), s.jurisdiction, p ->> 'direction', p ->> 'basis', (p ->> 'rate')::numeric, upper(p ->> 'currency'), case when p ->> 'basis' = 'UNIT' then upper(btrim(p ->> 'uom')) end, s.id, v_from) returning id into v_id; end if;
  update cst.ez_fee set name = btrim(p ->> 'name'), jurisdiction = s.jurisdiction, direction = p ->> 'direction', basis = p ->> 'basis', rate = (p ->> 'rate')::numeric, currency = upper(p ->> 'currency'), uom = case when p ->> 'basis' = 'UNIT' then upper(btrim(p ->> 'uom')) end, least = nullif(p ->> 'least', '')::numeric, most = nullif(p ->> 'most', '')::numeric,
    source_id = s.id, effective_from = v_from, effective_to = nullif(p ->> 'effective_to', '')::date, note = nullif(btrim(p ->> 'note'), ''), updated_at = now() where id = v_id;
  if not found then raise exception 'Rule not found'; end if;
  return v_id;
exception when unique_violation then raise exception 'There is already a rule that starts on this day';
  when check_violation then raise exception 'Check the direction, the basis, the amounts and the days of the fee';
end $$;

-- 7. What stands between the two kinds of zone ---------------------------------------------------------------------------------------------

-- goods that are outside for a time cannot be used or sold in the zone
select pg_temp.patch('cst.fn_zone_left', $a$s.item_code = p_item and s.lot_no = p_lot) end, 0)$a$, $b$s.item_code = p_item and s.lot_no = p_lot) end, 0) - case p_regime when 'FREE_ZONE' then cst.fn_zone_still_out(p_tenant, p_item, p_lot) when 'ECONOMIC_ZONE' then cst.fn_ez_still_out(p_tenant, p_item, p_lot) else 0 end$b$);

-- the four transfers between zones: which approvals each of them needs, in their order
create function cst.fn_transfer_of(f cst.customs_file) returns jsonb language sql stable set search_path to '' as $$
  select case when cst.fn_is_zone(f.from_place) and cst.fn_is_zone(f.to_place) then jsonb_build_object(
    'kind', case when f.from_place = f.to_place then case f.from_place when 'FREE_ZONE' then 'INTER_ZONE' else 'AUTHORIZED' end when f.from_place = 'FREE_ZONE' then 'FREE_TO_ECONOMIC' else 'ECONOMIC_TO_FREE' end,
    'steps', (select jsonb_agg(jsonb_build_object('zone', n.zone, 'what', n.what, 'authority', case n.zone when 'ECONOMIC_ZONE' then 'SCZONE' else 'GAFI' end, 'approval', a.j) order by n.place)
      from (select 1 as place, f.from_place as zone, case when f.from_place = f.to_place then 'MOVE' else 'LEAVE' end as what union all select 2, f.to_place, 'ENTER' where f.from_place <> f.to_place) n
      left join lateral (select jsonb_build_object('id', x.id, 'no', x.approval_no, 'authority', x.authority, 'granted_on', x.granted_on, 'valid_until', x.valid_until, 'paper', x.paper, 'late', coalesce(x.valid_until < public.fn_today(), false)) as j
        from (select z.id, z.approval_no, z.authority, z.granted_on, z.valid_until, z.paper from cst.zone_approval z where n.zone = 'FREE_ZONE' and z.file_id = f.id and z.kind = n.what and z.undone_on is null
          union all select z.id, z.approval_no, z.authority, z.granted_on, z.valid_until, z.paper from cst.ez_approval z where n.zone = 'ECONOMIC_ZONE' and z.file_id = f.id and z.kind = n.what and z.undone_on is null) x) a on true)) end
$$;
create function public.fn_transfer_approve(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare f cst.customs_file; v_zone text := p ->> 'zone'; s jsonb; v_no text := nullif(btrim(p ->> 'no'), ''); v_who text := nullif(btrim(p ->> 'authority'), ''); v_on date := nullif(p ->> 'granted_on', '')::date; v_to date := nullif(p ->> 'valid_until', '')::date; v_paper text := nullif(btrim(p ->> 'paper'), ''); v_now text := 'A newer approval came';
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if (select x.submitted from cst.fn_file_facts(f.id) x) or exists (select 1 from cst.declaration d where d.file_id = f.id and d.status not in ('DRAFT', 'CANCELLED')) then raise exception 'The declaration was sent already. Its approval does not change any more.'; end if;
  select x into s from jsonb_array_elements(cst.fn_transfer_of(f) -> 'steps') x where x ->> 'zone' = v_zone and x ->> 'what' = p ->> 'what';
  if s is null then raise exception 'This movement does not need this approval'; end if;
  if p ->> 'what' = 'ENTER' and exists (select 1 from jsonb_array_elements(cst.fn_transfer_of(f) -> 'steps') x where x ->> 'what' = 'LEAVE' and x ->> 'approval' is null) then raise exception 'The zone that the goods leave approves first'; end if;
  if v_no is null or v_who is null then raise exception 'Enter the number of the approval and the authority'; end if;
  if v_on is null then raise exception 'Enter the day of the approval'; end if;
  if v_on > public.fn_today() then raise exception 'The approval cannot be given in the future'; end if;
  if v_to < v_on then raise exception 'The last day is before the first day'; end if;
  if v_zone = 'FREE_ZONE' then
    update cst.zone_approval set undone_on = public.fn_today(), undone_why = v_now where file_id = f.id and kind = p ->> 'what' and undone_on is null;
    insert into cst.zone_approval (tenant_id, kind, approval_no, authority, file_id, granted_on, valid_until, paper) values (f.tenant_id, p ->> 'what', v_no, v_who, f.id, v_on, v_to, v_paper);
  else
    update cst.ez_approval set undone_on = public.fn_today(), undone_why = v_now where file_id = f.id and kind = p ->> 'what' and undone_on is null;
    insert into cst.ez_approval (tenant_id, kind, approval_no, authority, file_id, granted_on, valid_until, paper) values (f.tenant_id, p ->> 'what', v_no, v_who, f.id, v_on, v_to, v_paper);
  end if;
  insert into cst.customs_file_event (file_id, tenant_id, kind, reference, note) values (f.id, f.tenant_id, 'PERMIT', v_no, 'Approval of the transfer between zones');
end $$;
select pg_temp.patch('public.fn_file_get', $a$'permit', cst.fn_zone_permit_of(f)$a$, $b$'permit', cst.fn_zone_permit_of(f), 'transfer', cst.fn_transfer_of(f)$b$);
-- another movement needs its approvals again
select pg_temp.patch('public.fn_file_answer', $a$then delete from cst.zone_permit z where z.file_id = f.id; end if;$a$, $b$then
    delete from cst.zone_permit z where z.file_id = f.id;
    update cst.zone_approval set undone_on = public.fn_today(), undone_why = 'The movement changed' where file_id = f.id and kind in ('LEAVE', 'ENTER', 'MOVE') and undone_on is null;
    update cst.ez_approval set undone_on = public.fn_today(), undone_why = 'The movement changed' where file_id = f.id and kind in ('LEAVE', 'ENTER', 'MOVE') and undone_on is null;
  end if;$b$);

-- a declaration is not sent with goods that the licence does not cover, over the quantity of the entry permit, or before the approvals of a transfer
create function cst.trg_zone_goods() returns trigger language plpgsql security definer set search_path to '' as $$
declare f cst.customs_file; l record; v_day date := coalesce((new.lodged_at at time zone 'Africa/Cairo')::date, public.fn_today()); v_free boolean := new.regime = 'FREE_ZONE'; v_permit text; v_last date; v_entry uuid; v_most numeric; v_used numeric;
begin
  select * into f from cst.customs_file x where x.id = new.file_id;
  if f.id is null then select * into f from cst.customs_file x where x.shipment_id = new.shipment_id order by x.part_no limit 1; end if;
  if f.id is not null and exists (select 1 from jsonb_array_elements(coalesce(cst.fn_transfer_of(f) -> 'steps', '[]')) s where s ->> 'approval' is null or (s -> 'approval' ->> 'valid_until')::date < v_day) then
    raise exception 'A transfer between zones needs the approval of each zone first. Enter it in the customs file of this shipment, then the declaration can go on.'; end if;
  if new.direction <> 'IMPORT' or new.regime is null or new.regime not in ('FREE_ZONE', 'ECONOMIC_ZONE') then return new; end if;
  select z.permit_no into v_permit from cst.zone_permit z where z.file_id = f.id;
  if v_free then select e.id, e.last_day into v_entry, v_last from cst.zone_entry e where e.tenant_id = new.tenant_id and e.ended_on is null and upper(btrim(e.permit_no)) = upper(btrim(v_permit)) for update;
  else select e.id, e.last_day into v_entry, v_last from cst.ez_entry e where e.tenant_id = new.tenant_id and e.ended_on is null and upper(btrim(e.permit_no)) = upper(btrim(v_permit)) for update; end if;
  if v_last < v_day then raise exception 'The last day of the entry permit % was %', v_permit, v_last; end if;
  for l in select x.item_code, x.uom, sum(x.quantity) as q from cst.declaration_line x where x.declaration_id = new.id and x.item_code is not null group by 1, 2 loop
    if (case when v_free then cst.fn_zone_stop(new.tenant_id, l.item_code, v_day) else cst.fn_ez_stop(new.tenant_id, l.item_code, v_day) end) then
      raise exception 'The licence of the zone does not cover %. Enter the approval of the zone authority first.', l.item_code using errcode = '23514'; end if;
    continue when v_entry is null;
    if v_free then select g.quantity, cst.fn_zone_entry_used(new.tenant_id, v_permit, l.item_code, l.uom) into v_most, v_used from cst.zone_entry_goods g where g.entry_id = v_entry and g.item_code = l.item_code and g.uom = l.uom;
    else select g.quantity, cst.fn_ez_entry_used(new.tenant_id, v_permit, l.item_code, l.uom) into v_most, v_used from cst.ez_entry_goods g where g.entry_id = v_entry and g.item_code = l.item_code and g.uom = l.uom; end if;
    if not found then raise exception 'The entry permit % does not name % in %', v_permit, l.item_code, coalesce(l.uom, '-') using errcode = '23514'; end if;
    if v_used > v_most then raise exception 'The entry permit % has only % of % left', v_permit, trim_scale(greatest(v_most - v_used + l.q, 0)), l.item_code using errcode = '23514'; end if;
  end loop;
  return new;
end $$;
create constraint trigger trg_92_zone_goods after update of status on cst.declaration deferrable initially deferred for each row when (old.status = 'DRAFT' and new.status not in ('DRAFT', 'CANCELLED')) execute function cst.trg_zone_goods();
select pg_temp.patch('public.fn_cst_declaration_save', '  set constraints cst.trg_90_sources, cst.trg_95_days immediate;', '  set constraints cst.trg_90_sources, cst.trg_92_zone_goods, cst.trg_95_days immediate;');
select pg_temp.patch('public.fn_cst_declaration_save', '  set constraints cst.trg_90_sources deferred;', '  set constraints cst.trg_90_sources, cst.trg_92_zone_goods deferred;');

-- approvals that wait, last days and open work name the page of their own kind of zone
select pg_temp.patch('ops.fn_waiting', $a$from cst.component_certificate c where c.tenant_id = p_tenant and c.status = 'DRAFT'$a$, $b$from cst.component_certificate c where c.tenant_id = p_tenant and c.status = 'DRAFT'
    union all select 'ZONES', 'CERTIFICATE', c.id::text, concat_ws(' · ', c.certificate_no, c.item_code), null, c.currency, c.prepared_by, c.created_at, '/customs/economic-zones', 'APPROVE', 'CANCEL' from cst.ez_certificate c where c.tenant_id = p_tenant and c.status = 'DRAFT'$b$);
select pg_temp.patch('public.fn_approval_decide', $a$when 'CERTIFICATE' then perform public.fn_zone_certificate_step(v_step);$a$, $b$when 'CERTIFICATE' then
      if w.page = '/customs/economic-zones' then perform public.fn_ez_certificate_step(v_step); else perform public.fn_zone_certificate_step(v_step); end if;$b$);
select pg_temp.patch('cst.fn_paper_days', $a$  union all select 'PERMIT', p.permit_no, p.valid_until from cst.permit p$a$, $b$  union all select 'EZ_LICENCE', l.licence_no || ' · ' || l.zone_name, l.valid_to from cst.ez_licence l where l.tenant_id = p_tenant and l.valid_to is not null
    and not exists (select 1 from cst.ez_licence n where n.tenant_id = p_tenant and upper(trim(n.zone_name)) = upper(trim(l.zone_name)) and coalesce(n.valid_to, 'infinity') > l.valid_to and n.valid_from <= l.valid_to + 1)
  union all select 'ZONE_ENTRY', e.permit_no, e.last_day from cst.zone_entry e where e.tenant_id = p_tenant and e.ended_on is null and public.fn_module_on(p_tenant, 'FZN') and exists (select 1 from cst.zone_entry_goods g where g.entry_id = e.id and g.quantity > cst.fn_zone_entry_used(p_tenant, e.permit_no, g.item_code, g.uom))
  union all select 'EZ_ENTRY', e.permit_no, e.last_day from cst.ez_entry e where e.tenant_id = p_tenant and e.ended_on is null and public.fn_module_on(p_tenant, 'EZN') and exists (select 1 from cst.ez_entry_goods g where g.entry_id = e.id and g.quantity > cst.fn_ez_entry_used(p_tenant, e.permit_no, g.item_code, g.uom))
  union all select 'ZONE_APPROVAL', concat_ws(' · ', a.approval_no, a.item_code), a.valid_until from cst.zone_approval a where a.tenant_id = p_tenant and a.kind = 'GOODS' and a.undone_on is null and a.valid_until is not null and public.fn_module_on(p_tenant, 'FZN')
  union all select 'EZ_APPROVAL', concat_ws(' · ', a.approval_no, a.item_code), a.valid_until from cst.ez_approval a where a.tenant_id = p_tenant and a.kind = 'GOODS' and a.undone_on is null and a.valid_until is not null and public.fn_module_on(p_tenant, 'EZN')
  union all select 'ZONE_OUTSIDE', o.item_code || ' · ' || o.holder, coalesce((select m.new_day from cst.zone_outside_move m where m.outside_id = o.id and m.kind = 'NEW_DAY' and m.undone_why is null order by m.id desc limit 1), o.last_day) from cst.zone_outside o
    where o.tenant_id = p_tenant and o.undone_on is null and public.fn_module_on(p_tenant, 'FZN') and o.qty > coalesce((select sum(m.qty) from cst.zone_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
  union all select 'EZ_OUTSIDE', o.item_code || ' · ' || o.holder, coalesce((select m.new_day from cst.ez_outside_move m where m.outside_id = o.id and m.kind = 'NEW_DAY' and m.undone_why is null order by m.id desc limit 1), o.last_day) from cst.ez_outside o
    where o.tenant_id = p_tenant and o.undone_on is null and public.fn_module_on(p_tenant, 'EZN') and o.qty > coalesce((select sum(m.qty) from cst.ez_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
  union all select 'PERMIT', p.permit_no, p.valid_until from cst.permit p$b$);
select pg_temp.patch('ops.fn_module_open_work', $a$    union all select 12, 'PERIODS',$a$, $b$    union all select 18, 'ZONE_OUTSIDE', o.item_code || ' · ' || o.holder from cst.zone_outside o where p_code = 'FZN' and o.tenant_id = p_company and o.undone_on is null and o.qty > coalesce((select sum(m.qty) from cst.zone_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
    union all select 18, 'ZONE_OUTSIDE', o.item_code || ' · ' || o.holder from cst.ez_outside o where p_code = 'EZN' and o.tenant_id = p_company and o.undone_on is null and o.qty > coalesce((select sum(m.qty) from cst.ez_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
    union all select 12, 'PERIODS',$b$);

select pg_temp.patch('public.fn_customs_profile', $a$select 3, 'ZONE', concat_ws$a$, $b$select 3, case l.regime when 'FREE_ZONE' then 'ZONE' else 'EZ_ZONE' end, concat_ws$b$);

-- the list of tables names the kind of zone
select pg_temp.patch('public.fn_app_tables', $a$('cst.component_certificate', 'Component certificates'$a$, $b$('cst.component_certificate', 'Component certificates of free zones'$b$);
select pg_temp.patch('public.fn_app_tables', $a$('cst.component_tax', 'Taxes of component certificates'$a$, $b$('cst.component_tax', 'Certificate taxes of free zones'$b$);
select pg_temp.patch('public.fn_app_tables', $a$('cst.component_line', 'Component certificate lines'$a$, $b$('cst.component_line', 'Certificate lines of free zones'$b$);
select pg_temp.patch('public.fn_app_tables', $a$('cst.zone_move', 'Movements in a zone'$a$, $b$('cst.zone_move', 'Movements in a free zone'$b$);
select pg_temp.patch('public.fn_app_tables', $a$('cst.zone_order', 'Production orders in a zone'$a$, $b$('cst.zone_order', 'Production orders in a free zone'$b$);
select pg_temp.patch('public.fn_app_tables', $a$('cst.zone_licence', 'Licences in a zone'$a$, $b$('cst.zone_licence', 'Licences in a free zone'$b$);
select pg_temp.patch('public.fn_app_tables', $a$('cst.zone_licence_goods', 'Goods of a zone licence'$a$, $b$('cst.zone_licence_goods', 'Goods of a free zone licence'$b$);
select pg_temp.patch('public.fn_app_tables', $a$('cst.valuation_rule', 'Valuation rules'$a$, $b$('cst.valuation_rule', 'Valuation rules of free zones'$b$);

-- 8. Who may call what ---------------------------------------------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f, n.nspname, p.proname, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and (p.proname like 'fn\_ez\_%' or p.proname in ('fn_zone_register', 'fn_zone_entry_save', 'fn_zone_approval_save', 'fn_zone_outside_save', 'fn_zone_fee_save', 'fn_transfer_approve'))
        or n.nspname = 'cst' and (p.proname like 'fn\_ez\_%' or p.proname in ('fn_zone_stop', 'fn_zone_entry_used', 'fn_zone_still_out', 'fn_zone_fees', 'fn_transfer_of', 'trg_zone_goods')) loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' or r.proname not in ('trg_zone_goods', 'fn_ez_certificate_taxes_put') then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'Free zones and economic zones have their own pages, FREE ZONES and ECONOMIC ZONES, each with its own records, valuation rules, fees, periods and approvals. New on both: entry permits with goods, quantity and last day, goods that are outside for a time, approvals of the authority and fees with their source. A declaration waits for the approval of goods that the licence does not cover, and for the approvals of a transfer between two zones.');
