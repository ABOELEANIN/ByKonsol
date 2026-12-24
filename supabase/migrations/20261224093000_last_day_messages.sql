-- A message before a last day (owner's programme V5.0: TAD-8, QIZ-4, FZN-6, EZN-6, COO-6). One list of last days for the overview and for the
-- messages; once a day every organization with customs gets one message that names what comes up. How many days before is the choice of the
-- organization, not a rule of law.

-- 1. The days of the organization, and what was already told ---------------------------------------------------------------------------
alter table cst.compliance_setting add column notice_days integer[] not null default '{30,7,1}'
  check (cardinality(notice_days) <= 5 and array_position(notice_days, null) is null and 0 <= all (notice_days) and 365 >= all (notice_days));
comment on column cst.compliance_setting.notice_days is 'How many days before a last day the managers get a message; empty = no messages. Chosen by the organization, not taken from a law.';

create table cst.last_day_notice (
  id bigint primary key generated always as identity,
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null,
  what text not null,
  due date not null,
  step integer not null check (step >= -1),
  told_at timestamptz not null default now(),
  unique (tenant_id, kind, what, due, step)
);
comment on table cst.last_day_notice is 'Messages that were sent before a last day, once for each step: step 7 = seven days before or less, -1 = the day has passed. A day that moves is told again.';
alter table cst.last_day_notice enable row level security;
create policy "tenant_read" on cst.last_day_notice for select to authenticated using (
  (select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.last_day_notice as restrictive for select to authenticated using ((select public.fn_is_manager()));
revoke all on cst.last_day_notice from public, anon, authenticated;
grant select on cst.last_day_notice to authenticated;
select audit.fn_attach('cst.last_day_notice');

alter table public.workflow_notifications add column link_page text check (link_page ~ '^/[a-z0-9/_-]+$');
comment on column public.workflow_notifications.link_page is 'Page of the app a message about the organization opens, such as /customs/claims';

-- 2. Every last day of an organization ----------------------------------------------------------------------------------------------------
create function cst.fn_last_days(p_tenant uuid)
returns table (kind text, what text, due date)
language sql stable set search_path to ''
as $$
  select 'CUSTODY', b.item_code || ' · ' || b.lot_no, b.deadline from goods_services.custody_balance b where b.organization_uid = core.tenant_org(p_tenant) and b.balance_qty > 0 and b.deadline is not null
  union all select 'GUARANTEE', g.guarantee_no, x.last_day from cst.guarantee g join cst.fn_guarantees(p_tenant) x on x.id = g.id where x.last_day is not null and x.used > 0
  union all select 'ACID', a.acid_no, a.valid_until from cst.acid a where a.tenant_id = p_tenant and a.status in ('REQUESTED', 'APPROVED') and a.valid_until is not null
    and not exists (select 1 from cst.declaration d where d.acid_id = a.id and d.status in ('PAID', 'RELEASED'))
  union all select 'CLAIM', c.claim_no, c.due_on from cst.claim c where c.tenant_id = p_tenant and c.due_on is not null and c.status not in ('CLOSED', 'CANCELLED', 'REJECTED')
  union all select y.kind, y.what, y.due from cst.fn_paper_days(p_tenant) y
  -- a proof that has ended is only history: its page shows it as expired
  union all select 'ORIGIN', p.proof_no, p.valid_until from cst.origin_proof p where p.tenant_id = p_tenant and p.status in ('DRAFT', 'CONFIRMED') and p.valid_until >= current_date and public.fn_module_on(p_tenant, 'COO')
  union all select 'QIZ', f.name || ' · ' || p.first_day, p.last_day from cst.qiz_period p join cst.qiz_facility f on f.id = p.facility_id
    where p.tenant_id = p_tenant and p.status = 'OPEN' and public.fn_module_on(p_tenant, 'QIZ')
$$;
comment on function cst.fn_last_days(uuid) is 'Every last day of an organization: goods in custody, guarantees, ACID numbers, claims, support programmes, zone licences, proofs of origin, qualified zone periods';

-- 3. The message of the day -----------------------------------------------------------------------------------------------------------------
create function cst.fn_last_days_tell(p_tenant uuid)
returns integer
language plpgsql security definer set search_path to ''
as $$
declare v_days integer[] := coalesce((select s.notice_days from cst.compliance_setting s where s.tenant_id = p_tenant), '{30,7,1}'); v_users uuid[]; v_lines text[];
begin
  if cardinality(v_days) = 0 or not public.fn_module_on(p_tenant, 'CST') then return 0; end if;
  select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null
    and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
      or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null));
  -- an organization without a manager is looked after by the portal admins
  if v_users is null then select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null and u.portal_role in ('super_admin', 'portal_admin'); end if;
  -- a message to nobody would be read by everyone
  if v_users is null then return 0; end if;
  with told as (
    insert into cst.last_day_notice as n (tenant_id, kind, what, due, step)
      select distinct p_tenant, l.kind, l.what, l.due, case when l.due < current_date then -1 else (select min(d) from unnest(v_days) d where d >= l.due - current_date) end
      from cst.fn_last_days(p_tenant) l where l.due < current_date or l.due - current_date <= (select max(d) from unnest(v_days) d)
    on conflict do nothing returning n.kind, n.what, n.due)
  select array_agg(concat_ws(' · ', t.due, t.what, case t.kind when 'CUSTODY' then 'Goods in customs custody' when 'GUARANTEE' then 'Guarantee ends' when 'ACID' then 'ACID number ends' when 'CLAIM' then 'Claim'
      when 'PROGRAMME' then 'Support programme: apply by' when 'LICENCE' then 'Licence of a zone ends' when 'ORIGIN' then 'Proof of origin ends' when 'QIZ' then 'Qualified zone period ends' end) order by t.due, t.kind, t.what)
    into v_lines from told t;
  if v_lines is null then return 0; end if;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    values (p_tenant, 'Last days at customs', array_to_string(v_lines[1:15], chr(10)) || case when cardinality(v_lines) > 15 then chr(10) || '+' || cardinality(v_lines) - 15 else '' end, v_users, '/customs/claims');
  return cardinality(v_lines);
end $$;
comment on function cst.fn_last_days_tell(uuid) is 'Sends the managers of one organization one message with every last day that reached a step and was not told yet; gives how many';

create function cst.fn_last_days_job()
returns integer
language plpgsql security definer set search_path to ''
as $$
declare t uuid; v_sent integer := 0;
begin
  for t in select s.organization_id from public.organization_module_settings s where s.module_code = 'CST' and s.enabled order by 1 loop
    -- one organization that fails does not silence the others
    begin
      if cst.fn_last_days_tell(t) > 0 then v_sent := v_sent + 1; end if;
    exception when others then raise warning 'Last days of organization % were not sent: %', t, sqlerrm;
    end;
  end loop;
  return v_sent;
end $$;
comment on function cst.fn_last_days_job() is 'Every morning: the messages before a last day, for every organization with customs';

create function public.fn_last_day_setting_save(p_days integer[])
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_days integer[] := coalesce((select array_agg(distinct d order by d desc) from unnest(p_days) d), '{}');
begin
  if cardinality(v_days) > 5 then raise exception 'Up to 5 messages for each last day'; end if;
  if exists (select 1 from unnest(v_days) d where d is null or d not between 0 and 365) then raise exception 'Enter days from 0 to 365'; end if;
  insert into cst.compliance_setting (tenant_id, notice_days) values (v_t, v_days)
  on conflict (tenant_id) do update set notice_days = excluded.notice_days, updated_at = now();
end $$;
comment on function public.fn_last_day_setting_save(integer[]) is 'How many days before a last day the managers get a message; none = no messages';

-- 4. The functions that are there ----------------------------------------------------------------------------------------------------------
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
do $$
declare d text := pg_get_functiondef('public.fn_rcv_home()'::regprocedure); a integer := position('select ''CUSTODY'' as kind' in d); b integer := position('union all select ''SOURCE'',' in d);
begin
  if a = 0 or b < a then raise exception 'fn_rcv_home is not as expected'; end if;
  perform pg_temp.splice('public.fn_rcv_home()', substr(d, a, b - a), 'select y.kind, y.what, y.due from cst.fn_last_days(v_t) y
        ');
  perform pg_temp.splice('public.fn_rcv_home()', '''days_left'', x.due - current_date)', '''days_left'', x.due - current_date,
        ''told_on'', (select max(n.told_at)::date from cst.last_day_notice n where n.tenant_id = v_t and n.kind = x.kind and n.what = x.what and n.due = x.due))');
  perform pg_temp.splice('public.fn_rcv_home()', '''me'', auth.uid()', '''notice_days'', coalesce((select to_jsonb(s.notice_days) from cst.compliance_setting s where s.tenant_id = v_t), ''[30, 7, 1]''), ''me'', auth.uid()');
  -- WhatsApp takes no line breaks in a template, and the message opens its own page
  perform pg_temp.splice('public.trg_wa_workflow_notice()', 'coalesce(new.message, ''''), 900)', 'replace(coalesce(new.message, ''''), chr(10), ''; ''), 900)');
  perform pg_temp.splice('public.trg_wa_workflow_notice()', '''/shipments/'' || new.shipment_id', 'coalesce(new.link_page, ''/shipments/'' || new.shipment_id)');
  perform pg_temp.splice('public.fn_app_tables(text)', '    (''cst.zone_licence'',', '    (''cst.last_day_notice'', ''Messages before a last day'', ''Customs'', ''id'', ''kind,what,due,step''),
    (''cst.zone_licence'',');
end $$;

-- 5. Rights and the daily job ----------------------------------------------------------------------------------------------------------------
revoke all on function cst.fn_last_days(uuid), cst.fn_last_days_tell(uuid), cst.fn_last_days_job(), public.fn_last_day_setting_save(integer[]) from public, anon, authenticated;
grant execute on function public.fn_last_day_setting_save(integer[]) to authenticated, service_role;
select cron.schedule('customs-last-days', '10 5 * * *', 'select cst.fn_last_days_job()');
