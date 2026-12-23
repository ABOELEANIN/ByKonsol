-- Whose ID card or passport is this? Managers and directors get the name only for people of their own organizations. For
-- anybody else the answer is "somebody else": the number is in use. Portal Admins and the server keep seeing the name.
-- Used when a login is made (src/app/api/admin/logins) and by public.fn_user_update when a person's ID is changed.
set local lock_timeout = '3s';

create or replace function public.fn_person_id_owner(p_country text, p_national_id text, p_passport text, p_except_user uuid default null)
 returns text
 language sql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
  with me as (
    select coalesce(auth.role() = 'service_role', false) or public.is_platform_admin() as sees_all,
      coalesce(public.me_role() in ('super_admin', 'portal_admin', 'logistics_director', 'logistics_manager'), false) as may_ask,
      array_append(coalesce(public.fn_director_companies(), '{}'), public.current_tenant_id()) as mine
  ), holder as (
    select u.full_name, u.tenant_id as company_id, case when u.removed_at is not null then ', removed' else '' end as note, 1 as place
      from public.users u
     where u.id is distinct from p_except_user and upper(u.nationality) = upper(p_country)
       and (public.md_norm_tax(u.national_id) = public.md_norm_tax(p_national_id)
         or public.md_norm_tax(u.passport_number) = public.md_norm_tax(p_passport))
    union all
    select i.full_name, i.company_id, ', awaiting login', 2
      from public.portal_invites i
     where i.accepted_at is null and upper(i.nationality) = upper(p_country)
       and (public.md_norm_tax(i.national_id) = public.md_norm_tax(p_national_id)
         or public.md_norm_tax(i.passport_number) = public.md_norm_tax(p_passport))
  ), answer as (
    select h.*, coalesce(me.sees_all or h.company_id = any (me.mine), false) as named
      from holder h cross join me where me.sees_all or me.may_ask
  )
  select case when a.named then a.full_name || ' (' || coalesce(o.legal_name_en, o.legal_name_ar, '-') || a.note || ')' else 'somebody else' end
    from answer a left join core.organizations o on o.company_id = a.company_id
   order by a.named desc, a.place limit 1
$function$;
comment on function public.fn_person_id_owner(text, text, text, uuid) is
  'Who holds this ID card or passport number: the name inside the own organizations, otherwise only that it is in use; null: nobody';

-- The refusal that people read, in all 12 app languages
insert into public.name_translations (en, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko, source, kind, reviewed)
values ('This ID already belongs to somebody else', 'رقم الهوية هذا مسجّل لشخص آخر بالفعل', 'Bu kimlik numarası zaten başka birine ait', 'Cette pièce d’identité appartient déjà à quelqu’un d’autre', 'Este documento de identidad ya pertenece a otra persona', '该证件号码已属于其他人', 'Diese Ausweisnummer gehört bereits jemand anderem', 'यह पहचान संख्या पहले से किसी और की है', 'Este documento de identidade já pertence a outra pessoa', 'この身分証番号は既に別の人のものです', 'Этот номер документа уже принадлежит другому человеку', '이 신분증 번호는 이미 다른 사람의 것입니다',
  'person_id', 'dict', false)
on conflict do nothing;
