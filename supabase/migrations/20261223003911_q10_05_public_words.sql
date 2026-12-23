-- The sign-in and public pages need the translated words of the interface. Names that people typed are for signed-in people only.
-- The app asks with the person's own key since the same change; older open pages show such a name in its original language.
create or replace function public.fn_name_translations()
 returns table(en text, ar text, tr text, fr text, es text, zh_cn text)
 language sql stable security definer set search_path to 'public'
as $$
  select en, ar, tr, fr, es, zh_cn from public.name_translations
  where coalesce(ar,tr,fr,es,zh_cn) is not null and (kind <> 'dict' or edited_at is not null)
    and (kind <> 'name' or (select auth.role()) is distinct from 'anon')
$$;

create or replace function public.fn_name_translations_x()
 returns table(en text, ar text, tr text, fr text, es text, zh_cn text, de text, hi text, pt text, ja text, ru text, ko text)
 language sql stable security definer set search_path to 'public'
as $$
  select en,
    case when kind = 'dict' and edited_at is null then null else ar end,
    case when kind = 'dict' and edited_at is null then null else tr end,
    case when kind = 'dict' and edited_at is null then null else fr end,
    case when kind = 'dict' and edited_at is null then null else es end,
    case when kind = 'dict' and edited_at is null then null else zh_cn end,
    de, hi, pt, ja, ru, ko
  from public.name_translations
  where num_nonnulls(ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko) > 0
    and (kind <> 'name' or (select auth.role()) is distinct from 'anon')
$$;
