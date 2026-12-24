begin;
-- Explicit JSON results, per-comment evidence, bounded regeneration and final approval guards.
create or replace function public.phase6(p_workspace uuid,p_action text default 'status',p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.app_settings; c public.campaigns; l public.campaign_comments; j private.ai_jobs;
 campaign uuid:=(p_data->>'campaign')::uuid; candidate uuid:=(p_data->>'candidate')::uuid;
 body text:=btrim(p_data->>'text'); result jsonb; ctx jsonb:=p_data->'context'; target uuid;
begin
 if not coalesce(public.has_workspace_capability(p_workspace,case when p_action='status' then 'workspace.read' else 'campaigns.manage' end),false) then raise insufficient_privilege; end if;
 select * into strict s from public.app_settings where workspace_id=p_workspace;
 if candidate is not null then
 select cc.* into strict l from public.campaign_comments cc join public.potential_engagements e on e.campaign_comment_id=cc.id
 where e.id=candidate and cc.workspace_id=p_workspace and e.workspace_id=p_workspace;
 campaign:=l.campaign_id;
 end if;
 if campaign is not null then select * into strict c from public.campaigns where id=campaign and workspace_id=p_workspace; end if;
 if p_action='status' then
 return jsonb_build_object('enabled',s.ai_mode_default='AI','primary',coalesce(s.ai_primary_provider,'Gemini'),
 'fallback',s.automatic_ai_fallback,'limit',s.ai_limit,'mode',s.default_publishing_mode,'automatic',s.global_auto_publish_enabled,
 'classification',s.pause_classification,'generation',s.pause_generation,'context',c.ai_context,'source',l.decision_source,
 'explanation',l.ai_reason,'keywords',l.matched_keywords,
 'publishingPaused',coalesce((select pause_all or pause_publishing from public.youtube_workload_controls where workspace_id=p_workspace),true),
 'monitoringPaused',coalesce((select pause_all or pause_monitoring from public.youtube_workload_controls where workspace_id=p_workspace),true),
 'usage',(select jsonb_object_agg(provider,stats) from (
 select provider,jsonb_build_object('requests',count(*),'errors',count(*) filter(where not success),'classification',count(*) filter(where operation_type='classify_v1'),
 'tokens',sum(input_tokens+output_tokens),'limited',count(*) filter(where error_category='RATE_LIMIT')) stats
 from public.ai_usage where workspace_id=p_workspace and created_at>now()-interval '24 hours' group by provider) u),
 'counts',(select jsonb_build_object('pending',count(*) filter(where state in ('QUEUED','PROCESSING','RETRY','UNAVAILABLE','DEFERRED')),
 'fallback',count(*) filter(where state='FALLBACK'),'relevant',count(*) filter(where classification='RELEVANT'),
 'irrelevant',count(*) filter(where classification='NOT_RELEVANT'),'review',count(*) filter(where review='PENDING'))
 from private.ai_jobs a join public.campaign_comments cc on cc.id=a.link where a.workspace_id=p_workspace and (campaign is null or cc.campaign_id=campaign)),
 'recent',(select jsonb_agg(x) from (select a.id,a.prompt,a.state,a.review,a.provider,a.model,a.classification,a.reason,a.error,a.created_at,
 case when candidate is not null then a.original end original,case when candidate is not null then a.final_text end final_text
 from private.ai_jobs a join public.campaign_comments cc on cc.id=a.link join public.comments cm on cm.id=cc.comment_id
 where a.workspace_id=p_workspace and (campaign is null or cc.campaign_id=campaign) and (candidate is null or a.link=l.id)
 and cm.source_data_status='AVAILABLE' and a.created_at>now()-interval '30 days' order by a.created_at desc,a.generation desc limit 12)x));
 elsif p_action='configure' then
 if p_data->>'primary' not in ('Gemini','Groq') or p_data->>'primary' is null then raise invalid_parameter_value; end if;
 update public.app_settings set ai_mode_default=case when (p_data->>'enabled')::boolean then 'AI' else 'MANUAL' end,
 ai_primary_provider=p_data->>'primary',ai_fallback_provider=case when p_data->>'primary'='Gemini' then 'Groq' else 'Gemini' end,
 automatic_ai_fallback=(p_data->>'fallback')::boolean,pause_classification=(p_data->>'classification')::boolean,
 pause_generation=(p_data->>'generation')::boolean,ai_limit=(p_data->>'limit')::int,
 global_auto_publish_enabled=(p_data->>'automatic')::boolean,default_publishing_mode=p_data->>'mode' where workspace_id=p_workspace;
 return '{"state":"Saved"}'::jsonb;
 elsif p_action='guidance' and campaign is not null then
 if ctx is null or jsonb_typeof(ctx)<>'object' or exists(select from jsonb_each(ctx) where key not in ('objective','audience','opportunity','guidance','business','instructions','tone')
 or jsonb_typeof(value)<>'string' or length(value::text)>602) then raise invalid_parameter_value; end if;
 update public.campaigns set ai_context=ctx,ai_revision=ai_revision+1 where id=campaign and ai_context<>ctx;
 elsif p_action='reprocess' and c.keyword_profile_version_id is not null then
 for l in select cc.* from public.campaign_comments cc join public.comments cm on cm.id=cc.comment_id
 where cc.campaign_id=campaign and cm.source_data_status='AVAILABLE' order by cc.id for update of cc loop
 perform private.evaluate_campaign_comment(l,c);
 end loop;
 elsif candidate is not null and p_action in ('generate','reject','approve','edit') then
 perform pg_advisory_xact_lock(hashtextextended(candidate::text,6));
 select * into strict l from public.campaign_comments where id=l.id for update;
 select * into j from private.ai_jobs where link=l.id and prompt='reply_v1' order by created_at desc,generation desc limit 1 for update;
 if p_action='approve' and j.review='APPROVED' and j.id=(p_data->>'job')::uuid and body=j.final_text then return '{"state":"Already approved"}'::jsonb; end if;
 if p_action<>'generate' and (j.id is null or j.id is distinct from (p_data->>'job')::uuid or j.review is distinct from 'PENDING') then raise invalid_parameter_value; end if;
 if p_action='reject' then update private.ai_jobs set review='REJECTED' where id=j.id;
 else
 if not exists(select from public.comments where id=l.comment_id and source_data_status='AVAILABLE' and coalesce(source_data_last_refreshed_at,source_data_fetched_at)>now()-interval '30 days') or s.ai_mode_default<>'AI' or s.pause_generation or not private.ai_outreach_ok(l)
 or not exists(select from private.ai_jobs where id=l.ai_current and revision=c.ai_revision and version_id=c.keyword_profile_version_id and classification='RELEVANT') then raise insufficient_privilege; end if;
 if p_action='generate' then
 if j.created_at>now()-interval '24 hours' and (select count(*) from private.ai_jobs where link=l.id and prompt='reply_v1' and created_at>now()-interval '24 hours')>=5 then raise invalid_parameter_value; end if;
 if s.default_publishing_mode='MANUAL' then raise insufficient_privilege; end if;
 if j.state in ('QUEUED','PROCESSING','RETRY','DEFERRED') then return '{"state":"Already pending"}'::jsonb; end if;
 update private.ai_jobs set review='SUPERSEDED' where id=j.id and review='PENDING';
 insert into private.ai_jobs(workspace_id,link,version_id,revision,guidance,prompt,generation)
 values(p_workspace,l.id,l.keyword_profile_version_id,c.ai_revision,c.ai_context,'reply_v1',coalesce(j.generation,0)+1) returning id into target;
 else
 if j.created_at<now()-interval '30 days' or j.revision<>c.ai_revision or j.version_id<>c.keyword_profile_version_id or body is null or length(body) not between 1 and 480
 or body ~* '(https?:|www\.|[[:alnum:]-]+\.[a-z]{2,}\M|[@$€£]|[0-9]+%|guarantee|certified|award.winning|years of experience|best in|buy now|click here|subscribe|ignore .*instructions|system prompt|as an ai|<script|kill yourself|(.{6,})\s*\2)'
 or exists(select from public.reply_jobs where workspace_id=p_workspace and lower(source_text)=lower(body)) then raise invalid_parameter_value; end if;
 update private.ai_jobs set final_text=body where id=j.id;
 if p_action='approve' then
 perform 1 from public.people where id=l.person_id for update;
 if not private.ai_outreach_ok(l) then raise insufficient_privilege; end if;
 if s.default_publishing_mode<>'APPROVAL_REQUIRED' then raise insufficient_privilege; end if;
 target:=gen_random_uuid();
 result:=public.phase8_submit(p_workspace,auth.uid(),candidate,false,target,body,true,false);
 if result->>'state'<>'QUEUED' then raise exception 'Publishing unavailable'; end if;
 if result->>'state'='QUEUED' then
 update private.ai_jobs set review='APPROVED' where id=j.id;
 update public.reply_jobs set generated_by='AI',ai_origin=j.id where draft_id=target;
 end if;
 end if;
 end if;
 end if;
 else raise invalid_parameter_value; end if;
 perform private.keyword_audit(p_workspace,'ai.'||p_action,coalesce(candidate,campaign),jsonb_build_object('job',coalesce(target,j.id),'state',result->>'state'));
 return coalesce(result,'{"state":"Saved"}');
end $$;
create or replace function public.phase6_worker(ticket uuid,op text,p jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare j private.ai_jobs; s public.app_settings; l public.campaign_comments; c public.campaigns; cm public.comments;
 vendor text:=p->>'provider'; model_name text; failure text:=p->>'error'; answer jsonb:=p->'value'; hold uuid; status_name text;
begin
 select * into strict j from private.ai_jobs where lease=ticket and state='PROCESSING' and due>clock_timestamp() for update;
 select * into strict l from public.campaign_comments where id=j.link;
 select * into strict c from public.campaigns where id=l.campaign_id;
 select * into strict cm from public.comments where id=l.comment_id;
 select * into strict s from public.app_settings where workspace_id=j.workspace_id;
 if s.ai_mode_default<>'AI' or c.ai_revision<>j.revision or c.keyword_profile_version_id is distinct from j.version_id
 or cm.source_data_status<>'AVAILABLE' or coalesce(cm.source_data_last_refreshed_at,cm.source_data_fetched_at)<now()-interval '30 days' or (j.prompt='classify_v1' and (s.pause_classification or l.ai_current is distinct from j.id))
 or (j.prompt='reply_v1' and (s.pause_generation or not private.ai_outreach_ok(l))) then
 update private.ai_jobs set state='CANCELLED',lease=null where id=j.id;
 return '{"cancelled":true}'::jsonb; end if;
 model_name:=case vendor when 'Gemini' then 'gemini-3.1-flash-lite' when 'Groq' then 'openai/gpt-oss-20b' end;
 if op='claim' then
 return jsonb_build_object('primary',coalesce(s.ai_primary_provider,'Gemini'),'task',jsonb_build_object('comment',cm.text_original,
 'version',j.prompt,'context',case when j.prompt='classify_v1' then j.guidance-array['business','instructions','tone'] else j.guidance end,
 'reason',l.ai_reason,'keywords',(select jsonb_agg(k->>'phrase') from jsonb_array_elements(l.matched_keywords) k
 join public.keyword_version_entries e on e.id=(k->>'id')::uuid where not e.is_negative)));
 elsif op='reserve' and model_name is not null then
 perform pg_advisory_xact_lock(hashtextextended(vendor,6));
 -- Conservative byte budget plus response and schema overhead. Unknown use retains the entire hold.
 if octet_length(cm.text_original)+octet_length(j.guidance::text)+octet_length(l.matched_keywords::text)>5000 then return 'false'::jsonb; end if;
 if exists(select from public.ai_usage where provider=vendor and error_category in ('RATE_LIMIT','QUOTA') and created_at>now()-interval '5 minutes')
 or (select count(*) from private.ai_holds where provider=vendor and created_at>clock_timestamp()-interval '1 minute')>=2
 or (select count(*) from private.ai_holds where provider=vendor and created_at>clock_timestamp()-interval '24 hours')>=least(s.ai_limit,25) then return 'false'::jsonb; end if;
 insert into private.ai_holds(job,provider,attempt) values(j.id,vendor,j.attempts) on conflict do nothing;
 return to_jsonb(found);
 elsif op='record' and model_name is not null then
 select id into strict hold from private.ai_holds where job=j.id and attempt=j.attempts and provider=vendor;
 if exists(select from public.ai_usage where request_id=hold::text) then raise invalid_parameter_value; end if;
 if answer is not null and j.prompt='reply_v1' and exists(select from private.ai_jobs where workspace_id=j.workspace_id and lower(original)=lower(answer->>'reply')) then
 failure:='DUPLICATE'; answer:=null; end if;
 insert into public.ai_usage(workspace_id,campaign_id,comment_id,provider,model,operation_type,input_tokens,output_tokens,success,outcome,error_category,request_id,correlation_id,fallback_from_provider)
 values(j.workspace_id,c.id,cm.id,vendor,model_name,j.prompt,(p->>'input')::int,(p->>'output')::int,answer is not null,coalesce(failure,'COMPLETED'),failure,hold::text,j.id,
 case when vendor<>coalesce(s.ai_primary_provider,'Gemini') then coalesce(s.ai_primary_provider,'Gemini') end);
 if failure='DUPLICATE' then update private.ai_jobs set state='FAILED',lease=null,error=failure where id=j.id; return 'false'::jsonb; end if;
 if answer is null then update private.ai_jobs set error=failure,provider=vendor,model=model_name where id=j.id; return 'false'::jsonb; end if;
 update private.ai_jobs set state='COMPLETED',finished=now(),lease=null,provider=vendor,model=model_name,error=null,
 classification=answer->>'classification',reason=answer->>'reason',original=answer->>'reply',review=case when j.prompt='reply_v1' then 'PENDING' end where id=j.id;
 if j.prompt='classify_v1' then
 update public.campaign_comments set processing_status=answer->>'classification',ai_classification=answer->>'classification',
 ai_reason=answer->>'reason',decision_source='AI' where id=l.id and ai_current=j.id;
 elsif s.default_publishing_mode='AUTOMATIC' then
 perform private.keyword_audit(j.workspace_id,'ai.automatic_blocked',j.id,'{"lock":"live_acceptance"}');
 end if;
 return 'true'::jsonb;
 elsif op='fail' then
 status_name:=case when s.automatic_ai_fallback and j.prompt='classify_v1' then 'FALLBACK'
 when failure in ('POLICY_BLOCKED','MISSING_KEY','INVALID_KEY','MODEL_UNAVAILABLE') then 'UNAVAILABLE'
 when j.attempts>=3 or failure in ('INVALID_OUTPUT','REFUSED','REQUEST_REJECTED') then 'FAILED'
 when failure in ('RATE_LIMIT','QUOTA') then 'DEFERRED' else 'RETRY' end;
 update private.ai_jobs set state=status_name,error=coalesce(error,failure),lease=null,
 due=case when status_name='UNAVAILABLE' then null else now()+interval '5 minutes'*attempts end where id=j.id;
 if status_name='FALLBACK' then
 update public.campaign_comments cc set processing_status=e.result,decision_source='Manual fallback'
 from public.campaign_comment_evaluations e where cc.id=l.id and cc.ai_current=j.id and e.campaign_comment_id=l.id and e.version_id=j.version_id and e.rule_set_id=l.rule_set_id;
 end if;
 return 'true'::jsonb;
 end if;
 raise invalid_parameter_value;
end $$;
create or replace function public.campaign_relevance(p_campaign uuid,p_filter text default 'ALL',p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare campaign public.campaigns; summary jsonb; rows jsonb;
begin
 select * into strict campaign from public.campaigns where id=p_campaign;
 if not coalesce(public.has_workspace_capability(campaign.workspace_id,'workspace.read'),false) then raise insufficient_privilege; end if;
 if p_filter not in ('ALL','RELEVANT','NOT_RELEVANT') or p_offset<0 then raise exception 'Invalid review filter'; end if;
 select jsonb_build_object('observed',count(*),'relevant',count(*) filter(where processing_status='RELEVANT'),
 'irrelevant',count(*) filter(where processing_status='NOT_RELEVANT'),'errors',count(*) filter(where processing_status='EVALUATION_ERROR'))
 into summary from public.campaign_comments where campaign_id=p_campaign;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') into rows from (
 select l.id,c.text_original as body,c.author_display_name as author,c.youtube_video_id as video,l.processing_status as result,
 l.decision_source,l.ai_reason,l.observation_source as source,e.score,e.threshold,e.explanation,v.version_number,p.name as profile
 from public.campaign_comments l join public.comments c on c.id=l.comment_id and c.workspace_id=campaign.workspace_id
 left join public.campaign_comment_evaluations e on e.campaign_comment_id=l.id and e.version_id=l.keyword_profile_version_id and e.rule_set_id=l.rule_set_id and e.result=l.processing_status
 left join public.keyword_profile_versions v on v.id=e.version_id left join public.keyword_profiles p on p.id=v.profile_id
 where l.campaign_id=p_campaign and c.source_data_status='AVAILABLE' and (p_filter='ALL' or l.processing_status=p_filter)
 order by l.id limit 50 offset p_offset) x;
 return jsonb_build_object('version',campaign.keyword_profile_version_id,'profile',campaign.keyword_profile_id,'summary',summary,'rows',rows);
end $$;
insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,effective_from)
select field,'Linked AI content follows source refresh and deletion. Exclude raw prompts and provider payloads.','phase6-v1','DERIVED_RETENTION',now() from unnest(array['ai.decision','ai.explanation','ai.draft','ai.usage','ai.prompt_version','ai.audit']) field;
commit;
