-- The goods of a customs file (docs/adr/0077): quantities of the 18 routes no module keeps them for. A route puts goods under customs control, another one takes them from there; what is open
-- is always the quantity less what was taken or settled. No period, duty or conversion is worked out: a last day is written down from a paper of customs.
set local lock_timeout = '3s';

alter table cst.file_route drop constraint file_route_built_check, add constraint file_route_built_check check (built in ('LEDGER', 'COUNT', 'FILE'));
comment on column cst.file_route.built is 'LEDGER: a module keeps the quantities and money after the release; COUNT: the customs file keeps the quantities, no money; FILE: the customs file only';
update cst.file_route set built = 'COUNT' where built = 'FILE';

create table cst.file_account (
  route text primary key references cst.file_route (code),
  opens boolean not null,
  owed boolean not null,
  places text[] not null default '{}',
  taken_by text[] not null default '{}',
  ends text[] not null default '{}' check (ends <@ array['ARRIVED', 'SOLD', 'DUTY_PAID', 'CUSTOMS_END'])
);
comment on table cst.file_account is '[Goods under customs control|Customs|route|route,opens,owed,ends] What a customs route does with quantities: whether it opens some, which routes take them, and what else can end them.';
comment on column cst.file_account.opens is 'The route puts goods under customs control';
comment on column cst.file_account.owed is 'The open quantity has to be settled with customs; false for a final export, where it is only what can still come back';
comment on column cst.file_account.places is 'Where the goods are when an earlier declaration from outside the app is written down';
comment on column cst.file_account.taken_by is 'Routes that take these goods over';
comment on column cst.file_account.ends is 'What else can end the control, each with its proof';
insert into cst.file_account (route, opens, owed, places, taken_by, ends) values
  ('EX01', false, false, '{OVERSEAS}', '{IM06}', '{}'),
  ('IM02', true, true, '{MAINLAND}', '{EX01,EX05}', '{DUTY_PAID,CUSTOMS_END}'),
  ('IM06', false, false, '{}', '{}', '{}'),
  ('IM07', false, false, '{}', '{}', '{}'),
  ('IM08', true, true, '{BONDED}', '{IM01,IM02,IM03,IM04,IM05,IM09,IM11,IM13,EX09,EX14,TR04}', '{DUTY_PAID,CUSTOMS_END}'),
  ('IM13', true, true, '{DUTY_FREE}', '{EX14}', '{SOLD,DUTY_PAID,CUSTOMS_END}'),
  ('EX02', true, true, '{OVERSEAS}', '{IM07,EX15}', '{CUSTOMS_END}'),
  ('EX03', true, true, '{OVERSEAS}', '{IM07,EX15}', '{CUSTOMS_END}'),
  ('EX04', false, false, '{}', '{}', '{}'),
  ('EX09', false, false, '{}', '{}', '{}'),
  ('EX11', true, true, '{}', '{}', '{ARRIVED,DUTY_PAID,CUSTOMS_END}'),
  ('EX13', true, true, '{}', '{}', '{ARRIVED,DUTY_PAID,CUSTOMS_END}'),
  ('EX14', true, true, '{}', '{}', '{ARRIVED,DUTY_PAID,CUSTOMS_END}'),
  ('EX15', false, false, '{}', '{}', '{}'),
  ('TR01', true, true, '{}', '{}', '{ARRIVED,DUTY_PAID,CUSTOMS_END}'),
  ('TR02', true, true, '{}', '{}', '{ARRIVED,DUTY_PAID,CUSTOMS_END}'),
  ('TR03', true, true, '{}', '{}', '{ARRIVED,DUTY_PAID,CUSTOMS_END}'),
  ('TR04', true, true, '{}', '{}', '{ARRIVED,DUTY_PAID,CUSTOMS_END}'),
  ('ST01', true, true, '{TEMP_STORE,CUSTOMS_OFFICE}', '{IM01,IM02,IM03,IM04,IM05,IM08,IM09,IM11,IM13,EX04,TR03}', '{DUTY_PAID,CUSTOMS_END}');

create table cst.file_lot (
  id bigint generated always as identity primary key,
  file_id uuid not null references cst.customs_file (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  account text not null references cst.file_account (route),
  place text not null check (place in ('OVERSEAS', 'MAINLAND', 'CUSTOMS_OFFICE', 'TEMP_STORE', 'BONDED', 'FREE_ZONE', 'ECONOMIC_ZONE', 'DUTY_FREE')),
  description text not null check (length(trim(description)) between 1 and 300),
  item_code text check (length(item_code) <= 100),
  hs_code text check (hs_code ~ '^[0-9]{4,12}$'),
  marks text check (length(marks) <= 1000),
  quantity numeric(18, 4) not null check (quantity > 0),
  uom text not null references md.uom (uom_code) on update cascade,
  shipment_line_id uuid references ops.shipment_line (id) on delete set null,
  earlier_ref text check (length(trim(earlier_ref)) between 1 and 200),
  earlier_line smallint check (earlier_line > 0),
  from_move bigint,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((earlier_ref is null) = (earlier_line is null)),
  check (earlier_ref is null or from_move is null)
);
comment on table cst.file_lot is '[Goods of a customs file|Customs|description|description,item_code,quantity,uom,place,earlier_ref] Goods a customs file put under customs control, or goods of an earlier declaration from outside the app that a file takes over.';
comment on column cst.file_lot.account is 'The route whose rules say who can take these goods and what ends the control';
comment on column cst.file_lot.marks is 'Serial numbers, marks or photos by which customs knows the goods again';
comment on column cst.file_lot.from_move is 'The movement that brought them from another file';
create index ix_file_lot_file on cst.file_lot (file_id);
create index ix_file_lot_tenant on cst.file_lot (tenant_id);
create index ix_file_lot_account on cst.file_lot (account);
create index ix_file_lot_uom on cst.file_lot (uom);
create index ix_file_lot_shipment_line on cst.file_lot (shipment_line_id);
create unique index ux_file_lot_from_move on cst.file_lot (from_move);
create unique index ux_file_lot_earlier on cst.file_lot (tenant_id, upper(earlier_ref), earlier_line);

create table cst.file_move (
  id bigint generated always as identity primary key,
  lot_id bigint not null references cst.file_lot (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('TAKEN', 'ARRIVED', 'SOLD', 'DUTY_PAID', 'CUSTOMS_END', 'LAST_DAY', 'TAKEN_BACK')),
  taker uuid references cst.customs_file (id) on delete cascade,
  quantity numeric(18, 4) check (quantity > 0),
  last_day date,
  happened_on date not null default current_date,
  reference text check (length(reference) <= 200),
  note text check (length(note) <= 1000),
  takes_back bigint references cst.file_move (id) on delete cascade,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'TAKEN_BACK') = (takes_back is not null)),
  check ((kind = 'LAST_DAY') = (last_day is not null)),
  check (kind <> 'TAKEN' or taker is not null),
  check ((kind in ('LAST_DAY', 'TAKEN_BACK')) = (quantity is null))
);
comment on table cst.file_move is '[Movements of goods under customs control|Customs|kind|kind,quantity,last_day,happened_on,reference] What took goods out of customs control, or the last day customs gave, each with its proof. Never changed: a wrong line is taken back by another one.';
comment on column cst.file_move.taker is 'The customs file that takes the goods over';
create index ix_file_move_lot on cst.file_move (lot_id);
create index ix_file_move_tenant on cst.file_move (tenant_id);
create index ix_file_move_taker on cst.file_move (taker);
create unique index ux_file_move_back on cst.file_move (takes_back);
alter table cst.file_lot add constraint file_lot_from_move_fkey foreign key (from_move) references cst.file_move (id) on delete cascade;

do $$
declare t text;
begin
  execute 'alter table cst.file_account enable row level security';
  execute 'revoke all on cst.file_account from public, anon, authenticated';
  execute 'grant select on cst.file_account to authenticated';
  execute 'create policy read_all on cst.file_account for select to authenticated using (true)';
  perform audit.fn_attach('cst.file_account'::regclass, '{}');
  foreach t in array array['file_lot', 'file_move'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

create function cst.trg_file_move_stays() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and (not exists (select 1 from cst.file_lot l where l.id = old.lot_id) or old.taker is not null and not exists (select 1 from cst.customs_file f where f.id = old.taker)) then return old; end if;
  raise exception 'The movements of goods are never changed. Take the line back instead.';
end $$;
create trigger trg_10_stays before update or delete on cst.file_move for each row execute function cst.trg_file_move_stays();

-- movements that count
create function cst.fn_lot_moves(p_lot bigint) returns setof cst.file_move language sql stable set search_path = '' as $$
  select m.* from cst.file_move m where m.lot_id = p_lot and m.kind <> 'TAKEN_BACK' and not exists (select 1 from cst.file_move b where b.takes_back = m.id)
$$;
create function cst.fn_lot_open(l cst.file_lot) returns numeric language sql stable set search_path = '' as $$
  select l.quantity - coalesce((select sum(m.quantity) from cst.fn_lot_moves(l.id) m), 0)
$$;
-- goods taken from another file are there as long as that movement counts
create function cst.fn_lot_live(l cst.file_lot) returns boolean language sql stable set search_path = '' as $$
  select l.from_move is null or not exists (select 1 from cst.file_move b where b.takes_back = l.from_move)
$$;
create function cst.fn_lot_json(l cst.file_lot) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'file_id', l.file_id, 'shipment', s.reference, 'part_no', f.part_no, 'account', l.account, 'owed', a.owed, 'place', l.place, 'description', l.description, 'item_code', l.item_code,
    'hs_code', l.hs_code, 'marks', l.marks, 'quantity', trim_scale(l.quantity), 'uom', l.uom, 'open', trim_scale(cst.fn_lot_open(l)), 'earlier_ref', l.earlier_ref, 'earlier_line', l.earlier_line, 'taken_over', l.from_move is not null,
    'released', l.earlier_ref is not null or x.released, 'closed', f.closed_at is not null, 'ends', a.ends,
    'on_the_way', trim_scale(coalesce((select sum(m.quantity) from cst.fn_lot_moves(l.id) m where m.kind = 'TAKEN' and not (select y.released from cst.fn_file_facts(m.taker) y)), 0)),
    'last_day', (select m.last_day from cst.fn_lot_moves(l.id) m where m.kind = 'LAST_DAY' order by m.id desc limit 1),
    'moves', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'quantity', trim_scale(m.quantity), 'last_day', m.last_day, 'on', m.happened_on, 'reference', m.reference, 'note', m.note, 'by', u.full_name,
        'back', b.id is not null, 'why', b.note, 'taker', m.taker, 'to', ts.reference || case when tf.part_no > 1 then ' / ' || tf.part_no else '' end) order by m.id), '[]')
      from cst.file_move m left join cst.file_move b on b.takes_back = m.id left join public.users u on u.id = m.created_by left join cst.customs_file tf on tf.id = m.taker left join public.shipments ts on ts.id = tf.shipment_id
      where m.lot_id = l.id and m.kind <> 'TAKEN_BACK'))
  from cst.customs_file f join public.shipments s on s.id = f.shipment_id join cst.file_account a on a.route = l.account cross join lateral cst.fn_file_facts(f.id) x where f.id = l.file_id
$$;
-- a file that ends elsewhere, or takes goods out of a customs warehouse or a duty-free shop, has to name what it takes
create function cst.fn_file_must_take(f cst.customs_file) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select r.built = 'COUNT' and (not a.opens or f.from_place in ('BONDED', 'DUTY_FREE')) from cst.file_route r join cst.file_account a on a.route = r.code where r.code = f.route), false)
$$;

create function public.fn_file_goods(p_file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid; f cst.customs_file; a cst.file_account;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  select * into f from cst.customs_file c where c.id = p_file and c.tenant_id = v_t;
  if f.id is null then raise exception 'This customs file was not found'; end if;
  select * into a from cst.file_account where route = f.route;
  return jsonb_build_object('opens', coalesce(a.opens, false), 'must_take', cst.fn_file_must_take(f), 'released', (select x.released from cst.fn_file_facts(f.id) x), 'closed', f.closed_at is not null,
    'lots', (select coalesce(jsonb_agg(cst.fn_lot_json(l) order by l.id), '[]') from cst.file_lot l where l.file_id = f.id and l.earlier_ref is null and cst.fn_lot_live(l)),
    'taken', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'lot', cst.fn_lot_json(l), 'quantity', trim_scale(m.quantity), 'on', m.happened_on, 'reference', m.reference, 'back', exists (select 1 from cst.file_move b where b.takes_back = m.id)) order by m.id), '[]')
      from cst.file_move m join cst.file_lot l on l.id = m.lot_id where m.taker = f.id and m.kind = 'TAKEN'),
    'can_take', (select coalesce(jsonb_agg(cst.fn_lot_json(l) order by l.id), '[]') from cst.file_lot l join cst.file_account b on b.route = l.account
      where l.tenant_id = v_t and l.file_id <> f.id and l.place = f.from_place and f.route = any (b.taken_by) and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0 and (l.earlier_ref is not null or (select x.released from cst.fn_file_facts(l.file_id) x))
        or l.tenant_id = v_t and l.file_id = f.id and l.earlier_ref is not null and cst.fn_lot_open(l) > 0),
    'brings', (select coalesce(jsonb_agg(b.route order by r.sort), '[]') from cst.file_account b join cst.file_route r on r.code = b.route where f.route = any (b.taken_by) and f.from_place = any (b.places)),
    'units', (select coalesce(jsonb_agg(u.uom_code order by u.uom_code), '[]') from md.uom u where u.active),
    'shipment', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'item_code', coalesce(p.item_code, o.item_code), 'description', coalesce(p.description_en, o.description_en, p.item_code, o.item_code), 'hs_code', coalesce(p.hs_code, o.hs_code),
        'quantity', trim_scale(n.quantity), 'uom', coalesce(n.uom, p.uom, o.uom)) order by n.created_at, n.id), '[]')
      from ops.shipment_line n left join public.purchase_order_lines p on p.id = n.po_line_id left join public.sales_order_lines o on o.id = n.so_line_id
      where n.shipment_id = f.shipment_id and not exists (select 1 from cst.file_lot l where l.shipment_line_id = n.id)));
end $$;

create function public.fn_file_lot_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare f cst.customs_file; a cst.file_account; l cst.file_lot; v_id bigint := nullif(p ->> 'id', '')::bigint; v_ref text := nullif(trim(p ->> 'earlier_ref'), ''); v_account text; v_place text; v_line uuid := nullif(p ->> 'shipment_line_id', '')::uuid;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'file', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  select * into a from cst.file_account where route = f.route;
  if a.route is null and v_ref is null then raise exception 'The goods of this route are kept in its module, not here'; end if;
  if (select x.released from cst.fn_file_facts(f.id) x) then raise exception 'Customs released this file already. Its goods do not change any more.'; end if;
  if v_id is not null then
    select * into l from cst.file_lot x where x.id = v_id and x.file_id = f.id for update;
    if l.id is null then raise exception 'These goods were not found'; end if;
    if l.from_move is not null then raise exception 'These goods come from another file. Take that line back instead.'; end if;
    if exists (select 1 from cst.file_move m where m.lot_id = l.id) then raise exception 'These goods have movements already. They cannot be changed.'; end if;
    if (p ->> 'remove')::boolean then delete from cst.file_lot x where x.id = l.id; return l.id; end if;
  end if;
  if v_ref is not null then
    v_account := p ->> 'account'; v_place := f.from_place;
    if not exists (select 1 from cst.file_account b where b.route = v_account and f.route = any (b.taken_by) and f.from_place = any (b.places)) then raise exception 'Choose the route of the earlier declaration'; end if;
    if nullif(p ->> 'earlier_line', '') is null then raise exception 'Enter the line of the earlier declaration'; end if;
    if exists (select 1 from cst.customs_file_event e join cst.file_lot x on x.file_id = e.file_id and x.earlier_ref is null where e.tenant_id = f.tenant_id and e.kind = 'REGISTERED' and upper(e.reference) = upper(v_ref)
        and not exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)) then raise exception 'This declaration has a customs file with its goods. Take them from there.'; end if;
    v_line := null;
  else
    if not a.opens then raise exception 'This route takes goods of an earlier declaration. Name that one.'; end if;
    if cst.fn_file_must_take(f) then raise exception 'These goods are under customs control already. Take them from there.'; end if;
    v_place := f.to_place;
    -- goods passed on into a warehouse, store or shop follow the rules of that place
    v_account := case when f.route not in ('TR03', 'TR04') then f.route else case f.to_place when 'BONDED' then 'IM08' when 'TEMP_STORE' then 'ST01' when 'DUTY_FREE' then 'IM13' else f.route end end;
    if v_line is not null and not exists (select 1 from ops.shipment_line n where n.id = v_line and n.shipment_id = f.shipment_id) then raise exception 'These goods are not on this shipment'; end if;
  end if;
  if nullif(trim(p ->> 'description'), '') is null then raise exception 'Describe the goods'; end if;
  if coalesce(nullif(p ->> 'quantity', '')::numeric, 0) <= 0 then raise exception 'Enter a quantity above 0'; end if;
  if not exists (select 1 from md.uom u where u.uom_code = p ->> 'uom' and u.active) then raise exception 'Choose the unit'; end if;
  if v_id is null then
    insert into cst.file_lot (file_id, tenant_id, account, place, description, item_code, hs_code, marks, quantity, uom, shipment_line_id, earlier_ref, earlier_line)
      values (f.id, f.tenant_id, v_account, v_place, trim(p ->> 'description'), nullif(trim(p ->> 'item_code'), ''), nullif(regexp_replace(p ->> 'hs_code', '[^0-9]', '', 'g'), ''), nullif(trim(p ->> 'marks'), ''), (p ->> 'quantity')::numeric, p ->> 'uom', v_line,
        v_ref, case when v_ref is not null then (p ->> 'earlier_line')::smallint end) returning id into v_id;
  else
    if (l.earlier_ref is null) <> (v_ref is null) then raise exception 'These goods were not found'; end if;
    update cst.file_lot set account = v_account, place = v_place, description = trim(p ->> 'description'), item_code = nullif(trim(p ->> 'item_code'), ''), hs_code = nullif(regexp_replace(p ->> 'hs_code', '[^0-9]', '', 'g'), ''),
      marks = nullif(trim(p ->> 'marks'), ''), quantity = (p ->> 'quantity')::numeric, uom = p ->> 'uom', earlier_ref = v_ref, earlier_line = case when v_ref is not null then (p ->> 'earlier_line')::smallint end where id = v_id;
  end if;
  return v_id;
exception
  when unique_violation then raise exception 'This line of the earlier declaration is written down already. Take the goods from there.';
  when check_violation then raise exception 'Check the tariff code, the quantity and the length of the texts';
end $$;

create function public.fn_file_move_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare f cst.customs_file; o cst.customs_file; l cst.file_lot; a cst.file_account; m cst.file_move; t cst.file_account; v_kind text := p ->> 'kind'; v_n numeric := nullif(p ->> 'quantity', '')::numeric; v_open numeric;
  v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_id bigint;
begin
  perform public.fn_need_module('CST');
  if v_kind = 'TAKEN_BACK' then
    select * into m from cst.file_move x where x.id = (p ->> 'move')::bigint;
    f := cst.fn_file_for_change(coalesce(m.taker, (select x.file_id from cst.file_lot x where x.id = m.lot_id))::text, 'PREPARE');
    select * into l from cst.file_lot x where x.id = m.lot_id for update;
    if m.kind = 'TAKEN_BACK' or exists (select 1 from cst.file_move b where b.takes_back = m.id) then raise exception 'This line is taken back already'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    if m.kind = 'TAKEN' and (select x.released from cst.fn_file_facts(m.taker) x) then raise exception 'Customs released these goods in the other file already. Take back that release first.'; end if;
    if exists (select 1 from cst.customs_file c where c.id = l.file_id and c.closed_at is not null) then raise exception 'This customs file is closed. Open it again first.'; end if;
    if exists (select 1 from cst.file_lot c cross join lateral cst.fn_lot_moves(c.id) x where c.from_move = m.id) then raise exception 'These goods moved on already. Take back the later lines first.'; end if;
    insert into cst.file_move (lot_id, tenant_id, kind, taker, takes_back, note) values (l.id, l.tenant_id, 'TAKEN_BACK', m.taker, m.id, v_note) returning id into v_id;
    return v_id;
  end if;
  if v_kind = 'TAKEN' then
    f := cst.fn_file_for_change(p ->> 'file', 'PREPARE');
    select * into l from cst.file_lot x where x.id = (p ->> 'lot')::bigint and x.tenant_id = f.tenant_id for update;
  else
    f := cst.fn_file_for_change((select x.file_id::text from cst.file_lot x where x.id = (p ->> 'lot')::bigint), 'PREPARE');
    select * into l from cst.file_lot x where x.id = (p ->> 'lot')::bigint and x.file_id = f.id for update;
  end if;
  if l.id is null or not cst.fn_lot_live(l) then raise exception 'These goods were not found'; end if;
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  select * into a from cst.file_account where route = l.account;
  -- the file the goods come from stays as it is while they are taken
  select * into o from cst.customs_file c where c.id = l.file_id for share;
  if l.earlier_ref is null and not (select x.released from cst.fn_file_facts(o.id) x) then raise exception 'Customs has not released the file of these goods yet'; end if;
  if v_ref is null then raise exception 'Enter the number or the paper that proves it'; end if;
  if v_kind = 'LAST_DAY' then
    if not a.owed then raise exception 'Nothing is owed to customs for these goods'; end if;
    if nullif(p ->> 'last_day', '') is null then raise exception 'Enter the last day customs gave'; end if;
    insert into cst.file_move (lot_id, tenant_id, kind, last_day, happened_on, reference, note) values (l.id, l.tenant_id, v_kind, (p ->> 'last_day')::date, cst.fn_day(p ->> 'happened_on'), v_ref, v_note) returning id into v_id;
    return v_id;
  end if;
  v_open := cst.fn_lot_open(l);
  if coalesce(v_n, 0) <= 0 then raise exception 'Enter a quantity above 0'; end if;
  if v_n > v_open then raise exception 'Only % of these goods are open', trim_scale(v_open); end if;
  if v_kind = 'TAKEN' then
    if l.place is distinct from f.from_place or not f.route = any (a.taken_by) or l.file_id = f.id and l.earlier_ref is null then raise exception 'This route cannot take these goods'; end if;
    if (select x.released from cst.fn_file_facts(f.id) x) then raise exception 'Customs released this file already. Its goods do not change any more.'; end if;
    insert into cst.file_move (lot_id, tenant_id, kind, taker, quantity, happened_on, reference, note) values (l.id, l.tenant_id, v_kind, f.id, v_n, cst.fn_day(p ->> 'happened_on'), v_ref, v_note) returning id into v_id;
    -- the goods go on under customs control when the new route keeps them there
    select * into t from cst.file_account where route = f.route;
    if t.opens then
      insert into cst.file_lot (file_id, tenant_id, account, place, description, item_code, hs_code, marks, quantity, uom, from_move)
        values (f.id, f.tenant_id, case when f.route not in ('TR03', 'TR04') then f.route else case f.to_place when 'BONDED' then 'IM08' when 'TEMP_STORE' then 'ST01' when 'DUTY_FREE' then 'IM13' else f.route end end, f.to_place,
          l.description, l.item_code, l.hs_code, l.marks, v_n, l.uom, v_id);
    end if;
    return v_id;
  end if;
  if v_kind is null or not v_kind = any (a.ends) then raise exception 'This cannot end the control of these goods'; end if;
  insert into cst.file_move (lot_id, tenant_id, kind, quantity, happened_on, reference, note) values (l.id, l.tenant_id, v_kind, v_n, cst.fn_day(p ->> 'happened_on'), v_ref, v_note) returning id into v_id;
  return v_id;
end $$;

-- everything that is still open with customs, the nearest last day first
create function public.fn_file_stock() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return (select coalesce(jsonb_agg(x.j order by x.j ->> 'last_day' nulls last, x.id), '[]') from (select l.id, cst.fn_lot_json(l) j from cst.file_lot l join cst.file_account a on a.route = l.account where l.tenant_id = v_t and a.owed and cst.fn_lot_live(l)) x
    where (x.j ->> 'released')::boolean and ((x.j ->> 'open')::numeric > 0 or (x.j ->> 'on_the_way')::numeric > 0));
end $$;

-- goods leave a warehouse, store or shop later: the same shipment gets another file for that step
create function public.fn_file_next(p_file uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare f cst.customs_file; v_ref text; v_id uuid;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p_file::text, 'PREPARE');
  if not (select x.released from cst.fn_file_facts(f.id) x) or f.to_place = 'OVERSEAS' or not exists (select 1 from cst.file_lot l where l.file_id = f.id and l.earlier_ref is null and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0) then
    raise exception 'A next file is for released goods that are still under customs control in Egypt'; end if;
  select coalesce(max(e.reference), (select s.reference from public.shipments s where s.id = f.shipment_id)) into v_ref from cst.customs_file_event e where e.file_id = f.id and e.kind = 'REGISTERED' and not exists (select 1 from cst.customs_file_event b where b.takes_back = e.id);
  insert into cst.customs_file (tenant_id, shipment_id, part_no, from_place, earlier, earlier_ref, owner_id)
    select f.tenant_id, f.shipment_id, max(c.part_no) + 1, f.to_place, true, v_ref, f.owner_id from cst.customs_file c where c.shipment_id = f.shipment_id returning id into v_id;
  insert into cst.customs_file_event (file_id, tenant_id, kind, reference) values (v_id, f.tenant_id, 'OPENED', left(v_ref, 200));
  return v_id;
end $$;

-- the file and its goods stay together
create function cst.trg_file_goods_first() returns trigger language plpgsql set search_path = '' as $$
declare f cst.customs_file; a cst.file_account;
begin
  select * into f from cst.customs_file where id = new.file_id;
  select * into a from cst.file_account where route = f.route;
  if new.kind = 'RELEASED' and a.route is not null and (select r.built = 'COUNT' from cst.file_route r where r.code = f.route) then
    if cst.fn_file_must_take(f) and not exists (select 1 from cst.file_move m where m.taker = f.id and m.kind = 'TAKEN' and not exists (select 1 from cst.file_move b where b.takes_back = m.id)) then
      raise exception 'Name the earlier goods this file takes first, on the tab GOODS'; end if;
    if a.opens and not exists (select 1 from cst.file_lot l where l.file_id = f.id and l.earlier_ref is null and cst.fn_lot_live(l)) then raise exception 'Write down the goods and their quantity first, on the tab GOODS'; end if;
  end if;
  if (new.kind = 'CANCELLED' or new.kind = 'TAKEN_BACK' and (select e.kind = 'RELEASED' from cst.customs_file_event e where e.id = new.takes_back))
    and exists (select 1 from cst.file_lot l cross join lateral cst.fn_lot_moves(l.id) m where l.file_id = f.id and l.earlier_ref is null) then
    raise exception 'Goods of this file have movements already. Take those back first, on the tab GOODS.'; end if;
  return new;
end $$;
create trigger trg_20_goods_first before insert on cst.customs_file_event for each row execute function cst.trg_file_goods_first();

create function cst.trg_file_keeps_goods() returns trigger language plpgsql set search_path = '' as $$
declare n int;
begin
  if (new.route, new.from_place, new.to_place) is distinct from (old.route, old.from_place, old.to_place) and (exists (select 1 from cst.file_lot l where l.file_id = new.id and cst.fn_lot_live(l))
      or exists (select 1 from cst.file_move m where m.taker = new.id and m.kind = 'TAKEN' and not exists (select 1 from cst.file_move b where b.takes_back = m.id))) then
    raise exception 'This file has goods already. Remove them first, on the tab GOODS.'; end if;
  if new.closed_at is not null and old.closed_at is null then
    select count(*) into n from cst.file_lot l join cst.file_account a on a.route = l.account cross join lateral cst.fn_lot_json(l) j
      where l.file_id = new.id and l.earlier_ref is null and a.owed and cst.fn_lot_live(l) and ((j ->> 'open')::numeric > 0 or (j ->> 'on_the_way')::numeric > 0);
    if n > 0 then raise exception 'Goods of this file are still under customs control: % open. Settle them first.', n; end if;
  end if;
  return new;
end $$;
create trigger trg_20_keeps_goods before update on cst.customs_file for each row execute function cst.trg_file_keeps_goods();

do $$
declare f text;
begin
  foreach f in array array['public.fn_file_goods(uuid)', 'public.fn_file_lot_save(jsonb)', 'public.fn_file_move_save(jsonb)', 'public.fn_file_stock()', 'public.fn_file_next(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function cst.fn_lot_moves(bigint), cst.fn_lot_open(cst.file_lot), cst.fn_lot_live(cst.file_lot), cst.fn_lot_json(cst.file_lot), cst.fn_file_must_take(cst.customs_file), cst.trg_file_move_stays(), cst.trg_file_goods_first(), cst.trg_file_keeps_goods() from public, anon, authenticated;

select public.fn_app_change_note('Customs', 'CUSTOMS FILES (/customs/files) now keep the quantities of goods for the 18 routes without a module of their own: customs warehouses, temporary storage, duty-free shops, transit, transfers, temporary export, returns, re-export, relief and supplies from the mainland to a zone. New tab GOODS on a file: write down the goods, take goods from an earlier file or declaration, and say how the control ended, each with its proof. Goods that leave a warehouse, store or shop later get a next file of the same shipment, with one button. More than what is open cannot be taken, and a file closes only when nothing is open. New tab UNDER CUSTOMS CONTROL: all open goods with the last day customs gave. Duties are not worked out here.');
