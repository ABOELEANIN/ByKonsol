-- Release 42 (programme V7.2, V72-06). What a customs office or port may do comes from a list with its source: who published it, when, and where it can be read. A list is a version; a second person approves it before it changes anything,
-- it says about every place what is new and what changes, and it can be taken back. What no list says stays unknown, and an unknown place stays blocked for filing, loading and discharge.

create table md.office_list (
  id uuid primary key default gen_random_uuid(),
  country text not null references md.cnt (cnt_code) on update cascade,
  version integer not null check (version > 0),
  authority text not null check (length(trim(authority)) between 1 and 200),
  title text not null check (length(trim(title)) between 1 and 300),
  url text check (url ~ '^https://' and length(url) <= 500),
  paper_ref text check (length(paper_ref) <= 200),
  published_on date not null,
  read_on date not null default current_date,
  file_name text check (length(file_name) <= 200),
  digest text not null,
  note text check (length(note) <= 1000),
  status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REFUSED', 'REPLACED', 'TAKEN_BACK')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decided_why text check (length(decided_why) <= 1000),
  unique (country, version),
  check (num_nonnulls(url, paper_ref) > 0),
  check (read_on >= published_on),
  check ((status = 'PROPOSED') = (decided_at is null))
);
comment on table md.office_list is '[Lists of customs offices|Places|title|country,version,authority,title,url,paper_ref,published_on,read_on,status] A published list of customs offices and ports: its source, its day, and who approved it. One version for each file that was brought in.';
create unique index ux_office_list_open on md.office_list (country) where status = 'PROPOSED';
create unique index ux_office_list_counts on md.office_list (country) where status = 'APPROVED';
create index ix_office_list_created_by on md.office_list (created_by);
create index ix_office_list_decided_by on md.office_list (decided_by);

create table md.office_list_row (
  list_id uuid not null references md.office_list (id) on delete cascade,
  nr integer not null,
  place_code text not null check (length(place_code) between 1 and 20),
  name text check (length(name) <= 200),
  office_code text check (length(office_code) <= 40),
  office_type text check (length(office_type) <= 100),
  import_filing boolean,
  export_filing boolean,
  loading boolean,
  discharge boolean,
  was jsonb,
  primary key (list_id, nr)
);
comment on table md.office_list_row is '[Rows of a list of customs offices|Places|name|nr,place_code,name,office_code,office_type,import_filing,export_filing,loading,discharge] One place of a list and what the source says it may do. What the source does not say is empty. The state before the approval is kept, so that a list can be taken back.';

do $do$
declare x text;
begin
  foreach x in array array['md.office_list', 'md.office_list_row'] loop
    execute format('alter table %s enable row level security', x);
    execute format('revoke all on %s from public, anon, authenticated', x);
    execute format('grant select on %s to authenticated', x);
    execute format('create policy managers_read on %s for select to authenticated using ((select public.is_platform_admin()) or (select public.fn_is_manager()))', x);
    perform audit.fn_attach(x::regclass, '{}');
  end loop;
end $do$;

-- what a row would do to its place
create function md.fn_office_rows(p_list uuid) returns table (nr integer, place_code text, state text, now_is jsonb, becomes jsonb) language sql stable set search_path = '' as $$
  select r.nr, r.place_code, case when u.unl_code is null then 'UNKNOWN_PLACE' when u.cnt_code <> l.country then 'OTHER_COUNTRY' when exists (select 1 from md.office_list_row z where z.list_id = r.list_id and z.place_code = r.place_code and z.nr < r.nr) then 'TWICE'
      when b.becomes = '{}' then 'SAYS_NOTHING' when a.now_is @> b.becomes then 'SAME' when jsonb_strip_nulls(a.now_is) = '{}' then 'NEW' else 'CHANGED' end, a.now_is, b.becomes
  from md.office_list_row r join md.office_list l on l.id = r.list_id left join md.unl u on u.unl_code = r.place_code
    cross join lateral (select jsonb_build_object('office_code', u.customs_office_code, 'office_type', u.customs_office_type, 'office', u.customs_office, 'import_filing', u.import_filing, 'export_filing', u.export_filing, 'loading', u.loading, 'discharge', u.discharge) as now_is) a
    cross join lateral (select jsonb_strip_nulls(jsonb_build_object('office_code', r.office_code, 'office_type', r.office_type, 'office', case when r.import_filing or r.export_filing then true when r.import_filing is false and r.export_filing is false then false end,
      'import_filing', r.import_filing, 'export_filing', r.export_filing, 'loading', r.loading, 'discharge', r.discharge)) as becomes) b
  where r.list_id = p_list
$$;

create function public.fn_office_list_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_country text := upper(trim(p ->> 'country')); v_rows jsonb := p -> 'rows'; v_n integer; v_digest text; v_day date := nullif(p ->> 'published_on', '')::date;
begin
  perform public.fn_need_module('CST');
  if not public.is_platform_admin() and not coalesce(public.fn_is_manager(), false) then raise exception 'Only a manager can bring in a list of customs offices' using errcode = '42501'; end if;
  if not exists (select 1 from md.cnt c where c.cnt_code = v_country) then raise exception 'Choose the country of the list'; end if;
  if nullif(trim(p ->> 'authority'), '') is null or nullif(trim(p ->> 'title'), '') is null then raise exception 'Enter who published the list, and its title'; end if;
  if nullif(trim(p ->> 'url'), '') is null and nullif(trim(p ->> 'paper_ref'), '') is null then raise exception 'Enter where the list can be read: its address or the number of the letter'; end if;
  if nullif(trim(p ->> 'url'), '') !~ '^https://' then raise exception 'The address of the source begins with https://'; end if;
  if v_day is null then raise exception 'Enter the day the list was published'; end if;
  if v_day > current_date then raise exception 'The day of the list lies in the future'; end if;
  if jsonb_typeof(v_rows) is distinct from 'array' or jsonb_array_length(v_rows) = 0 then raise exception 'The list has no rows'; end if;
  if jsonb_array_length(v_rows) > 5000 then raise exception 'A list has 5000 rows at most'; end if;
  if exists (select 1 from jsonb_array_elements(v_rows) r where nullif(trim(r ->> 'place_code'), '') is null) then raise exception 'Every row needs the code of its place'; end if;
  perform pg_advisory_xact_lock(hashtextextended('office list ' || v_country, 0));
  if exists (select 1 from md.office_list l where l.country = v_country and l.status = 'PROPOSED') then raise exception 'A list of this country waits for its approval already'; end if;
  v_digest := encode(sha256(convert_to((select string_agg(r::text, chr(10) order by r ->> 'place_code', r::text) from jsonb_array_elements(v_rows) r), 'UTF8')), 'hex');
  if exists (select 1 from md.office_list l where l.country = v_country and l.status = 'APPROVED' and l.digest = v_digest) then raise exception 'This is the list that counts already'; end if;
  insert into md.office_list (country, version, authority, title, url, paper_ref, published_on, file_name, digest, note)
    values (v_country, 1 + coalesce((select max(l.version) from md.office_list l where l.country = v_country), 0), trim(p ->> 'authority'), trim(p ->> 'title'), nullif(trim(p ->> 'url'), ''), nullif(trim(p ->> 'paper_ref'), ''), v_day, left(nullif(trim(p ->> 'file_name'), ''), 200), v_digest, left(nullif(trim(p ->> 'note'), ''), 1000)) returning id into v_id;
  insert into md.office_list_row (list_id, nr, place_code, name, office_code, office_type, import_filing, export_filing, loading, discharge)
    select v_id, r.nr, left(upper(regexp_replace(r.v ->> 'place_code', '\s', '', 'g')), 20), left(nullif(trim(r.v ->> 'name'), ''), 200), left(nullif(upper(trim(r.v ->> 'office_code')), ''), 40), left(nullif(trim(r.v ->> 'office_type'), ''), 100),
      (r.v ->> 'import_filing')::boolean, (r.v ->> 'export_filing')::boolean, (r.v ->> 'loading')::boolean, (r.v ->> 'discharge')::boolean from jsonb_array_elements(v_rows) with ordinality r (v, nr);
  get diagnostics v_n = row_count;
  if not exists (select 1 from md.fn_office_rows(v_id) x where x.state in ('NEW', 'CHANGED', 'SAME')) then raise exception 'No row of this list names a known place and says what it may do'; end if;
  return v_id;
end $$;

create function public.fn_office_list_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare l md.office_list; v_do text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 1000);
begin
  if not public.is_platform_admin() then raise exception 'Only a portal admin can decide on a list of customs offices: it counts for every organization' using errcode = '42501'; end if;
  select * into l from md.office_list x where x.id = (p ->> 'id')::uuid for update;
  if l.id is null then raise exception 'List not found'; end if;
  if v_do in ('REFUSE', 'TAKE_BACK') and v_note is null then raise exception 'Enter the reason'; end if;
  if v_do = 'APPROVE' and l.status = 'PROPOSED' then
    if l.created_by = auth.uid() then raise exception 'Another person has to approve this: you brought it in'; end if;
    update md.office_list set status = 'REPLACED' where country = l.country and status = 'APPROVED';
    update md.office_list_row r set was = x.now_is || jsonb_build_object('source_ref', (select u.source_ref from md.unl u where u.unl_code = x.place_code)) from md.fn_office_rows(l.id) x where r.list_id = l.id and x.nr = r.nr and x.state in ('NEW', 'CHANGED');
    update md.unl u set customs_office_code = coalesce(x.becomes ->> 'office_code', u.customs_office_code), customs_office_type = coalesce(x.becomes ->> 'office_type', u.customs_office_type), customs_office = coalesce((x.becomes ->> 'office')::boolean, u.customs_office),
      import_filing = coalesce((x.becomes ->> 'import_filing')::boolean, u.import_filing), export_filing = coalesce((x.becomes ->> 'export_filing')::boolean, u.export_filing), loading = coalesce((x.becomes ->> 'loading')::boolean, u.loading), discharge = coalesce((x.becomes ->> 'discharge')::boolean, u.discharge),
      source_ref = left(l.title || ' · ' || l.published_on, 300) from md.fn_office_rows(l.id) x where x.place_code = u.unl_code and x.state in ('NEW', 'CHANGED');
    update md.office_list set status = 'APPROVED', decided_by = auth.uid(), decided_at = now(), decided_why = v_note where id = l.id;
  elsif v_do = 'REFUSE' and l.status = 'PROPOSED' then
    update md.office_list set status = 'REFUSED', decided_by = auth.uid(), decided_at = now(), decided_why = v_note where id = l.id;
  elsif v_do = 'TAKE_BACK' and l.status = 'APPROVED' then
    -- a place that somebody changed since then keeps what it has now
    update md.unl u set customs_office_code = r.was ->> 'office_code', customs_office_type = r.was ->> 'office_type', customs_office = (r.was ->> 'office')::boolean, import_filing = (r.was ->> 'import_filing')::boolean, export_filing = (r.was ->> 'export_filing')::boolean,
      loading = (r.was ->> 'loading')::boolean, discharge = (r.was ->> 'discharge')::boolean, source_ref = r.was ->> 'source_ref'
      from md.office_list_row r join md.fn_office_rows(l.id) x on x.nr = r.nr where r.list_id = l.id and r.was is not null and x.state = 'SAME' and u.unl_code = r.place_code;
    update md.office_list set status = 'TAKEN_BACK', decided_by = auth.uid(), decided_at = now(), decided_why = v_note where id = l.id;
  else raise exception 'This does not fit the state of the list'; end if;
end $$;

-- the lists of a country, the rows of one, and what no list says yet
create function public.fn_office_lists(p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_country text := upper(coalesce(nullif(trim(p ->> 'country'), ''), 'EG')); v_list uuid := nullif(p ->> 'list', '')::uuid;
begin
  perform public.fn_need_module('CST');
  if not public.is_platform_admin() and not coalesce(public.fn_is_manager(), false) then raise exception 'Only a manager can open this' using errcode = '42501'; end if;
  return jsonb_build_object('country', v_country, 'me', auth.uid(), 'decides', public.is_platform_admin(),
    'countries', (select jsonb_agg(jsonb_build_object('code', c.cnt_code, 'name', c.cnt_name) order by c.cnt_name) from md.cnt c where c.cnt_code = v_country or exists (select 1 from md.unl u where u.cnt_code = c.cnt_code)),
    'lists', coalesce((select jsonb_agg(to_jsonb(l) - 'digest' || jsonb_build_object('mine', l.created_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = l.created_by), 'decider', (select u.full_name from public.users u where u.id = l.decided_by), 'states', (select coalesce(jsonb_object_agg(s.state, s.n), '{}') from (select x.state, count(*) as n from md.fn_office_rows(l.id) x group by 1) s)) order by l.version desc) from md.office_list l where l.country = v_country), '[]'),
    'rows', case when v_list is null then '[]' else coalesce((select jsonb_agg(to_jsonb(r) - 'list_id' || jsonb_build_object('state', x.state, 'now_is', x.now_is, 'known_as', (select u.unl_name from md.unl u where u.unl_code = r.place_code)) order by r.nr) from md.office_list_row r join md.fn_office_rows(v_list) x on x.nr = r.nr where r.list_id = v_list), '[]') end,
    -- places where goods can pass and nobody has said what they may do; such a use stays blocked until a list or a paper says yes
    'gaps', (select jsonb_build_object('places', count(*), 'import_filing', count(*) filter (where g.import_filing is null), 'export_filing', count(*) filter (where g.export_filing is null), 'loading', count(*) filter (where g.loading is null), 'discharge', count(*) filter (where g.discharge is null),
        'rows', coalesce((jsonb_agg(jsonb_build_object('code', g.unl_code, 'name', g.unl_name, 'used', g.used, 'import_filing', g.import_filing, 'export_filing', g.export_filing, 'loading', g.loading, 'discharge', g.discharge, 'not_in_list', g.gone) order by g.used desc, g.unl_name) filter (where g.rank <= 500 and (num_nulls(g.import_filing, g.export_filing, g.loading, g.discharge) > 0 or g.gone))), '[]'))
      from (select u.unl_code, u.unl_name, u.import_filing, u.export_filing, u.loading, u.discharge, n.used, row_number() over (order by n.used desc, u.unl_name) as rank,
          exists (select 1 from md.office_list l where l.country = v_country and l.status = 'APPROVED' and u.customs_office and not exists (select 1 from md.office_list_row r where r.list_id = l.id and r.place_code = u.unl_code)) as gone
        from md.unl u cross join lateral (select count(*) as used from cst.declaration d where d.tenant_id = public.current_tenant_id() and u.unl_code in (d.customs_office, d.loading_place, d.discharge_place)) n
        where u.cnt_code = v_country and coalesce(u.active, true) and (u.seaport or u.airport or u.dryport or u.cross_border or u.customs_office or n.used > 0)) g));
end $$;

revoke all on function md.fn_office_rows(uuid) from public, anon, authenticated;
revoke all on function public.fn_office_list_save(jsonb), public.fn_office_list_step(jsonb), public.fn_office_lists(jsonb) from public, anon;
grant execute on function public.fn_office_list_save(jsonb), public.fn_office_list_step(jsonb), public.fn_office_lists(jsonb) to authenticated;
select public.fn_app_change_note('Customs', 'The page CUSTOMS OFFICES (/customs/offices) takes in a published list of customs offices and ports as a file, with its source and its day. It shows what is new and what changes, a portal admin who did not bring it in approves it, and it can be taken back. The page also shows for which places nobody has said yet whether goods can be filed, loaded or discharged there; these stay blocked.');
