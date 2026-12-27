-- THE COMPARISON, the last part of THE PLAN (docs/adr/0042): the offers of a tender side by side with the better rate and the better transit time. The Logistics team
-- chooses one and sends the form to the Logistics Manager or Director; the approval assigns the service provider and the carrier.
-- Adds one table, five functions and a kind of approval; the functions it changes get a condition or a field more.
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

create table ops.tender_comparison (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references ops.tender (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  provider_organization_id uuid not null,
  carrier_organization_id uuid not null references core.organizations (organization_id),
  note text check (length(note) <= 1000),
  status text not null default 'SENT' check (status in ('SENT', 'APPROVED', 'REFUSED', 'CANCELLED')),
  sent_at timestamptz not null default now(),
  sent_by uuid references public.users (id) on delete set null,
  decided_at timestamptz,
  decided_by uuid references public.users (id) on delete set null,
  reason text check (length(reason) <= 2000),
  constraint tender_comparison_provider foreign key (tender_id, provider_organization_id) references ops.tender_provider (tender_id, provider_organization_id) on delete cascade,
  constraint tender_comparison_decided check (case status when 'SENT' then decided_at is null when 'CANCELLED' then true else decided_at is not null end)
);
comment on table ops.tender_comparison is '[Comparisons of quotes|Shipments|sent_at|status,sent_at] The offer the Logistics team chose among the quotes of a tender, and what the Logistics Manager or Director decided. APPROVED assigns the service provider and the carrier';
comment on column ops.tender_comparison.note is 'Why this offer; needed when it does not have the better rate';
create unique index ux_tender_comparison_one on ops.tender_comparison (tender_id) where status in ('SENT', 'APPROVED');
create index ix_tender_comparison_provider on ops.tender_comparison (tender_id, provider_organization_id);
create index ix_tender_comparison_tenant on ops.tender_comparison (tenant_id);
create index ix_tender_comparison_carrier on ops.tender_comparison (carrier_organization_id);
create index ix_tender_comparison_sent_by on ops.tender_comparison (sent_by);
create index ix_tender_comparison_decided_by on ops.tender_comparison (decided_by);
alter table ops.tender_comparison enable row level security;
revoke all on ops.tender_comparison from public, anon, authenticated;
grant select on ops.tender_comparison to authenticated;
grant all on ops.tender_comparison to service_role;
create policy tenant_read on ops.tender_comparison for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "work: read" on ops.tender_comparison as restrictive for select to authenticated using ((select public.fn_has_work()));
create trigger zz_audit after insert or delete or update on ops.tender_comparison for each row execute function audit.fn_log();

create function ops.fn_tender_decided(p_tender uuid) returns boolean
language sql stable security definer set search_path to '' as $$ select exists (select 1 from ops.tender_comparison c where c.tender_id = p_tender and c.status = 'APPROVED') $$;
comment on function ops.fn_tender_decided(uuid) is 'Whether a quote of this tender is approved: then it takes no other quote';

-- ---------- the offers side by side ----------
-- a price of one cubic metre or one kilogram counts for the volume or weight of the shipment, for one while that is not known; then only the step the cargo falls into counts
create function ops.fn_tender_offers(p_tender uuid) returns table (provider uuid, provider_name text, carrier uuid, carrier_name text, quote_ref text, late boolean, currency text, days integer, free_days integer, departs date, until date, expired boolean, types jsonb, total numeric, compared numeric, compared_in text, better_rate boolean, better_days boolean)
language sql stable security definer set search_path to '' as $$
  with t as (select x.id, x.shipment_id, x.due_at, coalesce((select c.sent_at::date from ops.tender_comparison c where c.tender_id = x.id and c.status in ('SENT', 'APPROVED')), current_date) as day,
      (select nullif(g.volume_m3, 0) from ops.shipment_cargo g where g.shipment_id = x.shipment_id) as m3, (select nullif(g.gross_kg, 0) from ops.shipment_cargo g where g.shipment_id = x.shipment_id) as kg from ops.tender x where x.id = p_tender),
  asked as (select f.code, f.place, f.basis, case f.basis when 'M3' then t.m3 when 'KG' then t.kg end as size, left(f.code, 1) = '<' as under, nullif(substring(f.code from '^[<>]([0-9]+)'), '')::numeric as step
    from t join ops.tender_type y on y.tender_id = t.id join ops.freight_type f on f.mot_code = y.mot_code and f.code = y.code),
  fits as (select a.code from asked a where a.size is not null and (a.under and a.size < a.step or not a.under and a.size >= a.step) order by not a.under, a.step limit 1),
  priced as (select q.lsp_id, q.carrier_organization_id, q.currency, a.code, a.place, a.basis, coalesce(a.code = (select code from fits), true) or not exists (select 1 from fits) as counts, q.transit_days, q.free_days, q.departs_on, q.validity_date, q.carrier,
      (select sum((l ->> 'amount')::numeric * case l ->> 'basis' when 'M3' then coalesce(t.m3, 1) when 'KG' then coalesce(t.kg, 1) else 1 end) from jsonb_array_elements(q.rate_lines) l) as amount
    from t join public.quotations q on q.tender_id = t.id left join asked a on a.code = q.freight_code),
  money as (select case when count(distinct p.currency) = 1 then min(p.currency) else 'USD' end as into_currency from priced p),
  offer as (select p.lsp_id, p.carrier_organization_id, min(p.carrier) as carrier_name, min(p.currency) as currency, min(p.transit_days) as days, min(p.free_days) as free_days, min(p.departs_on) as departs, min(p.validity_date) as until,
      coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'basis', p.basis, 'amount', round(p.amount, 2), 'counts', p.counts, 'lowest', p.counts and p.price = p.least) order by p.place) filter (where p.code is not null), '[]') as types,
      round(sum(p.amount) filter (where p.counts), 2) as total, round(sum(p.price) filter (where p.counts), 2) as compared
    from (select z.*, min(z.price) filter (where z.validity_date >= t.day) over (partition by z.code) as least from t, (select x.*, x.amount * case when x.currency = m.into_currency then 1 else c.rate_to_egp / nullif(u.rate_to_egp, 0) end as price
        from priced x cross join money m left join md.cur c on c.cur_code = x.currency left join md.cur u on u.cur_code = m.into_currency) z) p group by 1, 2)
  select o.lsp_id, coalesce(g.legal_name_en, g.legal_name_ar), o.carrier_organization_id, o.carrier_name, p.quote_ref, coalesce(p.answered_at > t.due_at, false), o.currency, o.days, o.free_days, o.departs, o.until, o.until < t.day, o.types, o.total, o.compared, m.into_currency,
    -- without an exchange rate for one of the currencies nobody can say which rate is better
    coalesce(o.until >= t.day and o.compared = min(o.compared) filter (where o.until >= t.day) over () and count(*) filter (where o.compared is null) over () = 0, false),
    coalesce(o.until >= t.day and o.days = min(o.days) filter (where o.until >= t.day) over (), false)
  from t cross join money m join offer o on true join core.organizations g on g.organization_id = o.lsp_id join ops.tender_provider p on p.tender_id = t.id and p.provider_organization_id = o.lsp_id
$$;
comment on function ops.fn_tender_offers(uuid) is 'The offers of a tender, one for each service provider and carrier, in one currency, with the better rate and the better transit time';

create function public.fn_tender_comparison(p_tender uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare t ops.tender; s public.shipments; v_plan jsonb; v_last ops.tender_comparison; v_here boolean; v_right record;
begin
  select * into t from ops.tender x where x.id = p_tender and x.sent_at is not null;
  -- the plan answers who may see the shipment and who may change it
  v_plan := public.fn_shipment_plan(t.shipment_id);
  if v_plan is null then return null; end if;
  select * into s from public.shipments x where x.id = t.shipment_id;
  select * into v_last from ops.tender_comparison c where c.tender_id = t.id order by c.sent_at desc limit 1;
  v_here := public.is_platform_admin() or t.tenant_id = public.current_tenant_id() or t.tenant_id = any (coalesce(public.fn_director_companies(), '{}'));
  if v_last.status = 'SENT' and t.status = 'OPEN' and v_here then select * into v_right from ops.fn_decide_right(t.tenant_id, v_last.sent_by, 'TENDER'); else select null::uuid as handover, 'CLOSED' as why into v_right; end if;
  return jsonb_build_object('id', t.id, 'no', t.tender_no, 'open', t.status = 'OPEN' and s.status not in ('COMPLETED', 'CANCELLED'), 'due', t.due_at,
    'shipment', jsonb_build_object('id', s.id, 'ref', s.reference, 'module', v_plan ->> 'module', 'mot', s.mot_code, 'incoterm', s.incoterm, 'm3', (select nullif(g.volume_m3, 0) from ops.shipment_cargo g where g.shipment_id = s.id), 'kg', (select nullif(g.gross_kg, 0) from ops.shipment_cargo g where g.shipment_id = s.id)),
    'services', (select jsonb_agg(jsonb_build_object('item', y.item_code, 'name', g.description, 'names', goods_services.names(g.organization_uid, g.item_code, g.name_i18n)) order by lower(g.description), y.item_code)
      from ops.tender_service y join goods_services.goods_services g on g.organization_uid = y.organization_uid and g.item_code = y.item_code where y.tender_id = t.id),
    'missing', coalesce((select jsonb_agg(coalesce(o.legal_name_en, o.legal_name_ar) order by p.place) from ops.tender_provider p join core.organizations o on o.organization_id = p.provider_organization_id where p.tender_id = t.id and p.answered_at is null), '[]'),
    'rates_on', (select min(c.latest_fx_date) from md.cur c where c.cur_code in (select q.currency from public.quotations q where q.tender_id = t.id) and c.cur_code <> 'EGP'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('provider', o.provider, 'provider_name', o.provider_name, 'carrier', o.carrier, 'carrier_name', o.carrier_name, 'ref', o.quote_ref, 'late', o.late, 'currency', o.currency, 'days', o.days, 'free', o.free_days, 'departs', o.departs, 'until', o.until, 'expired', o.expired,
        'types', o.types, 'total', o.total, 'compared', o.compared, 'into', o.compared_in, 'rate', o.better_rate, 'time', o.better_days) order by o.expired, o.compared, o.days, o.provider_name, o.carrier_name) from ops.fn_tender_offers(t.id) o), '[]'),
    'may', (v_plan ->> 'may')::boolean and t.status = 'OPEN' and coalesce(v_last.status not in ('SENT', 'APPROVED'), true),
    'decide', v_right.why is null, 'why', nullif(v_right.why, 'CLOSED'),
    'history', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'status', c.status, 'provider', c.provider_organization_id, 'provider_name', coalesce(o.legal_name_en, o.legal_name_ar), 'carrier', c.carrier_organization_id, 'carrier_name', coalesce(k.legal_name_en, k.legal_name_ar), 'note', c.note, 'sent', c.sent_at,
        'by', (select u.full_name from public.users u where u.id = c.sent_by), 'decided', c.decided_at, 'decider', (select u.full_name from public.users u where u.id = c.decided_by), 'reason', c.reason) order by c.sent_at desc)
      from ops.tender_comparison c join core.organizations o on o.organization_id = c.provider_organization_id join core.organizations k on k.organization_id = c.carrier_organization_id where c.tender_id = t.id), '[]'));
end $$;
comment on function public.fn_tender_comparison(uuid) is 'The comparison form of a tender: every offer with the better rate and the better transit time, what was sent for approval and what was decided';

create function public.fn_tender_compare_send(p_tender uuid, p_provider uuid, p_carrier uuid, p_note text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t ops.tender; o record; v_note text := nullif(btrim(p_note), ''); v_people uuid[];
begin
  select * into t from ops.tender x where x.id = p_tender;
  perform ops.fn_plan_turn(t.shipment_id);
  -- a quote that arrives now waits until this is done
  select * into t from ops.tender x where x.id = p_tender for update;
  if t.status <> 'OPEN' or t.sent_at is null then raise exception 'This tender is not open any more' using errcode = 'BKORD'; end if;
  if exists (select 1 from ops.tender_comparison c where c.tender_id = t.id and c.status in ('SENT', 'APPROVED')) then raise exception 'The comparison was sent for approval already' using errcode = 'BKORD'; end if;
  if t.due_at > now() and exists (select 1 from ops.tender_provider p where p.tender_id = t.id and p.answered_at is null) then raise exception 'Wait until every service provider has answered or the time to respond is over' using errcode = 'BKORD'; end if;
  select * into o from ops.fn_tender_offers(t.id) x where x.provider = p_provider and x.carrier = p_carrier;
  if o.provider is null then raise exception 'Select one of the offers' using errcode = 'BKORD'; end if;
  if o.until < current_date then raise exception 'This quote is not valid any more: select another offer' using errcode = 'BKORD'; end if;
  if not o.better_rate and v_note is null then raise exception 'This offer does not have the better rate: enter why you select it' using errcode = 'BKORD'; end if;
  insert into ops.tender_comparison (tender_id, tenant_id, provider_organization_id, carrier_organization_id, note, sent_by) values (t.id, t.tenant_id, p_provider, p_carrier, v_note, auth.uid());
  v_people := array(select m.user_id from ops.fn_managers(t.tenant_id) m union select h.to_user from ops.fn_handovers_now(t.tenant_id) h except select auth.uid());
  perform cst.fn_tell(t.tenant_id, v_people, 'A comparison of quotes waits for approval', concat_ws(' · ', t.tender_no, o.provider_name, o.carrier_name), '/shipments/' || t.shipment_id || '/comparison/' || t.id);
  return public.fn_tender_comparison(t.id);
end $$;
comment on function public.fn_tender_compare_send(uuid, uuid, uuid, text) is 'The Logistics team selects one offer of a tender and sends the comparison to the Logistics Manager or Director for approval';

-- ---------- the decision ----------
-- who may decide is checked by the functions that call it
create function ops.fn_tender_decide(p_id uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path to '' as $$
declare c ops.tender_comparison; t ops.tender; v_note text := left(nullif(btrim(p_note), ''), 2000);
begin
  select x.* into t from ops.tender x join ops.tender_comparison y on y.tender_id = x.id where y.id = p_id for update of x;
  select * into c from ops.tender_comparison x where x.id = p_id for update;
  if c.id is null or c.status <> 'SENT' or t.status <> 'OPEN' then raise exception 'This does not wait for an approval any more'; end if;
  if p_ok is null then raise exception 'Choose approve or refuse'; end if;
  if not p_ok and v_note is null then raise exception 'Enter the reason'; end if;
  if p_ok and exists (select 1 from public.quotations q where q.tender_id = t.id and q.lsp_id = c.provider_organization_id and q.carrier_organization_id = c.carrier_organization_id and q.validity_date < current_date) then
    raise exception 'This quote is not valid any more: refuse the comparison, then another offer can be selected' using errcode = 'BKORD';
  end if;
  update ops.tender_comparison x set status = case when p_ok then 'APPROVED' else 'REFUSED' end, decided_at = now(), decided_by = auth.uid(), reason = v_note where x.id = c.id;
  if c.sent_by is not null then
    perform cst.fn_tell(t.tenant_id, array[c.sent_by], case when p_ok then 'The comparison of quotes was approved' else 'The comparison of quotes was refused' end, concat_ws(' · ', t.tender_no, v_note), '/shipments/' || t.shipment_id || '/comparison/' || t.id);
  end if;
  if not p_ok then return; end if;
  update public.quotations q set status = case when q.lsp_id = c.provider_organization_id and q.carrier_organization_id = c.carrier_organization_id then 'SELECTED' else 'NOT_SELECTED' end where q.tender_id = t.id;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    select p.provider_organization_id, case when p.provider_organization_id = c.provider_organization_id then 'Your quote was approved' when p.answered_at is not null then 'Your quote was not selected' else 'A request for a spot quote is closed' end,
      concat_ws(' · ', t.tender_no, coalesce(o.legal_name_en, o.legal_name_ar), p.quote_ref), u.ids, '/portal/tenders/' || t.id
    from ops.tender_provider p join core.organizations o on o.organization_id = t.tenant_id
      -- a message to nobody would be read by everyone
      join lateral (select array_agg(x.id) as ids from public.users x where x.tenant_id = p.provider_organization_id and x.is_active and x.removed_at is null) u on u.ids is not null
    where p.tender_id = t.id;
end $$;
comment on function ops.fn_tender_decide(uuid, boolean, text) is 'Approves or refuses a comparison. Approved, the service provider and the carrier are assigned and every service provider is told';
revoke all on function ops.fn_tender_decided(uuid), ops.fn_tender_offers(uuid), ops.fn_tender_decide(uuid, boolean, text) from public, anon, authenticated;

create function public.fn_tender_decide(p_comparison uuid, p_ok boolean, p_note text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c ops.tender_comparison; v_right record;
begin
  select * into c from ops.tender_comparison x where x.id = p_comparison;
  if c.tenant_id = public.current_tenant_id() then
    -- the same rules, and the same list of decisions, as on the page APPROVALS
    perform public.fn_approval_decide(jsonb_build_object('kind', 'TENDER', 'item', c.id, 'approve', p_ok, 'note', p_note));
  else
    -- a portal admin, and the Logistics Director of several organizations
    if c.id is null or not (public.is_platform_admin() or c.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) then raise exception 'Not found'; end if;
    select * into v_right from ops.fn_decide_right(c.tenant_id, c.sent_by, 'TENDER');
    if v_right.why = 'OWN' and p_ok then raise exception 'Another person than the one who prepared it has to approve it' using errcode = '42501'; end if;
    if v_right.why is distinct from 'OWN' and v_right.why is not null then raise exception 'Your work role does not approve this' using errcode = '42501'; end if;
    perform ops.fn_tender_decide(c.id, p_ok, p_note);
    insert into ops.approval_decision (tenant_id, kind, item, label, decision, note) select c.tenant_id, 'TENDER', c.id::text, t.tender_no, case when p_ok then 'APPROVED' else 'REFUSED' end, nullif(btrim(p_note), '') from ops.tender t where t.id = c.tender_id;
  end if;
  return public.fn_tender_comparison(c.tender_id);
end $$;
comment on function public.fn_tender_decide(uuid, boolean, text) is 'The Logistics Manager or Director, or who stands in, approves or refuses the comparison of a tender';
revoke all on function public.fn_tender_comparison(uuid), public.fn_tender_compare_send(uuid, uuid, uuid, text), public.fn_tender_decide(uuid, boolean, text) from public, anon;
grant execute on function public.fn_tender_comparison(uuid), public.fn_tender_compare_send(uuid, uuid, uuid, text), public.fn_tender_decide(uuid, boolean, text) to authenticated, service_role;

-- ---------- one more kind on the page APPROVALS, decided by managers and who stands in for them only ----------
select pg_temp.splice('ops.fn_kind_area(text)', $a$select case when p_kind = 'ORDER' then$a$, $b$select case when p_kind = 'TENDER' then 'MANAGERS' when p_kind = 'ORDER' then$b$);
select pg_temp.splice('ops.fn_waiting(uuid)', $a$  ) v cross join lateral$a$, $b$    union all select 'ORDERS', 'TENDER', c.id::text, concat_ws(' · ', t.tender_no, s.reference, coalesce(o.legal_name_en, o.legal_name_ar), coalesce(k.legal_name_en, k.legal_name_ar)), null, null, c.sent_by, c.sent_at, '/shipments/' || s.id || '/comparison/' || t.id, 'APPROVE', 'REFUSE'
      from ops.tender_comparison c join ops.tender t on t.id = c.tender_id join public.shipments s on s.id = t.shipment_id join core.organizations o on o.organization_id = c.provider_organization_id join core.organizations k on k.organization_id = c.carrier_organization_id
      where c.tenant_id = p_tenant and c.status = 'SENT' and t.status = 'OPEN' and s.status not in ('COMPLETED', 'CANCELLED')
  ) v cross join lateral$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$    when 'PROOF' then perform public.fn_coo_proof_step(v_step);$a$, $b$    when 'PROOF' then perform public.fn_coo_proof_step(v_step);
    when 'TENDER' then perform ops.fn_tender_decide(w.item::uuid, v_yes, v_note);$b$);

-- ---------- what the other functions of a tender say and refuse now ----------
create or replace function ops.trg_tender_quote() returns trigger language plpgsql set search_path to '' as $$
begin
  -- the functions of a tender, and the deletion of a shipment, run as the owner of the table
  if current_user not in ('authenticated', 'anon') then return coalesce(new, old); end if;
  if (tg_op = 'INSERT' and new.tender_id is not null) or (tg_op = 'DELETE' and old.tender_id is not null)
    or (tg_op = 'UPDATE' and coalesce(old.tender_id, new.tender_id) is not null and to_jsonb(new) - '{status,updated_at}'::text[] is distinct from to_jsonb(old) - '{status,updated_at}'::text[]) then
    raise exception 'The quote of a tender stays as the service provider sent it' using errcode = 'BKORD';
  end if;
  if tg_op = 'UPDATE' and new.tender_id is not null and new.status is distinct from old.status then raise exception 'A quote of a tender is selected in THE COMPARISON and approved by the Logistics Manager or Director' using errcode = 'BKORD'; end if;
  return coalesce(new, old);
end $$;
comment on column public.quotations.tender_id is 'The tender this quote answers; the service provider wrote it, and the approval of the comparison selects it';
select pg_temp.splice('public.fn_tender_quote_submit(uuid, jsonb)', $a$if t.status <> 'OPEN' or s.status$a$, $b$if t.status <> 'OPEN' or ops.fn_tender_decided(t.id) or s.status$b$);
select pg_temp.splice('public.fn_my_tenders()', $a$t.status = 'OPEN' and s.status not in$a$, $b$t.status = 'OPEN' and not ops.fn_tender_decided(t.id) and s.status not in$b$);
select pg_temp.splice('public.fn_my_tender(uuid)', $a$t.status = 'OPEN' and s.status not in ('COMPLETED', 'CANCELLED'),$a$, $b$t.status = 'OPEN' and not ops.fn_tender_decided(t.id) and s.status not in ('COMPLETED', 'CANCELLED'),
    'result', case when p.answered_at is not null and t.status = 'OPEN' then (select jsonb_build_object('approved', c.provider_organization_id = p.provider_organization_id, 'carrier', case when c.provider_organization_id = p.provider_organization_id then (select coalesce(k.legal_name_en, k.legal_name_ar) from core.organizations k where k.organization_id = c.carrier_organization_id) end)
      from ops.tender_comparison c where c.tender_id = t.id and c.status = 'APPROVED') end,$b$);
select pg_temp.splice('ops.fn_tender_state(uuid)', $a$'choice', t.carrier_choice,$a$, $b$'choice', t.carrier_choice, 'compared', (select c.status from ops.tender_comparison c where c.tender_id = t.id order by c.sent_at desc limit 1),$b$);
select pg_temp.splice('public.fn_shipment_tender(uuid)', $a$          'rates', coalesce((select jsonb_agg($a$, $b$          'assigned', (select jsonb_build_object('provider', coalesce(o.legal_name_en, o.legal_name_ar), 'carrier', coalesce(k.legal_name_en, k.legal_name_ar)) from ops.tender t join ops.tender_service y on y.tender_id = t.id join ops.tender_comparison c on c.tender_id = t.id and c.status = 'APPROVED'
            join core.organizations o on o.organization_id = c.provider_organization_id join core.organizations k on k.organization_id = c.carrier_organization_id where t.shipment_id = p_shipment and t.status = 'OPEN' and y.item_code = v.item_code limit 1),
          'rates', coalesce((select jsonb_agg($b$);
create or replace function public.fn_tender_cancel(p_shipment uuid, p_tender uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_sent timestamptz;
begin
  perform ops.fn_plan_turn(p_shipment);
  if ops.fn_tender_decided(p_tender) and not public.fn_is_manager() then raise exception 'Only the Logistics Manager or Director can cancel a tender with an approved quote' using errcode = '42501'; end if;
  update ops.tender t set status = 'CANCELLED', cancelled_at = now(), cancelled_by = auth.uid() where t.id = p_tender and t.shipment_id = p_shipment and t.status = 'OPEN' returning t.sent_at into v_sent;
  if not found then raise exception 'This tender is not open any more' using errcode = 'BKORD'; end if;
  update ops.tender_comparison c set status = 'CANCELLED' where c.tender_id = p_tender and c.status in ('SENT', 'APPROVED');
  update public.quotations q set status = 'NOT_SELECTED' where q.tender_id = p_tender and q.status = 'SELECTED';
  if v_sent is not null then perform ops.fn_tender_tell(p_tender, 'A request for a spot quote was cancelled'); end if;
  return public.fn_shipment_tender(p_shipment);
end $$;

select public.fn_app_change_note('Shipments', 'THE COMPARISON ends THE PLAN: when the service providers have answered a tender, the Logistics team opens COMPARE THE QUOTES on the shipment, sees every offer with the better rate and the better transit time, selects one and sends the form to the Logistics Manager or Director. They approve or refuse it there or on the page APPROVALS. The approval assigns the service provider and the carrier to the services, and the service providers see the result in My Portal. An offer without the better rate needs a reason.');
