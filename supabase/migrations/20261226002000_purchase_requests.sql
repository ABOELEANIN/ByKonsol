-- V7.0, section 28: purchase requests. Somebody of the organization asks for goods, a manager who is another person approves, and Purchasing makes one or
-- more orders of it. Never more is ordered than was approved.

create table ops.purchase_request (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  request_no text not null,
  needed_on date,
  purpose text not null check (length(trim(purpose)) between 1 and 2000),
  currency text check (length(currency) = 3),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED', 'APPROVED', 'REFUSED', 'WITHDRAWN', 'CLOSED')),
  prepared_by uuid references public.users (id) on delete set null default auth.uid(),
  submitted_at timestamptz,
  decided_by uuid references public.users (id) on delete set null,
  decided_at timestamptz,
  reason text check (length(reason) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, request_no),
  check ((status = 'DRAFT') = (submitted_at is null) or status = 'WITHDRAWN')
);
comment on table ops.purchase_request is '[Purchase requests|Orders|request_no|needed_on,status] What somebody of the organization asks to buy, and who decided. An approved request becomes one or more purchase orders.';
comment on column ops.purchase_request.reason is 'Why it was refused, withdrawn or closed before everything was ordered';
create index ix_purchase_request_prepared on ops.purchase_request (prepared_by);
create index ix_purchase_request_decided on ops.purchase_request (decided_by);
create table ops.purchase_request_line (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references ops.purchase_request (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  line_no integer not null check (line_no between 1 and 200),
  item_code text not null check (length(trim(item_code)) between 1 and 100),
  description text check (length(description) <= 500),
  uom text not null,
  qty numeric(18,4) not null check (qty > 0),
  price_guess numeric(18,4) check (price_guess >= 0),
  unique (request_id, line_no)
);
comment on table ops.purchase_request_line is '[Lines of purchase requests|Orders|line_no|item_code,description,qty,uom] The goods and services that a purchase request asks for.';
comment on column ops.purchase_request_line.price_guess is 'What the person who asks expects to pay for one unit; the order has the real price';
create index ix_purchase_request_line_tenant on ops.purchase_request_line (tenant_id);
create table ops.purchase_request_order (
  request_line_id uuid not null references ops.purchase_request_line (id),
  order_line_id uuid not null references public.purchase_order_lines (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  primary key (order_line_id),
  created_by uuid references public.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table ops.purchase_request_order is '[Orders of purchase requests|Orders|request_line_id|order_line_id] Which line of an order came out of which line of a purchase request.';
create index ix_purchase_request_order_line on ops.purchase_request_order (request_line_id);
create index ix_purchase_request_order_tenant on ops.purchase_request_order (tenant_id);

-- whoever decides: a manager. A person who stands in for one is added with the hand-over of approvals.
create function ops.fn_may_decide() returns boolean language sql stable security definer set search_path = '' as $$ select public.fn_is_manager() $$;
-- people who work in the organization; partners of a shipment are not among them
create function ops.fn_works_here() returns boolean language sql stable security definer set search_path = '' as $$
  select public.current_tenant_id() is not null and (public.is_platform_admin() or coalesce(public.me_role() in ('logistics_manager', 'stakeholder_admin', 'logistics_director', 'stakeholder_user'), false)
    and exists (select 1 from public.users u where u.id = auth.uid() and u.is_active and u.removed_at is null and u.role not in ('EXTERNAL', 'VIEWER')))
$$;
-- everybody who can approve in an organization
create function ops.fn_approvers(p_tenant uuid) returns uuid[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(u.id), '{}') from public.users u where u.is_active and u.removed_at is null and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
    or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null))
$$;
revoke all on function ops.fn_approvers(uuid) from public, anon, authenticated;
revoke all on function ops.fn_may_decide(), ops.fn_works_here() from public, anon;
grant execute on function ops.fn_may_decide(), ops.fn_works_here() to authenticated;

do $$ declare t text; begin
  foreach t in array array['purchase_request', 'purchase_request_line', 'purchase_request_order'] loop
    execute format('alter table ops.%I enable row level security', t);
    execute format('revoke all on ops.%I from public, anon, authenticated', t);
    execute format('grant select on ops.%I to authenticated', t);
    execute format('create policy tenant_read on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    perform audit.fn_attach(format('ops.%I', t)::regclass, '{}');
  end loop;
end $$;
create policy "own, managers and Purchasing: read" on ops.purchase_request as restrictive for select to authenticated
  using (prepared_by = (select auth.uid()) or (select public.fn_is_manager()) or (select public.fn_can_edit_orders('PO')));
create policy "own, managers and Purchasing: read" on ops.purchase_request_line as restrictive for select to authenticated using (exists (select 1 from ops.purchase_request r where r.id = request_id));
create policy "own, managers and Purchasing: read" on ops.purchase_request_order as restrictive for select to authenticated using (exists (select 1 from ops.purchase_request_line l where l.id = request_line_id));

-- what is ordered of a line now; a cancelled order does not count
create function ops.fn_request_ordered(p_line uuid) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(l.qty), 0) from ops.purchase_request_order x join public.purchase_order_lines l on l.id = x.order_line_id join public.purchase_orders o on o.id = l.order_id
    where x.request_line_id = p_line and o.status <> 'cancelled'
$$;
revoke all on function ops.fn_request_ordered(uuid) from public, anon, authenticated;

create function public.fn_purchase_request_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); r ops.purchase_request; l record; v_day date := nullif(p ->> 'needed_on', '')::date; v_why text := nullif(trim(p ->> 'purpose'), ''); v_cur text := nullif(upper(trim(p ->> 'currency')), ''); v_n integer; v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if not ops.fn_works_here() then raise exception 'Only people of the organization can ask for goods' using errcode = '42501'; end if;
  if v_why is null then raise exception 'Enter what it is for'; end if;
  if v_cur is not null and not exists (select 1 from md.cur c where c.cur_code = v_cur) then raise exception 'Unknown currency'; end if;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' or jsonb_array_length(p -> 'lines') = 0 then raise exception 'Add at least one goods/service'; end if;
  if jsonb_array_length(p -> 'lines') > 200 then raise exception 'Up to 200 lines in one request'; end if;
  if v_id is null then
    if v_day < current_date then raise exception 'The day lies in the past'; end if;
    perform pg_advisory_xact_lock(hashtextextended('ops.purchase_request ' || v_t, 0));
    select coalesce(max(substring(x.request_no from 9)::integer), 0) + 1 into v_n from ops.purchase_request x where x.tenant_id = v_t and x.request_no like 'PR-' || extract(year from current_date) || '-%';
    insert into ops.purchase_request (tenant_id, request_no, needed_on, purpose, currency) values (v_t, 'PR-' || extract(year from current_date) || '-' || lpad(v_n::text, 4, '0'), v_day, v_why, v_cur) returning * into r;
  else
    select * into r from ops.purchase_request x where x.id = v_id and x.tenant_id = v_t for update;
    if r.id is null or r.prepared_by is distinct from auth.uid() and not public.fn_is_manager() and not public.fn_can_edit_orders('PO') then raise exception 'Purchase request not found'; end if;
    if r.prepared_by is distinct from auth.uid() then raise exception 'Only the person who asks can change the request' using errcode = '42501'; end if;
    if r.status <> 'DRAFT' then raise exception 'This request was sent already. Take it back first.'; end if;
    update ops.purchase_request set needed_on = v_day, purpose = v_why, currency = v_cur, updated_at = now() where id = r.id;
    delete from ops.purchase_request_line x where x.request_id = r.id;
  end if;
  v_n := 0;
  for l in select nullif(trim(e ->> 'item_code'), '') as code, nullif(trim(e ->> 'description'), '') as what, upper(trim(e ->> 'uom')) as uom, nullif(e ->> 'qty', '')::numeric as qty, nullif(e ->> 'price_guess', '')::numeric as price
      from jsonb_array_elements(p -> 'lines') with ordinality s (e, n) order by s.n loop
    v_n := v_n + 1;
    if l.code is null then raise exception 'Line %: enter the goods or service', v_n; end if;
    if coalesce(l.qty, 0) <= 0 then raise exception 'Line %: enter a quantity above 0', v_n; end if;
    if l.price < 0 then raise exception 'Line %: the price cannot be below 0', v_n; end if;
    if not exists (select 1 from public.fn_master_uoms() u where u.code = l.uom) then raise exception 'Line %: choose the unit', v_n; end if;
    insert into ops.purchase_request_line (request_id, tenant_id, line_no, item_code, description, uom, qty, price_guess) values (r.id, v_t, v_n, l.code, l.what, l.uom, l.qty, l.price);
  end loop;
  return r.id;
end $$;

create function public.fn_purchase_request_step(p_id uuid, p_action text, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); r ops.purchase_request; v_note text := left(nullif(trim(p_note), ''), 2000); v_mine boolean; v_to text;
begin
  select * into r from ops.purchase_request x where x.id = p_id and x.tenant_id = v_t for update;
  v_mine := r.prepared_by = auth.uid() and ops.fn_works_here();
  if r.id is null or not coalesce(v_mine, false) and not ops.fn_may_decide() and not public.fn_can_edit_orders('PO') then raise exception 'Purchase request not found'; end if;
  v_to := case when p_action = 'SUBMIT' and r.status = 'DRAFT' then 'SUBMITTED' when p_action = 'BACK' and r.status = 'SUBMITTED' then 'DRAFT' when p_action = 'APPROVE' and r.status = 'SUBMITTED' then 'APPROVED'
    when p_action = 'REFUSE' and r.status = 'SUBMITTED' then 'REFUSED' when p_action = 'WITHDRAW' and r.status in ('DRAFT', 'SUBMITTED') then 'WITHDRAWN' when p_action = 'CLOSE' and r.status = 'APPROVED' then 'CLOSED' end;
  if v_to is null then raise exception 'This step does not fit the request as it is now'; end if;
  if p_action in ('SUBMIT', 'BACK', 'WITHDRAW') and not coalesce(v_mine, false) then raise exception 'Only the person who asks can do this' using errcode = '42501'; end if;
  if p_action in ('APPROVE', 'REFUSE') then
    if not ops.fn_may_decide() then raise exception 'Only a manager can decide about a request' using errcode = '42501'; end if;
    if p_action = 'APPROVE' then perform cst.fn_two_people(v_t, r.prepared_by); end if;
  end if;
  if p_action = 'CLOSE' and not public.fn_is_manager() and not public.fn_can_edit_orders('PO') then raise exception 'Only Purchasing or a manager can close a request' using errcode = '42501'; end if;
  if p_action in ('REFUSE', 'WITHDRAW', 'CLOSE') and v_note is null then raise exception 'Enter the reason'; end if;
  update ops.purchase_request set status = v_to, submitted_at = case p_action when 'SUBMIT' then now() when 'BACK' then null else submitted_at end, reason = case when p_action in ('REFUSE', 'WITHDRAW', 'CLOSE') then v_note else reason end,
    decided_by = case when p_action in ('APPROVE', 'REFUSE') then auth.uid() else decided_by end, decided_at = case when p_action in ('APPROVE', 'REFUSE') then now() else decided_at end, updated_at = now() where id = r.id;
  if p_action = 'SUBMIT' then perform cst.fn_tell(v_t, ops.fn_approvers(v_t), 'A purchase request waits for approval', concat_ws(' · ', r.request_no, left(r.purpose, 200)), '/approvals');
  elsif p_action in ('APPROVE', 'REFUSE') and r.prepared_by is distinct from auth.uid() and r.prepared_by is not null then
    perform cst.fn_tell(v_t, array[r.prepared_by], case p_action when 'APPROVE' then 'Your purchase request is approved' else 'Your purchase request is refused' end, concat_ws(' · ', r.request_no, v_note), '/purchase-requests');
  end if;
end $$;

-- An order out of an approved request. The order itself is made by the function that every order comes from, with all its rules.
create function public.fn_purchase_request_order(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); r ops.purchase_request; x record; v_lines jsonb := '[]'; v_links jsonb := '{}'; v_n integer := 0; v_open numeric; v_order uuid;
begin
  if not public.fn_can_edit_orders('PO') then raise exception 'Only Purchasing and the Logistics Manager can create purchase orders' using errcode = '42501'; end if;
  select * into r from ops.purchase_request q where q.id = nullif(p ->> 'request_id', '')::uuid and q.tenant_id = v_t for update;
  if r.id is null then raise exception 'Purchase request not found'; end if;
  if r.status <> 'APPROVED' then raise exception 'Only an approved request becomes an order'; end if;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' then raise exception 'Choose the lines of the order'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'lines') e group by e ->> 'line_id' having count(*) > 1) then raise exception 'Each line of the request is in the order once'; end if;
  for x in select l.*, nullif(e ->> 'qty', '')::numeric as now_qty, nullif(e ->> 'unit_price', '')::numeric as price, l.id is not null as known
      from jsonb_array_elements(p -> 'lines') e left join ops.purchase_request_line l on l.id = nullif(e ->> 'line_id', '')::uuid and l.request_id = r.id order by l.line_no loop
    if not x.known then raise exception 'This line is not in the request'; end if;
    if coalesce(x.now_qty, 0) <= 0 then raise exception 'Line %: enter a quantity above 0', x.line_no; end if;
    if x.price is null or x.price < 0 then raise exception 'Line %: enter the price', x.line_no; end if;
    v_open := x.qty - ops.fn_request_ordered(x.id);
    if x.now_qty > v_open then raise exception 'Line %: only % is still to be ordered', x.line_no, trim_scale(v_open); end if;
    v_n := v_n + 1;
    v_lines := v_lines || jsonb_build_object('line_no', v_n, 'item_code', x.item_code, 'description_en', coalesce(x.description, x.item_code), 'uom', x.uom, 'qty', x.now_qty, 'unit_price', x.price);
    v_links := v_links || jsonb_build_object(v_n::text, x.id);
  end loop;
  if v_n = 0 then raise exception 'Choose the lines of the order'; end if;
  v_order := (public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', p ->> 'order_no', 'order_date', p ->> 'order_date', 'stakeholder_id', p ->> 'stakeholder_id', 'partner_key', p ->> 'partner_key', 'incoterm', p ->> 'incoterm',
    'currency', coalesce(nullif(p ->> 'currency', ''), r.currency), 'notes', r.request_no, 'lines', v_lines))) #>> '{saved,0,id}')::uuid;
  insert into ops.purchase_request_order (request_line_id, order_line_id, tenant_id) select (v_links ->> l.line_no::text)::uuid, l.id, v_t from public.purchase_order_lines l where l.order_id = v_order;
  update ops.purchase_request set updated_at = now() where id = r.id;
  return v_order;
end $$;

-- An order that came out of a request keeps its goods and never grows past what was approved, also when it is edited or a cancelled one is opened again.
create function ops.fn_request_kept() returns trigger language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  for x in select q.line_no, q.qty, q.item_code, q.uom, l.item_code as now_code, l.uom as now_uom, l.line_no as order_line, ops.fn_request_ordered(q.id) as ordered
      from ops.purchase_request_order k join ops.purchase_request_line q on q.id = k.request_line_id join public.purchase_order_lines l on l.id = k.order_line_id
      where case tg_table_name when 'purchase_orders' then l.order_id = new.id else l.id = new.id end loop
    if upper(x.item_code) <> upper(x.now_code) or x.uom <> x.now_uom then raise exception 'Line % comes from a purchase request: its goods and unit stay', x.order_line; end if;
    if x.ordered > x.qty then raise exception 'Line %: the purchase request was approved for % only', x.order_line, trim_scale(x.qty); end if;
  end loop;
  return null;
end $$;
revoke all on function ops.fn_request_kept() from public, anon, authenticated;
create trigger trg_91_request_kept after update of qty, item_code, uom on public.purchase_order_lines for each row
  when (old.qty is distinct from new.qty or old.item_code is distinct from new.item_code or old.uom is distinct from new.uom) execute function ops.fn_request_kept();
create trigger trg_91_request_kept after update of status on public.purchase_orders for each row when (old.status = 'cancelled' and new.status <> 'cancelled') execute function ops.fn_request_kept();

create function public.fn_purchase_requests() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_all boolean := public.fn_is_manager() or public.fn_can_edit_orders('PO');
begin
  if not ops.fn_works_here() then raise exception 'Only people of the organization can ask for goods' using errcode = '42501'; end if;
  return jsonb_build_object('organization', v_t, 'manager', public.fn_is_manager(), 'purchasing', public.fn_can_edit_orders('PO'), 'by_hand', public.fn_order_entry_mode_of(v_t, 'PO') <> 'SOURCE',
    'requests', coalesce((select jsonb_agg(to_jsonb(r) - 'tenant_id' - 'prepared_by' - 'decided_by' - 'updated_at' || jsonb_build_object('mine', r.prepared_by = auth.uid(),
        'by', (select u.full_name from public.users u where u.id = r.prepared_by), 'decided', (select u.full_name from public.users u where u.id = r.decided_by),
        'lines', (select jsonb_agg(jsonb_build_object('id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'uom', l.uom, 'qty', trim_scale(l.qty), 'price_guess', trim_scale(l.price_guess), 'ordered', trim_scale(ops.fn_request_ordered(l.id))) order by l.line_no) from ops.purchase_request_line l where l.request_id = r.id),
        'orders', coalesce((select jsonb_agg(distinct jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status)) from ops.purchase_request_order k join ops.purchase_request_line l on l.id = k.request_line_id join public.purchase_order_lines z on z.id = k.order_line_id join public.purchase_orders o on o.id = z.order_id where l.request_id = r.id), '[]')) order by r.created_at desc)
      from (select * from ops.purchase_request q where q.tenant_id = v_t and (v_all or q.prepared_by = auth.uid()) order by q.created_at desc limit 1000) r), '[]'));
end $$;
revoke all on function public.fn_purchase_request_save(jsonb), public.fn_purchase_request_step(uuid, text, text), public.fn_purchase_request_order(jsonb), public.fn_purchase_requests() from public, anon;
grant execute on function public.fn_purchase_request_save(jsonb), public.fn_purchase_request_step(uuid, text, text), public.fn_purchase_request_order(jsonb), public.fn_purchase_requests() to authenticated;

select public.fn_app_change_note('Orders', 'New page PURCHASE REQUESTS: people of the organization ask for goods or services, a manager who is another person approves or refuses, and Purchasing makes one or more orders of an approved request. Never more is ordered than was approved.');
