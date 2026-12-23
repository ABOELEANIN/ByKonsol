-- An e-mail answer moves a step only when it comes from a person the question was sent to.
CREATE OR REPLACE FUNCTION public.fn_email_sync_save(p_secret text, p_kind text, p_mailbox uuid, p_messages jsonb, p_cursor jsonb, p_error text DEFAULT NULL::text, p_final boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_company uuid; v_email text; ms uuid; mp uuid;
  m jsonb; v_refs text[]; v_root text; v_thread uuid; v_msg uuid; v_date timestamptz;
  v_from text; v_inbound boolean; v_att boolean; v_text text;
  saved jsonb := '[]'::jsonb; replies jsonb := '[]'::jsonb; a record;
begin
  if not fn_email_secret_ok(p_secret) then raise exception 'not allowed'; end if;
  if p_kind = 'shared' then
    select company_id, email_address::text into v_company, v_email from organization_mailboxes where id = p_mailbox; ms := p_mailbox;
  else
    select company_id, email_address::text into v_company, v_email from user_mailboxes where id = p_mailbox; mp := p_mailbox;
  end if;
  if v_company is null then raise exception 'mailbox not found'; end if;

  for m in select value from jsonb_array_elements(coalesce(p_messages, '[]'::jsonb))
           order by coalesce(value->>'date', '') loop
    v_msg := null; v_thread := null;
    select em.id, em.thread_id into v_msg, v_thread
      from email_messages em join email_threads t on t.id = em.thread_id
     where (t.mailbox_id = ms or t.user_mailbox_id = mp)
       and (em.provider_message_id = m->>'key' or (m->>'message_id' is not null and em.message_id_header = m->>'message_id'))
     limit 1;
    if v_msg is not null then
      saved := saved || jsonb_build_object('key', m->>'key', 'message', v_msg, 'thread', v_thread, 'new', false);
      continue;
    end if;

    v_refs := coalesce(array(select jsonb_array_elements_text(coalesce(m->'references', '[]'::jsonb))), '{}');
    if m->>'in_reply_to' is not null then v_refs := v_refs || (m->>'in_reply_to'); end if;
    v_thread := null;
    if array_length(v_refs, 1) > 0 then
      select em.thread_id into v_thread
        from email_messages em join email_threads t on t.id = em.thread_id
       where (t.mailbox_id = ms or t.user_mailbox_id = mp) and em.message_id_header = any (v_refs)
       order by em.sent_at desc nulls last limit 1;
    end if;
    v_root := coalesce(v_refs[1], m->>'message_id', m->>'key');
    if v_thread is null then
      select id into v_thread from email_threads
       where (mailbox_id = ms or user_mailbox_id = mp) and provider_thread_id = v_root;
    end if;

    v_date := coalesce(nullif(m->>'date', '')::timestamptz, now());
    v_from := lower(coalesce(m->>'from', ''));
    v_inbound := v_from <> lower(v_email);
    v_att := jsonb_array_length(coalesce(m->'attachments', '[]'::jsonb)) > 0;
    v_text := left(coalesce(m->>'text', ''), 200000);

    if v_thread is null then
      insert into email_threads (company_id, mailbox_id, user_mailbox_id, provider_thread_id, subject, from_address,
                                 snippet, received_at, last_message_at, message_count, has_attachments, is_read)
      values (v_company, ms, mp, v_root, left(m->>'subject', 500), m->>'from', left(regexp_replace(v_text, '\s+', ' ', 'g'), 200),
              v_date, v_date, 0, false, true)
      returning id into v_thread;
    end if;

    v_msg := null;
    insert into email_messages (thread_id, company_id, provider_message_id, message_id_header, in_reply_to, references_ids,
        from_address, from_name, to_addresses, cc_addresses, bcc_addresses, subject, body_html, body_text, sent_at, attachments, is_sent)
    values (v_thread, v_company, m->>'key', m->>'message_id', m->>'in_reply_to',
        coalesce(array(select jsonb_array_elements_text(coalesce(m->'references', '[]'::jsonb))), '{}'),
        m->>'from', m->>'from_name',
        coalesce(array(select jsonb_array_elements_text(coalesce(m->'to', '[]'::jsonb))), '{}'),
        coalesce(array(select jsonb_array_elements_text(coalesce(m->'cc', '[]'::jsonb))), '{}'),
        coalesce(array(select jsonb_array_elements_text(coalesce(m->'bcc', '[]'::jsonb))), '{}'),
        left(m->>'subject', 500), left(m->>'html', 500000), v_text, v_date, coalesce(m->'attachments', '[]'::jsonb), not v_inbound)
    on conflict (thread_id, provider_message_id) do nothing
    returning id into v_msg;
    if v_msg is null then continue; end if;

    update email_threads t set
        message_count   = t.message_count + 1,
        has_attachments = t.has_attachments or v_att,
        received_at     = least(t.received_at, v_date),
        last_message_at = greatest(t.last_message_at, v_date),
        snippet      = case when v_date >= coalesce(t.last_message_at, v_date) then left(regexp_replace(v_text, '\s+', ' ', 'g'), 200) else t.snippet end,
        from_address = case when v_inbound and v_date >= coalesce(t.last_message_at, v_date) then m->>'from' else t.from_address end,
        is_read      = case when v_inbound and not coalesce((m->>'seen')::boolean, false) then false else t.is_read end,
        is_archived  = case when v_inbound then false else t.is_archived end
     where t.id = v_thread;

    saved := saved || jsonb_build_object('key', m->>'key', 'message', v_msg, 'thread', v_thread, 'new', true);

    if v_inbound then
      for a in select id from agent_email_threads
                where thread_id = v_thread and status in ('awaiting_reply', 'expired', 'escalated') and sent_at <= v_date loop
        -- only a person the question was sent to answers it; any other message goes to the people of the function
        if not exists (select 1 from email_messages q where q.thread_id = v_thread and q.sent_by_agent
            and v_from in (select lower(x) from unnest(q.to_addresses || q.cc_addresses) x)) then
          perform fn_agent_reply_escalate(a.id, 'An answer came from ' || coalesce(nullif(v_from, ''), 'an unknown sender') || ', who was not asked. Please read it and act on it.');
          continue;
        end if;
        update agent_email_threads set status = 'reply_received', reply_message_id = v_msg, reply_parsed = null,
               parse_attempts = 0, parse_error = null, reply_received_at = v_date, updated_at = now() where id = a.id;
        replies := replies || to_jsonb(a.id);
      end loop;
    end if;
  end loop;

  if p_final then
    if p_kind = 'shared' then
      update organization_mailboxes set sync_cursor = coalesce(p_cursor, sync_cursor), last_synced_at = now(),
             sync_status = case when p_error is null then 'ok' else 'error' end, sync_error = p_error, sync_lock_until = null
       where id = p_mailbox;
    else
      update user_mailboxes set sync_cursor = coalesce(p_cursor, sync_cursor), last_synced_at = now(),
             sync_status = case when p_error is null then 'ok' else 'error' end, sync_error = p_error, sync_lock_until = null
       where id = p_mailbox;
    end if;
  elsif p_cursor is not null then
    if p_kind = 'shared' then update organization_mailboxes set sync_cursor = p_cursor where id = p_mailbox;
    else update user_mailboxes set sync_cursor = p_cursor where id = p_mailbox; end if;
  end if;

  return jsonb_build_object('saved', saved, 'agent_replies', replies);
end $function$;
