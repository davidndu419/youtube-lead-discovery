begin;
set local plpgsql.check_asserts = on;

do $$
declare
  owner_a uuid := gen_random_uuid();
  owner_b uuid := gen_random_uuid();
  member_a uuid := gen_random_uuid();
  w_a uuid;
  w_b uuid;
  c_id uuid := gen_random_uuid();
  p_id uuid := gen_random_uuid();
  cm_id uuid := gen_random_uuid();
  cc_id uuid := gen_random_uuid();
  pe_id uuid := gen_random_uuid();
  draft_id uuid := gen_random_uuid();
  v_profile_id uuid;
  v_version_id uuid;
  token uuid;
  res jsonb;
  job_id uuid;
  reply_job_id uuid;
  thread_id uuid;
  conv_id uuid;
  msg_id uuid;
begin
  insert into auth.users(id, email) values
    (owner_a, owner_a || '@phase7.invalid'),
    (owner_b, owner_b || '@phase7.invalid'),
    (member_a, member_a || '@phase7.invalid');

  select initial_workspace_id into strict w_a from public.user_profiles where user_id = owner_a;
  select initial_workspace_id into strict w_b from public.user_profiles where user_id = owner_b;
  insert into public.workspace_members(workspace_id, user_id, role) values (w_a, member_a, 'member');

  -- 1. Privilege & RLS checks
  assert not has_function_privilege('anon', 'public.phase7(uuid,text,jsonb)', 'execute');
  assert not has_function_privilege('authenticated', 'public.phase7_worker(uuid,text,jsonb)', 'execute');
  assert not has_table_privilege('authenticated', 'public.translation_records', 'insert');
  assert not has_table_privilege('authenticated', 'public.translation_usage', 'insert');
  assert not has_column_privilege('authenticated', 'public.app_settings', 'translation_enabled', 'update');
  assert not has_column_privilege('authenticated', 'public.app_settings', 'preferred_language', 'update');

  -- Member denied configuration
  perform set_config('request.jwt.claim.sub', member_a::text, true);
  assert (public.phase7(w_a, 'status')->>'enabled')::boolean = false;
  begin
    perform public.phase7(w_a, 'configure', '{"enabled":true,"provider":"deepl_free","preferredLanguage":"en","charLimit":50000,"requestLimit":200}');
    raise exception 'Member configured translation';
  exception when insufficient_privilege then null;
  end;

  -- Cross-workspace denied
  perform set_config('request.jwt.claim.sub', owner_b::text, true);
  begin
    perform public.phase7(w_a, 'status');
    raise exception 'Cross-workspace read succeeded';
  exception when insufficient_privilege then null;
  end;

  -- 2. Owner configures Translation ON (with AI OFF) + BCP 47 + campaign language preferences
  perform set_config('request.jwt.claim.sub', owner_a::text, true);
  perform public.phase7(w_a, 'configure', '{"enabled":true,"paused":false,"provider":"deepl_free","fallbackProvider":"azure_translator_f0","autoFallback":true,"preferredLanguage":"en","automaticTranslation":false,"outgoingEnabled":true,"defaultReplyLanguage":"PROSPECT","charLimit":50000,"requestLimit":200}');
  res := public.phase7(w_a, 'status');
  assert (res->>'enabled')::boolean = true;
  assert (res->>'liveDispatchLocked')::boolean = true;
  assert res->>'preferredLanguage' = 'en';

  -- Reject non-free / AI provider & out-of-range limits
  begin
    perform public.phase7(w_a, 'configure', '{"enabled":true,"provider":"Gemini","preferredLanguage":"en","charLimit":50000,"requestLimit":200}');
    raise exception 'Accepted AI provider as translation provider';
  exception when invalid_parameter_value then null;
  end;

  -- Campaign creation & language preferences
  v_version_id := public.save_keyword_draft(w_a, 'Multilingual', '', '[{"phrase":"videos","kind":"POSITIVE","weight":45,"hard":false,"mode":"PHRASE","enabled":true}]', 40, 0, false);
  select kv.profile_id into strict v_profile_id from public.keyword_profile_versions kv where kv.id = v_version_id;
  perform public.activate_keyword_version(v_version_id);
  perform public.phase3_action(w_a, owner_a, gen_random_uuid(), c_id, 'create', jsonb_build_object('name', 'Spanish Video Editing Leads', 'mode', 'ONE_TIME'));
  perform public.assign_keyword_profile(c_id, v_profile_id);
  perform public.phase7(w_a, 'campaignLanguage', jsonb_build_object('campaign', c_id, 'expectedProspectLanguage', 'es', 'preferredReplyLanguage', 'es', 'autoTranslateIncoming', false, 'autoDetectLanguage', true));
  assert (select expected_prospect_language = 'es' and preferred_reply_language = 'es' from public.campaigns where id = c_id);

  -- 3. Local language detection & unknown/ambiguous handling (no fabricated confidence)
  insert into public.people(id, workspace_id, youtube_channel_id, display_name)
  values (p_id, w_a, 'UC' || repeat('T', 22), 'Prospect');
  insert into public.comments(id, workspace_id, youtube_comment_id, youtube_thread_id, youtube_video_id, author_person_id, author_channel_id, author_display_name, text_original, published_at)
  values (cm_id, w_a, 'yt-es-1', 'yt-thread-1', 'vid12345678', p_id, 'UC' || repeat('T', 22), 'Prospect', 'Necesito ayuda con la edición de mis videos.', now());

  assert (select language_code = 'es' and language_detection_source = 'local_heuristic' and language_confidence is null from public.comments where id = cm_id);
  assert (select language = 'und' and source = 'unknown' from private.detect_language_local('🔥🎬'));
  assert (select language = 'und' and source = 'unknown' from private.detect_language_local('Hello necesito ayuda with editing acciones'));
  assert (select language = 'ar' from private.detect_language_local('أحتاج إلى مساعدة في تعديل الفيديوهات'));
  assert (select language = 'hi' from private.detect_language_local('मुझे वीडियो एडिट करने में मदद चाहिए'));
  assert (select language = 'ja' from private.detect_language_local('動画の編集を手伝ってほしいです'));
  assert (select language = 'zh-Hans' from private.detect_language_local('我需要帮忙剪辑视频'));

  -- Language override preserves detected_language_code & text_original
  perform public.phase7(w_a, 'overrideLanguage', jsonb_build_object('entityType', 'comment', 'entityId', cm_id, 'sourceLanguage', 'pt-BR'));
  assert (select language_code = 'pt-BR' and detected_language_code = 'es' and language_override = 'pt-BR' and language_detection_source = 'operator_override' and text_original = 'Necesito ayuda con la edición de mis videos.' from public.comments where id = cm_id);
  perform public.phase7(w_a, 'overrideLanguage', jsonb_build_object('entityType', 'comment', 'entityId', cm_id, 'sourceLanguage', 'es'));

  -- 4. Queue translation, reserve, record, cache hit, invalidation, & deletion
  res := public.phase7(w_a, 'requestTranslation', jsonb_build_object('entityType', 'comment', 'entityId', cm_id, 'targetLanguage', 'en'));
  assert res->>'state' = 'QUEUED';
  job_id := (res->>'jobId')::uuid;

  update private.translation_jobs set state = 'PROCESSING', lease = gen_random_uuid(), lease_expires_at = now() + interval '2 minutes', attempts = 1 where id = job_id returning lease into strict token;
  assert (public.phase7_worker(token, 'claim')->'task'->>'text') = 'Necesito ayuda con la edición de mis videos.';
  -- A shared credential must stop at its server-wide cap, even for a fresh workspace.
  begin
    insert into private.provider_window values(gen_random_uuid(),'deepl_free',500000,clock_timestamp());
    assert public.phase7_worker(token,'reserve','{"provider":"deepl_free"}')='false'::jsonb;
    raise sqlstate 'Z1001';
  exception when sqlstate 'Z1001' then null;end;
  assert public.phase7_worker(token, 'reserve', '{"provider":"deepl_free"}') = 'true'::jsonb;
  assert public.phase7_worker(token, 'reserve', '{"provider":"deepl_free"}') = 'false'::jsonb;
  assert public.phase7_worker(token, 'record', '{"provider":"deepl_free","translatedText":"I need help editing my videos.","detectedSourceLanguage":"es","characterCount":43,"latencyMs":120}') = 'true'::jsonb;

  -- Cache hit consumes 0 characters & creates no new job
  res := public.phase7(w_a, 'requestTranslation', jsonb_build_object('entityType', 'comment', 'entityId', cm_id, 'targetLanguage', 'en'));
  assert res->>'state' = 'CACHED';
  assert res->'record'->>'text' = 'I need help editing my videos.';
  assert (select count(*) = 1 from private.translation_jobs where workspace_id = w_a);
  assert (select count(*) = 1 from public.translation_usage where workspace_id = w_a and cache_hit);
  assert (select count(*) = 1 from public.translation_usage where workspace_id = w_a and not cache_hit and estimated_cost = 0);

  -- The successful request above consumes the only slot. Cached reads still work.
  begin
  update public.app_settings set translation_request_limit=1 where workspace_id=w_a;
  assert public.phase7(w_a,'requestTranslation',jsonb_build_object('entityType','comment','entityId',cm_id,'targetLanguage','en'))->>'state' = 'CACHED';
  assert public.phase7(w_a,'requestTranslation',jsonb_build_object('entityType','comment','entityId',cm_id,'targetLanguage','fr'))->>'state' = 'QUOTA_EXHAUSTED';
  raise sqlstate 'Z7001';
  exception when sqlstate 'Z7001' then null; -- Roll back the synthetic provider cooldown.
  end;

  -- Expired entries must queue fresh work, even when a completed job already exists.
  begin
    update public.translation_records set retention_expires_at=now()-interval '1 second' where workspace_id=w_a;
    assert public.phase7(w_a,'requestTranslation',jsonb_build_object('entityType','comment','entityId',cm_id,'targetLanguage','en'))->>'state'='QUEUED';
    raise sqlstate 'Z7002';
  exception when sqlstate 'Z7002' then null;
  end;

  -- Override invalidates incompatible cache
  perform public.phase7(w_a, 'overrideLanguage', jsonb_build_object('entityType', 'comment', 'entityId', cm_id, 'sourceLanguage', 'pt'));
  assert (select count(*) = 0 from public.translation_records where workspace_id = w_a and superseded_at is null);
  perform public.phase7(w_a, 'overrideLanguage', jsonb_build_object('entityType', 'comment', 'entityId', cm_id, 'sourceLanguage', 'es'));

  -- 5. Relevance & Prospect integration (AI OFF + Translation ON)
  insert into public.campaign_comments(id, workspace_id, campaign_id, comment_id) values (cc_id, w_a, c_id, cm_id);
  perform public.reprocess_campaign_comments(c_id);
  select id into strict pe_id from public.potential_engagements where campaign_comment_id = cc_id;
  perform public.review_prospect(w_a, pe_id, 'REVIEWED');
  assert (public.campaign_relevance(c_id)->'rows'->0->>'language_code') = 'es';
  assert ((public.prospect_page(w_a, 'candidates', c_id, null, pe_id))->0->>'language_code') = 'es';

  -- 6. Outgoing translation preview, exact-text confirmation & Phase 8 submit gate
  insert into public.youtube_workload_controls(workspace_id, pause_all, pause_publishing, pause_monitoring)
  values (w_a, false, false, false)
  on conflict (workspace_id) do update set pause_all = false, pause_publishing = false, pause_monitoring = false;

  insert into public.youtube_connections(workspace_id, connected_by_user_id, youtube_channel_id, credential_revision, connection_status, granted_scopes, encrypted_refresh_token, encryption_key_version)
  values (w_a, owner_a, 'UC' || repeat('O', 22), gen_random_uuid(), 'CONNECTED', array['https://www.googleapis.com/auth/youtube.force-ssl'], 'fixture', 'fixture');

  perform public.phase7(w_a, 'saveTranslationDraft', jsonb_build_object(
    'draftId', draft_id,
    'targetId', pe_id,
    'follow', false,
    'text', 'Hi! What kind of videos are you looking to edit?',
    'sourceLanguage', 'en',
    'targetLanguage', 'es',
    'translatedText', '¡Hola! ¿Qué tipo de videos buscas editar?',
    'provider', 'deepl_free',
    'model', 'deepl-v2-free',
    'status', 'COMPLETED',
    'useOriginal', false
  ));

  -- Unconfirmed translated draft MUST NOT publish
  assert (public.phase8_submit(w_a, owner_a, pe_id, false, draft_id, '¡Hola! ¿Qué tipo de videos necesitas editar?', true, false)->>'state') = 'TRANSLATION_CONFIRMATION_REQUIRED';

  -- Confirm exact final text
  perform public.phase7(w_a, 'confirmTranslationDraft', jsonb_build_object(
    'draftId', draft_id,
    'targetId', pe_id,
    'finalText', '¡Hola! ¿Qué tipo de videos necesitas editar?',
    'targetLanguage', 'es'
  ));

  -- Editing after confirmation invalidates confirmation
  perform public.phase7(w_a, 'saveTranslationDraft', jsonb_build_object(
    'draftId', draft_id,
    'targetId', pe_id,
    'follow', false,
    'text', 'Hi! What kind of videos are you looking to edit?',
    'sourceLanguage', 'en',
    'targetLanguage', 'es',
    'translatedText', '¡Hola! ¿Qué videos necesitas editar?',
    'provider', 'deepl_free',
    'model', 'deepl-v2-free',
    'status', 'EDITED',
    'useOriginal', false
  ));
  assert (select count(*) = 1 from public.audit_logs where workspace_id = w_a and action = 'translation.draft_edited_after_confirmation');
  assert (public.phase8_submit(w_a, owner_a, pe_id, false, draft_id, '¡Hola! ¿Qué videos necesitas editar?', true, false)->>'state') = 'TRANSLATION_CONFIRMATION_REQUIRED';

  -- Re-confirm exact final text and submit to Phase 8
  perform public.phase7(w_a, 'confirmTranslationDraft', jsonb_build_object(
    'draftId', draft_id,
    'targetId', pe_id,
    'finalText', '¡Hola! ¿Qué tipo de videos necesitas editar?',
    'targetLanguage', 'es'
  ));
  res := public.phase8_submit(w_a, owner_a, pe_id, false, draft_id, '¡Hola! ¿Qué tipo de videos necesitas editar?', true, false);
  assert res->>'state' = 'QUEUED';
  reply_job_id := (res->>'job')::uuid;
  assert (select generated_by = 'OPERATOR' and source_text = '¡Hola! ¿Qué tipo de videos necesitas editar?' and author_source_text = 'Hi! What kind of videos are you looking to edit?' and target_language = 'es' and translation_edited_by_user = true from public.reply_jobs where id = reply_job_id);

  -- Simulate Phase 8 publication & inbound prospect reply activation
  update public.reply_jobs set publishing_status = 'PUBLISHING', lease = gen_random_uuid(), lease_until = now() + interval '2 minutes', dispatched_at = now() where id = reply_job_id returning lease into strict token;
  perform public.phase8_published(reply_job_id, token, 'yt-op-reply-1', now());
  select id into strict thread_id from public.monitored_threads where operator_reply_job_id = reply_job_id;
  update public.monitor_jobs set status = 'RUNNING', lease_owner = token::text, lease_expires_at = now() + interval '2 minutes' where monitored_thread_id = thread_id;
  perform public.phase8_observe(
    (select id from public.monitor_jobs where monitored_thread_id = thread_id),
    token,
    jsonb_build_array(jsonb_build_object('id', 'yt-contact-reply-1', 'parent', 'yt-es-1', 'author', 'UC' || repeat('T', 22), 'body', 'Sí, necesito editar cinco videos cada semana.', 'published', now() + interval '1 minute')),
    null
  );

  select id into strict conv_id from public.conversations where monitored_thread_id = thread_id;
  select id into strict msg_id from public.conversation_messages where conversation_id = conv_id and sender_type = 'CONTACT';
  assert (select language_code = 'es' from public.conversation_messages where id = msg_id);
  assert (select count(*) = 2 from public.conversation_messages where conversation_id = conv_id);
  assert (public.phase8_inbox(w_a, owner_a, 'messages', conv_id, 0, '')->1->>'language_code') = 'es';

  -- 7. Independence: pausing/disabling translation does NOT affect AI or manual mode
  perform public.phase7(w_a, 'requestTranslation', jsonb_build_object('entityType', 'conversation_message', 'entityId', msg_id, 'targetLanguage', 'en'));
  perform public.phase7(w_a, 'configure', '{"enabled":false,"paused":true,"provider":"deepl_free","preferredLanguage":"en","charLimit":50000,"requestLimit":200}');
  assert (select count(*) = 0 from private.translation_jobs where workspace_id = w_a and state in ('QUEUED', 'PROCESSING', 'RETRY', 'QUOTA_DEFERRED'));
  assert (select status = 'DRAFT' from public.campaigns where id = c_id);

  -- Source deletion propagates to translation_records
  perform public.phase7(w_a, 'configure', '{"enabled":true,"paused":false,"provider":"deepl_free","preferredLanguage":"en","charLimit":50000,"requestLimit":200}');
  res := public.phase7(w_a, 'requestTranslation', jsonb_build_object('entityType', 'comment', 'entityId', cm_id, 'targetLanguage', 'fr'));
  job_id := (res->>'jobId')::uuid;
  update private.translation_jobs set state = 'PROCESSING', lease = gen_random_uuid(), lease_expires_at = now() + interval '2 minutes', attempts = 1 where id = job_id returning lease into strict token;
  perform public.phase7_worker(token, 'reserve', '{"provider":"deepl_free"}');
  perform public.phase7_worker(token, 'record', '{"provider":"deepl_free","translatedText":"J''ai besoin d''aide","characterCount":43}');
  assert (select count(*) = 1 from public.translation_records where source_entity_id = cm_id and target_language = 'fr');
  update public.comments set source_data_status = 'DELETED' where id = cm_id;
  assert (select count(*) = 0 from public.translation_records where source_entity_id = cm_id);
end $$;

rollback;
