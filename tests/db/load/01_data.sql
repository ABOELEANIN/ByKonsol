-- Made-up data of the size of the real one, plus 40,000 orders and 5,000 shipments, for scripts/db/test-load.sh.
\set ON_ERROR_STOP 1
set session_replication_role=replica;
insert into public.mdx_tables(id,code,title,key_cols,scope,access,position)
select id, coalesce(c.code,'X'||n), 'T'||n, array[coalesce(c.code,'X'||n)||'_CODE'], case when c.co then 'company' else 'portal' end,
 case when c.co then '{"lm":"O","ext":"O","int":"R"}' else '{"lm":"R","ext":"R","int":"R"}' end::jsonb, n
from (select substring(x from '''([0-9a-f-]{36})''::uuid AS table_id')::uuid id, row_number() over () n, substring(x from 'FROM \(?md\.(\w+)') md from regexp_split_to_table(pg_get_viewdef('public.mdx_rows'::regclass), E'\n        UNION ALL\n') x) p
cross join lateral (select case when id='66d34180-eaae-4db9-a7d2-d28ded3902ad' then 'PRT' else upper(md) end code, coalesce(id='66d34180-eaae-4db9-a7d2-d28ded3902ad' or md in ('pdp','loc'), false) co) c on conflict do nothing;
insert into md.unl(tenant_id,row_key,unl_code,unl_name,cnt_code,cnt_name,seaport,airport,dryport,active)
 select (select tenant_id from public.users limit 1), c.code, c.code,'Place '||g,'EG','Egypt',g%3=0,null,g%7=0,case when g%50=0 then false when g%2=0 then true end from generate_series(1,41000) g
 cross join lateral (select 'EG'||string_agg(substr('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', g/p%36+1, 1),'' order by p desc) as code from unnest(array[1,36,1296]) p) c on conflict do nothing;
insert into md.cur(tenant_id,row_key,cur_code) select (select tenant_id from public.users limit 1),'C'||g,'C'||g from generate_series(1,170) g on conflict do nothing;
insert into core.organizations(org_uid,legal_name_ar,legal_name_en,status,is_active) select 'EG8'||lpad(g::text,8,'0'),'ا'||g,case when g%9<>0 then 'Org '||g end,case when g%5=0 then 'UNREGISTERED' else 'VERIFIED' end,true from generate_series(1,8000) g on conflict do nothing;
insert into core.org_tenant_link(org_uid,tenant_id) select org_uid,organization_id from core.organizations o where org_uid like 'EG8%' and not exists(select 1 from core.org_tenant_link l where l.org_uid=o.org_uid) on conflict do nothing;
create temp table my as select distinct tl.org_uid co, row_number() over (order by tl.org_uid) k from public.users u join core.org_tenant_link tl on tl.tenant_id=u.tenant_id group by 1;
insert into core.organization_partners(organization_uid,partner_uid,internal_code,display_name,status,is_active,custom_fields)
 select my.co,'EG8'||lpad(g::text,8,'0'),'P'||g,case when g%4<>0 then 'Partner '||(g*7919%8000) end,case when g%11=0 then 'ON_HOLD' else 'ACTIVE' end,g%13<>0,jsonb_build_object('CITY',case when g%3=0 then 'Cairo' else '' end,'TAX_ID','')
 from my, generate_series(1,8000) g where k=1 or g%20=k%20 on conflict do nothing;
insert into core.organization_partners(organization_uid,partner_uid,internal_code) select a.co,b.co,'M'||b.k from my a,my b where a.co<>b.co and (a.k+b.k)%2=0 on conflict do nothing;
insert into core.partner_code_link(organization_uid,internal_code,partner_uid,prt_type) select organization_uid,internal_code,partner_uid,(array['VND','CUS','LSP','GOV','BNK',null])[1+abs(hashtext(internal_code))%6] from core.organization_partners where internal_code is not null on conflict do nothing;
insert into core.organization_partner_roles(organization_uid,partner_uid,role_code,valid_to,valid_from) select organization_uid,partner_uid,r,case when hashtext(partner_uid::text)%5=0 then current_date-1 end,current_date-9 from core.organization_partners,unnest(array['VENDOR','CUSTOMER']) r where hashtext(partner_uid||r)%3<>0 on conflict do nothing;
insert into core.org_role(org_uid,role,active) select 'EG8'||lpad(g::text,8,'0'),case when g%2=0 then 'PCL' else 'PLT' end,g%3<>0 from generate_series(1,8000,500) g on conflict do nothing;
insert into public.organization_connections(from_tenant,to_tenant,status) select u.tenant_id,o.organization_id,(array['approved','pending'])[1+g%2] from (select distinct tenant_id from public.users) u, generate_series(500,8000,250) g join core.organizations o on o.org_uid='EG8'||lpad(g::text,8,'0') on conflict do nothing;
insert into goods_services.goods_services_type(organization_uid,type_code,name_en,name_ar,kind) select co,'T'||g,'x','x','RAW' from my,generate_series(1,6) g on conflict do nothing;
insert into goods_services.goods_services(organization_uid,item_code,type_code,description,base_uom,status,approved_at,name_i18n) select co,'ZZ-'||lpad(g::text,6,'0'),'T'||(1+g%6),'Item '||g,'EA','ACTIVE',now(),case g%4 when 0 then null when 1 then jsonb_build_object('en','I'||g) when 2 then jsonb_build_object('en','I'||g,'ar','ع'||g) else jsonb_build_object('ar','ع'||g) end from my,generate_series(1,23000) g where k<=5 and (k=1 or g%20=0) on conflict do nothing;
insert into goods_services.goods_services_names(organization_uid,block,names) select organization_uid,left(item_code,7),jsonb_build_object('ar',jsonb_object_agg(item_code,'اسم'||item_code),'tr',jsonb_object_agg(item_code,'ad'||item_code)) from goods_services.goods_services where item_code like 'ZZ-%' and hashtext(item_code)%3=0 group by 1,2 on conflict do nothing;
insert into goods_services.recipe(organization_uid,item_code,version,base_qty,approved_at,status,effective_from) select organization_uid,item_code,1,1,now(),case when hashtext(item_code)%7=0 then 'RETIRED' else 'DRAFT' end,current_date from goods_services.goods_services where hashtext(item_code)%2=0 on conflict do nothing;
insert into goods_services.recipe(organization_uid,item_code,version,base_qty,status,effective_from) select organization_uid,item_code,2,1,'DRAFT',current_date from goods_services.goods_services where hashtext(item_code)%6=0 on conflict do nothing;
create temp table t as select tenant_id, row_number() over (order by tenant_id) k, count(*) over () n from (select distinct tenant_id from public.users) x;
create temp table o as select organization_id, row_number() over () k from core.organizations where org_uid like 'EG8%';
create temp table h as select gen_random_uuid() id, t.tenant_id, o.organization_id st, g, case when g%2=0 then 'PO' else 'SO' end kd from generate_series(1,40000) g join t on t.k=1+(case when g%4=0 then g%n when g%4=1 then 1 else 0 end) join o on o.k=1+g%2000;
insert into public.purchase_orders(id,tenant_id,stakeholder_id,order_no,order_date,status) select id,tenant_id,st,'PO-'||g,current_date-(g%700),'open' from h where kd='PO' on conflict do nothing;
insert into public.sales_orders(id,tenant_id,stakeholder_id,order_no,order_date,status) select id,tenant_id,st,'SO-'||g,current_date-(g%700),'open' from h where kd='SO' on conflict do nothing;
insert into public.purchase_order_lines(order_id,tenant_id,line_no,item_code,description_en,uom,qty,unit_price,line_key) select id,tenant_id,l,'ZZ-'||lpad((g%23000)::text,6,'0'),'Item','EA',l,2,'P'||g||'-'||l from h,generate_series(1,4) l where kd='PO' on conflict do nothing;
insert into public.sales_order_lines(order_id,tenant_id,line_no,item_code,description_en,uom,qty,unit_price,line_key) select id,tenant_id,l,'ZZ-'||lpad((g%23000)::text,6,'0'),'Item','EA',l,2,'S'||g||'-'||l from h,generate_series(1,4) l where kd='SO' on conflict do nothing;
insert into public.shipments(tenant_id,template_id,module_id,reference,counterparty_id,created_at) select tenant_id,gen_random_uuid(),(select id from public.modules order by code limit 1),'SHP-'||g,st,now()-g*interval '1 hour' from h where g<=5000 on conflict do nothing;
insert into auth.sessions(id,user_id,created_at) select md5('s'||g)::uuid, u.id, now() from generate_series(0,199) g join (select id,row_number() over (order by id) - 1 k, count(*) over () n from public.users) u on u.k = g % u.n on conflict do nothing;
insert into public.user_sessions(session_id,user_id,device_class) select id,user_id,'browser' from auth.sessions on conflict do nothing;
create table public.load_people as select g cid, json_build_object('sub',u.id,'role','authenticated','aal','aal2','session_id',md5('s'||g)::uuid)::text claims, u.tenant_id from generate_series(0,199) g join (select id,tenant_id,row_number() over (order by id) - 1 k, count(*) over () n from public.users) u on u.k = g % u.n;
create unique index on public.load_people(cid); grant select on public.load_people to authenticated;
set session_replication_role=origin;

-- the people who may open the items of their organization
alter table public.load_people add items_ok boolean not null default true;
do $$ declare w record; begin
  for w in select * from public.load_people loop
    perform set_config('byk.ctx', '', true);
    perform set_config('request.jwt.claims', w.claims, true);
    begin perform * from public.fn_order_item_search(w.tenant_id, 'item 77', 8);
    exception when others then update public.load_people set items_ok = false where cid = w.cid; end;
  end loop;
end $$;
vacuum analyze;

-- Who may see which list: as on the live site. The process tests open every list to everybody.
set request.jwt.claims = '{}'; -- the history reads it, and the loop above leaves it empty
update public.mdx_tables t set scope = v.scope, access = v.access::jsonb
  from (values ('company', '{"lm": "O", "int": "R", "ext": "O"}', array['VND', 'LSP', 'PRT', 'LOC', 'CUS']),
               ('company', '{"lm": "O", "int": "R", "ext": "R"}', array['ITM']),
               ('portal', '{"lm": "N", "int": "N", "ext": "N"}', array['GOV', 'EMB'])) v(scope, access, codes)
 where t.code = any (v.codes);
analyze public.mdx_tables;
