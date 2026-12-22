-- A start signal from another app says whether it really started a run. Before, the API route guessed it from the age of the
-- shipment: a repeat within 5 seconds was reported as a new run. Now the transaction that inserted the shipment decides.
create function public.fn_flow_trigger_once(p_template uuid, p_type text, p_key text, p_payload jsonb default '{}'::jsonb,
  out shipment_id uuid, out started boolean)
language plpgsql security definer set search_path = public as $$
declare t public.templates; ref text; mcode text;
begin
  started := false;
  select * into t from public.templates where id = p_template;
  if not found then raise exception 'Template not found'; end if;
  if t.flow_version = 0 then raise exception 'This workflow is not published yet'; end if;
  if p_key is not null then
    select s.id into shipment_id from public.shipments s where s.template_id = p_template and s.trigger_key = p_key;
  end if;
  if shipment_id is null then
    select code into mcode from public.modules where id = t.module_id;
    ref := coalesce(nullif(p_payload->>'reference',''), mcode || '-' || to_char(now() at time zone 'Africa/Cairo', 'YYMMDD-HH24MISS') || '-' || substr(md5(random()::text), 1, 4));
    insert into public.shipments(created_by, tenant_id, module_id, template_id, reference, description, trigger_type, trigger_key, trigger_payload)
    values (auth.uid(), t.tenant_id, t.module_id, t.id, upper(ref), nullif(p_payload->>'description',''), p_type, p_key, coalesce(p_payload, '{}'))
    on conflict (template_id, trigger_key) where trigger_key is not null do nothing
    returning id into shipment_id;
    started := shipment_id is not null;
    if not started then
      -- somebody else sent the same key at the same moment and was first
      select s.id into shipment_id from public.shipments s where s.template_id = p_template and s.trigger_key = p_key;
    end if;
  end if;
  if started then perform public.fn_shipment_run(shipment_id);
  else perform public.fn_flow_log(shipment_id, null, 'DUPLICATE_BLOCKED', jsonb_build_object('key', p_key, 'type', p_type));
  end if;
end $$;
comment on function public.fn_flow_trigger_once(uuid, text, text, jsonb) is 'Starts a published workflow once per key. started = false: the run of this key was there already';
revoke all on function public.fn_flow_trigger_once(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.fn_flow_trigger_once(uuid, text, text, jsonb) to service_role;

-- same name, arguments and answer as before, for the callers inside the database
create or replace function public.fn_flow_trigger(p_template uuid, p_type text, p_key text, p_payload jsonb default '{}'::jsonb) returns uuid
language sql security definer set search_path = public as $$
  select shipment_id from public.fn_flow_trigger_once(p_template, p_type, p_key, p_payload)
$$;

create function public.fn_flow_webhook_start(p_token text, p_key text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tid uuid; r record;
begin
  select n.template_id into tid from public.workflow_nodes n join public.templates t on t.id = n.template_id
  where n.kind = 'START' and n.version = t.flow_version and n.config->>'trigger' = 'WEBHOOK' and n.config->>'token' = p_token;
  if tid is null then return jsonb_build_object('ok', false, 'error', 'Unknown or unpublished trigger link'); end if;
  select * into r from public.fn_flow_trigger_once(tid, 'WEBHOOK', coalesce(nullif(p_key,''), md5(p_payload::text)), p_payload);
  return jsonb_build_object('ok', true, 'shipment_id', r.shipment_id, 'duplicate', not r.started,
    'reference', (select s.reference from public.shipments s where s.id = r.shipment_id));
end $$;
comment on function public.fn_flow_webhook_start(text, text, jsonb) is 'Start signal of another app (/api/flow/trigger/<token>): the run, and whether it was there already';
revoke all on function public.fn_flow_webhook_start(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.fn_flow_webhook_start(text, text, jsonb) to service_role;
