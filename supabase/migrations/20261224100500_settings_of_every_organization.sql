-- The Portal Super Admin sees every card of the Settings page and changes it for the organization picked there: how orders are
-- entered (public.organization_order_settings), compliance modules, document settings and mail
-- (public.organization_module_settings). A Logistics Manager still changes only the own organization.
set local lock_timeout = '3s';

create or replace function public.fn_order_entry_can_edit(p_company uuid) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select p_company is not null and (
    coalesce(public.me_role() = 'logistics_manager' and p_company = public.current_tenant_id()
             and public.fn_acting_internal_user() is null, false)
    -- only an organization that uses the portal has settings
    or (coalesce(public.is_super_admin(), false)
        and exists (select 1 from core.organizations o join core.org_role r on r.org_uid = o.org_uid
                     where o.organization_id = p_company and r.role in ('PLT', 'PCL') and r.active)))
$function$;

-- The three functions that save get p_company (empty = the own organization). The old ones go: two of the same name would leave
-- the data API unable to choose.
drop function public.fn_order_entry_save(text, text);
create function public.fn_order_entry_save(p_po text, p_so text, p_company uuid default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare v_co uuid := coalesce(p_company, public.current_tenant_id());
begin
  if not public.fn_order_entry_can_edit(v_co) then
    raise exception 'Only the Logistics Manager of this organization can change how orders are entered';
  end if;
  if upper(coalesce(p_po,'')) not in ('MANUAL','SOURCE','BOTH') or upper(coalesce(p_so,'')) not in ('MANUAL','SOURCE','BOTH') then
    raise exception 'Choose manual entry, read from a source, or both';
  end if;
  insert into public.organization_order_settings(organization_id, po_mode, so_mode, updated_at, updated_by)
  values (v_co, upper(p_po), upper(p_so), now(), auth.uid())
  on conflict (organization_id) do update set po_mode = excluded.po_mode, so_mode = excluded.so_mode, updated_at = now(), updated_by = auth.uid();
  return public.fn_order_entry_get(v_co);
end $function$;

drop function public.fn_module_save(text, boolean);
create function public.fn_module_save(p_code text, p_on boolean, p_company uuid default null) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare v_co uuid := coalesce(p_company, public.current_tenant_id()); v_code text := upper(coalesce(p_code,''));
begin
  if not public.fn_order_entry_can_edit(v_co) then
    raise exception 'Only the Logistics Manager of this organization can switch modules on or off';
  end if;
  if not exists (select 1 from public.modules where code::text = v_code and family::text = 'COMPLIANCE') then
    raise exception 'Unknown compliance module %', v_code;
  end if;
  if p_on and v_code <> 'CST' and not public.fn_module_on(v_co, 'CST') then
    raise exception 'Switch on Customs first: the other compliance modules are built on it';
  end if;
  insert into public.organization_module_settings(organization_id, module_code, enabled, updated_at, updated_by)
  values (v_co, v_code::public.module_code, p_on, now(), auth.uid())
  on conflict (organization_id, module_code) do update set enabled = excluded.enabled, updated_at = now(), updated_by = auth.uid();
  if v_code = 'CST' and not p_on then
    update public.organization_module_settings s set enabled = false, updated_at = now(), updated_by = auth.uid()
    from public.modules m where m.code = s.module_code and m.family::text = 'COMPLIANCE'
      and s.organization_id = v_co and s.enabled;
  end if;
  return public.fn_modules_get(v_co);
end $function$;

drop function public.fn_feature_save(text, boolean);
create function public.fn_feature_save(p_code text, p_on boolean, p_company uuid default null) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare v_co uuid := coalesce(p_company, public.current_tenant_id()); v_code text := upper(coalesce(p_code,''));
begin
  if not public.fn_order_entry_can_edit(v_co) then
    raise exception 'Only the Logistics Manager of this organization can switch this on or off';
  end if;
  if v_code not in ('DOC','MAIL','MAIL_P','MAIL_S','MAIL_W','MAIL_C') then
    raise exception 'Unknown setting %', v_code;
  end if;
  if p_on is null then raise exception 'On or off is missing'; end if;
  insert into public.organization_module_settings(organization_id, module_code, enabled, updated_at, updated_by)
  values (v_co, v_code::public.module_code, p_on, now(), auth.uid())
  on conflict (organization_id, module_code) do update set enabled = excluded.enabled, updated_at = now(), updated_by = auth.uid();
  return public.fn_features_get(v_co);
end $function$;

revoke all on function public.fn_order_entry_save(text, text, uuid), public.fn_module_save(text, boolean, uuid),
  public.fn_feature_save(text, boolean, uuid) from public, anon;
grant execute on function public.fn_order_entry_save(text, text, uuid), public.fn_module_save(text, boolean, uuid),
  public.fn_feature_save(text, boolean, uuid) to authenticated, service_role;

insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.* from (values
  ('Order entry, compliance, document settings and mail are shown and changed for this organization.', 'dict', 'settings24',
   'Auftragserfassung, Compliance, Dokumenteinstellungen und E-Mail werden für diese Organisation angezeigt und geändert.',
   'ऑर्डर प्रविष्टि, अनुपालन, दस्तावेज़ सेटिंग्स और मेल इस संगठन के लिए दिखाए और बदले जाते हैं।',
   'O registo de encomendas, a conformidade, as definições de documentos e o correio são mostrados e alterados para esta organização.',
   '注文入力、コンプライアンス、書類設定、メールは、この組織のものが表示・変更されます。',
   'Ввод заказов, соответствие требованиям, настройки документов и почта показаны и изменяются для этой организации.',
   '주문 입력, 컴플라이언스, 문서 설정 및 메일은 이 조직의 것으로 표시되고 변경됩니다.')
) v (en, kind, source, de, hi, pt, ja, ru, ko)
on conflict do nothing;

select public.fn_app_change_note('Settings', 'The Portal Super Admin now sees every card of the page /settings: also ORDER ENTRY, COMPLIANCE, DOCUMENT SETTINGS and MAIL, which only a Logistics Manager saw before. The filter ORGANIZATION above these cards picks whose settings are shown and changed: ByKonsol or a Portal Customer. A Logistics Manager still sees and changes only the own organization.');
