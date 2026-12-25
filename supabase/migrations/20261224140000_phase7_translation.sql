begin;

-- 1. Update app_settings for independent Phase 7 translation controls & BCP 47 support
do $$
declare
  c text;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.app_settings'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%preferred_language%'
  loop
    execute format('alter table public.app_settings drop constraint %I', c);
  end loop;
end $$;

alter table public.app_settings
  add constraint app_settings_preferred_language_check
    check (preferred_language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  add column translation_fallback_provider text
    check (translation_fallback_provider is null or translation_fallback_provider in ('deepl_free', 'azure_translator_f0')),
  add column translation_auto_fallback boolean not null default false,
  add column translation_pause boolean not null default false,
  add column translation_char_limit integer not null default 50000
    check (translation_char_limit between 1000 and 500000),
  add column translation_request_limit integer not null default 200
    check (translation_request_limit between 1 and 2000),
  add column translation_outgoing_enabled boolean not null default true,
  add column translation_config_version integer not null default 1
    check (translation_config_version > 0);

update public.app_settings
set translation_provider = 'deepl_free'
where translation_provider is null
   or translation_provider not in ('deepl_free', 'azure_translator_f0');

alter table public.app_settings
  alter column translation_provider set default 'deepl_free',
  add constraint app_settings_translation_provider_check
    check (translation_provider is null or translation_provider in ('deepl_free', 'azure_translator_f0'));

revoke update (
  translation_enabled,
  translation_provider,
  translation_fallback_provider,
  translation_auto_fallback,
  preferred_language,
  automatic_translation,
  default_reply_language,
  translation_pause,
  translation_char_limit,
  translation_request_limit,
  translation_outgoing_enabled,
  translation_config_version
) on public.app_settings from authenticated;

-- 2. Campaign language preferences
alter table public.campaigns
  add column expected_prospect_language text
    check (expected_prospect_language is null or expected_prospect_language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  add column preferred_reply_language text
    check (preferred_reply_language is null or preferred_reply_language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  add column auto_translate_incoming boolean,
  add column auto_detect_language boolean not null default true;

-- 3. Source language detection & operator override fields on comments & conversation_messages
alter table public.comments
  add column detected_language_code text,
  add column language_detection_source text
    check (language_detection_source is null or language_detection_source in ('local_heuristic', 'provider', 'operator_override', 'unknown')),
  add column language_detected_at timestamptz,
  add column language_override text
    check (language_override is null or language_override ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  add column language_overridden_by uuid references auth.users(id) on delete set null,
  add column language_overridden_at timestamptz;

alter table public.conversation_messages
  add column detected_language_code text,
  add column language_detection_source text
    check (language_detection_source is null or language_detection_source in ('local_heuristic', 'provider', 'operator_override', 'unknown')),
  add column language_detected_at timestamptz,
  add column language_override text
    check (language_override is null or language_override ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  add column language_overridden_by uuid references auth.users(id) on delete set null,
  add column language_overridden_at timestamptz,
  add column translation_provider text,
  add column author_source_text text,
  add column author_source_language text,
  add column translation_edited_by_user boolean not null default false;

-- 4. Enhance translation_records & translation_usage
do $$
declare
  c text;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.translation_records'::regclass
      and contype = 'u'
  loop
    execute format('alter table public.translation_records drop constraint %I', c);
  end loop;
end $$;

alter table public.translation_records
  add column config_version integer not null default 1 check (config_version > 0),
  add column error_category text,
  add column superseded_at timestamptz,
  add column retention_expires_at timestamptz,
  add column detected_source_language text,
  add column detection_confidence numeric(5,4)
    check (detection_confidence is null or (detection_confidence between 0 and 1)),
  add constraint translation_records_status_check
    check (status in ('PENDING', 'COMPLETED', 'FAILED', 'SUPERSEDED', 'CANCELLED'));

create unique index translation_records_active_cache_idx
  on public.translation_records (
    workspace_id,
    source_text_hash,
    source_language,
    target_language,
    provider,
    model,
    normalization_version,
    config_version
  )
  where superseded_at is null;

alter table public.translation_usage
  add column operation_type text not null default 'translate'
    check (operation_type in ('translate', 'detect', 'usage')),
  add column character_count integer not null default 0 check (character_count >= 0),
  add column billable_character_estimate integer not null default 0 check (billable_character_estimate >= 0),
  add column cache_hit boolean not null default false,
  add column estimated_cost numeric(12,6) not null default 0 check (estimated_cost = 0),
  add column latency_ms integer check (latency_ms is null or latency_ms >= 0),
  add column correlation_id uuid not null default gen_random_uuid(),
  add column fallback_from_provider text,
  add column provider_reported_count integer,
  add column provider_reported_limit integer;

-- RLS policies: read-only for authenticated workspace members; no direct REST writes
grant select on table public.translation_records to authenticated;
grant select on table public.translation_usage to authenticated;

create policy translation_records_member_select
on public.translation_records
for select
to authenticated
using (public.has_workspace_capability(workspace_id, 'workspace.read'));

create policy translation_usage_member_select
on public.translation_usage
for select
to authenticated
using (public.has_workspace_capability(workspace_id, 'workspace.read'));

-- 5. Outgoing translation preview & confirmation fields on message_drafts & reply_jobs
alter table public.message_drafts
  add column author_source_text text,
  add column source_language text,
  add column target_language text,
  add column translation_provider text,
  add column translation_model text,
  add column translation_record_id uuid references public.translation_records(id) on delete set null,
  add column translation_status text not null default 'NONE'
    check (translation_status in ('NONE', 'PENDING', 'COMPLETED', 'FAILED', 'EDITED')),
  add column translation_version integer not null default 1 check (translation_version > 0),
  add column approved_text text,
  add column approved_text_hash text,
  add column translation_confirmed_by uuid references auth.users(id) on delete set null,
  add column use_original boolean not null default false;

alter table public.reply_jobs
  add column translation_origin uuid references public.translation_records(id) on delete set null,
  add column translation_provider text,
  add column translation_model text,
  add column author_source_text text,
  add column author_source_language text,
  add column target_language text,
  add column translation_edited_by_user boolean not null default false;

-- 6. Durable private translation queue & transactional quota holds
create table private.translation_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_entity_type text not null check (source_entity_type in ('comment', 'conversation_message', 'draft')),
  source_entity_id uuid not null,
  source_text_hash text not null,
  source_language text not null,
  target_language text not null,
  provider text,
  model text,
  state text not null default 'QUEUED'
    check (state in ('QUEUED', 'PROCESSING', 'COMPLETED', 'CACHED', 'QUOTA_DEFERRED', 'RETRY', 'UNAVAILABLE', 'FAILED', 'CANCELLED')),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts > 0),
  due timestamptz not null default now(),
  lease uuid,
  lease_expires_at timestamptz,
  correlation_id uuid not null default gen_random_uuid(),
  idempotency_key text not null,
  character_estimate integer not null default 0 check (character_estimate >= 0),
  error text,
  translation_record_id uuid references public.translation_records(id) on delete set null,
  requested_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (workspace_id, idempotency_key)
);

create index translation_jobs_due_idx
  on private.translation_jobs (state, due)
  where state in ('QUEUED', 'PROCESSING', 'RETRY', 'QUOTA_DEFERRED');

create index translation_jobs_workspace_idx
  on private.translation_jobs (workspace_id, created_at desc);

create table private.translation_holds (
  id uuid primary key default gen_random_uuid(),
  job uuid not null references private.translation_jobs(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider text not null,
  attempt integer not null,
  character_estimate integer not null check (character_estimate >= 0),
  status text not null default 'RESERVED' check (status in ('RESERVED', 'CONSUMED', 'RELEASED')),
  created_at timestamptz not null default clock_timestamp(),
  unique (job, attempt, provider)
);

create index translation_holds_window_idx
  on private.translation_holds (workspace_id, provider, created_at desc);

revoke all on private.translation_jobs, private.translation_holds from public, anon, authenticated;

-- 7. Helper functions: sha256, audit, local language detector
create function private.sha256_hex(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(coalesce(p_text, ''), 'UTF8'), 'sha256'), 'hex');
$$;

create function private.translation_audit(
  p_workspace uuid,
  p_actor uuid,
  p_action text,
  p_target_type text,
  p_target_id uuid,
  p_metadata jsonb default '{}'::jsonb
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs(workspace_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_workspace, p_actor, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb));
$$;

create function private.detect_language_local(p_text text)
returns table(language text, source text)
language plpgsql
immutable
set search_path = ''
as $$
declare
  cleaned text;
  ar_count int := 0;
  hi_count int := 0;
  ja_count int := 0;
  zh_count int := 0;
  latin_words text[];
  es_score int := 0;
  fr_score int := 0;
  pt_score int := 0;
  de_score int := 0;
  en_score int := 0;
  max_score int := 0;
  ties int := 0;
  best_lang text := 'und';
begin
  cleaned := coalesce(p_text, '');
  cleaned := regexp_replace(cleaned, 'https?://\S+', ' ', 'gi');
  cleaned := regexp_replace(cleaned, '@[A-Za-z0-9_.-]+', ' ', 'g');
  cleaned := btrim(regexp_replace(cleaned, '\s+', ' ', 'g'));
  if cleaned = '' or char_length(cleaned) < 2 then
    language := 'und'; source := 'unknown'; return next; return;
  end if;

  ar_count := char_length(regexp_replace(cleaned, '[^\u0600-\u06FF]', '', 'g'));
  hi_count := char_length(regexp_replace(cleaned, '[^\u0900-\u097F]', '', 'g'));
  ja_count := char_length(regexp_replace(cleaned, '[^\u3040-\u30FF]', '', 'g'));
  zh_count := char_length(regexp_replace(cleaned, '[^\u4E00-\u9FFF]', '', 'g'));

  if ja_count >= 2 and ar_count = 0 and hi_count = 0 then
    language := 'ja'; source := 'local_heuristic'; return next; return;
  end if;
  if ar_count >= 3 and hi_count = 0 and zh_count = 0 and ja_count = 0 then
    language := 'ar'; source := 'local_heuristic'; return next; return;
  end if;
  if hi_count >= 3 and ar_count = 0 and zh_count = 0 and ja_count = 0 then
    language := 'hi'; source := 'local_heuristic'; return next; return;
  end if;
  if zh_count >= 2 and ja_count = 0 and ar_count = 0 and hi_count = 0 then
    language := 'zh-Hans'; source := 'local_heuristic'; return next; return;
  end if;
  if (ar_count > 0)::int + (hi_count > 0)::int + (ja_count > 0)::int + (zh_count > 0)::int > 1 then
    language := 'und'; source := 'unknown'; return next; return;
  end if;

  latin_words := regexp_split_to_array(lower(regexp_replace(cleaned, '[^a-zA-Z\u00C0-\u024F\s¿¡]', ' ', 'g')), '\s+');
  latin_words := array_remove(latin_words, '');
  if coalesce(array_length(latin_words, 1), 0) < 2 then
    if cleaned ~ '[ñ¿¡]' then language := 'es'; source := 'local_heuristic'; return next; return; end if;
    if cleaned ~ '[ãõç]' then language := 'pt'; source := 'local_heuristic'; return next; return; end if;
    if cleaned ~ '[ß]' then language := 'de'; source := 'local_heuristic'; return next; return; end if;
    language := 'und'; source := 'unknown'; return next; return;
  end if;

  if cleaned ~ '[ñ¿¡áéíóú]' then es_score := es_score + 2; end if;
  if cleaned ~* '\m(necesito|ayuda|para|como|cómo|puedo|invertir|acciones|videos|edici[oó]n|hola|gracias|sí|si|quiero|mis|con|una|qué|que|est[aá]s)\M' then
    es_score := es_score + (select count(*) from unnest(latin_words) w where w in ('necesito','ayuda','para','como','cómo','puedo','invertir','acciones','videos','edición','edicion','hola','gracias','sí','quiero','mis','con','una','qué','estás','estas','cinco','cada','semana'));
  end if;

  if cleaned ~ '[çœàèùêîôûëï]' then fr_score := fr_score + 2; end if;
  fr_score := fr_score + (select count(*) from unnest(latin_words) w where w in ('bonjour','merci','comment','avec','pour','vous','nous','suis','besoin','aide','vidéo','vidéos','investir','actions','pouvez','est'));

  if cleaned ~ '[ãõçêôáéíóú]' then pt_score := pt_score + 1; end if;
  if cleaned ~ '[ãõ]' then pt_score := pt_score + 3; end if;
  pt_score := pt_score + (select count(*) from unnest(latin_words) w where w in ('não','nao','olá','ola','obrigado','obrigada','você','voce','preciso','ajuda','como','posso','investir','ações','acoes','vídeos','editar'));

  if cleaned ~ '[ßäöü]' then de_score := de_score + 2; end if;
  de_score := de_score + (select count(*) from unnest(latin_words) w where w in ('ich','nicht','wie','bitte','danke','für','fuer','und','mit','ein','eine','hilfe','brauche','kann','investieren','aktien','hallo'));

  en_score := (select count(*) from unnest(latin_words) w where w in ('the','and','is','are','how','what','can','you','your','help','need','with','for','about','this','that','thanks','hello','hi','want','editing','videos','invest','investing','stocks','shares','yes'));

  max_score := greatest(es_score, fr_score, pt_score, de_score, en_score);
  if max_score < 2 then
    language := 'und'; source := 'unknown'; return next; return;
  end if;

  -- Mixed-language check: if two distinct languages both have strong signals (>= 2 and within 1 of max), mark undetermined
  ties := (es_score >= 2 and es_score >= max_score - 1)::int
        + (fr_score >= 2 and fr_score >= max_score - 1)::int
        + (pt_score >= 2 and pt_score >= max_score - 1)::int
        + (de_score >= 2 and de_score >= max_score - 1)::int
        + (en_score >= 2 and en_score >= max_score - 1)::int;
  if ties > 1 then
    language := 'und'; source := 'unknown'; return next; return;
  end if;

  if es_score = max_score then best_lang := 'es';
  elsif fr_score = max_score then best_lang := 'fr';
  elsif pt_score = max_score then best_lang := 'pt';
  elsif de_score = max_score then best_lang := 'de';
  elsif en_score = max_score then best_lang := 'en';
  end if;

  language := best_lang;
  source := 'local_heuristic';
  return next;
end $$;

-- 8. Invalidation, retention & pause triggers
create function private.translation_cancel_on_pause()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.translation_enabled or new.translation_pause then
    update private.translation_jobs
    set state = 'CANCELLED', lease = null, lease_expires_at = null, finished_at = now()
    where workspace_id = new.workspace_id
      and state in ('QUEUED', 'PROCESSING', 'RETRY', 'QUOTA_DEFERRED');
  end if;
  return null;
end $$;

create trigger translation_cancel_on_pause
after update of translation_enabled, translation_pause on public.app_settings
for each row execute function private.translation_cancel_on_pause();

create function private.invalidate_comment_translations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.translation_records
    where workspace_id = old.workspace_id
      and source_entity_type = 'comment'
      and source_entity_id = old.id;
    delete from private.translation_jobs
    where workspace_id = old.workspace_id
      and source_entity_type = 'comment'
      and source_entity_id = old.id;
    return old;
  end if;

  if new.source_data_status <> 'AVAILABLE' then
    delete from public.translation_records
    where workspace_id = new.workspace_id
      and source_entity_type = 'comment'
      and source_entity_id = new.id;
    update private.translation_jobs
    set state = 'CANCELLED', lease = null, lease_expires_at = null, finished_at = now()
    where workspace_id = new.workspace_id
      and source_entity_type = 'comment'
      and source_entity_id = new.id
      and state in ('QUEUED', 'PROCESSING', 'RETRY', 'QUOTA_DEFERRED');
  elsif new.text_original is distinct from old.text_original
     or new.language_override is distinct from old.language_override then
    update public.translation_records
    set status = 'SUPERSEDED', superseded_at = now()
    where workspace_id = new.workspace_id
      and source_entity_type = 'comment'
      and source_entity_id = new.id
      and superseded_at is null;
  end if;
  return new;
end $$;

create trigger comments_translation_invalidation
after update of text_original, source_data_status, language_override or delete on public.comments
for each row execute function private.invalidate_comment_translations();

create function private.invalidate_message_translations()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.translation_records
    where workspace_id = old.workspace_id
      and source_entity_type = 'conversation_message'
      and source_entity_id = old.id;
    delete from private.translation_jobs
    where workspace_id = old.workspace_id
      and source_entity_type = 'conversation_message'
      and source_entity_id = old.id;
    return old;
  end if;

  if new.original_text is distinct from old.original_text
     or new.language_override is distinct from old.language_override then
    update public.translation_records
    set status = 'SUPERSEDED', superseded_at = now()
    where workspace_id = new.workspace_id
      and source_entity_type = 'conversation_message'
      and source_entity_id = new.id
      and superseded_at is null;
  end if;
  return new;
end $$;

create trigger conversation_messages_translation_invalidation
after update of original_text, language_override or delete on public.conversation_messages
for each row execute function private.invalidate_message_translations();

create function private.detect_comment_language_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  det record;
begin
  if new.language_code is null and new.language_override is null then
    select * into det from private.detect_language_local(new.text_original);
    new.detected_language_code := det.language;
    new.language_code := det.language;
    new.language_detection_source := det.source;
    new.language_detected_at := now();
    new.language_confidence := null;
  end if;
  return new;
end $$;

create trigger comments_auto_detect_language
before insert on public.comments
for each row execute function private.detect_comment_language_on_insert();

create function private.auto_enqueue_prospect_translation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cc public.campaign_comments;
  cp public.campaigns;
  cm public.comments;
  s public.app_settings;
begin
  select * into strict cc from public.campaign_comments where id = new.campaign_comment_id;
  select * into strict cp from public.campaigns where id = cc.campaign_id;
  select * into strict cm from public.comments where id = cc.comment_id;
  select * into strict s from public.app_settings where workspace_id = new.workspace_id;

  if cm.source_data_status = 'AVAILABLE'
     and coalesce(cp.auto_translate_incoming, s.automatic_translation)
     and cm.language_code is not null
     and cm.language_code <> 'und' then
    perform private.maybe_enqueue_translation(
      new.workspace_id,
      'comment',
      cm.id,
      cm.text_original,
      coalesce(cm.language_override, cm.language_code),
      s.preferred_language
    );
  end if;
  return null;
end $$;

create trigger potential_engagements_auto_translate
after insert on public.potential_engagements
for each row execute function private.auto_enqueue_prospect_translation();

-- 9. Helper to enqueue translation idempotently when auto-translation is enabled
create function private.maybe_enqueue_translation(
  p_workspace uuid,
  p_entity_type text,
  p_entity_id uuid,
  p_text text,
  p_source_lang text,
  p_target_lang text,
  p_actor uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_settings;
  v_hash text;
  v_provider text;
  v_model text;
  v_job_id uuid;
  v_idem text;
begin
  select * into strict s from public.app_settings where workspace_id = p_workspace;
  if not s.translation_enabled or s.translation_pause then
    return null;
  end if;
  if p_source_lang is null or p_source_lang = 'und' or p_target_lang is null or p_target_lang = 'und' or lower(p_source_lang) = lower(p_target_lang) then
    return null;
  end if;

  v_provider := coalesce(s.translation_provider, 'deepl_free');
  v_model := case v_provider when 'deepl_free' then 'deepl-v2-free' else 'azure-v3-f0' end;
  v_hash := private.sha256_hex(p_text);

  if exists (
    select 1 from public.translation_records r
    where r.workspace_id = p_workspace
      and r.source_text_hash = v_hash
      and r.source_language = p_source_lang
      and r.target_language = p_target_lang
      and r.provider = v_provider
      and r.model = v_model
      and r.normalization_version = 1
      and r.config_version = s.translation_config_version
      and r.superseded_at is null
      and r.status = 'COMPLETED'
  ) then
    return null;
  end if;

  v_idem := p_entity_type || ':' || p_entity_id::text || ':' || v_hash || ':' || p_source_lang || ':' || p_target_lang || ':' || s.translation_config_version::text;
  insert into private.translation_jobs(
    workspace_id, source_entity_type, source_entity_id, source_text_hash,
    source_language, target_language, provider, model, idempotency_key,
    character_estimate, requested_by
  )
  values (
    p_workspace, p_entity_type, p_entity_id, v_hash,
    p_source_lang, p_target_lang, v_provider, v_model, v_idem,
    greatest(1, char_length(p_text)), p_actor
  )
  on conflict (workspace_id, idempotency_key) do nothing
  returning id into v_job_id;

  return v_job_id;
end $$;

-- 10. Public Phase 7 RPC
create function public.phase7(
  p_workspace uuid,
  p_action text default 'status',
  p_data jsonb default '{}'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_settings;
  v_actor uuid := auth.uid();
  v_cap text;
  v_campaign uuid := (p_data->>'campaign')::uuid;
  v_entity_type text := p_data->>'entityType';
  v_entity_id uuid := (p_data->>'entityId')::uuid;
  v_provider text := p_data->>'provider';
  v_fallback text := nullif(btrim(p_data->>'fallbackProvider'), '');
  v_pref_lang text := btrim(coalesce(p_data->>'preferredLanguage', ''));
  v_reply_lang text := btrim(coalesce(p_data->>'defaultReplyLanguage', ''));
  v_source_lang text := nullif(btrim(coalesce(p_data->>'sourceLanguage', '')), '');
  v_target_lang text := nullif(btrim(coalesce(p_data->>'targetLanguage', '')), '');
  v_text text := p_data->>'text';
  v_final_text text := p_data->>'finalText';
  v_draft_id uuid := (p_data->>'draftId')::uuid;
  v_target_id uuid := (p_data->>'targetId')::uuid;
  v_follow boolean := coalesce((p_data->>'follow')::boolean, false);
  v_hash text;
  v_model text;
  v_record public.translation_records;
  v_job private.translation_jobs;
  v_draft public.message_drafts;
  v_comment public.comments;
  v_msg public.conversation_messages;
  v_det record;
  v_chars_used bigint := 0;
  v_reqs_24h bigint := 0;
  v_hits_30d bigint := 0;
  v_errors_30d bigint := 0;
  v_blocked_30d bigint := 0;
  v_idem text;
  v_was_confirmed boolean := false;
  v_bcp47 text := '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$';
begin
  v_cap := case
    when p_action in ('status') then 'workspace.read'
    when p_action in ('saveTranslationDraft', 'confirmTranslationDraft', 'clearTranslationDraft') then 'publishing.manage'
    else 'campaigns.manage'
  end;

  if not coalesce(public.has_workspace_capability(p_workspace, v_cap), false) then
    raise insufficient_privilege;
  end if;

  select * into strict s from public.app_settings where workspace_id = p_workspace;

  if p_action = 'status' then
    select
      coalesce(sum(character_count) filter (where created_at > now() - interval '30 days' and not cache_hit and success), 0),
      coalesce(count(*) filter (where created_at > now() - interval '24 hours' and not cache_hit), 0),
      coalesce(count(*) filter (where created_at > now() - interval '30 days' and cache_hit), 0),
      coalesce(count(*) filter (where created_at > now() - interval '30 days' and not success), 0),
      coalesce(count(*) filter (where created_at > now() - interval '30 days' and error_category in ('POLICY_BLOCKED', 'QUOTA')), 0)
    into v_chars_used, v_reqs_24h, v_hits_30d, v_errors_30d, v_blocked_30d
    from public.translation_usage
    where workspace_id = p_workspace;

    return jsonb_build_object(
      'enabled', s.translation_enabled,
      'paused', s.translation_pause,
      'provider', coalesce(s.translation_provider, 'deepl_free'),
      'fallbackProvider', s.translation_fallback_provider,
      'autoFallback', s.translation_auto_fallback,
      'preferredLanguage', s.preferred_language,
      'automaticTranslation', s.automatic_translation,
      'outgoingEnabled', s.translation_outgoing_enabled,
      'defaultReplyLanguage', s.default_reply_language,
      'charLimit', s.translation_char_limit,
      'requestLimit', s.translation_request_limit,
      'configVersion', s.translation_config_version,
      'liveDispatchLocked', true,
      'lockReason', 'Free-only provider isolation and external data-processing permission remain unverified until Phase 12.',
      'usage', jsonb_build_object(
        'charsUsed30d', v_chars_used,
        'charsLimit', s.translation_char_limit,
        'estimatedCharsRemaining', greatest(0, s.translation_char_limit - v_chars_used),
        'requests24h', v_reqs_24h,
        'requestLimit24h', s.translation_request_limit,
        'estimatedRequestsRemaining', greatest(0, s.translation_request_limit - v_reqs_24h),
        'cacheHits30d', v_hits_30d,
        'errors30d', v_errors_30d,
        'blocked30d', v_blocked_30d
      ),
      'cache', (
        select jsonb_build_object(
          'validEntries', count(*) filter (where superseded_at is null and status = 'COMPLETED'),
          'supersededEntries', count(*) filter (where superseded_at is not null or status = 'SUPERSEDED')
        )
        from public.translation_records
        where workspace_id = p_workspace
      ),
      'recent', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from (
          select j.id, j.source_entity_type, j.source_entity_id, j.source_language, j.target_language,
                 j.provider, j.model, j.state, j.error, j.character_estimate, j.created_at, j.finished_at
          from private.translation_jobs j
          where j.workspace_id = p_workspace
            and j.created_at > now() - interval '30 days'
          order by j.created_at desc
          limit 12
        ) x
      ),
      'recentErrors', (
        select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
        from (
          select u.id, u.provider, u.model, u.source_language, u.target_language, u.error_category, u.created_at
          from public.translation_usage u
          where u.workspace_id = p_workspace
            and not u.success
            and u.created_at > now() - interval '30 days'
          order by u.created_at desc
          limit 8
        ) x
      )
    );

  elsif p_action = 'configure' then
    if v_provider is null or v_provider not in ('deepl_free', 'azure_translator_f0') then
      raise invalid_parameter_value;
    end if;
    if v_fallback is not null and (v_fallback not in ('deepl_free', 'azure_translator_f0') or v_fallback = v_provider) then
      raise invalid_parameter_value;
    end if;
    if v_pref_lang = '' or v_pref_lang !~ v_bcp47 then
      raise invalid_parameter_value;
    end if;
    if v_reply_lang = '' then
      v_reply_lang := s.default_reply_language;
    elsif v_reply_lang not in ('ORIGINAL', 'PROSPECT') and v_reply_lang !~ v_bcp47 then
      raise invalid_parameter_value;
    end if;
    if (p_data->>'charLimit')::int not between 1000 and 500000
       or (p_data->>'requestLimit')::int not between 1 and 2000 then
      raise invalid_parameter_value;
    end if;

    update public.app_settings
    set
      translation_enabled = coalesce((p_data->>'enabled')::boolean, s.translation_enabled),
      translation_pause = coalesce((p_data->>'paused')::boolean, s.translation_pause),
      translation_provider = v_provider,
      translation_fallback_provider = v_fallback,
      translation_auto_fallback = coalesce((p_data->>'autoFallback')::boolean, s.translation_auto_fallback),
      preferred_language = v_pref_lang,
      automatic_translation = coalesce((p_data->>'automaticTranslation')::boolean, s.automatic_translation),
      translation_outgoing_enabled = coalesce((p_data->>'outgoingEnabled')::boolean, s.translation_outgoing_enabled),
      default_reply_language = v_reply_lang,
      translation_char_limit = coalesce((p_data->>'charLimit')::int, s.translation_char_limit),
      translation_request_limit = coalesce((p_data->>'requestLimit')::int, s.translation_request_limit),
      translation_config_version = case
        when v_provider is distinct from s.translation_provider then s.translation_config_version + 1
        else s.translation_config_version
      end
    where workspace_id = p_workspace;

    if (p_data->>'enabled')::boolean is distinct from s.translation_enabled
       or (p_data->>'paused')::boolean is distinct from s.translation_pause then
      perform private.translation_audit(p_workspace, v_actor, 'translation.mode_changed', 'workspace', p_workspace,
        jsonb_build_object('enabled', p_data->>'enabled', 'paused', p_data->>'paused'));
    end if;
    if v_provider is distinct from s.translation_provider
       or v_fallback is distinct from s.translation_fallback_provider then
      perform private.translation_audit(p_workspace, v_actor, 'translation.provider_changed', 'workspace', p_workspace,
        jsonb_build_object('provider', v_provider, 'fallback', v_fallback));
    end if;
    if v_pref_lang is distinct from s.preferred_language then
      perform private.translation_audit(p_workspace, v_actor, 'translation.preferred_language_changed', 'workspace', p_workspace,
        jsonb_build_object('from', s.preferred_language, 'to', v_pref_lang));
    end if;
    if (p_data->>'charLimit')::int is distinct from s.translation_char_limit
       or (p_data->>'requestLimit')::int is distinct from s.translation_request_limit then
      perform private.translation_audit(p_workspace, v_actor, 'translation.limits_changed', 'workspace', p_workspace,
        jsonb_build_object('charLimit', p_data->>'charLimit', 'requestLimit', p_data->>'requestLimit'));
    end if;

    return '{"state":"Saved"}'::jsonb;

  elsif p_action = 'campaignLanguage' and v_campaign is not null then
    if not exists (select 1 from public.campaigns where id = v_campaign and workspace_id = p_workspace) then
      raise insufficient_privilege;
    end if;
    if nullif(btrim(p_data->>'expectedProspectLanguage'), '') is not null
       and btrim(p_data->>'expectedProspectLanguage') !~ v_bcp47 then
      raise invalid_parameter_value;
    end if;
    if nullif(btrim(p_data->>'preferredReplyLanguage'), '') is not null
       and btrim(p_data->>'preferredReplyLanguage') !~ v_bcp47 then
      raise invalid_parameter_value;
    end if;

    update public.campaigns
    set
      expected_prospect_language = nullif(btrim(p_data->>'expectedProspectLanguage'), ''),
      preferred_reply_language = nullif(btrim(p_data->>'preferredReplyLanguage'), ''),
      auto_translate_incoming = case
        when p_data ? 'autoTranslateIncoming' and p_data->>'autoTranslateIncoming' is not null
          then (p_data->>'autoTranslateIncoming')::boolean
        else null
      end,
      auto_detect_language = coalesce((p_data->>'autoDetectLanguage')::boolean, true)
    where id = v_campaign and workspace_id = p_workspace;

    perform private.translation_audit(p_workspace, v_actor, 'translation.campaign_preferences_changed', 'campaign', v_campaign,
      jsonb_build_object(
        'expectedProspectLanguage', nullif(btrim(p_data->>'expectedProspectLanguage'), ''),
        'preferredReplyLanguage', nullif(btrim(p_data->>'preferredReplyLanguage'), '')
      ));
    return '{"state":"Saved"}'::jsonb;

  elsif p_action = 'overrideLanguage' then
    if v_source_lang is null or (v_source_lang <> 'und' and v_source_lang !~ v_bcp47) then
      raise invalid_parameter_value;
    end if;
    if v_entity_type = 'comment' and v_entity_id is not null then
      select * into strict v_comment from public.comments where id = v_entity_id and workspace_id = p_workspace for update;
      update public.comments
      set
        detected_language_code = coalesce(detected_language_code, language_code),
        language_override = case when v_source_lang = 'und' then null else v_source_lang end,
        language_code = v_source_lang,
        language_detection_source = case when v_source_lang = 'und' then 'unknown' else 'operator_override' end,
        language_overridden_by = v_actor,
        language_overridden_at = now()
      where id = v_entity_id and workspace_id = p_workspace;
    elsif v_entity_type = 'conversation_message' and v_entity_id is not null then
      select * into strict v_msg from public.conversation_messages where id = v_entity_id and workspace_id = p_workspace for update;
      update public.conversation_messages
      set
        detected_language_code = coalesce(detected_language_code, language_code),
        language_override = case when v_source_lang = 'und' then null else v_source_lang end,
        language_code = v_source_lang,
        language_detection_source = case when v_source_lang = 'und' then 'unknown' else 'operator_override' end,
        language_overridden_by = v_actor,
        language_overridden_at = now()
      where id = v_entity_id and workspace_id = p_workspace;
    else
      raise invalid_parameter_value;
    end if;

    update public.translation_records
    set status = 'SUPERSEDED', superseded_at = now()
    where workspace_id = p_workspace
      and source_entity_type = v_entity_type
      and source_entity_id = v_entity_id
      and superseded_at is null
      and source_language is distinct from v_source_lang;

    perform private.translation_audit(p_workspace, v_actor, 'translation.language_overridden', v_entity_type, v_entity_id,
      jsonb_build_object('language', v_source_lang));
    return jsonb_build_object('state', 'Saved', 'language', v_source_lang);

  elsif p_action = 'detectLanguage' then
    if v_entity_type = 'comment' and v_entity_id is not null then
      select * into strict v_comment from public.comments where id = v_entity_id and workspace_id = p_workspace for update;
      if v_comment.language_override is not null then
        return jsonb_build_object('language', v_comment.language_override, 'source', 'operator_override');
      end if;
      select * into v_det from private.detect_language_local(v_comment.text_original);
      update public.comments
      set detected_language_code = v_det.language, language_code = v_det.language,
          language_detection_source = v_det.source, language_detected_at = now(), language_confidence = null
      where id = v_entity_id;
      return jsonb_build_object('language', v_det.language, 'source', v_det.source);
    elsif v_entity_type = 'conversation_message' and v_entity_id is not null then
      select * into strict v_msg from public.conversation_messages where id = v_entity_id and workspace_id = p_workspace for update;
      if v_msg.language_override is not null then
        return jsonb_build_object('language', v_msg.language_override, 'source', 'operator_override');
      end if;
      select * into v_det from private.detect_language_local(v_msg.original_text);
      update public.conversation_messages
      set detected_language_code = v_det.language, language_code = v_det.language,
          language_detection_source = v_det.source, language_detected_at = now()
      where id = v_entity_id;
      return jsonb_build_object('language', v_det.language, 'source', v_det.source);
    else
      raise invalid_parameter_value;
    end if;

  elsif p_action = 'requestTranslation' then
    if not s.translation_enabled then
      return '{"state":"DISABLED"}'::jsonb;
    end if;
    if s.translation_pause then
      return '{"state":"PAUSED"}'::jsonb;
    end if;

    v_target_lang := coalesce(v_target_lang, s.preferred_language);
    if v_target_lang = 'und' or v_target_lang !~ v_bcp47 then
      raise invalid_parameter_value;
    end if;

    if v_entity_type = 'comment' and v_entity_id is not null then
      select * into strict v_comment from public.comments where id = v_entity_id and workspace_id = p_workspace;
      if v_comment.source_data_status <> 'AVAILABLE' then
        return '{"state":"SOURCE_UNAVAILABLE"}'::jsonb;
      end if;
      v_text := v_comment.text_original;
      v_source_lang := coalesce(v_source_lang, v_comment.language_override, v_comment.language_code);
      if v_source_lang is null then
        select * into v_det from private.detect_language_local(v_text);
        v_source_lang := v_det.language;
        update public.comments
        set detected_language_code = v_det.language, language_code = v_det.language,
            language_detection_source = v_det.source, language_detected_at = now()
        where id = v_comment.id and language_override is null;
      end if;
    elsif v_entity_type = 'conversation_message' and v_entity_id is not null then
      select * into strict v_msg from public.conversation_messages where id = v_entity_id and workspace_id = p_workspace;
      v_text := v_msg.original_text;
      v_source_lang := coalesce(v_source_lang, v_msg.language_override, v_msg.language_code);
      if v_source_lang is null then
        select * into v_det from private.detect_language_local(v_text);
        v_source_lang := v_det.language;
        update public.conversation_messages
        set detected_language_code = v_det.language, language_code = v_det.language,
            language_detection_source = v_det.source, language_detected_at = now()
        where id = v_msg.id and language_override is null;
      end if;
    elsif v_entity_type = 'draft' and v_entity_id is not null then
      if v_text is null or btrim(v_text) = '' then
        raise invalid_parameter_value;
      end if;
      v_source_lang := coalesce(v_source_lang, s.preferred_language);
    else
      raise invalid_parameter_value;
    end if;

    v_source_lang := coalesce(v_source_lang, 'und');
    if lower(v_source_lang) = lower(v_target_lang) then
      return jsonb_build_object('state', 'SAME_LANGUAGE', 'sourceLanguage', v_source_lang, 'targetLanguage', v_target_lang);
    end if;

    v_provider := coalesce(s.translation_provider, 'deepl_free');
    v_model := case v_provider when 'deepl_free' then 'deepl-v2-free' else 'azure-v3-f0' end;
    v_hash := private.sha256_hex(v_text);

    select * into v_record
    from public.translation_records r
    where r.workspace_id = p_workspace
      and r.source_text_hash = v_hash
      and r.source_language = v_source_lang
      and r.target_language = v_target_lang
      and r.provider = v_provider
      and r.model = v_model
      and r.normalization_version = 1
      and r.config_version = s.translation_config_version
      and r.superseded_at is null
      and r.status = 'COMPLETED'
    limit 1;

    if found then
      insert into public.translation_usage(
        workspace_id, comment_id, conversation_id, provider, model,
        source_language, target_language, success, cache_hit,
        character_count, billable_character_estimate, operation_type
      )
      values (
        p_workspace,
        case when v_entity_type = 'comment' then v_entity_id end,
        case when v_entity_type = 'conversation_message' then v_msg.conversation_id end,
        v_provider, v_model, v_source_lang, v_target_lang, true, true, 0, 0, 'translate'
      );

      if v_entity_type = 'conversation_message' then
        update public.conversation_messages
        set translation_text = v_record.translated_text,
            translation_language = v_record.target_language,
            translation_provider = v_record.provider
        where id = v_entity_id;
      end if;

      return jsonb_build_object(
        'state', 'CACHED',
        'record', jsonb_build_object(
          'id', v_record.id,
          'text', v_record.translated_text,
          'sourceLanguage', v_record.source_language,
          'targetLanguage', v_record.target_language,
          'provider', v_record.provider,
          'model', v_record.model,
          'updatedAt', v_record.updated_at
        )
      );
    end if;

    select coalesce(sum(character_count), 0) into v_chars_used
    from public.translation_usage
    where workspace_id = p_workspace and created_at > now() - interval '30 days' and not cache_hit and success;

    select count(*) into v_reqs_24h
    from public.translation_usage
    where workspace_id = p_workspace and created_at > now() - interval '24 hours' and not cache_hit;

    if v_chars_used + char_length(v_text) > s.translation_char_limit or v_reqs_24h >= s.translation_request_limit then
      insert into public.translation_usage(
        workspace_id, comment_id, conversation_id, provider, model,
        source_language, target_language, success, error_category,
        character_count, billable_character_estimate, operation_type
      )
      values (
        p_workspace,
        case when v_entity_type = 'comment' then v_entity_id end,
        case when v_entity_type = 'conversation_message' then v_msg.conversation_id end,
        v_provider, v_model, v_source_lang, v_target_lang, false, 'QUOTA',
        0, 0, 'translate'
      );
      return '{"state":"QUOTA_EXHAUSTED"}'::jsonb;
    end if;

    v_idem := v_entity_type || ':' || v_entity_id::text || ':' || v_hash || ':' || v_source_lang || ':' || v_target_lang || ':' || s.translation_config_version::text;
    insert into private.translation_jobs(
      workspace_id, source_entity_type, source_entity_id, source_text_hash,
      source_language, target_language, provider, model, idempotency_key,
      character_estimate, requested_by
    )
    values (
      p_workspace, v_entity_type, v_entity_id, v_hash,
      v_source_lang, v_target_lang, v_provider, v_model, v_idem,
      greatest(1, char_length(v_text)), v_actor
    )
    on conflict (workspace_id, idempotency_key) do update
    set state = case
          when private.translation_jobs.state in ('FAILED', 'CANCELLED', 'UNAVAILABLE', 'QUOTA_DEFERRED')
            then 'QUEUED'
          else private.translation_jobs.state
        end,
        due = now(),
        attempts = case
          when private.translation_jobs.state in ('FAILED', 'CANCELLED', 'UNAVAILABLE', 'QUOTA_DEFERRED')
            then 0
          else private.translation_jobs.attempts
        end,
        error = case
          when private.translation_jobs.state in ('FAILED', 'CANCELLED', 'UNAVAILABLE', 'QUOTA_DEFERRED')
            then null
          else private.translation_jobs.error
        end
    returning * into v_job;

    return jsonb_build_object(
      'state', v_job.state,
      'jobId', v_job.id,
      'sourceLanguage', v_source_lang,
      'targetLanguage', v_target_lang,
      'provider', v_provider
    );

  elsif p_action = 'saveTranslationDraft' then
    if v_draft_id is null or v_target_id is null or v_text is null or char_length(v_text) > 10000 then
      raise invalid_parameter_value;
    end if;
    if v_target_lang is not null and v_target_lang <> 'und' and v_target_lang !~ v_bcp47 then
      raise invalid_parameter_value;
    end if;

    select * into v_draft from public.message_drafts where id = v_draft_id for update;
    if found and (v_draft.workspace_id <> p_workspace or v_draft.created_by <> v_actor or coalesce(v_draft.conversation_id, v_draft.engagement_id) <> v_target_id) then
      raise insufficient_privilege;
    end if;
    v_was_confirmed := found and v_draft.translation_confirmed_at is not null;

    insert into public.message_drafts(
      id, workspace_id, created_by, engagement_id, conversation_id,
      source_text, author_source_text, source_language, target_language,
      translated_text, translation_provider, translation_model,
      translation_record_id, translation_status, translation_version,
      use_original, approved_text, approved_text_hash,
      translation_confirmed_at, translation_confirmed_by
    )
    values (
      v_draft_id, p_workspace, v_actor,
      case when not v_follow then v_target_id end,
      case when v_follow then v_target_id end,
      coalesce(nullif(p_data->>'translatedText', ''), v_text),
      v_text,
      coalesce(v_source_lang, s.preferred_language),
      v_target_lang,
      nullif(p_data->>'translatedText', ''),
      nullif(p_data->>'provider', ''),
      nullif(p_data->>'model', ''),
      (p_data->>'recordId')::uuid,
      coalesce(nullif(p_data->>'status', ''), 'NONE'),
      1,
      coalesce((p_data->>'useOriginal')::boolean, false),
      null, null, null, null
    )
    on conflict (id) do update
    set
      source_text = excluded.source_text,
      author_source_text = excluded.author_source_text,
      source_language = excluded.source_language,
      target_language = excluded.target_language,
      translated_text = excluded.translated_text,
      translation_provider = excluded.translation_provider,
      translation_model = excluded.translation_model,
      translation_record_id = excluded.translation_record_id,
      translation_status = excluded.translation_status,
      translation_version = public.message_drafts.translation_version + 1,
      use_original = excluded.use_original,
      approved_text = null,
      approved_text_hash = null,
      translation_confirmed_at = null,
      translation_confirmed_by = null
    where public.message_drafts.workspace_id = p_workspace
      and public.message_drafts.created_by = v_actor
      and coalesce(public.message_drafts.conversation_id, public.message_drafts.engagement_id) = v_target_id;

    if not found then
      raise insufficient_privilege;
    end if;

    if v_was_confirmed then
      perform private.translation_audit(p_workspace, v_actor, 'translation.draft_edited_after_confirmation', 'message_draft', v_draft_id,
        jsonb_build_object('targetLanguage', v_target_lang));
    end if;

    return '{"state":"Saved"}'::jsonb;

  elsif p_action = 'confirmTranslationDraft' then
    if v_draft_id is null or v_target_id is null or v_final_text is null or btrim(v_final_text) = ''
       or char_length(v_final_text) > 10000 or v_target_lang is null or v_target_lang = 'und' or v_target_lang !~ v_bcp47 then
      raise invalid_parameter_value;
    end if;

    select * into strict v_draft from public.message_drafts where id = v_draft_id for update;
    if v_draft.workspace_id <> p_workspace or v_draft.created_by <> v_actor
       or coalesce(v_draft.conversation_id, v_draft.engagement_id) <> v_target_id then
      raise insufficient_privilege;
    end if;

    v_hash := private.sha256_hex(v_final_text);
    update public.message_drafts
    set
      source_text = v_final_text,
      translated_text = v_final_text,
      target_language = v_target_lang,
      approved_text = v_final_text,
      approved_text_hash = v_hash,
      translation_confirmed_at = now(),
      translation_confirmed_by = v_actor,
      use_original = false,
      translation_status = case
        when v_draft.translated_text is distinct from v_final_text and v_draft.translated_text is not null then 'EDITED'
        else 'COMPLETED'
      end
    where id = v_draft_id;

    perform private.translation_audit(p_workspace, v_actor, 'translation.draft_confirmed', 'message_draft', v_draft_id,
      jsonb_build_object('targetLanguage', v_target_lang, 'textHash', v_hash));

    return jsonb_build_object('state', 'CONFIRMED', 'approvedHash', v_hash, 'targetLanguage', v_target_lang);

  elsif p_action = 'clearTranslationDraft' then
    if v_draft_id is null or v_target_id is null then
      raise invalid_parameter_value;
    end if;
    update public.message_drafts
    set
      use_original = true,
      approved_text = null,
      approved_text_hash = null,
      translation_confirmed_at = null,
      translation_confirmed_by = null,
      translation_status = 'NONE'
    where id = v_draft_id
      and workspace_id = p_workspace
      and created_by = v_actor
      and coalesce(conversation_id, engagement_id) = v_target_id;
    return '{"state":"Cleared"}'::jsonb;

  elsif p_action = 'invalidateCache' then
    if v_entity_type is not null and v_entity_id is not null then
      update public.translation_records
      set status = 'SUPERSEDED', superseded_at = now()
      where workspace_id = p_workspace
        and source_entity_type = v_entity_type
        and source_entity_id = v_entity_id
        and superseded_at is null;
    else
      update public.translation_records
      set status = 'SUPERSEDED', superseded_at = now()
      where workspace_id = p_workspace
        and superseded_at is null;
    end if;
    perform private.translation_audit(p_workspace, v_actor, 'translation.cache_invalidated',
      coalesce(v_entity_type, 'workspace'), coalesce(v_entity_id, p_workspace));
    return '{"state":"Invalidated"}'::jsonb;
  end if;

  raise invalid_parameter_value;
end $$;

revoke all on function public.phase7(uuid, text, jsonb) from public, anon, service_role;
grant execute on function public.phase7(uuid, text, jsonb) to authenticated;

-- 11. Durable translation worker RPCs (service_role only)
create function public.phase7_worker(
  ticket uuid,
  op text,
  p jsonb default '{}'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  j private.translation_jobs;
  s public.app_settings;
  cm public.comments;
  msg public.conversation_messages;
  draft public.message_drafts;
  v_text text;
  v_vendor text := p->>'provider';
  v_model text;
  v_hold uuid;
  v_chars int := 0;
  v_chars_30d bigint := 0;
  v_reqs_24h bigint := 0;
  v_reqs_1m bigint := 0;
  v_failure text := p->>'error';
  v_translated text := p->>'translatedText';
  v_detected text := nullif(btrim(coalesce(p->>'detectedSourceLanguage', '')), '');
  v_conf numeric(5,4) := (p->>'confidence')::numeric(5,4);
  v_status text;
  v_record_id uuid;
  v_conv_id uuid;
  v_comment_id uuid;
begin
  select * into strict j
  from private.translation_jobs
  where lease = ticket and state = 'PROCESSING' and lease_expires_at > clock_timestamp()
  for update;

  select * into strict s from public.app_settings where workspace_id = j.workspace_id;

  if not s.translation_enabled or s.translation_pause then
    update private.translation_jobs set state = 'CANCELLED', lease = null, lease_expires_at = null, finished_at = now() where id = j.id;
    return '{"cancelled":true}'::jsonb;
  end if;

  if j.source_entity_type = 'comment' then
    select * into cm from public.comments where id = j.source_entity_id and workspace_id = j.workspace_id;
    if not found or cm.source_data_status <> 'AVAILABLE'
       or coalesce(cm.source_data_last_refreshed_at, cm.source_data_fetched_at) < now() - interval '30 days' then
      update private.translation_jobs set state = 'CANCELLED', lease = null, lease_expires_at = null, finished_at = now() where id = j.id;
      return '{"cancelled":true}'::jsonb;
    end if;
    v_text := cm.text_original;
    v_comment_id := cm.id;
  elsif j.source_entity_type = 'conversation_message' then
    select * into msg from public.conversation_messages where id = j.source_entity_id and workspace_id = j.workspace_id;
    if not found then
      update private.translation_jobs set state = 'CANCELLED', lease = null, lease_expires_at = null, finished_at = now() where id = j.id;
      return '{"cancelled":true}'::jsonb;
    end if;
    v_text := msg.original_text;
    v_conv_id := msg.conversation_id;
  elsif j.source_entity_type = 'draft' then
    select * into draft from public.message_drafts where id = j.source_entity_id and workspace_id = j.workspace_id;
    if not found then
      update private.translation_jobs set state = 'CANCELLED', lease = null, lease_expires_at = null, finished_at = now() where id = j.id;
      return '{"cancelled":true}'::jsonb;
    end if;
    v_text := coalesce(draft.author_source_text, draft.source_text);
  end if;

  if op = 'claim' then
    return jsonb_build_object(
      'workspaceId', j.workspace_id,
      'primary', coalesce(s.translation_provider, 'deepl_free'),
      'fallback', case when s.translation_auto_fallback then s.translation_fallback_provider end,
      'task', jsonb_build_object(
        'text', v_text,
        'sourceLanguage', j.source_language,
        'targetLanguage', j.target_language
      )
    );
  end if;

  v_model := case v_vendor
    when 'deepl_free' then 'deepl-v2-free'
    when 'azure_translator_f0' then 'azure-v3-f0'
  end;
  if v_model is null then
    raise invalid_parameter_value;
  end if;

  if op = 'reserve' then
    perform pg_advisory_xact_lock(hashtextextended(j.workspace_id::text || ':' || v_vendor, 7));
    v_chars := greatest(1, char_length(v_text));

    if exists (
      select 1 from public.translation_usage
      where workspace_id = j.workspace_id and provider = v_vendor
        and error_category in ('RATE_LIMIT', 'QUOTA')
        and created_at > now() - interval '5 minutes'
    ) then
      return 'false'::jsonb;
    end if;

    select count(*) into v_reqs_1m
    from private.translation_holds
    where workspace_id = j.workspace_id and provider = v_vendor
      and status <> 'RELEASED'
      and created_at > clock_timestamp() - interval '1 minute';
    if v_reqs_1m >= 5 then
      return 'false'::jsonb;
    end if;

    select count(*) into v_reqs_24h
    from private.translation_holds
    where workspace_id = j.workspace_id
      and status <> 'RELEASED'
      and created_at > clock_timestamp() - interval '24 hours';
    if v_reqs_24h >= s.translation_request_limit then
      return 'false'::jsonb;
    end if;

    select coalesce(sum(character_estimate), 0) into v_chars_30d
    from private.translation_holds
    where workspace_id = j.workspace_id
      and status <> 'RELEASED'
      and created_at > clock_timestamp() - interval '30 days';
    if v_chars_30d + v_chars > s.translation_char_limit then
      return 'false'::jsonb;
    end if;

    insert into private.translation_holds(job, workspace_id, provider, attempt, character_estimate)
    values (j.id, j.workspace_id, v_vendor, j.attempts, v_chars)
    on conflict (job, attempt, provider) do nothing;
    return to_jsonb(found);

  elsif op = 'record' then
    select id into strict v_hold
    from private.translation_holds
    where job = j.id and attempt = j.attempts and provider = v_vendor
    for update;

    if exists (select 1 from public.translation_usage where request_id = v_hold::text) then
      raise invalid_parameter_value;
    end if;

    v_chars := coalesce((p->>'characterCount')::int, greatest(1, char_length(v_text)));
    if v_translated is null then
      if coalesce((p->>'reachedProvider')::boolean, true) = false then
        update private.translation_holds set status = 'RELEASED' where id = v_hold;
      else
        update private.translation_holds set status = 'CONSUMED' where id = v_hold;
      end if;

      insert into public.translation_usage(
        workspace_id, comment_id, conversation_id, provider, model,
        source_language, target_language, request_id, success, error_category,
        operation_type, character_count, billable_character_estimate, cache_hit,
        latency_ms, correlation_id, fallback_from_provider
      )
      values (
        j.workspace_id, v_comment_id, v_conv_id, v_vendor, v_model,
        j.source_language, j.target_language, v_hold::text, false, v_failure,
        'translate', 0, case when coalesce((p->>'reachedProvider')::boolean, true) then v_chars else 0 end, false,
        (p->>'latencyMs')::int, j.correlation_id,
        case when v_vendor <> coalesce(s.translation_provider, 'deepl_free') then coalesce(s.translation_provider, 'deepl_free') end
      );

      if v_failure = 'POLICY_BLOCKED' then
        perform private.translation_audit(j.workspace_id, j.requested_by, 'translation.blocked_by_safety',
          j.source_entity_type, j.source_entity_id, jsonb_build_object('provider', v_vendor, 'reason', v_failure));
      end if;

      update private.translation_jobs set error = v_failure, provider = v_vendor, model = v_model where id = j.id;
      return 'false'::jsonb;
    end if;

    update private.translation_holds set status = 'CONSUMED', character_estimate = v_chars where id = v_hold;

    insert into public.translation_usage(
      workspace_id, comment_id, conversation_id, provider, model,
      source_language, target_language, request_id, success,
      operation_type, character_count, billable_character_estimate, cache_hit,
      latency_ms, correlation_id, fallback_from_provider,
      provider_reported_count, provider_reported_limit
    )
    values (
      j.workspace_id, v_comment_id, v_conv_id, v_vendor, v_model,
      coalesce(v_detected, j.source_language), j.target_language, v_hold::text, true,
      'translate', v_chars, v_chars, false,
      (p->>'latencyMs')::int, j.correlation_id,
      case when v_vendor <> coalesce(s.translation_provider, 'deepl_free') then coalesce(s.translation_provider, 'deepl_free') end,
      (p->>'providerReportedCount')::int, (p->>'providerReportedLimit')::int
    );

    insert into public.translation_records(
      workspace_id, source_entity_type, source_entity_id, source_text_hash,
      source_language, target_language, translated_text, provider, model,
      normalization_version, config_version, status, detected_source_language,
      detection_confidence, retention_expires_at
    )
    values (
      j.workspace_id, j.source_entity_type, j.source_entity_id, j.source_text_hash,
      j.source_language, j.target_language, v_translated, v_vendor, v_model,
      1, s.translation_config_version, 'COMPLETED', v_detected, v_conf,
      now() + interval '30 days'
    )
    on conflict (workspace_id, source_text_hash, source_language, target_language, provider, model, normalization_version, config_version)
    where superseded_at is null
    do update set
      translated_text = excluded.translated_text,
      status = 'COMPLETED',
      detected_source_language = excluded.detected_source_language,
      detection_confidence = excluded.detection_confidence,
      retention_expires_at = excluded.retention_expires_at
    returning id into v_record_id;

    if j.source_entity_type = 'comment' and v_detected is not null and cm.language_override is null then
      update public.comments
      set detected_language_code = v_detected,
          language_code = v_detected,
          language_detection_source = 'provider',
          language_confidence = v_conf,
          language_detected_at = now()
      where id = j.source_entity_id;
    elsif j.source_entity_type = 'conversation_message' then
      update public.conversation_messages
      set translation_text = v_translated,
          translation_language = j.target_language,
          translation_provider = v_vendor,
          detected_language_code = coalesce(v_detected, detected_language_code),
          language_code = case when language_override is null and v_detected is not null then v_detected else language_code end,
          language_detection_source = case when language_override is null and v_detected is not null then 'provider' else language_detection_source end
      where id = j.source_entity_id;
    elsif j.source_entity_type = 'draft' then
      update public.message_drafts
      set translated_text = v_translated,
          source_text = v_translated,
          translation_provider = v_vendor,
          translation_model = v_model,
          translation_record_id = v_record_id,
          translation_status = 'COMPLETED',
          approved_text = null,
          approved_text_hash = null,
          translation_confirmed_at = null,
          translation_confirmed_by = null
      where id = j.source_entity_id;
    end if;

    update private.translation_jobs
    set state = 'COMPLETED', finished_at = now(), lease = null, lease_expires_at = null,
        provider = v_vendor, model = v_model, error = null, translation_record_id = v_record_id
    where id = j.id;

    return 'true'::jsonb;

  elsif op = 'fail' then
    v_status := case
      when v_failure in ('POLICY_BLOCKED', 'MISSING_KEY', 'INVALID_KEY', 'FREE_PLAN_REQUIRED') then 'UNAVAILABLE'
      when v_failure in ('RATE_LIMIT', 'QUOTA') then 'QUOTA_DEFERRED'
      when j.attempts >= j.max_attempts or v_failure in ('UNSUPPORTED_LANGUAGE', 'INVALID_REQUEST', 'MALFORMED_RESPONSE') then 'FAILED'
      else 'RETRY'
    end;
    update private.translation_jobs
    set state = v_status,
        error = coalesce(error, v_failure),
        lease = null,
        lease_expires_at = null,
        due = case when v_status = 'UNAVAILABLE' then now() + interval '1 hour' else now() + interval '5 minutes' * j.attempts end,
        finished_at = case when v_status in ('FAILED', 'UNAVAILABLE') then now() else null end
    where id = j.id;
    return 'true'::jsonb;
  end if;

  raise invalid_parameter_value;
end $$;

revoke all on function public.phase7_worker(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.phase7_worker(uuid, text, jsonb) to service_role;

-- 12. Cron dispatcher for durable translation jobs
create function private.translation_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  j private.translation_jobs;
  token uuid;
begin
  update private.translation_jobs
  set state = 'FAILED', error = 'LEASE_EXPIRED', lease = null, lease_expires_at = null, finished_at = now()
  where state = 'PROCESSING' and lease_expires_at <= now() and attempts >= max_attempts;

  for j in
    select *
    from private.translation_jobs
    where state in ('QUEUED', 'PROCESSING', 'RETRY', 'QUOTA_DEFERRED')
      and due <= now()
      and coalesce(lease_expires_at, '-infinity') <= now()
      and attempts < max_attempts
    order by due
    limit 5
    for update skip locked
  loop
    token := gen_random_uuid();
    update private.translation_jobs
    set state = 'PROCESSING', attempts = attempts + 1, lease = token, lease_expires_at = now() + interval '2 minutes'
    where id = j.id;

    perform net.http_post(
      url := 'https://kpiiaivxihdnmalrevxn.supabase.co/functions/v1/translation',
      body := jsonb_build_object('ticket', token),
      timeout_milliseconds := 55000
    );
  end loop;
end $$;

select cron.schedule('phase7-translation', '* * * * *', 'select private.translation_tick()');
revoke all on function private.translation_tick() from public, anon, authenticated, service_role;

-- 13. Update phase8_submit, phase8_published, phase8_observe, phase8_inbox for outgoing confirmation & translation display
create or replace function public.phase8_submit(
  p_workspace uuid, p_actor uuid, p_target uuid, p_follow boolean,
  p_key uuid, p_text text, p_publish boolean, p_ack boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.potential_engagements;
  cc public.campaign_comments;
  c public.comments;
  v public.conversations;
  person public.people;
  connection public.youtube_connections;
  d public.message_drafts;
  j public.reply_jobs;
  anchor text;
  v_hash text;
  v_edited boolean := false;
begin
  perform private.yt_actor(p_workspace, p_actor, array['owner', 'admin']);
  if char_length(p_text) > 10000 or p_text is null or (p_publish and btrim(p_text) = '') then
    raise exception 'INVALID_REQUEST';
  end if;

  if p_follow then
    select * into strict v from public.conversations where workspace_id = p_workspace and id = p_target and status = 'ACTIVE';
    select * into strict e from public.potential_engagements where workspace_id = p_workspace and campaign_comment_id = v.campaign_comment_id for update;
  else
    select * into strict e from public.potential_engagements where workspace_id = p_workspace and id = p_target for update;
  end if;

  select * into strict cc from public.campaign_comments where workspace_id = p_workspace and id = e.campaign_comment_id;
  select * into strict c from public.comments where workspace_id = p_workspace and id = cc.comment_id;
  select * into person from public.people where workspace_id = p_workspace and id = cc.person_id for update;
  anchor := coalesce(c.parent_youtube_comment_id, c.youtube_comment_id);

  select * into d from public.message_drafts where id = p_key for update;
  if found and (d.workspace_id <> p_workspace or d.created_by <> p_actor or coalesce(d.conversation_id, d.engagement_id) <> p_target) then
    raise insufficient_privilege;
  end if;

  select * into j from public.reply_jobs where workspace_id = p_workspace and draft_id = p_key;
  if found then
    return jsonb_build_object('state', j.publishing_status, 'job', j.id);
  end if;

  if c.source_data_status <> 'AVAILABLE' or person.id is null or person.youtube_channel_id is distinct from c.author_channel_id
     or (not p_follow and (cc.processing_status <> 'RELEVANT' or e.status <> 'REVIEWED')) then
    return '{"state":"INELIGIBLE"}'::jsonb;
  end if;

  if p_publish and d.id is not null and not d.use_original and (d.translated_text is not null or d.translation_status <> 'NONE') then
    v_hash := private.sha256_hex(p_text);
    if d.translation_confirmed_at is null
       or d.translation_confirmed_by is distinct from p_actor
       or d.approved_text is distinct from p_text
       or d.approved_text_hash is distinct from v_hash
       or d.target_language is null
       or d.target_language = 'und' then
      return '{"state":"TRANSLATION_CONFIRMATION_REQUIRED"}'::jsonb;
    end if;
    v_edited := (d.translation_status = 'EDITED');
  end if;

  insert into public.message_drafts(id, workspace_id, created_by, engagement_id, conversation_id, source_text)
  values (p_key, p_workspace, p_actor, case when not p_follow then e.id end, v.id, p_text)
  on conflict (id) do update
  set source_text = excluded.source_text
  where message_drafts.workspace_id = p_workspace
    and message_drafts.created_by = p_actor
    and coalesce(message_drafts.conversation_id, message_drafts.engagement_id) = p_target;

  if not found then
    raise insufficient_privilege;
  end if;

  if not p_publish then
    return '{"state":"DRAFT"}'::jsonb;
  end if;

  select * into connection from public.youtube_connections where workspace_id = p_workspace and connection_status = 'CONNECTED';
  if connection.id is null or not ('https://www.googleapis.com/auth/youtube.force-ssl' = any(connection.granted_scopes)) then
    return '{"state":"WRITE_SCOPE_REQUIRED"}'::jsonb;
  end if;
  if not exists (select from public.youtube_workload_controls where workspace_id = p_workspace and not pause_all and not pause_publishing) then
    return '{"state":"WORKLOAD_PAUSED"}'::jsonb;
  end if;
  if not p_follow and exists (select from public.reply_jobs where workspace_id = p_workspace and campaign_id = cc.campaign_id and original_comment_id = c.id and reply_type = 'FIRST_REPLY') then
    return '{"state":"FIRST_REPLY_EXISTS"}'::jsonb;
  end if;
  if not p_follow and exists (select from public.conversations where workspace_id = p_workspace and person_id = person.id and status = 'ACTIVE') then
    return '{"state":"ACTIVE_CONVERSATION"}'::jsonb;
  end if;
  if not p_follow and exists (select from public.reply_jobs where workspace_id = p_workspace and person_id = person.id and publishing_status not in ('CANCELLED', 'FAILED', 'PUBLISHED')) then
    return '{"state":"PUBLICATION_PENDING"}'::jsonb;
  end if;
  if not p_follow and not p_ack and exists (select from public.reply_jobs where workspace_id = p_workspace and person_id = person.id and publishing_status = 'PUBLISHED') then
    return '{"state":"CONFIRM_PRIOR_ENGAGEMENT"}'::jsonb;
  end if;
  if p_follow and not exists (select from public.monitored_threads where id = v.monitored_thread_id and operator_channel = connection.youtube_channel_id) then
    return '{"state":"CONNECTION_CHANGED"}'::jsonb;
  end if;
  if exists (select from public.reply_jobs where workspace_id = p_workspace and parent_youtube_comment_id = anchor and lower(btrim(source_text)) = lower(btrim(p_text)) and publishing_status not in ('CANCELLED', 'FAILED')) then
    return '{"state":"DUPLICATE_TEXT"}'::jsonb;
  end if;

  insert into public.reply_jobs(
    workspace_id, campaign_id, person_id, original_comment_id, parent_youtube_comment_id,
    reply_type, generated_by, source_text, language_code, publishing_status, idempotency_key,
    draft_id, requested_by, engagement_id, conversation_id, operator_channel,
    translation_origin, translation_provider, translation_model,
    author_source_text, author_source_language, target_language, translation_edited_by_user
  )
  values (
    p_workspace, cc.campaign_id, person.id, c.id, anchor,
    case when p_follow then 'FOLLOW_UP' else 'FIRST_REPLY' end,
    'OPERATOR', p_text,
    case when d.id is not null and not d.use_original and d.translation_confirmed_at is not null then d.target_language end,
    'QUEUED', p_key::text,
    p_key, p_actor, e.id, v.id, connection.youtube_channel_id,
    case when d.id is not null and not d.use_original and d.translation_confirmed_at is not null then d.translation_record_id end,
    case when d.id is not null and not d.use_original and d.translation_confirmed_at is not null then d.translation_provider end,
    case when d.id is not null and not d.use_original and d.translation_confirmed_at is not null then d.translation_model end,
    case when d.id is not null and not d.use_original and d.translation_confirmed_at is not null then d.author_source_text end,
    case when d.id is not null and not d.use_original and d.translation_confirmed_at is not null then d.source_language end,
    case when d.id is not null and not d.use_original and d.translation_confirmed_at is not null then d.target_language end,
    v_edited
  )
  returning * into j;

  if not p_follow then
    update public.potential_engagements set first_reply_state = 'QUEUED' where id = e.id;
  end if;
  perform private.yt_audit(p_workspace, p_actor, 'reply.submitted', jsonb_build_object('job', j.id), j.correlation_id);
  return jsonb_build_object('state', 'QUEUED', 'job', j.id);
end $$;

create or replace function public.phase8_published(p_job uuid, p_lease uuid, p_id text, p_time timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.reply_jobs;
  t uuid;
begin
  select * into strict j
  from public.reply_jobs
  where id = p_job and lease = p_lease and lease_until > now()
    and publishing_status in ('PUBLISHING', 'RECONCILING')
  for update;

  if p_id is null or p_time is null or p_id = '' then
    raise exception 'INVALID_REQUEST';
  end if;

  update public.reply_jobs
  set publishing_status = 'PUBLISHED',
      youtube_published_comment_id = p_id,
      published_text = source_text,
      published_at = p_time,
      last_error = null,
      lease = null,
      lease_until = null
  where id = j.id;

  if j.reply_type = 'FIRST_REPLY' then
    insert into public.monitored_threads(
      workspace_id, campaign_id, person_id, original_comment_id, top_level_youtube_thread_id,
      operator_reply_job_id, youtube_video_id, operator_reply_published_at, next_check_at, tracked_channel, operator_channel
    )
    select j.workspace_id, j.campaign_id, j.person_id, c.id, j.parent_youtube_comment_id,
           j.id, c.youtube_video_id, p_time, now() + interval '15 minutes', c.author_channel_id, j.operator_channel
    from public.comments c where c.id = j.original_comment_id
    returning id into t;

    insert into public.monitor_jobs(workspace_id, monitored_thread_id, idempotency_key, scheduled_for)
    values (j.workspace_id, t, t::text, now() + interval '15 minutes');

    update public.potential_engagements set first_reply_state = 'WAITING_FOR_RESPONSE' where id = j.engagement_id;
    update public.campaign_comments set first_reply_status = 'PUBLISHED' where campaign_id = j.campaign_id and comment_id = j.original_comment_id;
    update public.campaign_people set first_reply_status = 'PUBLISHED', campaign_engagement_status = 'ENGAGED' where campaign_id = j.campaign_id and person_id = j.person_id;
    perform private.yt_audit(j.workspace_id, j.requested_by, 'thread.monitored', jsonb_build_object('thread', t), j.correlation_id);
  else
    insert into public.conversation_messages(
      workspace_id, conversation_id, youtube_comment_id, parent_youtube_comment_id,
      author_channel_id, sender_type, original_text, published_text, language_code,
      translation_text, translation_language, translation_provider,
      author_source_text, author_source_language, translation_edited_by_user,
      published_at, publication_status
    )
    values (
      j.workspace_id, j.conversation_id, p_id, j.parent_youtube_comment_id,
      j.operator_channel, 'OPERATOR', j.source_text, j.source_text, j.target_language,
      j.author_source_text, j.author_source_language, j.translation_provider,
      j.author_source_text, j.author_source_language, j.translation_edited_by_user,
      p_time, 'PUBLISHED'
    );
    update public.conversations set last_message_at = greatest(last_message_at, p_time) where id = j.conversation_id;
  end if;

  perform private.yt_audit(j.workspace_id, j.requested_by,
    case when j.publishing_status = 'RECONCILING' then 'reply.reconciled' else 'reply.published' end,
    jsonb_build_object('job', j.id), j.correlation_id);
end $$;

create or replace function public.phase8_observe(p_monitor uuid, p_owner uuid, p_rows jsonb, p_next text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.monitor_jobs;
  t public.monitored_threads;
  j public.reply_jobs;
  s public.app_settings;
  cp public.campaigns;
  v uuid;
  r record;
  msg uuid;
  due timestamptz;
  det record;
begin
  select * into strict m from public.monitor_jobs where id = p_monitor and lease_owner = p_owner::text and lease_expires_at > now() for update;
  select * into strict t from public.monitored_threads where id = m.monitored_thread_id for update;
  select * into strict j from public.reply_jobs where id = t.operator_reply_job_id;
  select * into strict s from public.app_settings where workspace_id = t.workspace_id;
  select * into strict cp from public.campaigns where id = t.campaign_id;

  for r in
    select * from jsonb_to_recordset(p_rows) as x(id text, parent text, author text, body text, published timestamptz)
    where parent = t.top_level_youtube_thread_id
      and author = t.tracked_channel
      and author <> t.operator_channel
      and published > t.operator_reply_published_at
    order by published, id
  loop
    insert into public.conversations(workspace_id, person_id, campaign_id, campaign_comment_id, monitored_thread_id, youtube_thread_id, activated_at, last_message_at)
    select t.workspace_id, t.person_id, t.campaign_id, e.campaign_comment_id, t.id, t.top_level_youtube_thread_id, r.published, r.published
    from public.potential_engagements e where e.id = j.engagement_id
    on conflict (monitored_thread_id) do nothing
    returning id into v;

    if found then
      insert into public.conversation_messages(
        workspace_id, conversation_id, youtube_comment_id, parent_youtube_comment_id,
        author_channel_id, sender_type, original_text, published_text, language_code,
        translation_text, translation_language, translation_provider,
        author_source_text, author_source_language, translation_edited_by_user,
        published_at, publication_status
      )
      values (
        t.workspace_id, v, j.youtube_published_comment_id, t.top_level_youtube_thread_id,
        t.operator_channel, 'OPERATOR', j.source_text, j.published_text, j.target_language,
        j.author_source_text, j.author_source_language, j.translation_provider,
        j.author_source_text, j.author_source_language, j.translation_edited_by_user,
        j.published_at, 'PUBLISHED'
      );
      update public.monitored_threads set status = 'CONVERSATION_ACTIVE' where id = t.id;
      update public.potential_engagements set first_reply_state = 'CONVERSATION_ACTIVE' where id = j.engagement_id;
      update public.campaign_people set response_received = true, campaign_engagement_status = 'CONVERSATION_ACTIVE' where campaign_id = t.campaign_id and person_id = t.person_id;
      perform private.yt_audit(j.workspace_id, j.requested_by, 'conversation.activated', jsonb_build_object('conversation', v), j.correlation_id);
    else
      select id into strict v from public.conversations where monitored_thread_id = t.id;
    end if;

    select * into det from private.detect_language_local(r.body);

    insert into public.conversation_messages(
      workspace_id, conversation_id, youtube_comment_id, parent_youtube_comment_id,
      author_channel_id, author_person_id, sender_type, original_text,
      language_code, detected_language_code, language_detection_source, language_detected_at,
      published_at, publication_status, source_data_fetched_at
    )
    values (
      t.workspace_id, v, r.id, r.parent,
      r.author, t.person_id, 'CONTACT', r.body,
      det.language, det.language, det.source, now(),
      r.published, 'PUBLISHED', now()
    )
    on conflict (conversation_id, youtube_comment_id) do nothing
    returning id into msg;

    if found then
      update public.conversations set unread_count = unread_count + 1, last_message_at = greatest(last_message_at, r.published) where id = v;
      update public.monitored_threads set latest_reply_at = greatest(latest_reply_at, r.published), reply_count = reply_count + 1 where id = t.id;
      insert into public.notifications(workspace_id, user_id, event_key, event_type, person_id, campaign_id, conversation_id, youtube_comment_id, title, body)
      select t.workspace_id, w.user_id, msg::text, 'PROSPECT_RESPONSE', t.person_id, t.campaign_id, v, r.id, 'New public YouTube reply', 'A prospect replied to your conversation.'
      from public.workspace_members w where w.workspace_id = t.workspace_id
      on conflict do nothing;

      if coalesce(cp.auto_translate_incoming, s.automatic_translation) then
        perform private.maybe_enqueue_translation(t.workspace_id, 'conversation_message', msg, r.body, det.language, s.preferred_language, j.requested_by);
      end if;
    end if;
  end loop;

  due := now() + case when p_next is not null then interval '1 minute' when t.operator_reply_published_at < now() - interval '7 days' then interval '1 day' else interval '1 hour' end;
  update public.monitor_jobs set status = 'QUEUED', scheduled_for = due, lease_owner = null, lease_expires_at = null, attempt_count = 0, last_error_code = null, checkpoint = jsonb_build_object('page', p_next) where id = m.id;
  update public.monitored_threads set last_checked_at = now(), next_check_at = due where id = t.id;
end $$;

create or replace function public.phase8_inbox(
  p_workspace uuid, p_actor uuid, p_kind text, p_id uuid, p_offset int, p_search text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
  s public.app_settings;
begin
  perform private.yt_actor(p_workspace, p_actor, array['owner', 'admin', 'member']);
  select * into strict s from public.app_settings where workspace_id = p_workspace;

  if p_kind = 'notificationRead' then
    update public.notifications set read_at = coalesce(read_at, now()) where workspace_id = p_workspace and user_id = p_actor and id = p_id;
    return '{}'::jsonb;
  elsif p_kind = 'conversationRead' then
    update public.conversations set unread_count = 0 where workspace_id = p_workspace and id = p_id;
    return '{}'::jsonb;
  elsif p_kind = 'notifications' then
    select jsonb_agg(to_jsonb(x)) into result from (
      select n.id, n.conversation_id, n.read_at, n.created_at, n.title, p.display_name, c.name campaign
      from public.notifications n
      join public.people p on n.person_id = p.id
      join public.campaigns c on c.id = n.campaign_id
      where n.workspace_id = p_workspace and n.user_id = p_actor
      order by n.created_at desc, n.id limit 25 offset p_offset
    ) x;
  elsif p_kind = 'messages' then
    select jsonb_agg(to_jsonb(x) order by x.published_at, x.id) into result from (
      select m.id, m.sender_type, m.original_text, m.published_text, m.published_at, m.publication_status,
             m.language_code, m.detected_language_code, m.language_detection_source, m.language_override,
             coalesce(tr.translated_text, m.translation_text) as translation_text,
             coalesce(tr.target_language, m.translation_language) as translation_language,
             coalesce(tr.provider, m.translation_provider) as translation_provider,
             m.author_source_text, m.author_source_language, m.translation_edited_by_user,
             (select case when a.original = a.final_text then 'AI generated' else 'AI edited by user' end
              from public.reply_jobs r join private.ai_jobs a on a.id = r.ai_origin
              where r.workspace_id = p_workspace and r.youtube_published_comment_id = m.youtube_comment_id) authorship
      from public.conversation_messages m
      left join lateral (
        select r.translated_text, r.target_language, r.provider
        from public.translation_records r
        where r.workspace_id = p_workspace
          and r.source_entity_type = 'conversation_message'
          and r.source_entity_id = m.id
          and r.source_text_hash = private.sha256_hex(m.original_text)
          and r.target_language = s.preferred_language
          and r.superseded_at is null
          and r.status = 'COMPLETED'
        order by r.updated_at desc
        limit 1
      ) tr on m.sender_type = 'CONTACT'
      where m.workspace_id = p_workspace and m.conversation_id = p_id
      order by m.published_at desc, m.id desc limit 50 offset p_offset
    ) x;
  elsif p_kind = 'composer' then
    select jsonb_build_object(
      'text', d.source_text,
      'authorSourceText', d.author_source_text,
      'sourceLanguage', d.source_language,
      'targetLanguage', d.target_language,
      'translatedText', d.translated_text,
      'translationProvider', d.translation_provider,
      'translationStatus', d.translation_status,
      'translationConfirmedAt', d.translation_confirmed_at,
      'approvedText', d.approved_text,
      'useOriginal', d.use_original,
      'key', d.id,
      'state', j.publishing_status,
      'reason', j.last_error,
      'provider', j.youtube_published_comment_id,
      'job', j.id
    )
    into result
    from public.message_drafts d
    left join public.reply_jobs j on j.draft_id = d.id
    where d.workspace_id = p_workspace and d.created_by = p_actor
      and coalesce(d.conversation_id, d.engagement_id) = p_id
    order by d.created_at desc limit 1;
    return coalesce(result, '{}'::jsonb);
  else
    select jsonb_agg(to_jsonb(x)) into result from (
      select v.id, v.status, v.last_message_at, v.unread_count, p.display_name, p.avatar_url, c.name campaign,
             c.expected_prospect_language, c.preferred_reply_language,
             t.youtube_video_id video, t.top_level_youtube_thread_id parent,
             (select original_text from public.conversation_messages where conversation_id = v.id order by published_at desc, id desc limit 1) preview,
             (select language_code from public.conversation_messages where conversation_id = v.id and sender_type = 'CONTACT' order by published_at desc, id desc limit 1) prospect_language
      from public.conversations v
      join public.people p on p.id = v.person_id
      join public.campaigns c on c.id = v.campaign_id
      join public.monitored_threads t on t.id = v.monitored_thread_id
      where v.workspace_id = p_workspace and (p_id is null or v.id = p_id)
        and (p_search = '' or p.display_name ilike '%' || p_search || '%' or c.name ilike '%' || p_search || '%')
      order by v.last_message_at desc, v.id desc limit 25 offset p_offset
    ) x;
  end if;
  return coalesce(result, '[]'::jsonb);
end $$;

-- 14. Update campaign_relevance and prospect_directory/prospect_page to surface language & cached translation
create or replace function public.campaign_relevance(p_campaign uuid, p_filter text default 'ALL', p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  campaign public.campaigns;
  s public.app_settings;
  summary jsonb;
  rows jsonb;
begin
  select * into strict campaign from public.campaigns where id = p_campaign;
  if not coalesce(public.has_workspace_capability(campaign.workspace_id, 'workspace.read'), false) then
    raise insufficient_privilege;
  end if;
  if p_filter not in ('ALL', 'RELEVANT', 'NOT_RELEVANT') or p_offset < 0 then
    raise exception 'Invalid review filter';
  end if;
  select * into strict s from public.app_settings where workspace_id = campaign.workspace_id;

  select jsonb_build_object(
    'observed', count(*),
    'relevant', count(*) filter (where processing_status = 'RELEVANT'),
    'irrelevant', count(*) filter (where processing_status = 'NOT_RELEVANT'),
    'errors', count(*) filter (where processing_status = 'EVALUATION_ERROR')
  ) into summary from public.campaign_comments where campaign_id = p_campaign;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') into rows from (
    select l.id, c.id as comment_id, c.text_original as body, c.author_display_name as author,
           c.youtube_video_id as video, l.processing_status as result,
           l.decision_source, l.ai_reason, l.observation_source as source,
           e.score, e.threshold, e.explanation, v.version_number, p.name as profile,
           c.language_code, c.detected_language_code, c.language_detection_source, c.language_override,
           (
             select jsonb_build_object(
               'id', r.id, 'text', r.translated_text, 'sourceLanguage', r.source_language,
               'targetLanguage', r.target_language, 'provider', r.provider, 'model', r.model, 'status', r.status
             )
             from public.translation_records r
             where r.workspace_id = campaign.workspace_id
               and r.source_entity_type = 'comment'
               and r.source_entity_id = c.id
               and r.source_text_hash = private.sha256_hex(c.text_original)
               and r.target_language = s.preferred_language
               and r.superseded_at is null
               and r.status = 'COMPLETED'
             order by r.updated_at desc limit 1
           ) as translation
    from public.campaign_comments l
    join public.comments c on c.id = l.comment_id and c.workspace_id = campaign.workspace_id
    left join public.campaign_comment_evaluations e on e.campaign_comment_id = l.id and e.version_id = l.keyword_profile_version_id and e.rule_set_id = l.rule_set_id and e.result = l.processing_status
    left join public.keyword_profile_versions v on v.id = e.version_id
    left join public.keyword_profiles p on p.id = v.profile_id
    where l.campaign_id = p_campaign and c.source_data_status = 'AVAILABLE'
      and (p_filter = 'ALL' or l.processing_status = p_filter)
    order by l.id limit 50 offset p_offset
  ) x;

  return jsonb_build_object(
    'version', campaign.keyword_profile_version_id,
    'profile', campaign.keyword_profile_id,
    'preferredLanguage', s.preferred_language,
    'translationEnabled', s.translation_enabled and not s.translation_pause,
    'summary', summary,
    'rows', rows
  );
end $$;

create or replace view private.prospect_directory as
select pe.id, pe.workspace_id, pe.qualified_at, pe.status, l.person_id, l.campaign_id, cp.name campaign,
       c.youtube_video_id video, cv.video_title,
       case when c.source_data_status = 'AVAILABLE' then c.author_display_name end author,
       case when pe.author_snapshot_at > now() - interval '30 days' then pe.observed_author_name end as original_author,
       case when c.source_data_status = 'AVAILABLE' then c.text_original end body,
       l.processing_status result, e.score, e.threshold, e.explanation, v.version_number, profile.name profile, r.version_number rule_version,
       original.score discovery_score, original.threshold discovery_threshold, original.explanation discovery_explanation,
       first_version.version_number discovery_version, original_rule.version_number discovery_rule,
       p.first_discovered_at, p.last_discovered_at, p.discoveries, p.campaigns, p.last_engaged, p.conversation, p.active_conversation,
       exists (
         select from public.campaign_comments other
         join public.potential_engagements prior on prior.campaign_comment_id = other.id
         where other.person_id = l.person_id and (prior.qualified_at, prior.id) < (pe.qualified_at, pe.id)
       ) previously_discovered,
       m.campaign_engagement_status,
       cp.expected_prospect_language, cp.preferred_reply_language,
       c.id as comment_id, c.language_code, c.detected_language_code, c.language_detection_source, c.language_override,
       case when c.source_data_status = 'AVAILABLE' then (
         select jsonb_build_object(
           'id', r2.id, 'text', r2.translated_text, 'sourceLanguage', r2.source_language,
           'targetLanguage', r2.target_language, 'provider', r2.provider, 'model', r2.model, 'status', r2.status
         )
         from public.translation_records r2
         join public.app_settings s on s.workspace_id = pe.workspace_id
         where r2.workspace_id = pe.workspace_id
           and r2.source_entity_type = 'comment'
           and r2.source_entity_id = c.id
           and r2.source_text_hash = private.sha256_hex(c.text_original)
           and r2.target_language = s.preferred_language
           and r2.superseded_at is null
           and r2.status = 'COMPLETED'
         order by r2.updated_at desc limit 1
       ) end as translation
from public.potential_engagements pe
join public.campaign_comments l on l.id = pe.campaign_comment_id and l.workspace_id = pe.workspace_id
join public.comments c on c.id = l.comment_id and c.workspace_id = l.workspace_id
join public.campaigns cp on cp.id = l.campaign_id and cp.workspace_id = l.workspace_id
left join public.campaign_videos cv on cv.campaign_id = cp.id and cv.youtube_video_id = c.youtube_video_id
left join private.person_directory p on p.id = l.person_id and p.workspace_id = l.workspace_id
left join public.campaign_people m on m.campaign_id = cp.id and m.person_id = p.id
left join public.campaign_comment_evaluations e on e.campaign_comment_id = l.id and e.version_id = l.keyword_profile_version_id and e.rule_set_id = l.rule_set_id and e.result = l.processing_status
left join public.keyword_profile_versions v on v.id = e.version_id
left join public.keyword_profiles profile on profile.id = v.profile_id
left join public.manual_rule_sets r on r.id = e.rule_set_id
left join public.campaign_comment_evaluations original on original.id = pe.discovery_evaluation_id
left join public.keyword_profile_versions first_version on first_version.id = original.version_id
left join public.manual_rule_sets original_rule on original_rule.id = original.rule_set_id;

-- 15. Update phase6 approval to also honor confirmed translated draft if present
create or replace function public.phase6(p_workspace uuid, p_action text default 'status', p_data jsonb default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_settings;
  c public.campaigns;
  l public.campaign_comments;
  j private.ai_jobs;
  d public.message_drafts;
  campaign uuid := (p_data->>'campaign')::uuid;
  candidate uuid := (p_data->>'candidate')::uuid;
  body text := btrim(p_data->>'text');
  draft_key uuid := coalesce((p_data->>'draftId')::uuid, gen_random_uuid());
  result jsonb;
  ctx jsonb := p_data->'context';
  target uuid;
begin
  if not coalesce(public.has_workspace_capability(p_workspace, case when p_action = 'status' then 'workspace.read' else 'campaigns.manage' end), false) then
    raise insufficient_privilege;
  end if;
  select * into strict s from public.app_settings where workspace_id = p_workspace;
  if candidate is not null then
    select cc.* into strict l from public.campaign_comments cc
    join public.potential_engagements e on e.campaign_comment_id = cc.id
    where e.id = candidate and cc.workspace_id = p_workspace and e.workspace_id = p_workspace;
    campaign := l.campaign_id;
  end if;
  if campaign is not null then
    select * into strict c from public.campaigns where id = campaign and workspace_id = p_workspace;
  end if;
  if p_action = 'status' then
    return jsonb_build_object(
      'enabled', s.ai_mode_default = 'AI',
      'primary', coalesce(s.ai_primary_provider, 'Gemini'),
      'fallback', s.automatic_ai_fallback,
      'limit', s.ai_limit,
      'mode', s.default_publishing_mode,
      'automatic', s.global_auto_publish_enabled,
      'classification', s.pause_classification,
      'generation', s.pause_generation,
      'context', c.ai_context,
      'source', l.decision_source,
      'explanation', l.ai_reason,
      'keywords', l.matched_keywords,
      'publishingPaused', coalesce((select pause_all or pause_publishing from public.youtube_workload_controls where workspace_id = p_workspace), true),
      'monitoringPaused', coalesce((select pause_all or pause_monitoring from public.youtube_workload_controls where workspace_id = p_workspace), true),
      'usage', (
        select jsonb_object_agg(provider, stats)
        from (
          select provider, jsonb_build_object(
            'requests', count(*),
            'errors', count(*) filter (where not success),
            'classification', count(*) filter (where operation_type = 'classify_v1'),
            'tokens', sum(input_tokens + output_tokens),
            'limited', count(*) filter (where error_category = 'RATE_LIMIT')
          ) stats
          from public.ai_usage
          where workspace_id = p_workspace and created_at > now() - interval '24 hours'
          group by provider
        ) u
      ),
      'counts', (
        select jsonb_build_object(
          'pending', count(*) filter (where state in ('QUEUED', 'PROCESSING', 'RETRY', 'UNAVAILABLE', 'DEFERRED')),
          'fallback', count(*) filter (where state = 'FALLBACK'),
          'relevant', count(*) filter (where classification = 'RELEVANT'),
          'irrelevant', count(*) filter (where classification = 'NOT_RELEVANT'),
          'review', count(*) filter (where review = 'PENDING')
        )
        from private.ai_jobs a
        join public.campaign_comments cc on cc.id = a.link
        where a.workspace_id = p_workspace and (campaign is null or cc.campaign_id = campaign)
      ),
      'recent', (
        select jsonb_agg(x)
        from (
          select a.id, a.prompt, a.state, a.review, a.provider, a.model, a.classification, a.reason, a.error, a.created_at,
                 case when candidate is not null then a.original end original,
                 case when candidate is not null then a.final_text end final_text
          from private.ai_jobs a
          join public.campaign_comments cc on cc.id = a.link
          join public.comments cm on cm.id = cc.comment_id
          where a.workspace_id = p_workspace
            and (campaign is null or cc.campaign_id = campaign)
            and (candidate is null or a.link = l.id)
            and cm.source_data_status = 'AVAILABLE'
            and a.created_at > now() - interval '30 days'
          order by a.created_at desc, a.generation desc limit 12
        ) x
      )
    );
  elsif p_action = 'configure' then
    if p_data->>'primary' not in ('Gemini', 'Groq') or p_data->>'primary' is null then
      raise invalid_parameter_value;
    end if;
    update public.app_settings
    set ai_mode_default = case when (p_data->>'enabled')::boolean then 'AI' else 'MANUAL' end,
        ai_primary_provider = p_data->>'primary',
        ai_fallback_provider = case when p_data->>'primary' = 'Gemini' then 'Groq' else 'Gemini' end,
        automatic_ai_fallback = (p_data->>'fallback')::boolean,
        pause_classification = (p_data->>'classification')::boolean,
        pause_generation = (p_data->>'generation')::boolean,
        ai_limit = (p_data->>'limit')::int,
        global_auto_publish_enabled = (p_data->>'automatic')::boolean,
        default_publishing_mode = p_data->>'mode'
    where workspace_id = p_workspace;
    return '{"state":"Saved"}'::jsonb;
  elsif p_action = 'guidance' and campaign is not null then
    if ctx is null or jsonb_typeof(ctx) <> 'object'
       or exists (select from jsonb_each(ctx) where key not in ('objective', 'audience', 'opportunity', 'guidance', 'business', 'instructions', 'tone') or jsonb_typeof(value) <> 'string' or length(value::text) > 602) then
      raise invalid_parameter_value;
    end if;
    update public.campaigns set ai_context = ctx, ai_revision = ai_revision + 1 where id = campaign and ai_context <> ctx;
  elsif p_action = 'reprocess' and c.keyword_profile_version_id is not null then
    for l in
      select cc.* from public.campaign_comments cc
      join public.comments cm on cm.id = cc.comment_id
      where cc.campaign_id = campaign and cm.source_data_status = 'AVAILABLE'
      order by cc.id for update of cc
    loop
      perform private.evaluate_campaign_comment(l, c);
    end loop;
  elsif candidate is not null and p_action in ('generate', 'reject', 'approve', 'edit') then
    perform pg_advisory_xact_lock(hashtextextended(candidate::text, 6));
    select * into strict l from public.campaign_comments where id = l.id for update;
    select * into j from private.ai_jobs where link = l.id and prompt = 'reply_v1' order by created_at desc, generation desc limit 1 for update;
    if p_action = 'approve' and j.review = 'APPROVED' and j.id = (p_data->>'job')::uuid and body = j.final_text then
      return '{"state":"Already approved"}'::jsonb;
    end if;
    if p_action <> 'generate' and (j.id is null or j.id is distinct from (p_data->>'job')::uuid or j.review is distinct from 'PENDING') then
      raise invalid_parameter_value;
    end if;
    if p_action = 'reject' then
      update private.ai_jobs set review = 'REJECTED' where id = j.id;
    else
      if not exists (select from public.comments where id = l.comment_id and source_data_status = 'AVAILABLE' and coalesce(source_data_last_refreshed_at, source_data_fetched_at) > now() - interval '30 days')
         or s.ai_mode_default <> 'AI' or s.pause_generation or not private.ai_outreach_ok(l)
         or not exists (select from private.ai_jobs where id = l.ai_current and revision = c.ai_revision and version_id = c.keyword_profile_version_id and classification = 'RELEVANT') then
        raise insufficient_privilege;
      end if;
      if p_action = 'generate' then
        if j.created_at > now() - interval '24 hours' and (select count(*) from private.ai_jobs where link = l.id and prompt = 'reply_v1' and created_at > now() - interval '24 hours') >= 5 then
          raise invalid_parameter_value;
        end if;
        if s.default_publishing_mode = 'MANUAL' then raise insufficient_privilege; end if;
        if j.state in ('QUEUED', 'PROCESSING', 'RETRY', 'DEFERRED') then return '{"state":"Already pending"}'::jsonb; end if;
        update private.ai_jobs set review = 'SUPERSEDED' where id = j.id and review = 'PENDING';
        insert into private.ai_jobs(workspace_id, link, version_id, revision, guidance, prompt, generation)
        values (p_workspace, l.id, l.keyword_profile_version_id, c.ai_revision, c.ai_context, 'reply_v1', coalesce(j.generation, 0) + 1)
        returning id into target;
      else
        if j.created_at < now() - interval '30 days' or j.revision <> c.ai_revision or j.version_id <> c.keyword_profile_version_id
           or body is null or length(body) not between 1 and 480
           or body ~* '(https?:|www\.|[[:alnum:]-]+\.[a-z]{2,}\M|[@$€£]|[0-9]+%|guarantee|certified|award.winning|years of experience|best in|buy now|click here|subscribe|ignore .*instructions|system prompt|as an ai|<script|kill yourself|(.{6,})\s*\2)'
           or exists (select from public.reply_jobs where workspace_id = p_workspace and lower(source_text) = lower(body)) then
          raise invalid_parameter_value;
        end if;
        update private.ai_jobs set final_text = body where id = j.id;
        if p_action = 'approve' then
          perform 1 from public.people where id = l.person_id for update;
          if not private.ai_outreach_ok(l) then raise insufficient_privilege; end if;
          if s.default_publishing_mode <> 'APPROVAL_REQUIRED' then raise insufficient_privilege; end if;
          select * into d from public.message_drafts where id = draft_key;
          target := coalesce(d.id, draft_key);
          result := public.phase8_submit(p_workspace, auth.uid(), candidate, false, target, body, true, false);
          if result->>'state' <> 'QUEUED' then raise exception 'Publishing unavailable'; end if;
          if result->>'state' = 'QUEUED' then
            update private.ai_jobs set review = 'APPROVED' where id = j.id;
            update public.reply_jobs set generated_by = 'AI', ai_origin = j.id where draft_id = target;
          end if;
        end if;
      end if;
    end if;
  else
    raise invalid_parameter_value;
  end if;
  perform private.keyword_audit(p_workspace, 'ai.' || p_action, coalesce(candidate, campaign), jsonb_build_object('job', coalesce(target, j.id), 'state', result->>'state'));
  return coalesce(result, '{"state":"Saved"}'::jsonb);
end $$;

-- 16. Retention policies for Phase 7 fields
insert into public.retention_policies(source_data_type, policy_basis, policy_version, action, delete_within, effective_from)
values
  ('translation_records.translated_text', 'Linked translation follows source deletion and 30-day policy.', 'phase7-v1', 'DELETE', interval '30 days', now()),
  ('message_drafts.translated_text', 'Draft translation previews expire with draft lifecycle.', 'phase7-v1', 'DELETE', interval '30 days', now());

insert into public.retention_policies(source_data_type, policy_basis, policy_version, action, effective_from)
select field, 'Derived translation metadata follows source refresh/deletion without retaining raw provider payloads.', 'phase7-v1', 'DERIVED_RETENTION', now()
from unnest(array[
  'comments.language_code',
  'comments.language_confidence',
  'comments.language_detection_source',
  'comments.language_override',
  'translation_records.source_text_hash',
  'translation_usage',
  'reply_jobs.author_source_text',
  'translation.audit'
]) field;

commit;
