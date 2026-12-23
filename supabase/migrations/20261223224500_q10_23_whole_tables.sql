-- The data API of the live database refuses an UPDATE or DELETE without WHERE (extension safeupdate), also inside a function.
-- These five change a whole table on purpose and now say so with "where true"; nothing else in them changes,
-- except that resetting the table layouts leaves the appearance of each person (theme, text size, font) as it is.

CREATE OR REPLACE FUNCTION public.fn_layouts_reset_all()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n integer;
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can reset everyone''s table layouts'; end if;
  delete from ui_table_layouts where table_key <> '_appearance'; -- the theme and text size of a person are kept here too
  get diagnostics n = row_count;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_map_sample_remove()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a int; b int; c int; d int; e int;
begin
  if auth.uid() is not null and not public.is_platform_admin() then raise exception 'Only platform admins can remove the sample data'; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'my-map-sim';
  delete from public.map_shipments where is_sample; get diagnostics a = row_count;
  delete from intel.maritime_data where record_key like 'SIM-%' and raw_payload->>'sample' = 'true'; get diagnostics b = row_count;
  delete from intel.aviation_data where record_key like 'SIM-%' and raw_payload->>'sample' = 'true'; get diagnostics c = row_count;
  delete from public.map_sim_carriers where true; get diagnostics d = row_count;
  delete from public.map_places p where p.is_sample and not exists (select 1 from public.map_shipments m where p.code in (m.place_code, m.origin_code, m.dest_code, m.customs_code));
  get diagnostics e = row_count;
  return jsonb_build_object('shipments', a, 'vessels', b, 'flights', c, 'carriers', d, 'sample_places', e);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_aim_knowledge_rebuild()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare n int;
begin
  delete from aim_knowledge where true;
  insert into aim_knowledge(kind, ref, inst_id, title, body, tier, status, year, url, updated_at)
  select distinct on (r.inst_id) 'instrument', r.inst_id, r.inst_id,
    concat_ws(' · ', case when r.title_en not like '(AR title)%' then nullif(r.title_en,'') end, nullif(r.title_ar,''), nullif(r.title_fr,'')),
    concat_ws(E'\n',
      concat_ws(' ', r.type, 'No.', r.number, 'of', r.year),
      case when r.issuing_body is not null then 'Issued by: ' || r.issuing_body end,
      case when r.gazette_date is not null then 'Gazette: ' || coalesce(r.gazette_issue::text,'') || ' ' || r.gazette_date::text end,
      case when r.effective_date is not null then 'Effective: ' || r.effective_date::text end,
      'Status: ' || coalesce(r.status::text,'unknown'),
      case when r.amends is not null then 'Amends: ' || r.amends::text end,
      case when r.amended_by is not null then 'Amended by: ' || r.amended_by::text end,
      case when r.repeals is not null then 'Repeals: ' || r.repeals::text end,
      case when r.repealed_by is not null then 'Repealed by: ' || r.repealed_by::text end,
      case when r.domain_tags is not null then 'Domains: ' || array_to_string(r.domain_tags, ', ') end,
      r.note),
    r.source_tier, r.status::text, r.year, (r.source_urls)[1], coalesce(r.last_verified, r.first_seen, now())
  from aim_legal_registry r where r.inst_id is not null
  order by r.inst_id, r.seq desc;

  insert into aim_knowledge(kind, ref, inst_id, title, body, tier, status, year, url, updated_at)
  select 'note', n.inst_id, n.inst_id, k.title, n.body_md, k.tier, k.status, k.year, k.url, n.updated_at
  from aim_legal_notes n left join aim_knowledge k on k.kind = 'instrument' and k.ref = n.inst_id
  where coalesce(n.body_md,'') <> '';

  insert into aim_knowledge(kind, ref, inst_id, title, body, updated_at)
  select 'topic', t.slug, (t.inst_ids)[1], t.title, t.body_md, t.updated_at from aim_legal_topics t;

  insert into aim_knowledge(kind, ref, inst_id, title, body, tier, url, updated_at)
  select 'change', c.id::text, c.inst_id, 'Change: ' || c.kind, c.summary, c.tier, c.url, c.at from aim_legal_changes c;

  insert into aim_knowledge(kind, ref, inst_id, title, body, status, url, updated_at)
  select 'deadline', d.id::text, d.inst_id, 'Deadline ' || d.due_date::text, d.what, d.status, d.source_url, d.created_at from aim_legal_deadlines d;

  insert into aim_knowledge(kind, ref, inst_id, title, body, url)
  select 'glossary', g.id::text, (g.inst_ids)[1], concat_ws(' · ', g.term_en, g.term_ar, g.term_fr), g.definition, g.source_url from aim_legal_glossary g;

  insert into aim_knowledge(kind, ref, inst_id, title, body, tier, status, url, updated_at)
  select 'signal', s.id::text, s.resolved_inst_id, 'Unconfirmed report', s.claim, s.tier, s.status, coalesce(s.resolution_url, s.source_url), s.created_at
  from aim_legal_signals s;

  select count(*) into n from aim_knowledge;
  return jsonb_build_object('passages', n, 'refreshed_at', now());
end $function$;

CREATE OR REPLACE FUNCTION public.fn_flow_rebuild(p_tpl uuid, p_phases text[], p_spec jsonb, p_edges jsonb, p_title text, p_description text, p_note text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.templates; ten uuid; dept uuid; me uuid := auth.uid();
  ph uuid[] := '{}'; s jsonb; f jsonb; r text; e jsonb; sid uuid; nid uuid; pos int; fpos int; i int; n int;
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can rebuild a standard process'; end if;
  select * into t from public.templates where id = p_tpl;
  if not found then raise exception 'Template not found'; end if;
  ten := t.tenant_id;
  select id into dept from public.departments where organization_id = ten order by (name = 'Portal') desc, created_at limit 1;
  if exists (select 1 from public.shipments where template_id = p_tpl and not coalesce(is_test, false)) then
    raise exception 'Real shipments use this process; not rebuilding';
  end if;
  delete from public.shipments where template_id = p_tpl and is_test;
  delete from public.workflow_edges where template_id = p_tpl;
  delete from public.workflow_nodes where template_id = p_tpl;
  delete from public.phases where template_id = p_tpl;
  for i in 1..array_length(p_phases, 1) loop
    insert into public.phases (template_id, tenant_id, name, position) values (p_tpl, ten, p_phases[i], i) returning id into sid;
    ph := ph || sid;
  end loop;

  create temp table if not exists _k(key text primary key, step uuid, node uuid) on commit drop;
  delete from _k where true;
  perform set_config('app.flow_bulk', '1', true);
  for s in select * from jsonb_array_elements(p_spec) loop
    insert into public.steps (phase_id, tenant_id, name, description, position, is_external, sla_hours, is_optional, sender_party, lsp_role,
                       has_reply, dependency_mode, tool_type, is_milestone)
    values (ph[(s->>'p')::int], ten, s->>'n', s->>'d',
            (select coalesce(max(position), 0) + 1 from public.steps where phase_id = ph[(s->>'p')::int]),
            (s->>'sender') in ('LSP','CNE','EDF','VND'), (s->>'sla')::int, coalesce((s->>'opt')::boolean, false),
            (s->>'sender')::party_code, nullif(s->>'lsp', '')::lsp_role, coalesce((s->>'reply')::boolean, false),
            coalesce(s->>'dep', 'ALL')::dependency_mode, s->>'tool', coalesce((s->>'ms')::boolean, false))
    returning id into sid;
    for r in select * from jsonb_array_elements_text(s->'to') loop
      insert into public.step_receivers (step_id, tenant_id, party) values (sid, ten, r::party_code);
    end loop;
    if dept is not null then
      insert into public.step_assignments (step_id, tenant_id, department_id, role_label, is_primary) values (sid, ten, dept, s->>'sender', true);
    end if;
    if coalesce((s->>'quote')::boolean, false) then
      s := s || jsonb_build_object('f', '[{"k":"quote_mode","l":"Mode","t":"DROPDOWN","o":["FCL","LCL","Air","Express","Road","Rail","Bulk"],"r":true},
        {"k":"carrier_options","l":"Carrier options (up to 3)","t":"LONG_TEXT","r":true},
        {"k":"quote_total","l":"Total amount","t":"CURRENCY","r":true},
        {"k":"transit_days","l":"Transit time (days)","t":"NUMBER","r":true},
        {"k":"free_days","l":"Free days at destination","t":"NUMBER"},
        {"k":"quote_valid_until","l":"Valid until","t":"DATE","r":true},
        {"k":"quote_file","l":"Quotation","t":"FILE_UPLOAD"}]'::jsonb);
    end if;
    fpos := 0;
    for f in select * from jsonb_array_elements(coalesce(s->'f', '[]')) loop
      fpos := fpos + 1;
      insert into public.step_form_fields (step_id, tenant_id, field_key, label, field_type, position, is_required, is_reply_field, options,
                                    carry_from_step_id, carry_from_field_key)
      values (sid, ten, f->>'k', f->>'l', (f->>'t')::field_type, fpos, coalesce((f->>'r')::boolean, false),
              coalesce((s->>'reply')::boolean, false), coalesce(f->'o', '[]'::jsonb),
              (select step from _k where key = split_part(f->>'carry', '.', 1)), nullif(split_part(coalesce(f->>'carry', ''), '.', 2), ''));
    end loop;
    insert into _k values (s->>'k', sid, null);
  end loop;

  insert into public.workflow_nodes (template_id, tenant_id, kind, config, pos_x, pos_y, version)
  values (p_tpl, ten, 'START', '{"trigger":"FORM"}', 0, 0, 0) returning id into nid;
  insert into _k values ('START', null, nid);
  pos := 0;
  for s in select * from jsonb_array_elements(p_spec) loop
    pos := pos + 1;
    insert into public.workflow_nodes (template_id, tenant_id, kind, step_id, config, pos_x, pos_y, version)
    values (p_tpl, ten, coalesce(s->>'kind', 'TASK'), (select step from _k where key = s->>'k'),
            case when s->>'kind' = 'APPROVAL' then jsonb_build_object('approver', 'DEPARTMENT', 'message', coalesce(s->>'msg', s->>'n') || ' for {{reference}}')
                 when s->>'kind' = 'DECISION' then jsonb_build_object('question', s->>'n')
                 else '{}'::jsonb end, 0, pos * 140, 0)
    returning id into nid;
    update _k set node = nid where key = s->>'k';
  end loop;
  insert into public.workflow_nodes (template_id, tenant_id, kind, config, pos_x, pos_y, version)
  values (p_tpl, ten, 'END', '{}', 0, (pos + 1) * 140, 0) returning id into nid;
  insert into _k values ('END', null, nid);

  for e in select * from jsonb_array_elements(p_edges) loop
    insert into public.workflow_edges (template_id, from_node, to_node, branch, version)
    select p_tpl, a.node, b.node, e->>2, 0 from _k a, _k b where a.key = e->>0 and b.key = e->>1;
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'Arrow % → % refers to an unknown step', e->>0, e->>1; end if;
  end loop;
  insert into public.step_dependencies (step_id, depends_on_step_id, tenant_id)
  select b.step, a.step, ten from jsonb_array_elements(p_edges) x
  join _k a on a.key = x->>0 join _k b on b.key = x->>1 where a.step is not null and b.step is not null;

  perform set_config('app.flow_bulk', '', true);
  select count(*) into n from public.workflow_nodes where template_id = p_tpl and version = 0;
  if n <> jsonb_array_length(p_spec) + 2 then raise exception 'Expected % boxes, got %', jsonb_array_length(p_spec) + 2, n; end if;
  perform public.fn_flow_autolayout(p_tpl);
  update public.templates set name = p_title, description = p_description where id = p_tpl;
  insert into public.workflow_changes (template_id, user_id, summary) values (p_tpl, me, p_note);
  perform public.fn_flow_publish(p_tpl);
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.trg_aim_state_mirror()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update workflow_settings set ai_silent_until = new.ai_silent_until, ai_learn_all_shared_email = new.ai_learn_all_shared_email,
    ai_daily_email_cap = new.ai_daily_email_cap, learn_raw_retention_days = new.learn_raw_retention_days,
    learn_personal_email = new.learn_personal_email
  where true;
  return new;
end $function$;
