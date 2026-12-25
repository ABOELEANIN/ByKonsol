-- ITEM, BOM, EXTERNAL ORGANIZATION and LOCATION ENTRY SETTINGS (owner, 25 Dec 2026): as for orders, each organization chooses whether goods &
-- services (ITM), bills of material (BOM), external organizations (EXT) and locations (LOC) are entered by hand, read from a source
-- (a file), or both. The choice stands beside that of the orders in public.organization_order_settings. The screens hide what is switched off;
-- the functions that save refuse it too. New: the four functions that take the rows of a file.
-- Undo: put back the functions named in splice() below, drop the six new functions, then the four columns.
set local lock_timeout = '3s';
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), ''); -- some older functions have Windows line ends
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

alter table public.organization_order_settings
  add column item_mode text not null default 'BOTH' constraint organization_order_settings_item_mode_check check (item_mode in ('MANUAL', 'SOURCE', 'BOTH')),
  add column bom_mode text not null default 'BOTH' constraint organization_order_settings_bom_mode_check check (bom_mode in ('MANUAL', 'SOURCE', 'BOTH')),
  add column ext_mode text not null default 'BOTH' constraint organization_order_settings_ext_mode_check check (ext_mode in ('MANUAL', 'SOURCE', 'BOTH')),
  add column loc_mode text not null default 'BOTH' constraint organization_order_settings_loc_mode_check check (loc_mode in ('MANUAL', 'SOURCE', 'BOTH'));
comment on column public.organization_order_settings.item_mode is 'How goods & services are entered: MANUAL by hand, SOURCE from a file, BOTH';
comment on column public.organization_order_settings.bom_mode is 'How bills of material are entered: MANUAL by hand, SOURCE from a file, BOTH';
comment on column public.organization_order_settings.ext_mode is 'How external organizations are entered: MANUAL by hand, SOURCE from a file, BOTH';
comment on column public.organization_order_settings.loc_mode is 'How locations are entered: MANUAL by hand, SOURCE from a file, BOTH';

select pg_temp.splice('public.fn_order_entry_mode_of(uuid, text)', $a$case when p_kind = 'SO' then s.so_mode else s.po_mode end$a$,
  $b$case p_kind when 'SO' then s.so_mode when 'ITM' then s.item_mode when 'BOM' then s.bom_mode when 'EXT' then s.ext_mode when 'LOC' then s.loc_mode else s.po_mode end$b$);
select pg_temp.splice('public.fn_order_entry_get(uuid)', $a$'po_mode','BOTH','so_mode','BOTH','can_edit',false$a$,
  $b$'po_mode','BOTH','so_mode','BOTH','item_mode','BOTH','bom_mode','BOTH','ext_mode','BOTH','loc_mode','BOTH','can_edit',false$b$);
select pg_temp.splice('public.fn_order_entry_get(uuid)', $a$    'can_edit', public.fn_order_entry_can_edit(v_co));$a$,
  $b$    'item_mode', public.fn_order_entry_mode_of(v_co, 'ITM'),
    'bom_mode', public.fn_order_entry_mode_of(v_co, 'BOM'),
    'ext_mode', public.fn_order_entry_mode_of(v_co, 'EXT'),
    'loc_mode', public.fn_order_entry_mode_of(v_co, 'LOC'),
    'can_edit', public.fn_order_entry_can_edit(v_co));$b$);

create function public.fn_data_entry_save(p_kind text, p_mode text, p_company uuid default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_co uuid := coalesce(p_company, public.current_tenant_id()); v_mode text := upper(coalesce(p_mode, ''));
begin
  if not public.fn_order_entry_can_edit(v_co) then
    raise exception 'Only the Logistics Manager of this organization can change how data is entered';
  end if;
  if v_mode not in ('MANUAL', 'SOURCE', 'BOTH') then raise exception 'Choose manual entry, read from a source, or both'; end if;
  if coalesce(p_kind, '') not in ('ITM', 'BOM', 'EXT', 'LOC') then raise exception 'Unknown setting %', p_kind; end if;
  insert into public.organization_order_settings as s (organization_id, item_mode, bom_mode, ext_mode, loc_mode, updated_at, updated_by)
  values (v_co, case when p_kind = 'ITM' then v_mode else 'BOTH' end, case when p_kind = 'BOM' then v_mode else 'BOTH' end,
    case when p_kind = 'EXT' then v_mode else 'BOTH' end, case when p_kind = 'LOC' then v_mode else 'BOTH' end, now(), auth.uid())
  on conflict (organization_id) do update set item_mode = case when p_kind = 'ITM' then v_mode else s.item_mode end,
    bom_mode = case when p_kind = 'BOM' then v_mode else s.bom_mode end,
    ext_mode = case when p_kind = 'EXT' then v_mode else s.ext_mode end,
    loc_mode = case when p_kind = 'LOC' then v_mode else s.loc_mode end, updated_at = now(), updated_by = auth.uid();
  return public.fn_order_entry_get(v_co);
end $$;

-- The safety net behind the screens: p_via is 'source' for the rows of a file, else it is by hand. What comes along with something
-- else follows the setting of that: the external organization of an order (fn_save_orders), the service of a kind of cost.
create function public.fn_data_entry_check(p_company uuid, p_kind text, p_via text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_mode text := public.fn_order_entry_mode_of(p_company, p_kind); v_from text; v_what text;
begin
  if v_mode = 'BOTH' or v_mode = (case when p_via = 'source' then 'SOURCE' else 'MANUAL' end) then return; end if;
  get diagnostics v_from = pg_context;
  if v_from ~ 'function (public\.)?(fn_save_orders|fn_lcm_type_save)\(' then return; end if;
  v_what := case p_kind when 'BOM' then 'Bills of material' when 'EXT' then 'External organizations' when 'LOC' then 'Locations & sites' else 'Goods & services' end;
  raise exception '%', case when v_mode = 'SOURCE' then v_what || ' are read from a source only in this organization. Upload a file.'
    else v_what || ' are entered by hand only in this organization. Uploading is switched off in Settings.' end using errcode = '42501';
end $$;

select pg_temp.splice('public.fn_item_save(uuid, jsonb, boolean, jsonb)', $a$  if v_hs is not null and not exists$a$,
  $b$  perform public.fn_data_entry_check(core.tenant_of(v_co), 'ITM', p_item ->> 'via');
  if v_hs is not null and not exists$b$);
select pg_temp.splice('public.fn_order_item_create(text, uuid, jsonb)', $a$  if v_hs is not null and not exists$a$,
  $b$  perform public.fn_data_entry_check(core.tenant_of(v_co), 'ITM', null);
  if v_hs is not null and not exists$b$);
select pg_temp.splice('public.fn_recipe_save(uuid, jsonb)', $a$  select is_manufacturable into v_made$a$,
  $b$  perform public.fn_data_entry_check(core.tenant_of(v_co), 'BOM', p_recipe ->> 'via');
  select is_manufacturable into v_made$b$);
select pg_temp.splice('public.fn_recipe_new_version(uuid, bigint)', $a$  select * into r from goods_services.recipe$a$,
  $b$  perform public.fn_data_entry_check(core.tenant_of(v_co), 'BOM', null);
  select * into r from goods_services.recipe$b$);
select pg_temp.splice('public.fn_item_meta(uuid)', $a$    'types',  coalesce($a$, $b$    'entry_mode', public.fn_order_entry_mode_of(v_tenant, 'ITM'),
    'types',  coalesce($b$);
select pg_temp.splice('public.fn_bom_meta(uuid)', $a$    'kinds', jsonb_build_array($a$, $b$    'entry_mode', public.fn_order_entry_mode_of(v_tenant, 'BOM'),
    'kinds', jsonb_build_array($b$);

select pg_temp.splice('public.fn_pv2_save_partner(jsonb)', $a$  if not is_platform_admin() and exists$a$,
  $b$  perform public.fn_data_entry_check(v_t, 'EXT', p->>'via');
  if not is_platform_admin() and exists$b$);
select pg_temp.splice('public.fn_director_partner_add(uuid[], jsonb)', $a$      if c = v_org then$a$,
  $b$      perform public.fn_data_entry_check(c, 'EXT', null);
      if c = v_org then$b$);
select pg_temp.splice('public.fn_request_stakeholder(text, text, text, text, text, text, uuid)', $a$  v_mgr := is_platform_admin() or$a$,
  $b$  perform public.fn_data_entry_check(v_company, 'EXT', null);
  v_mgr := is_platform_admin() or$b$);
select pg_temp.splice('public.fn_director_location_add(uuid[], jsonb)', $a$      if exists (select 1 from mdx_rows$a$,
  $b$      perform public.fn_data_entry_check(c, 'LOC', null);
      if exists (select 1 from mdx_rows$b$);
-- runs with the rights of the person, who may read the choice of the own organization
select pg_temp.splice('public.mdx_upsert_row(jsonb)', $a$'The key is empty'; end if;$a$, $b$'The key is empty'; end if;
  if exists (select 1 from public.mdx_tables where id = (p_row->>'table_id')::uuid and code = 'LOC') then
    declare v_mode text := public.fn_order_entry_get((p_row->>'tenant_id')::uuid)->>'loc_mode'; begin
      if v_mode = 'SOURCE' and p_row->>'via' is distinct from 'source' then
        raise exception 'Locations & sites are read from a source only in this organization. Upload a file.' using errcode = '42501';
      elsif v_mode = 'MANUAL' and p_row->>'via' = 'source' then
        raise exception 'Locations & sites are entered by hand only in this organization. Uploading is switched off in Settings.' using errcode = '42501';
      end if;
    end;
  end if;$b$);

-- The rows of a file. Each one is saved or refused by itself, and the answer says which. What a row leaves out stays as it is.
create function public.fn_items_import(p_tenant uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path to 'goods_services', 'core', 'public', 'pg_temp' as $$
declare v_co text := goods_services.screen_company(p_tenant); e jsonb; v_code text; cur goods_services.goods_services; res jsonb := '[]';
begin
  if v_co is null or not goods_services.can_write(v_co) then
    raise exception 'You can view goods & services but not change them' using errcode = '42501';
  end if;
  perform public.fn_data_entry_check(core.tenant_of(v_co), 'ITM', 'source');
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 200 then raise exception 'Send up to 200 rows at a time'; end if;
  perform goods_services.ensure_item_types(v_co);
  for e in select jsonb_strip_nulls(x) || '{"via": "source"}' from jsonb_array_elements(p_items) x loop
    v_code := upper(btrim(coalesce(e ->> 'item_code', '')));
    begin
      if e ? 'type_code' and not exists (select 1 from goods_services.goods_services_type where organization_uid = v_co and type_code = e ->> 'type_code') then
        raise exception 'Type % is not one of your goods & services types', e ->> 'type_code';
      end if;
      if e ? 'base_uom' and not exists (select 1 from goods_services.uom where uom_code = e ->> 'base_uom') then
        raise exception 'Unit % is not in the list of units', e ->> 'base_uom';
      end if;
      select * into cur from goods_services.goods_services where organization_uid = v_co and item_code = v_code;
      if not found then
        perform public.fn_item_save(p_tenant, e - 'status', true);
        res := res || jsonb_build_object('code', v_code, 'done', 'ADDED');
      else
        if cur.status <> 'DRAFT' and (coalesce(e ->> 'type_code', cur.type_code) <> cur.type_code or coalesce(e ->> 'base_uom', cur.base_uom) <> cur.base_uom) then
          raise exception 'The type and unit of goods in use are not changed (type %, unit %)', cur.type_code, cur.base_uom;
        end if;
        perform public.fn_item_save(p_tenant, to_jsonb(cur) || jsonb_build_object('description_ar', cur.name_i18n ->> 'ar') || (e - 'status')
          || jsonb_build_object('attrs', coalesce(cur.attrs, '{}') || coalesce(e -> 'attrs', '{}')));
        res := res || jsonb_build_object('code', v_code, 'done', 'UPDATED');
      end if;
    exception when others then
      res := res || jsonb_build_object('code', v_code, 'error', sqlerrm);
    end;
  end loop;
  return res;
end $$;

-- An approved bill of material is never changed: a file makes its next version, or takes the place of the draft there is.
create function public.fn_recipes_import(p_tenant uuid, p_recipes jsonb, p_approve boolean default false) returns jsonb
language plpgsql security definer set search_path to 'goods_services', 'core', 'public', 'pg_temp' as $$
declare v_co text := goods_services.screen_company(p_tenant); e jsonb; v_code text; v_draft bigint; v_id bigint; v_new jsonb; res jsonb := '[]';
begin
  if v_co is null or not goods_services.can_write(v_co) then
    raise exception 'You can view bills of material but not change them' using errcode = '42501';
  end if;
  perform public.fn_data_entry_check(core.tenant_of(v_co), 'BOM', 'source');
  if jsonb_typeof(p_recipes) is distinct from 'array' or jsonb_array_length(p_recipes) > 100 then raise exception 'Send up to 100 bills of material at a time'; end if;
  for e in select jsonb_strip_nulls(x) from jsonb_array_elements(p_recipes) x loop
    v_code := upper(btrim(coalesce(e ->> 'item_code', '')));
    begin
      select recipe_id into v_draft from goods_services.recipe
       where organization_uid = v_co and item_code = v_code and site_code is null and status = 'DRAFT'
         and alternative = coalesce(nullif(e ->> 'alternative', '')::smallint, 1)
       order by version desc limit 1;
      v_new := public.fn_recipe_save(p_tenant, e || jsonb_build_object('recipe_id', v_draft, 'via', 'source'));
      v_id := (v_new ->> 'recipe_id')::bigint;
      if p_approve then perform public.fn_recipe_status(p_tenant, v_id, 'APPROVE'); end if;
      res := res || jsonb_build_object('code', v_code, 'done', case when p_approve then 'APPROVED' else 'DRAFT' end, 'version', v_new -> 'version');
    exception when others then
      res := res || jsonb_build_object('code', v_code, 'error', sqlerrm);
    end;
  end loop;
  return res;
end $$;

-- An organization of the list is found by its own code, by its tax ID and country, or without a tax ID by its name and country.
create function public.fn_external_organizations_import(p_tenant uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_t uuid := public.fn_pv2_tenant(p_tenant); e jsonb; v_rel uuid; v_org uuid; v_tax text; v_cnt text; res jsonb := '[]';
begin
  if not public.fn_has_perm('partners.edit') then raise exception 'You can view external organizations but not change them' using errcode = '42501'; end if;
  if p_tenant is not null and p_tenant is distinct from v_t then raise exception 'You can only add external organizations for your own organization' using errcode = '42501'; end if;
  perform public.fn_data_entry_check(v_t, 'EXT', 'source');
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 200 then raise exception 'Send up to 200 rows at a time'; end if;
  for e in select jsonb_strip_nulls(x) || jsonb_build_object('via', 'source', 'tenant_id', v_t) from jsonb_array_elements(p_rows) x loop
    v_tax := public.md_norm_tax(e ->> 'tax'); v_cnt := upper(nullif(btrim(e ->> 'country'), '')); v_rel := null;
    begin
      if exists (select 1 from jsonb_array_elements_text(coalesce(e -> 'roles', '[]')) x where x not in (select code from role_types)) then
        raise exception 'Unknown external organization type';
      end if;
      select r.id, r.partner_org_id into v_rel, v_org from partner_relationships r join core.organizations o on o.organization_id = r.partner_org_id
       where r.tenant_id = v_t and case
         when nullif(btrim(e ->> 'partner_code'), '') is not null and exists (select 1 from partner_relationships c where c.tenant_id = v_t and c.partner_code = btrim(e ->> 'partner_code'))
           then r.partner_code = btrim(e ->> 'partner_code')
         when v_tax is not null then r.partner_org_id in (select x from core.orgs_by_tax(v_cnt, v_tax) x)
         else lower(btrim(o.legal_name_en)) = lower(btrim(e ->> 'name')) and o.country_code::text = v_cnt end
       limit 1;
      if v_rel is null then
        if v_cnt is null then raise exception 'Country is required'; end if;
        if jsonb_array_length(coalesce(e -> 'roles', '[]')) = 0 then raise exception 'Choose an external organization type'; end if;
        v_rel := public.fn_pv2_save_partner(e - 'rel_id' - 'is_active');
        res := res || jsonb_build_object('code', (select partner_code from partner_relationships where id = v_rel), 'done', 'ADDED');
      else
        -- a code that is there must not carry the tax ID of somebody else
        if v_tax is not null and exists (select 1 from core.orgs_by_tax(coalesce(v_cnt, (select country_code::text from core.organizations where organization_id = v_org)), v_tax) x where x <> v_org) then
          raise exception 'Another organization has the tax ID %', e ->> 'tax';
        end if;
        perform public.fn_pv2_save_partner((e - 'is_active') || jsonb_build_object('rel_id', v_rel));
        res := res || jsonb_build_object('code', (select partner_code from partner_relationships where id = v_rel), 'done', 'UPDATED');
      end if;
    exception when others then
      res := res || jsonb_build_object('code', coalesce(e ->> 'partner_code', e ->> 'name'), 'error', sqlerrm);
    end;
  end loop;
  return res;
end $$;

-- Locations keep the rules of Master Data: this runs with the rights of the person.
create function public.fn_locations_import(p_tenant uuid, p_rows jsonb) returns jsonb
language plpgsql set search_path to 'public', 'pg_temp' as $$
declare v_t uuid := coalesce(p_tenant, public.current_tenant_id()); e jsonb; v_code text; v_old jsonb; res jsonb := '[]';
  v_tab uuid := (select id from public.mdx_tables where code = 'LOC' and tenant_id is null limit 1);
begin
  if public.fn_order_entry_get(v_t) ->> 'loc_mode' = 'MANUAL' then
    raise exception 'Locations & sites are entered by hand only in this organization. Uploading is switched off in Settings.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 200 then raise exception 'Send up to 200 rows at a time'; end if;
  for e in select jsonb_strip_nulls(x) from jsonb_array_elements(p_rows) x loop
    v_code := upper(btrim(coalesce(e ->> 'LOC_CODE', ''))); v_old := null;
    begin
      if v_code !~ '^[A-Z0-9][A-Z0-9._/-]{0,39}$' then raise exception 'Location code: capital letters, digits and . _ / - only'; end if;
      select r.data into v_old from public.mdx_rows r where r.table_id = v_tab and r.tenant_id = v_t and r.row_key = v_code;
      if coalesce(btrim(e ->> 'LOC_NAME'), v_old ->> 'LOC_NAME', '') = '' then raise exception 'Name is required'; end if;
      if e ? 'CNT_CODE' and not exists (select 1 from public.countries where code = e ->> 'CNT_CODE') then raise exception 'Unknown country %', e ->> 'CNT_CODE'; end if;
      perform public.mdx_upsert_row(jsonb_build_object('table_id', v_tab, 'tenant_id', v_t, 'row_key', v_code, 'via', 'source',
        'data', coalesce(v_old, '{"ACTIVE": "Y"}') || e || jsonb_build_object('LOC_CODE', v_code)));
      res := res || jsonb_build_object('code', v_code, 'done', case when v_old is null then 'ADDED' else 'UPDATED' end);
    exception when others then
      res := res || jsonb_build_object('code', v_code, 'error', sqlerrm);
    end;
  end loop;
  return res;
end $$;

revoke all on function public.fn_data_entry_check(uuid, text, text), public.fn_data_entry_save(text, text, uuid),
  public.fn_items_import(uuid, jsonb), public.fn_recipes_import(uuid, jsonb, boolean), public.fn_external_organizations_import(uuid, jsonb),
  public.fn_locations_import(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.fn_data_entry_check(uuid, text, text) to service_role;
grant execute on function public.fn_data_entry_save(text, text, uuid), public.fn_items_import(uuid, jsonb),
  public.fn_recipes_import(uuid, jsonb, boolean), public.fn_external_organizations_import(uuid, jsonb),
  public.fn_locations_import(uuid, jsonb) to authenticated, service_role;

-- The new texts of the screens in the six languages that are kept here; the other five are in the app.
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko) select v.* from (values
  ('How goods & services are entered in this organization.', 'dict', 'dict', 'Wie Waren und Dienstleistungen in dieser Organisation erfasst werden.', 'इस संगठन में वस्तुएँ और सेवाएँ: दर्ज करने का तरीका।', 'Como os bens e serviços são registados nesta organização.', 'この組織での商品・サービスの入力方法です。', 'Как в этой организации вводятся товары и услуги.', '이 조직에서 상품 및 서비스를 입력하는 방식입니다.'),
  ('Users can add and edit goods & services by hand.', 'dict', 'dict', 'Benutzer können Waren und Dienstleistungen von Hand hinzufügen und bearbeiten.', 'उपयोगकर्ता वस्तुएँ और सेवाएँ हाथ से जोड़ और संपादित कर सकते हैं।', 'Os utilizadores podem adicionar e editar bens e serviços à mão.', 'ユーザーは商品・サービスを手で追加・編集できます。', 'Пользователи могут добавлять и изменять товары и услуги вручную.', '사용자가 상품 및 서비스를 직접 추가하고 편집할 수 있습니다.'),
  ('Users can upload goods & services from a filled form (Excel or CSV).', 'dict', 'dict', 'Benutzer können Waren und Dienstleistungen aus einem ausgefüllten Formular (Excel oder CSV) hochladen.', 'उपयोगकर्ता भरे हुए फ़ॉर्म (Excel या CSV) से वस्तुएँ और सेवाएँ अपलोड कर सकते हैं।', 'Os utilizadores podem carregar bens e serviços a partir de um formulário preenchido (Excel ou CSV).', 'ユーザーは記入済みのフォーム（Excel または CSV）から商品・サービスをアップロードできます。', 'Пользователи могут загружать товары и услуги из заполненной формы (Excel или CSV).', '사용자가 작성한 양식(Excel 또는 CSV)에서 상품 및 서비스를 업로드할 수 있습니다.'),
  ('Goods & services are entered by hand only. Uploading is switched off in Settings.', 'dict', 'dict', 'Waren und Dienstleistungen werden nur von Hand erfasst. Der Upload ist in den Einstellungen ausgeschaltet.', 'वस्तुएँ और सेवाएँ: केवल हाथ से प्रविष्टि। सेटिंग में अपलोड बंद है।', 'Os bens e serviços são introduzidos apenas à mão. O carregamento está desligado nas Definições.', '商品・サービスは手入力のみです。アップロードは設定でオフになっています。', 'Товары и услуги вводятся только вручную. Загрузка отключена в настройках.', '상품 및 서비스는 직접 입력만 가능합니다. 업로드는 설정에서 꺼져 있습니다.'),
  ('Goods & services are read from a source only. Adding and editing by hand is switched off in Settings.', 'dict', 'dict', 'Waren und Dienstleistungen werden nur aus einer Quelle gelesen. Hinzufügen und Bearbeiten von Hand ist in den Einstellungen ausgeschaltet.', 'वस्तुएँ और सेवाएँ: केवल किसी स्रोत से पढ़ना। सेटिंग में हाथ से जोड़ना और संपादित करना बंद है।', 'Os bens e serviços são lidos apenas de uma fonte. Adicionar e editar à mão está desligado nas Definições.', '商品・サービスはソースからのみ読み込まれます。手での追加・編集は設定でオフになっています。', 'Товары и услуги читаются только из источника. Добавление и изменение вручную отключены в настройках.', '상품 및 서비스는 소스에서만 읽어옵니다. 직접 추가 및 편집은 설정에서 꺼져 있습니다.'),
  ('Goods & services are entered by hand only in this organization. Uploading is switched off in Settings.', 'dict', 'dict', 'Waren und Dienstleistungen werden in dieser Organisation nur von Hand erfasst. Der Upload ist in den Einstellungen ausgeschaltet.', 'इस संगठन में वस्तुएँ और सेवाएँ: केवल हाथ से प्रविष्टि। सेटिंग में अपलोड बंद है।', 'Nesta organização, os bens e serviços são introduzidos apenas à mão. O carregamento está desligado nas Definições.', 'この組織では商品・サービスは手入力のみです。アップロードは設定でオフになっています。', 'Товары и услуги в этой организации вводятся только вручную. Загрузка отключена в настройках.', '이 조직에서 상품 및 서비스는 직접 입력만 가능합니다. 업로드는 설정에서 꺼져 있습니다.'),
  ('Goods & services are read from a source only in this organization. Upload a file.', 'dict', 'dict', 'Waren und Dienstleistungen werden in dieser Organisation nur aus einer Quelle gelesen. Laden Sie eine Datei hoch.', 'इस संगठन में वस्तुएँ और सेवाएँ: केवल किसी स्रोत से पढ़ना। एक फ़ाइल अपलोड करें।', 'Nesta organização, os bens e serviços são lidos apenas de uma fonte. Carregue um ficheiro.', 'この組織では商品・サービスはソースからのみ読み込まれます。ファイルをアップロードしてください。', 'Товары и услуги в этой организации читаются только из источника. Загрузите файл.', '이 조직에서 상품 및 서비스는 소스에서만 읽어옵니다. 파일을 업로드하세요.'),
  ('GOODS & SERVICES ENTRY SETTINGS', 'dict', 'dict', 'EINSTELLUNGEN ZUR ERFASSUNG VON WAREN UND DIENSTLEISTUNGEN', 'वस्तुएँ और सेवाएँ: प्रविष्टि सेटिंग्स', 'CONFIGURAÇÕES DE ENTRADA DE BENS E SERVIÇOS', '商品・サービス入力設定', 'НАСТРОЙКИ ВВОДА ТОВАРОВ И УСЛУГ', '상품 및 서비스 입력 설정'),
  ('Upload goods & services', 'dict', 'dict', 'Waren und Dienstleistungen hochladen', 'वस्तुएँ और सेवाएँ अपलोड करें', 'Carregar bens e serviços', '商品・サービスをアップロード', 'Загрузить товары и услуги', '상품 및 서비스 업로드'),
  ('How bills of material are entered in this organization.', 'dict', 'dict', 'Wie Stücklisten in dieser Organisation erfasst werden.', 'इस संगठन में सामग्री सूचियाँ: दर्ज करने का तरीका।', 'Como as listas de materiais são registadas nesta organização.', 'この組織での部品表の入力方法です。', 'Как в этой организации вводятся спецификации.', '이 조직에서 자재명세서를 입력하는 방식입니다.'),
  ('Users can add and edit bills of material by hand.', 'dict', 'dict', 'Benutzer können Stücklisten von Hand hinzufügen und bearbeiten.', 'उपयोगकर्ता सामग्री सूचियाँ हाथ से जोड़ और संपादित कर सकते हैं।', 'Os utilizadores podem adicionar e editar listas de materiais à mão.', 'ユーザーは部品表を手で追加・編集できます。', 'Пользователи могут добавлять и изменять спецификации вручную.', '사용자가 자재명세서를 직접 추가하고 편집할 수 있습니다.'),
  ('Users can upload bills of material from a filled form (Excel or CSV).', 'dict', 'dict', 'Benutzer können Stücklisten aus einem ausgefüllten Formular (Excel oder CSV) hochladen.', 'उपयोगकर्ता भरे हुए फ़ॉर्म (Excel या CSV) से सामग्री सूचियाँ अपलोड कर सकते हैं।', 'Os utilizadores podem carregar listas de materiais a partir de um formulário preenchido (Excel ou CSV).', 'ユーザーは記入済みのフォーム（Excel または CSV）から部品表をアップロードできます。', 'Пользователи могут загружать спецификации из заполненной формы (Excel или CSV).', '사용자가 작성한 양식(Excel 또는 CSV)에서 자재명세서를 업로드할 수 있습니다.'),
  ('Bills of material are entered by hand only. Uploading is switched off in Settings.', 'dict', 'dict', 'Stücklisten werden nur von Hand erfasst. Der Upload ist in den Einstellungen ausgeschaltet.', 'सामग्री सूचियाँ: केवल हाथ से प्रविष्टि। सेटिंग में अपलोड बंद है।', 'As listas de materiais são introduzidas apenas à mão. O carregamento está desligado nas Definições.', '部品表は手入力のみです。アップロードは設定でオフになっています。', 'Спецификации вводятся только вручную. Загрузка отключена в настройках.', '자재명세서는 직접 입력만 가능합니다. 업로드는 설정에서 꺼져 있습니다.'),
  ('Bills of material are read from a source only. Adding and editing by hand is switched off in Settings.', 'dict', 'dict', 'Stücklisten werden nur aus einer Quelle gelesen. Hinzufügen und Bearbeiten von Hand ist in den Einstellungen ausgeschaltet.', 'सामग्री सूचियाँ: केवल किसी स्रोत से पढ़ना। सेटिंग में हाथ से जोड़ना और संपादित करना बंद है।', 'As listas de materiais são lidas apenas de uma fonte. Adicionar e editar à mão está desligado nas Definições.', '部品表はソースからのみ読み込まれます。手での追加・編集は設定でオフになっています。', 'Спецификации читаются только из источника. Добавление и изменение вручную отключены в настройках.', '자재명세서는 소스에서만 읽어옵니다. 직접 추가 및 편집은 설정에서 꺼져 있습니다.'),
  ('Bills of material are entered by hand only in this organization. Uploading is switched off in Settings.', 'dict', 'dict', 'Stücklisten werden in dieser Organisation nur von Hand erfasst. Der Upload ist in den Einstellungen ausgeschaltet.', 'इस संगठन में सामग्री सूचियाँ: केवल हाथ से प्रविष्टि। सेटिंग में अपलोड बंद है।', 'Nesta organização, as listas de materiais são introduzidas apenas à mão. O carregamento está desligado nas Definições.', 'この組織では部品表は手入力のみです。アップロードは設定でオフになっています。', 'Спецификации в этой организации вводятся только вручную. Загрузка отключена в настройках.', '이 조직에서 자재명세서는 직접 입력만 가능합니다. 업로드는 설정에서 꺼져 있습니다.'),
  ('Bills of material are read from a source only in this organization. Upload a file.', 'dict', 'dict', 'Stücklisten werden in dieser Organisation nur aus einer Quelle gelesen. Laden Sie eine Datei hoch.', 'इस संगठन में सामग्री सूचियाँ: केवल किसी स्रोत से पढ़ना। एक फ़ाइल अपलोड करें।', 'Nesta organização, as listas de materiais são lidas apenas de uma fonte. Carregue um ficheiro.', 'この組織では部品表はソースからのみ読み込まれます。ファイルをアップロードしてください。', 'Спецификации в этой организации читаются только из источника. Загрузите файл.', '이 조직에서 자재명세서는 소스에서만 읽어옵니다. 파일을 업로드하세요.'),
  ('Upload bills of material', 'dict', 'dict', 'Stücklisten hochladen', 'सामग्री सूचियाँ अपलोड करें', 'Carregar listas de materiais', '部品表をアップロード', 'Загрузить спецификации', '자재명세서 업로드'),
  ('How external organizations are entered in this organization.', 'dict', 'dict', 'Wie externe Organisationen in dieser Organisation erfasst werden.', 'इस संगठन में बाहरी संगठन: दर्ज करने का तरीका।', 'Como as organizações externas são registadas nesta organização.', 'この組織での外部組織の入力方法です。', 'Как в этой организации вводятся внешние организации.', '이 조직에서 외부 조직을 입력하는 방식입니다.'),
  ('Users can add and edit external organizations by hand.', 'dict', 'dict', 'Benutzer können externe Organisationen von Hand hinzufügen und bearbeiten.', 'उपयोगकर्ता बाहरी संगठन हाथ से जोड़ और संपादित कर सकते हैं।', 'Os utilizadores podem adicionar e editar organizações externas à mão.', 'ユーザーは外部組織を手で追加・編集できます。', 'Пользователи могут добавлять и изменять внешние организации вручную.', '사용자가 외부 조직을 직접 추가하고 편집할 수 있습니다.'),
  ('Users can upload external organizations from a filled form (Excel or CSV).', 'dict', 'dict', 'Benutzer können externe Organisationen aus einem ausgefüllten Formular (Excel oder CSV) hochladen.', 'उपयोगकर्ता भरे हुए फ़ॉर्म (Excel या CSV) से बाहरी संगठन अपलोड कर सकते हैं।', 'Os utilizadores podem carregar organizações externas a partir de um formulário preenchido (Excel ou CSV).', 'ユーザーは記入済みのフォーム（Excel または CSV）から外部組織をアップロードできます。', 'Пользователи могут загружать внешние организации из заполненной формы (Excel или CSV).', '사용자가 작성한 양식(Excel 또는 CSV)에서 외부 조직을 업로드할 수 있습니다.'),
  ('External organizations are entered by hand only. Uploading is switched off in Settings.', 'dict', 'dict', 'Externe Organisationen werden nur von Hand erfasst. Der Upload ist in den Einstellungen ausgeschaltet.', 'बाहरी संगठन: केवल हाथ से प्रविष्टि। सेटिंग में अपलोड बंद है।', 'As organizações externas são introduzidas apenas à mão. O carregamento está desligado nas Definições.', '外部組織は手入力のみです。アップロードは設定でオフになっています。', 'Внешние организации вводятся только вручную. Загрузка отключена в настройках.', '외부 조직은 직접 입력만 가능합니다. 업로드는 설정에서 꺼져 있습니다.'),
  ('External organizations are read from a source only. Adding and editing by hand is switched off in Settings.', 'dict', 'dict', 'Externe Organisationen werden nur aus einer Quelle gelesen. Hinzufügen und Bearbeiten von Hand ist in den Einstellungen ausgeschaltet.', 'बाहरी संगठन: केवल किसी स्रोत से पढ़ना। सेटिंग में हाथ से जोड़ना और संपादित करना बंद है।', 'As organizações externas são lidas apenas de uma fonte. Adicionar e editar à mão está desligado nas Definições.', '外部組織はソースからのみ読み込まれます。手での追加・編集は設定でオフになっています。', 'Внешние организации читаются только из источника. Добавление и изменение вручную отключены в настройках.', '외부 조직은 소스에서만 읽어옵니다. 직접 추가 및 편집은 설정에서 꺼져 있습니다.'),
  ('External organizations are entered by hand only in this organization. Uploading is switched off in Settings.', 'dict', 'dict', 'Externe Organisationen werden in dieser Organisation nur von Hand erfasst. Der Upload ist in den Einstellungen ausgeschaltet.', 'इस संगठन में बाहरी संगठन: केवल हाथ से प्रविष्टि। सेटिंग में अपलोड बंद है।', 'Nesta organização, as organizações externas são introduzidas apenas à mão. O carregamento está desligado nas Definições.', 'この組織では外部組織は手入力のみです。アップロードは設定でオフになっています。', 'Внешние организации в этой организации вводятся только вручную. Загрузка отключена в настройках.', '이 조직에서 외부 조직은 직접 입력만 가능합니다. 업로드는 설정에서 꺼져 있습니다.'),
  ('External organizations are read from a source only in this organization. Upload a file.', 'dict', 'dict', 'Externe Organisationen werden in dieser Organisation nur aus einer Quelle gelesen. Laden Sie eine Datei hoch.', 'इस संगठन में बाहरी संगठन: केवल किसी स्रोत से पढ़ना। एक फ़ाइल अपलोड करें।', 'Nesta organização, as organizações externas são lidas apenas de uma fonte. Carregue um ficheiro.', 'この組織では外部組織はソースからのみ読み込まれます。ファイルをアップロードしてください。', 'Внешние организации в этой организации читаются только из источника. Загрузите файл.', '이 조직에서 외부 조직은 소스에서만 읽어옵니다. 파일을 업로드하세요.'),
  ('EXTERNAL ORGANIZATION ENTRY SETTINGS', 'dict', 'dict', 'EINSTELLUNGEN ZUR ERFASSUNG VON EXTERNEN ORGANISATIONEN', 'बाहरी संगठन: प्रविष्टि सेटिंग्स', 'CONFIGURAÇÕES DE ENTRADA DE ORGANIZAÇÕES EXTERNAS', '外部組織入力設定', 'НАСТРОЙКИ ВВОДА ВНЕШНИХ ОРГАНИЗАЦИЙ', '외부 조직 입력 설정'),
  ('Upload external organizations', 'dict', 'dict', 'Externe Organisationen hochladen', 'बाहरी संगठन अपलोड करें', 'Carregar organizações externas', '外部組織をアップロード', 'Загрузить внешние организации', '외부 조직 업로드'),
  ('How locations & sites are entered in this organization.', 'dict', 'dict', 'Wie Standorte und Betriebsstätten in dieser Organisation erfasst werden.', 'इस संगठन में स्थान और साइट: दर्ज करने का तरीका।', 'Como os locais e instalações são registados nesta organização.', 'この組織での場所・拠点の入力方法です。', 'Как в этой организации вводятся местоположения и площадки.', '이 조직에서 위치 및 사업장을 입력하는 방식입니다.'),
  ('Users can add and edit locations & sites by hand.', 'dict', 'dict', 'Benutzer können Standorte und Betriebsstätten von Hand hinzufügen und bearbeiten.', 'उपयोगकर्ता स्थान और साइट हाथ से जोड़ और संपादित कर सकते हैं।', 'Os utilizadores podem adicionar e editar locais e instalações à mão.', 'ユーザーは場所・拠点を手で追加・編集できます。', 'Пользователи могут добавлять и изменять местоположения и площадки вручную.', '사용자가 위치 및 사업장을 직접 추가하고 편집할 수 있습니다.'),
  ('Users can upload locations & sites from a filled form (Excel or CSV).', 'dict', 'dict', 'Benutzer können Standorte und Betriebsstätten aus einem ausgefüllten Formular (Excel oder CSV) hochladen.', 'उपयोगकर्ता भरे हुए फ़ॉर्म (Excel या CSV) से स्थान और साइट अपलोड कर सकते हैं।', 'Os utilizadores podem carregar locais e instalações a partir de um formulário preenchido (Excel ou CSV).', 'ユーザーは記入済みのフォーム（Excel または CSV）から場所・拠点をアップロードできます。', 'Пользователи могут загружать местоположения и площадки из заполненной формы (Excel или CSV).', '사용자가 작성한 양식(Excel 또는 CSV)에서 위치 및 사업장을 업로드할 수 있습니다.'),
  ('Locations & sites are entered by hand only. Uploading is switched off in Settings.', 'dict', 'dict', 'Standorte und Betriebsstätten werden nur von Hand erfasst. Der Upload ist in den Einstellungen ausgeschaltet.', 'स्थान और साइट: केवल हाथ से प्रविष्टि। सेटिंग में अपलोड बंद है।', 'Os locais e instalações são introduzidos apenas à mão. O carregamento está desligado nas Definições.', '場所・拠点は手入力のみです。アップロードは設定でオフになっています。', 'Местоположения и площадки вводятся только вручную. Загрузка отключена в настройках.', '위치 및 사업장은 직접 입력만 가능합니다. 업로드는 설정에서 꺼져 있습니다.'),
  ('Locations & sites are read from a source only. Adding and editing by hand is switched off in Settings.', 'dict', 'dict', 'Standorte und Betriebsstätten werden nur aus einer Quelle gelesen. Hinzufügen und Bearbeiten von Hand ist in den Einstellungen ausgeschaltet.', 'स्थान और साइट: केवल किसी स्रोत से पढ़ना। सेटिंग में हाथ से जोड़ना और संपादित करना बंद है।', 'Os locais e instalações são lidos apenas de uma fonte. Adicionar e editar à mão está desligado nas Definições.', '場所・拠点はソースからのみ読み込まれます。手での追加・編集は設定でオフになっています。', 'Местоположения и площадки читаются только из источника. Добавление и изменение вручную отключены в настройках.', '위치 및 사업장은 소스에서만 읽어옵니다. 직접 추가 및 편집은 설정에서 꺼져 있습니다.'),
  ('Locations & sites are entered by hand only in this organization. Uploading is switched off in Settings.', 'dict', 'dict', 'Standorte und Betriebsstätten werden in dieser Organisation nur von Hand erfasst. Der Upload ist in den Einstellungen ausgeschaltet.', 'इस संगठन में स्थान और साइट: केवल हाथ से प्रविष्टि। सेटिंग में अपलोड बंद है।', 'Nesta organização, os locais e instalações são introduzidos apenas à mão. O carregamento está desligado nas Definições.', 'この組織では場所・拠点は手入力のみです。アップロードは設定でオフになっています。', 'Местоположения и площадки в этой организации вводятся только вручную. Загрузка отключена в настройках.', '이 조직에서 위치 및 사업장은 직접 입력만 가능합니다. 업로드는 설정에서 꺼져 있습니다.'),
  ('Locations & sites are read from a source only in this organization. Upload a file.', 'dict', 'dict', 'Standorte und Betriebsstätten werden in dieser Organisation nur aus einer Quelle gelesen. Laden Sie eine Datei hoch.', 'इस संगठन में स्थान और साइट: केवल किसी स्रोत से पढ़ना। एक फ़ाइल अपलोड करें।', 'Nesta organização, os locais e instalações são lidos apenas de uma fonte. Carregue um ficheiro.', 'この組織では場所・拠点はソースからのみ読み込まれます。ファイルをアップロードしてください。', 'Местоположения и площадки в этой организации читаются только из источника. Загрузите файл.', '이 조직에서 위치 및 사업장은 소스에서만 읽어옵니다. 파일을 업로드하세요.'),
  ('LOCATIONS & SITES ENTRY SETTINGS', 'dict', 'dict', 'EINSTELLUNGEN ZUR ERFASSUNG VON STANDORTEN UND BETRIEBSSTÄTTEN', 'स्थान और साइट: प्रविष्टि सेटिंग्स', 'CONFIGURAÇÕES DE ENTRADA DE LOCAIS E INSTALAÇÕES', '場所・拠点入力設定', 'НАСТРОЙКИ ВВОДА МЕСТОПОЛОЖЕНИЙ И ПЛОЩАДОК', '위치 및 사업장 입력 설정'),
  ('Upload locations & sites', 'dict', 'dict', 'Standorte und Betriebsstätten hochladen', 'स्थान और साइट अपलोड करें', 'Carregar locais e instalações', '場所・拠点をアップロード', 'Загрузить местоположения и площадки', '위치 및 사업장 업로드'),
  ('LOCATIONS & SITES · COLUMNS', 'dict', 'dict', 'STANDORTE UND BETRIEBSSTÄTTEN · SPALTEN', 'स्थान और साइट · कॉलम', 'LOCAIS E INSTALAÇÕES · COLUNAS', '場所・拠点 · 列', 'МЕСТОПОЛОЖЕНИЯ И ПЛОЩАДКИ · СТОЛБЦЫ', '위치 및 사업장 · 열'),
  ('Goods & Services Setup', 'dict', 'dict', 'Einrichtung Waren und Dienstleistungen', 'वस्तु और सेवा सेटअप', 'Configuração de bens e serviços', '商品・サービスの設定', 'Настройка товаров и услуг', '상품 및 서비스 설정'),
  ('Applies to every user of the organization.', 'dict', 'dict', 'Gilt für alle Benutzer der Organisation.', 'संगठन के हर उपयोगकर्ता पर लागू होता है।', 'Aplica-se a todos os utilizadores da organização.', '組織のすべてのユーザーに適用されます。', 'Применяется ко всем пользователям организации.', '조직의 모든 사용자에게 적용됩니다.'),
  ('At least one way must stay on', 'dict', 'dict', 'Mindestens eine Art muss eingeschaltet bleiben', 'कम से कम एक तरीका चालू रहना चाहिए', 'Pelo menos uma forma tem de ficar ligada', '少なくとも 1 つの方法をオンのままにしてください', 'Хотя бы один способ должен оставаться включённым', '하나 이상의 방식은 켜져 있어야 합니다'),
  ('Entry settings saved', 'dict', 'dict', 'Erfassungseinstellungen gespeichert', 'प्रविष्टि सेटिंग सहेजी गईं', 'Definições de entrada guardadas', '入力設定を保存しました', 'Настройки ввода сохранены', '입력 설정을 저장했습니다'),
  ('Download the form, fill it in with Excel, and choose the filled file (.xlsx or .csv).', 'dict', 'dict', 'Laden Sie das Formular herunter, füllen Sie es in Excel aus und wählen Sie die ausgefüllte Datei (.xlsx oder .csv).', 'फ़ॉर्म डाउनलोड करें, Excel में भरें और भरी हुई फ़ाइल चुनें (.xlsx या .csv)।', 'Descarregue o formulário, preencha-o no Excel e escolha o ficheiro preenchido (.xlsx ou .csv).', 'フォームをダウンロードして Excel で記入し、記入済みのファイル（.xlsx または .csv）を選んでください。', 'Скачайте форму, заполните её в Excel и выберите заполненный файл (.xlsx или .csv).', '양식을 다운로드해 Excel에서 작성한 뒤 작성한 파일(.xlsx 또는 .csv)을 선택하세요.'),
  ('A new code is added. A code that is there already is updated: an empty cell leaves what is there.', 'dict', 'dict', 'Ein neuer Code wird hinzugefügt. Ein vorhandener Code wird aktualisiert: Eine leere Zelle lässt den bisherigen Wert stehen.', 'नया कोड जोड़ा जाता है। मौजूदा कोड अपडेट होता है: खाली सेल पहले का मान रहने देता है।', 'Um código novo é adicionado. Um código existente é atualizado: uma célula vazia mantém o que lá está.', '新しいコードは追加されます。既存のコードは更新され、空のセルは元の値を残します。', 'Новый код добавляется. Существующий код обновляется: пустая ячейка оставляет прежнее значение.', '새 코드는 추가됩니다. 이미 있는 코드는 업데이트되며, 빈 셀은 기존 값을 그대로 둡니다.'),
  ('One row for each component. A bill of material that is approved already is never changed: the file makes its next version.', 'dict', 'dict', 'Eine Zeile je Komponente. Eine bereits genehmigte Stückliste wird nie geändert: Die Datei erstellt ihre nächste Version.', 'हर घटक के लिए एक पंक्ति। स्वीकृत सामग्री सूची कभी बदली नहीं जाती: फ़ाइल उसका अगला संस्करण बनाती है।', 'Uma linha para cada componente. Uma lista de materiais já aprovada nunca é alterada: o ficheiro cria a versão seguinte.', '部品ごとに 1 行です。承認済みの部品表は変更されず、ファイルから次の版が作られます。', 'Одна строка на каждый компонент. Утверждённая спецификация не меняется: файл создаёт её следующую версию.', '구성품마다 한 행입니다. 이미 승인된 자재명세서는 변경되지 않으며, 파일은 다음 버전을 만듭니다.'),
  ('One that is there already is found by its code, or by its tax ID and country, and is updated: an empty cell leaves what is there.', 'dict', 'dict', 'Eine vorhandene wird über ihren Code oder über Steuernummer und Land gefunden und aktualisiert: Eine leere Zelle lässt den bisherigen Wert stehen.', 'पहले से मौजूद संगठन उसके कोड से, या टैक्स आईडी और देश से मिलता है और अपडेट होता है: खाली सेल पहले का मान रहने देता है।', 'Uma que já existe é encontrada pelo código, ou pelo número fiscal e país, e é atualizada: uma célula vazia mantém o que lá está.', '既存の組織はコード、または納税者番号と国で見つけて更新します。空のセルは元の値を残します。', 'Существующая находится по коду или по налоговому номеру и стране и обновляется: пустая ячейка оставляет прежнее значение.', '이미 있는 조직은 코드 또는 세금 ID와 국가로 찾아 업데이트하며, 빈 셀은 기존 값을 그대로 둡니다.'),
  ('Approve them at once (otherwise they are saved as drafts)', 'dict', 'dict', 'Sofort genehmigen (sonst werden sie als Entwürfe gespeichert)', 'तुरंत स्वीकृत करें (अन्यथा ड्राफ़्ट के रूप में सहेजी जाती हैं)', 'Aprovar de imediato (caso contrário, são guardadas como rascunhos)', 'すぐに承認する（しない場合は下書きとして保存されます）', 'Утвердить сразу (иначе сохраняются как черновики)', '바로 승인(선택하지 않으면 초안으로 저장)'),
  ('This file cannot be read. Use the form, saved as .xlsx or .csv.', 'dict', 'dict', 'Diese Datei kann nicht gelesen werden. Verwenden Sie das Formular, gespeichert als .xlsx oder .csv.', 'यह फ़ाइल पढ़ी नहीं जा सकती। .xlsx या .csv में सहेजा गया फ़ॉर्म इस्तेमाल करें।', 'Não é possível ler este ficheiro. Use o formulário, guardado como .xlsx ou .csv.', 'このファイルは読み込めません。.xlsx または .csv で保存したフォームを使ってください。', 'Этот файл не удаётся прочитать. Используйте форму, сохранённую как .xlsx или .csv.', '이 파일을 읽을 수 없습니다. .xlsx 또는 .csv로 저장한 양식을 사용하세요.'),
  ('These columns are not in the file:', 'dict', 'dict', 'Diese Spalten fehlen in der Datei:', 'ये कॉलम फ़ाइल में नहीं हैं:', 'Estas colunas não estão no ficheiro:', '次の列がファイルにありません:', 'Этих столбцов нет в файле:', '파일에 없는 열:'),
  ('The file has no filled rows', 'dict', 'dict', 'Die Datei hat keine ausgefüllten Zeilen', 'फ़ाइल में कोई भरी हुई पंक्ति नहीं है', 'O ficheiro não tem linhas preenchidas', 'ファイルに記入済みの行がありません', 'В файле нет заполненных строк', '파일에 작성된 행이 없습니다'),
  ('updated', 'dict', 'dict', 'aktualisiert', 'अपडेट किए गए', 'atualizados', '更新済み', 'обновлено', '업데이트됨'),
  ('saved as draft', 'dict', 'dict', 'als Entwurf gespeichert', 'ड्राफ़्ट के रूप में सहेजे गए', 'guardados como rascunho', '下書きとして保存', 'сохранено как черновик', '초안으로 저장됨'),
  ('not uploaded', 'dict', 'dict', 'nicht hochgeladen', 'अपलोड नहीं हुए', 'não carregados', 'アップロードされず', 'не загружено', '업로드되지 않음'),
  ('does not fit', 'dict', 'dict', 'passt nicht', 'मान्य नहीं है', 'não é válido', 'は使えません', 'не подходит', '맞지 않습니다'),
  ('is missing', 'dict', 'dict', 'fehlt', 'नहीं है', 'em falta', 'がありません', 'отсутствует', '누락됨'),
  ('No answer', 'dict', 'dict', 'Keine Antwort', 'कोई उत्तर नहीं', 'Sem resposta', '応答なし', 'Нет ответа', '응답 없음'),
  ('Type {a} is not one of your goods & services types', 'dict', 'dict', 'Die Art {a} gehört nicht zu Ihren Waren- und Dienstleistungsarten', 'प्रकार {a} आपके वस्तु और सेवा प्रकारों में नहीं है', 'O tipo {a} não é um dos seus tipos de bens e serviços', '種類 {a} は商品・サービスの種類にありません', 'Типа {a} нет среди ваших типов товаров и услуг', '유형 {a}은(는) 상품 및 서비스 유형에 없습니다'),
  ('Unit {a} is not in the list of units', 'dict', 'dict', 'Die Einheit {a} steht nicht in der Liste der Einheiten', 'इकाई {a} इकाइयों की सूची में नहीं है', 'A unidade {a} não está na lista de unidades', '単位 {a} は単位の一覧にありません', 'Единицы {a} нет в списке единиц', '단위 {a}은(는) 단위 목록에 없습니다'),
  ('The type and unit of goods in use are not changed (type {a}, unit {b})', 'dict', 'dict', 'Art und Einheit verwendeter Waren werden nicht geändert (Art {a}, Einheit {b})', 'उपयोग में आ रही वस्तुओं का प्रकार और इकाई नहीं बदलते (प्रकार {a}, इकाई {b})', 'O tipo e a unidade dos bens em uso não são alterados (tipo {a}, unidade {b})', '使用中の商品の種類と単位は変更できません（種類 {a}、単位 {b}）', 'Тип и единица используемых товаров не меняются (тип {a}, единица {b})', '사용 중인 상품의 유형과 단위는 변경되지 않습니다(유형 {a}, 단위 {b})'),
  ('Another organization has the tax ID {a}', 'dict', 'dict', 'Eine andere Organisation hat die Steuernummer {a}', 'टैक्स आईडी {a} किसी अन्य संगठन की है', 'Outra organização tem o número fiscal {a}', '納税者番号 {a} は別の組織のものです', 'Налоговый номер {a} принадлежит другой организации', '세금 ID {a}은(는) 다른 조직의 것입니다'),
  ('Unknown country {a}', 'dict', 'dict', 'Unbekanntes Land {a}', 'अज्ञात देश {a}', 'País desconhecido {a}', '不明な国 {a}', 'Неизвестная страна {a}', '알 수 없는 국가 {a}'),
  ('Choose an external organization type', 'dict', 'dict', 'Wählen Sie eine Art der externen Organisation', 'बाहरी संगठन का प्रकार चुनें', 'Escolha um tipo de organização externa', '外部組織の種類を選んでください', 'Выберите тип внешней организации', '외부 조직 유형을 선택하세요'),
  ('Unknown external organization type', 'dict', 'dict', 'Unbekannte Art der externen Organisation', 'अज्ञात बाहरी संगठन प्रकार', 'Tipo de organização externa desconhecido', '不明な外部組織の種類', 'Неизвестный тип внешней организации', '알 수 없는 외부 조직 유형'),
  ('Location code: capital letters, digits and . _ / - only', 'dict', 'dict', 'Standortcode: nur Großbuchstaben, Ziffern und . _ / -', 'स्थान कोड: केवल बड़े अक्षर, अंक और . _ / -', 'Código do local: apenas maiúsculas, dígitos e . _ / -', '場所コード: 英大文字、数字、. _ / - のみ', 'Код местоположения: только заглавные буквы, цифры и . _ / -', '위치 코드: 대문자, 숫자, . _ / - 만 가능'),
  ('LOCATIONS & SITES', 'dict', 'dict', 'Standorte und Betriebsstätten', 'स्थान और साइट', 'Locais e instalações', '場所・拠点', 'Местоположения и площадки', '위치 및 사업장')
) v on conflict do nothing;

select public.fn_app_change_note('Settings', 'Four new cards on ALL SETTINGS: GOODS & SERVICES ENTRY SETTINGS, BOM ENTRY SETTINGS, EXTERNAL ORGANIZATION ENTRY SETTINGS and LOCATIONS & SITES ENTRY SETTINGS. As for orders, the Logistics Manager chooses for the organization whether the data is entered by hand, read from a source, or both. On the four screens UPLOAD takes a filled form (Excel or CSV) that can be downloaded there; each row is added, updated or refused with the reason. The list Locations is now called Locations & Sites.');
