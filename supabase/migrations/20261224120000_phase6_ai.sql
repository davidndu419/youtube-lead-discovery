begin;
alter table public.app_settings add column pause_classification boolean not null default false,
 add column pause_generation boolean not null default false,
 add column ai_limit integer not null default 20 check(ai_limit between 1 and 100);
alter table public.campaigns add column ai_context jsonb not null default '{}', add column ai_revision integer not null default 1;
alter table public.campaign_comments add column ai_current uuid, add column decision_source text not null default 'Manual';
create table private.ai_jobs(
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces on delete cascade,
 link uuid not null references public.campaign_comments on delete cascade, version_id uuid not null,
 revision integer not null, guidance jsonb not null, prompt text not null check(prompt in ('classify_v1','reply_v1')),
 generation integer not null default 0, state text not null default 'QUEUED', attempts int not null default 0,
 due timestamptz default now(), lease uuid, created_at timestamptz default now(), finished timestamptz,
 provider text, model text, classification text check(classification in ('RELEVANT','NOT_RELEVANT')), reason text,
 original text, final_text text, review text, error text, unique(link,version_id,revision,prompt,generation));
alter table public.reply_jobs add column ai_origin uuid;
create index ai_due on private.ai_jobs(state,due);
create index ai_recent on private.ai_jobs(workspace_id,created_at desc);
create table private.ai_holds(id uuid primary key default gen_random_uuid(),job uuid references private.ai_jobs on delete cascade,
 provider text not null,attempt int not null, created_at timestamptz default clock_timestamp(), unique(job,attempt,provider));
create index ai_window on private.ai_holds(provider,created_at);
revoke all on private.ai_jobs,private.ai_holds from public,anon,authenticated;
-- Only Phase 4 writes manual evidence. An AI completion never alters that evidence.
create function private.ai_gate() returns trigger language plpgsql security definer set search_path='' as $$
declare s public.app_settings; c public.campaigns; j private.ai_jobs;
begin
 new.ai_current:=null; new.ai_classification:=null; new.ai_reason:=null; new.decision_source:='Manual';
 select * into s from public.app_settings where workspace_id=new.workspace_id;
 if s.ai_mode_default is distinct from 'AI' or s.pause_classification or new.processing_status='EVALUATION_ERROR'
 or exists(select from jsonb_array_elements(new.matched_keywords) k where (k->>'hard')::boolean)
 or not exists(select from jsonb_array_elements(new.matched_keywords) k join public.keyword_version_entries e on e.id=(k->>'id')::uuid
 where e.profile_version_id=new.keyword_profile_version_id and e.enabled and not e.is_negative) then return new; end if;
 select * into strict c from public.campaigns where id=new.campaign_id;
 insert into private.ai_jobs(workspace_id,link,version_id,revision,guidance,prompt)
 values(new.workspace_id,new.id,new.keyword_profile_version_id,c.ai_revision,c.ai_context,'classify_v1')
 on conflict do nothing;
 select * into strict j from private.ai_jobs where link=new.id and version_id=new.keyword_profile_version_id and revision=c.ai_revision and prompt='classify_v1';
 if j.state in ('CANCELLED','UNAVAILABLE') then update private.ai_jobs set state='QUEUED',due=now(),attempts=0 where id=j.id; end if;
 new.ai_current:=j.id;
 if j.classification is not null then
 new.processing_status:=j.classification; new.ai_classification:=j.classification; new.ai_reason:=j.reason; new.decision_source:='AI';
 elsif j.state='FALLBACK' then new.decision_source:='Manual fallback';
 else new.processing_status:='PENDING'; new.decision_source:='Awaiting AI'; end if;
 return new;
end $$;
create trigger ai_gate before update of manual_score_explanation on public.campaign_comments for each row execute function private.ai_gate();

-- Create an AI discovery before Phase 5 resolves identity and membership.
create function private.ai_discovery() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.potential_engagements(workspace_id,campaign_comment_id,qualification_source,qualified_at,observed_author_name,author_snapshot_at)
 select new.workspace_id,new.id,'AI',now(),author_display_name,coalesce(source_data_last_refreshed_at,source_data_fetched_at)
 from public.comments where id=new.comment_id and source_data_status='AVAILABLE' on conflict do nothing;
 return null;
end $$;
create trigger ai_discovery after update of processing_status on public.campaign_comments
 for each row when(new.processing_status='RELEVANT' and new.decision_source='AI') execute function private.ai_discovery();

create function private.ai_outreach_ok(l public.campaign_comments) returns boolean language sql stable set search_path='' as $$
 select l.processing_status='RELEVANT' and l.decision_source='AI' and l.person_id is not null
 and exists(select from public.potential_engagements where campaign_comment_id=l.id and status='REVIEWED')
 and not exists(select from public.reply_jobs where person_id=l.person_id and publishing_status not in ('FAILED','CANCELLED'))
 and not exists(select from public.conversations where person_id=l.person_id)
$$;

revoke update(ai_primary_provider,ai_fallback_provider,ai_mode_default,automatic_ai_fallback,global_auto_publish_enabled,default_publishing_mode) on public.app_settings from authenticated;
create function private.ai_cancel() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update private.ai_jobs set state='CANCELLED',lease=null where workspace_id=new.workspace_id
 and state in ('QUEUED','PROCESSING','RETRY','UNAVAILABLE','DEFERRED')
 and (new.ai_mode_default='MANUAL' or (new.pause_classification and prompt='classify_v1') or (new.pause_generation and prompt='reply_v1'));
 update public.campaign_comments l set processing_status=e.result,decision_source='Manual',ai_current=null
 from public.campaign_comment_evaluations e where l.workspace_id=new.workspace_id and l.decision_source='Awaiting AI'
 and (new.ai_mode_default='MANUAL' or new.pause_classification)
 and e.campaign_comment_id=l.id and e.version_id=l.keyword_profile_version_id and e.rule_set_id=l.rule_set_id;
 return null;
end $$;
create trigger ai_cancel after update of ai_mode_default,pause_classification,pause_generation on public.app_settings for each row execute function private.ai_cancel();

create function public.phase6(p_workspace uuid,p_action text default 'status',p_data jsonb default '{}') returns jsonb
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
 return '{"state":"Saved"}';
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
 if p_action='approve' and j.review='APPROVED' and j.id=(p_data->>'job')::uuid and body=j.final_text then return '{"state":"Already approved"}'; end if;
 if p_action<>'generate' and (j.id is null or j.id is distinct from (p_data->>'job')::uuid or j.review is distinct from 'PENDING') then raise invalid_parameter_value; end if;
 if p_action='reject' then update private.ai_jobs set review='REJECTED' where id=j.id;
 else
 if s.ai_mode_default<>'AI' or s.pause_generation or not private.ai_outreach_ok(l)
 or not exists(select from private.ai_jobs where id=l.ai_current and revision=c.ai_revision and version_id=c.keyword_profile_version_id and classification='RELEVANT') then raise insufficient_privilege; end if;
 if p_action='generate' then
 if s.default_publishing_mode='MANUAL' then raise insufficient_privilege; end if;
 if j.state in ('QUEUED','PROCESSING','RETRY','DEFERRED','UNAVAILABLE') then return '{"state":"Already pending"}'; end if;
 update private.ai_jobs set review='SUPERSEDED' where id=j.id and review='PENDING';
 insert into private.ai_jobs(workspace_id,link,version_id,revision,guidance,prompt,generation)
 values(p_workspace,l.id,l.keyword_profile_version_id,c.ai_revision,c.ai_context,'reply_v1',coalesce(j.generation,0)+1) returning id into target;
 else
 if j.revision<>c.ai_revision or j.version_id<>c.keyword_profile_version_id or body is null or length(body) not between 1 and 480
 or body ~* '(https?:|www\.|[[:alnum:]-]+\.[a-z]{2,}\M|[@$€£]|[0-9]+%|guarantee|certified|award.winning|years of experience|best in|buy now|click here|subscribe|ignore .*instructions|system prompt|as an ai|<script|kill yourself|(.{6,})\s*\2)'
 or exists(select from public.reply_jobs where workspace_id=p_workspace and lower(source_text)=lower(body)) then raise invalid_parameter_value; end if;
 update private.ai_jobs set final_text=body where id=j.id;
 if p_action='approve' then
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
revoke all on function public.phase6(uuid,text,jsonb) from public,anon;
grant execute on function public.phase6(uuid,text,jsonb) to authenticated;

create function private.ai_tick() returns void language plpgsql security definer set search_path='' as $$
declare j private.ai_jobs; token uuid;
begin
 update private.ai_jobs set state='FAILED',error='LEASE_EXPIRED',lease=null where state='PROCESSING' and due<=now() and attempts>=3;
 for j in select * from private.ai_jobs where state in ('QUEUED','PROCESSING','RETRY','DEFERRED','UNAVAILABLE') and due<=now() and attempts<3
 order by due limit 5 for update skip locked loop
 token:=gen_random_uuid();
 update private.ai_jobs set state='PROCESSING',attempts=attempts+1,lease=token,due=now()+interval '2 minutes' where id=j.id;
 perform net.http_post(url:='https://kpiiaivxihdnmalrevxn.supabase.co/functions/v1/ai',
 body:=jsonb_build_object('ticket',token),timeout_milliseconds:=55000);
 end loop;
end $$;
select cron.schedule('phase6-ai','* * * * *','select private.ai_tick()');

create function public.phase6_worker(ticket uuid,op text,p jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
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
 return '{"cancelled":true}'; end if;
 model_name:=case vendor when 'Gemini' then 'gemini-3.1-flash-lite' when 'Groq' then 'openai/gpt-oss-20b' end;
 if op='claim' then
 return jsonb_build_object('primary',coalesce(s.ai_primary_provider,'Gemini'),'task',jsonb_build_object('comment',cm.text_original,
 'version',j.prompt,'context',case when j.prompt='classify_v1' then j.guidance-array['business','instructions','tone'] else j.guidance end,
 'reason',l.ai_reason,'keywords',(select jsonb_agg(k->>'phrase') from jsonb_array_elements(l.matched_keywords) k
 join public.keyword_version_entries e on e.id=(k->>'id')::uuid where not e.is_negative)));
 elsif op='reserve' and model_name is not null then
 perform pg_advisory_xact_lock(hashtextextended(vendor,6));
 if exists(select from public.ai_usage where provider=vendor and error_category in ('RATE_LIMIT','QUOTA') and created_at>now()-interval '5 minutes')
 or (select count(*) from private.ai_holds where provider=vendor and created_at>clock_timestamp()-interval '1 minute')>=2
 or (select count(*) from private.ai_holds where provider=vendor and created_at>clock_timestamp()-interval '24 hours')>=s.ai_limit then return 'false'; end if;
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
 if failure='DUPLICATE' then update private.ai_jobs set state='FAILED',lease=null,error=failure where id=j.id; return 'false'; end if;
 if answer is null then update private.ai_jobs set error=failure,provider=vendor,model=model_name where id=j.id; return 'false'; end if;
 update private.ai_jobs set state='COMPLETED',finished=now(),lease=null,provider=vendor,model=model_name,error=null,
 classification=answer->>'classification',reason=answer->>'reason',original=answer->>'reply',review=case when j.prompt='reply_v1' then 'PENDING' end where id=j.id;
 if j.prompt='classify_v1' then
 update public.campaign_comments set processing_status=answer->>'classification',ai_classification=answer->>'classification',
 ai_reason=answer->>'reason',decision_source='AI' where id=l.id and ai_current=j.id;
 elsif s.default_publishing_mode='AUTOMATIC' then
 perform private.keyword_audit(j.workspace_id,'ai.automatic_blocked',j.id,'{"lock":"live_acceptance"}');
 end if;
 return 'true';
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
 return 'true';
 end if;
 raise invalid_parameter_value;
end $$;
revoke all on function public.phase6_worker(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.phase6_worker(uuid,text,jsonb) to service_role;
create or replace function private.materialize_prospect(link_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare l public.campaign_comments; c public.comments; e public.campaign_comment_evaluations;
 candidate public.potential_engagements; pid uuid; observed timestamptz;
begin
 select * into strict l from public.campaign_comments where id=link_id for update;
 select * into strict c from public.comments where id=l.comment_id and workspace_id=l.workspace_id;
 select * into candidate from public.potential_engagements where campaign_comment_id=l.id and workspace_id=l.workspace_id;
 if candidate.id is null then
   if l.decision_source in ('AI','Awaiting AI') then return; end if;
   select * into e from public.campaign_comment_evaluations where campaign_comment_id=l.id
     and workspace_id=l.workspace_id and result='RELEVANT' order by evaluated_at,id limit 1;
   if not found then return; end if;
   insert into public.potential_engagements(workspace_id,campaign_comment_id,qualification_source,qualified_at,discovery_evaluation_id,observed_author_name,author_snapshot_at)
   values(l.workspace_id,l.id,'MANUAL',e.evaluated_at,e.id,
     case when c.source_data_status='AVAILABLE' then c.author_display_name end,
     coalesce(c.source_data_last_refreshed_at,c.source_data_fetched_at)) returning * into candidate;
 end if;
 if c.source_data_status<>'AVAILABLE' or c.author_channel_id is null or c.author_channel_id !~ '^UC[A-Za-z0-9_-]{22}$' then return; end if;
 if l.person_id is not null and not exists(select from public.people where id=l.person_id and workspace_id=l.workspace_id and youtube_channel_id=c.author_channel_id) then return; end if;
 if c.author_person_id is not null and not exists(select from public.people where id=c.author_person_id and workspace_id=l.workspace_id and youtube_channel_id=c.author_channel_id) then return; end if;
 observed:=coalesce(c.source_data_last_refreshed_at,c.source_data_fetched_at);
 insert into public.people(workspace_id,youtube_channel_id,display_name,first_discovered_at,last_discovered_at,profile_fetched_at)
 values(l.workspace_id,c.author_channel_id,c.author_display_name,candidate.qualified_at,observed,observed)
 on conflict(workspace_id,youtube_channel_id) do update set
 display_name=case when excluded.last_discovered_at>=people.last_discovered_at then excluded.display_name else people.display_name end,
 first_discovered_at=least(people.first_discovered_at,excluded.first_discovered_at),
 last_discovered_at=greatest(people.last_discovered_at,excluded.last_discovered_at)
 returning id into pid;
 if l.person_id is null then
   update public.campaign_comments set person_id=pid where id=l.id;
   update public.comments set author_person_id=pid,identity_status='RESOLVED' where id=c.id and author_person_id is null;
   if e.id is null then
     insert into public.audit_logs(workspace_id,action,target_type,target_id)
     values(l.workspace_id,'prospect.identity_resolved','potential_engagement',candidate.id);
   end if;
 end if;
 insert into public.campaign_people(workspace_id,campaign_id,person_id,first_discovered_at,last_discovered_at,comments_discovered_count)
 values(l.workspace_id,l.campaign_id,pid,candidate.qualified_at,observed,1)
 on conflict(campaign_id,person_id) do update set
 first_discovered_at=least(campaign_people.first_discovered_at,excluded.first_discovered_at),
 last_discovered_at=greatest(campaign_people.last_discovered_at,excluded.last_discovered_at),
 comments_discovered_count=campaign_people.comments_discovered_count+case when l.person_id is null then 1 else 0 end;
end $$;
create or replace function public.phase8_inbox(p_workspace uuid,p_actor uuid,p_kind text,p_id uuid,p_offset int,p_search text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform private.yt_actor(p_workspace,p_actor,array['owner','admin','member']);
 if p_kind='notificationRead' then
   update public.notifications set read_at=coalesce(read_at,now()) where workspace_id=p_workspace and user_id=p_actor and id=p_id; return '{}'::jsonb;
 elsif p_kind='conversationRead' then
   update public.conversations set unread_count=0 where workspace_id=p_workspace and id=p_id; return '{}'::jsonb;
 elsif p_kind='notifications' then
   select jsonb_agg(to_jsonb(x)) into result from (select n.id,n.conversation_id,n.read_at,n.created_at,n.title,p.display_name,c.name campaign
     from public.notifications n join public.people p on n.person_id=p.id join public.campaigns c on c.id=n.campaign_id
     where n.workspace_id=p_workspace and n.user_id=p_actor order by n.created_at desc,n.id limit 25 offset p_offset) x;
 elsif p_kind='messages' then
   select jsonb_agg(to_jsonb(x) order by x.published_at,x.id) into result from (select id,sender_type,original_text,published_at,publication_status,(select case when a.original=a.final_text then 'AI generated' else 'AI edited by user' end from public.reply_jobs r join private.ai_jobs a on a.id=r.ai_origin where r.workspace_id=p_workspace and r.youtube_published_comment_id=conversation_messages.youtube_comment_id) authorship from public.conversation_messages
     where workspace_id=p_workspace and conversation_id=p_id order by published_at desc,id desc limit 50 offset p_offset) x;
 elsif p_kind='composer' then
   select jsonb_build_object('text',d.source_text,'key',d.id,'state',j.publishing_status,'reason',j.last_error,'provider',j.youtube_published_comment_id,'job',j.id)
   into result from public.message_drafts d left join public.reply_jobs j on j.draft_id=d.id
   where d.workspace_id=p_workspace and d.created_by=p_actor and coalesce(d.conversation_id,d.engagement_id)=p_id order by d.created_at desc limit 1;
   return coalesce(result,'{}');
 else
   select jsonb_agg(to_jsonb(x)) into result from (select v.id,v.status,v.last_message_at,v.unread_count,p.display_name,p.avatar_url,c.name campaign,
     t.youtube_video_id video,t.top_level_youtube_thread_id parent,(select original_text from public.conversation_messages where conversation_id=v.id order by published_at desc,id desc limit 1) preview
     from public.conversations v join public.people p on p.id=v.person_id join public.campaigns c on c.id=v.campaign_id join public.monitored_threads t on t.id=v.monitored_thread_id
     where v.workspace_id=p_workspace and (p_id is null or v.id=p_id) and (p_search='' or p.display_name ilike '%'||p_search||'%' or c.name ilike '%'||p_search||'%')
     order by v.last_message_at desc,v.id desc limit 25 offset p_offset) x;
 end if;
 return coalesce(result,'[]');
end $$;
commit;
