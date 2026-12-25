-- Keep existing RPC signatures and grants. Abort if the installed bodies differ.
do $recovery$
declare
  worker text := pg_get_functiondef('public.phase7_worker(uuid,text,jsonb)'::regprocedure);
  api text := pg_get_functiondef('public.phase7(uuid,text,jsonb)'::regprocedure);
begin
  if strpos(worker, $old$j.workspace_id::text || ':' || v_vendor, 7$old$) = 0
     or strpos(worker, $old$if op = 'claim' then$old$) = 0
     or strpos(api, $old$elsif v_entity_type = 'draft' and v_entity_id is not null then$old$) = 0 then
    raise exception 'Unexpected Phase 7 RPC version';
  end if;
  -- Daily and monthly budgets span both adapters.
  worker := replace(worker, $old$j.workspace_id::text || ':' || v_vendor, 7$old$, 'j.workspace_id::text, 7');
  worker := replace(worker, $old$if op = 'claim' then$old$, $new$
  if private.sha256_hex(v_text) is distinct from j.source_text_hash
     or (j.source_entity_type = 'draft' and
       (draft.use_original or draft.translation_status <> 'PENDING'
        or draft.target_language is distinct from j.target_language
        or draft.translation_confirmed_at is not null or not s.translation_outgoing_enabled)) then
    update private.translation_jobs set state = 'CANCELLED', lease = null,
      lease_expires_at = null, finished_at = now() where id = j.id;
    return '{"cancelled":true}'::jsonb;
  end if;

  if op = 'claim' then$new$);
  execute worker;
  api := replace(api, $old$elsif v_entity_type = 'draft' and v_entity_id is not null then$old$, $new$elsif v_entity_type = 'draft' and v_entity_id is not null then
      if not s.translation_outgoing_enabled or not exists (
        select from public.message_drafts d where d.id = v_entity_id
          and d.workspace_id = p_workspace and d.created_by = v_actor
          and d.author_source_text = v_text and d.target_language = v_target_lang
      ) then raise insufficient_privilege; end if;$new$);
  execute api;
end $recovery$;
