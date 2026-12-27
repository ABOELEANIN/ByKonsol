-- The names of ports, airports and border posts in the language of the reader on every screen and report, not only on My MAP.
-- public.fn_shown_texts answers with md.place_name; a name nobody asked for before waits there for the job "place-names".
create index if not exists ix_place_name_en on md.place_name (en);
create index if not exists ix_unl_name on md.unl (unl_name);

-- Names of places among these texts start to wait: at most 300 a day from here, within the 1,000 a day of My MAP.
create or replace function md.fn_places_shown(p_texts text[]) returns integer
language plpgsql security definer set search_path to 'pg_temp'
as $$
declare room int; n int;
begin
  if not exists (select 1 from md.unl u where u.unl_name = any (p_texts)
                   and not exists (select 1 from md.place_name p where p.en = u.unl_name)) then return 0; end if;
  select least(300, 1000 - count(*)) into room from md.place_name p where p.created_at > now() - interval '1 day';
  if room <= 0 then return 0; end if;
  insert into md.place_name (cnt_code, en)
    select x.cnt_code, x.unl_name from (
      -- the same name in several countries: the port that matters most
      select distinct on (u.unl_name) u.cnt_code, u.unl_name from md.unl u
       where u.unl_name = any (p_texts) and coalesce(u.active, true) and u.cnt_code ~ '^[A-Z]{2}$' and length(u.unl_name) <= 200
         and not exists (select 1 from md.place_name p where p.en = u.unl_name)
       order by u.unl_name, u.cnt_code <> 'EG', u.map_rank nulls last, u.seaport desc nulls last, u.unl_code) x
     limit room
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function md.fn_places_shown(text[]) from public;

create or replace function public.fn_shown_texts(p_texts text[], p_lang text) returns table(t text, v text)
language plpgsql volatile security definer set search_path to 'public', 'pg_temp'
as $$
declare l text := split_part(lower(p_lang), '-', 1); me uuid; asked text[] := p_texts[1:300];
begin
  if (select auth.uid()) is null or l not in ('en','ar','tr','fr','es','zh','de','hi','pt','ja','ru','ko') then return; end if;
  me := public.current_tenant_id();
  if l <> 'en' then perform md.fn_places_shown((select array_agg(distinct btrim(u)) from unnest(asked) u where length(u) <= 200)); end if;
  return query
    select a.x, coalesce(r.v, g.v, p.v) from (select distinct u x, md5(regexp_replace(lower(btrim(u)), '\s+', ' ', 'g')) k from unnest(asked) u where length(u) <= 4000) a
      left join lateral (select to_jsonb(c) ->> l v from public.record_texts c where c.k = a.k and c.state = 'done'
                          order by c.gone_at is null desc, c.tenant_id is not distinct from me desc, c.updated_at desc limit 1) r on true
      left join lateral (select goods_services.names(i.organization_uid, i.item_code, i.name_i18n) ->> (case l when 'zh' then 'zh-CN' else l end) v from goods_services.goods_services i
                          where r.v is null and md5(regexp_replace(lower(btrim(i.description)), '\s+', ' ', 'g')) = a.k limit 1) g on true
      left join lateral (select to_jsonb(n) ->> (case l when 'zh' then 'zh_cn' else l end) v from md.place_name n
                          where r.v is null and g.v is null and n.en = btrim(a.x) and n.ar is not null order by n.cnt_code <> 'EG', n.created_at limit 1) p on true
     where coalesce(r.v, g.v, p.v) is not null and coalesce(r.v, g.v, p.v) <> a.x;
end $$;
