-- Apply only to the named Phase 7 functions. Keep their ACLs and signatures.
do $patch$
declare
  fn regprocedure;
  body text;
  updated text;
begin
  foreach fn in array array[
    'public.phase7(uuid,text,jsonb)'::regprocedure,
    'private.maybe_enqueue_translation(uuid,text,uuid,text,text,text,uuid)'::regprocedure,
    'public.phase8_inbox(uuid,uuid,text,uuid,integer,text)'::regprocedure,
    'public.campaign_relevance(uuid,text,integer)'::regprocedure
  ] loop
    body := pg_get_functiondef(fn);
    updated := replace(body, 'and r.superseded_at is null',
      'and r.superseded_at is null and r.config_version = s.translation_config_version
       and coalesce(r.retention_expires_at, r.created_at + interval ''30 days'') > now()');
    if updated = body then raise exception 'Cache check missing in %', fn; end if;
    -- A completed job whose cache was invalidated must be eligible for a new request.
    updated := replace(updated, $a$private.translation_jobs.state in ('FAILED', 'CANCELLED', 'UNAVAILABLE', 'QUOTA_DEFERRED')$a$,
      $b$private.translation_jobs.state in ('COMPLETED','CACHED','FAILED','CANCELLED','UNAVAILABLE','QUOTA_DEFERRED')$b$);
    updated := replace(updated, $a$'text', v_record.translated_text,$a$, $b$'text', v_record.translated_text, 'status', v_record.status,$b$);
    -- The live cache is authoritative for incoming translations. Keep operator provenance intact.
    updated := replace(updated, 'coalesce(tr.translated_text, m.translation_text)',
      $b$case when m.sender_type = 'CONTACT' then tr.translated_text else m.translation_text end$b$);
    execute updated;
  end loop;

  body := pg_get_functiondef('public.phase8_observe(uuid,uuid,jsonb,text)'::regprocedure);
  updated := replace(body,'select * into det from private.detect_language_local(r.body);',
    $b$if cp.auto_detect_language then
          select * into det from private.detect_language_local(r.body);
        else
          select coalesce(cp.expected_prospect_language,'und') as language, null::text as source into det;
        end if;$b$);
  if updated = body then raise exception 'Missing message detection'; end if;
  execute updated;

  body := pg_get_functiondef('private.auto_enqueue_prospect_translation()'::regprocedure);
  updated := replace(body, 'and cm.language_code is not null',
    'and (cp.auto_detect_language or cm.language_override is not null) and cm.language_code is not null');
  if updated = body then raise exception 'Missing campaign detection'; end if;
  execute updated;
end $patch$;

-- Do not serve stale prospect previews after changing provider or reaching source expiry.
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
           and r2.superseded_at is null and r2.config_version = s.translation_config_version
           and coalesce(r2.retention_expires_at, r2.created_at + interval '30 days') > now()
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
