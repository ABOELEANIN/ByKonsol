-- What the customs broker reported stands beside what the organization wrote down in its customs file (docs/adr/0074, 0079).
-- The report is the word of the broker: it changes no file. A person takes a line over, checks it and saves it with its proof.
set local lock_timeout = '3s';

create function cst.fn_broker_reports(p_shipment uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'code', e.code, 'on', (e.happened_at at time zone 'Africa/Cairo')::date, 'reference', e.reference, 'note', e.note, 'broker', ops.fn_org_name(e.provider_organization_id), 'job', ops.fn_job_no(j.kind, j.seq)) order by e.happened_at, e.id), '[]')
  from ops.provider_job j join ops.provider_job_event e on e.job_id = j.id and e.undone_at is null
  where j.shipment_id = p_shipment and j.slot = 'CLEARANCE' and j.status in ('OPEN', 'DONE')
$$;
revoke execute on function cst.fn_broker_reports(uuid) from public, anon, authenticated;

create or replace function public.fn_file_get(p_file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid; f cst.customs_file; r cst.file_route; x record;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  select * into f from cst.customs_file c where c.id = p_file and c.tenant_id = v_t;
  if f.id is null then raise exception 'This customs file was not found'; end if;
  select * into r from cst.file_route where code = f.route;
  select * into x from cst.fn_file_facts(f.id);
  return jsonb_build_object('state', cst.fn_file_state(f), 'facts', to_jsonb(x), 'routes', cst.fn_file_routes(f),
    'file', to_jsonb(f) - 'tenant_id' - 'chosen_by' - 'ready_by' - 'closed_by' || jsonb_build_object('reference', (select s.reference from public.shipments s where s.id = f.shipment_id), 'regime', r.regime, 'built', r.built),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'step', i.step, 'kind', t.kind, 'stage', t.stage, 'only_when', t.only_when, 'who', t.who, 'status', i.status, 'reference', i.reference, 'valid_until', i.valid_until,
        'note', i.note, 'by', u.full_name, 'on', i.done_at::date) order by t.sort), '[]') from cst.customs_file_item i join cst.file_step t on t.code = i.step left join public.users u on u.id = i.done_by where i.file_id = f.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'on', e.happened_on, 'reference', e.reference, 'packages', e.packages, 'note', e.note, 'takes_back', e.takes_back, 'by', u.full_name,
        'back', exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)) order by e.id desc), '[]') from cst.customs_file_event e left join public.users u on u.id = e.created_by where e.file_id = f.id),
    'declarations', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'type', d.decl_type, 'regime', d.regime, 'status', d.status, 'fits', r.regime is null or d.regime = r.regime) order by d.created_at, d.id), '[]')
      from cst.declaration d where d.shipment_id = f.shipment_id and d.status <> 'CANCELLED'),
    'rules_changed', f.rules is not null and f.rules -> 'sources' is distinct from cst.fn_file_sources(r.sources),
    'modules', (select jsonb_agg(jsonb_build_object('code', c, 'on', public.fn_module_on(v_t, c), 'applies', c = any (r.modules)) order by n)
      from unnest(array['LCM', 'EDF', 'QIZ', 'COO', 'DRW', 'TAD', 'FZN', 'EZN', 'TMP', 'ICA', 'IDA', 'FNL']) with ordinality m (c, n)),
    'reports', cst.fn_broker_reports(f.shipment_id), 'papers', cst.fn_papers(f.id));
end $$;

select public.fn_app_change_note('Customs', 'A customs file (page CUSTOMS FILES) shows on its tab AT CUSTOMS what the customs broker reported in its portal. The report changes nothing by itself: a person checks a line against its paper and writes it down with the button CHECK AND WRITE DOWN.');
