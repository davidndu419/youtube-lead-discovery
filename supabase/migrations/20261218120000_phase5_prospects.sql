-- A candidate's first qualifying evaluation survives later scoring and review.
alter table public.potential_engagements add column discovery_evaluation_id uuid
  references public.campaign_comment_evaluations(id) on delete no action,
  add column observed_author_name text, add column author_snapshot_at timestamptz;
alter table public.people add column display_name text;
create index people_discovery_idx on public.people(workspace_id,first_discovered_at desc,id);
create index candidates_discovery_idx on public.potential_engagements(workspace_id,qualified_at desc,id);

create function private.materialize_prospect(link_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare l public.campaign_comments; c public.comments; e public.campaign_comment_evaluations;
 candidate public.potential_engagements; pid uuid; observed timestamptz;
begin
 select * into strict l from public.campaign_comments where id=link_id for update;
 select * into strict c from public.comments where id=l.comment_id and workspace_id=l.workspace_id;
 select * into candidate from public.potential_engagements where campaign_comment_id=l.id and workspace_id=l.workspace_id;
 if candidate.id is null then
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

create function private.prospect_evaluated() returns trigger language plpgsql set search_path='' as $$
begin perform private.materialize_prospect(new.id); return null; end $$;
create trigger prospect_evaluated after update of processing_status on public.campaign_comments
 for each row when(new.processing_status='RELEVANT') execute function private.prospect_evaluated();

create function private.prospect_observed() returns trigger language plpgsql set search_path='' as $$
declare link uuid;
begin
 for link in select cc.id from public.campaign_comments cc join public.potential_engagements pe on pe.campaign_comment_id=cc.id
 where cc.comment_id=new.id and cc.workspace_id=new.workspace_id order by cc.id loop perform private.materialize_prospect(link); end loop;
 return null;
end $$;
create trigger prospect_observed after update of author_channel_id,author_display_name,source_data_last_refreshed_at on public.comments
 for each row when(new.author_channel_id is not null) execute function private.prospect_observed();

create function public.backfill_prospects(p_workspace uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare link record; n int:=0; known int:=0; added int:=0; unresolved int:=0; reused int:=0; memberships int;
 start_people int; start_members int; result jsonb;
begin
 if not coalesce(public.has_workspace_capability(p_workspace,'campaigns.manage'),false) then raise insufficient_privilege; end if;
 select count(*) into start_people from public.people where workspace_id=p_workspace;
 select count(*) into start_members from public.campaign_people where workspace_id=p_workspace;
 for link in select cc.id from public.campaign_comments cc where cc.workspace_id=p_workspace and exists
 (select from public.campaign_comment_evaluations e where e.campaign_comment_id=cc.id and e.result='RELEVANT')
 order by cc.id for update loop
   if exists(select from public.potential_engagements where campaign_comment_id=link.id) then known:=known+1; end if;
   perform private.materialize_prospect(link.id); n:=n+1;
   if exists(select from public.campaign_comments where id=link.id and person_id is null) then unresolved:=unresolved+1; end if;
 end loop;
 select count(*)-start_people into added from public.people where workspace_id=p_workspace;
 select count(*)-start_members into memberships from public.campaign_people where workspace_id=p_workspace;
 reused:=n-unresolved-added;
 result:=jsonb_build_object('processed',n,'peopleCreated',added,'peopleReused',reused,'unresolved',unresolved,
 'membershipsCreated',memberships,'candidatesCreated',n-known,'duplicatesAvoided',known);
 insert into public.audit_logs(workspace_id,actor_user_id,action,target_type,target_id,metadata)
 values(p_workspace,auth.uid(),'prospect.backfilled','workspace',p_workspace,result);
 return result;
end $$;

create function public.review_prospect(p_workspace uuid,p_id uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
declare prior text;
begin
 if not coalesce(public.has_workspace_capability(p_workspace,'campaigns.manage'),false) then raise insufficient_privilege; end if;
 if p_status is null or p_status not in ('REVIEWED','DISMISSED','PENDING_REVIEW') then raise exception 'Invalid disposition'; end if;
 select status into strict prior from public.potential_engagements where workspace_id=p_workspace and id=p_id for update;
 if prior=p_status then return; end if;
 update public.potential_engagements set status=p_status,reviewed_at=now(),updated_at=now() where id=p_id;
 insert into public.audit_logs(workspace_id,actor_user_id,action,target_type,target_id,metadata)
 values(p_workspace,auth.uid(),'prospect.review_changed','potential_engagement',p_id,jsonb_build_object('from',prior,'to',p_status));
end $$;

insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,refresh_within,delete_within,effective_from)
select 'people.'||field,'Specification section 17','phase5-v1','REFRESH',interval '29 days',interval '30 days',now()
from unnest(array['youtube_channel_id','display_name','channel_title','youtube_handle','channel_url','custom_url','avatar_url','description','country','channel_published_at']) field;

-- Private relations are exposed only by the capability-checked page RPC.
insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,delete_within,effective_from)
values('potential_engagements.observed_author_name','Public comment author snapshot','phase5-v1','DELETE',interval '30 days',now());
create view private.person_directory as
select p.*, (select count(*) from public.campaign_people m where m.person_id=p.id) campaigns,
 (select count(*) from public.campaign_comments l where l.person_id=p.id) discoveries,
 history.published_at as last_engaged, history.campaign_id as last_engaged_campaign,
 exists(select from public.conversations v where v.person_id=p.id and v.status='ACTIVE') as active_conversation,
 exists(select from public.conversations v where v.person_id=p.id) as conversation
from public.people p left join lateral (
 select j.published_at,j.campaign_id from public.reply_jobs j where j.person_id=p.id and j.workspace_id=p.workspace_id
 and j.youtube_published_comment_id is not null and j.published_at is not null order by j.published_at desc,j.id limit 1
) history on true;

create view private.prospect_directory as
select pe.id,pe.workspace_id,pe.qualified_at,pe.status,l.person_id,l.campaign_id,cp.name campaign,
 c.youtube_video_id video,cv.video_title,case when c.source_data_status='AVAILABLE' then c.author_display_name end author,
 case when pe.author_snapshot_at > now()-interval '30 days' then pe.observed_author_name end as original_author,
 case when c.source_data_status='AVAILABLE' then c.text_original end body,
 l.processing_status result,e.score,e.threshold,e.explanation,v.version_number,profile.name profile,r.version_number rule_version,
 original.score discovery_score, original.threshold discovery_threshold, original.explanation discovery_explanation,
 first_version.version_number discovery_version,original_rule.version_number discovery_rule,
 p.first_discovered_at,p.last_discovered_at,p.discoveries,p.campaigns,p.last_engaged,p.conversation,p.active_conversation,
 exists(select from public.campaign_comments other join public.potential_engagements prior on prior.campaign_comment_id=other.id
 where other.person_id=l.person_id and (prior.qualified_at,prior.id)<(pe.qualified_at,pe.id)) previously_discovered,
 m.campaign_engagement_status
from public.potential_engagements pe
join public.campaign_comments l on l.id=pe.campaign_comment_id and l.workspace_id=pe.workspace_id
join public.comments c on c.id=l.comment_id and c.workspace_id=l.workspace_id
join public.campaigns cp on cp.id=l.campaign_id and cp.workspace_id=l.workspace_id
left join public.campaign_videos cv on cv.campaign_id=cp.id and cv.youtube_video_id=c.youtube_video_id
left join private.person_directory p on p.id=l.person_id and p.workspace_id=l.workspace_id
left join public.campaign_people m on m.campaign_id=cp.id and m.person_id=p.id
left join public.campaign_comment_evaluations e on e.campaign_comment_id=l.id and e.version_id=l.keyword_profile_version_id and e.rule_set_id=l.rule_set_id and e.result=l.processing_status
left join public.keyword_profile_versions v on v.id=e.version_id left join public.keyword_profiles profile on profile.id=v.profile_id
left join public.manual_rule_sets r on r.id=e.rule_set_id
left join public.campaign_comment_evaluations original on original.id=pe.discovery_evaluation_id
left join public.keyword_profile_versions first_version on first_version.id=original.version_id
left join public.manual_rule_sets original_rule on original_rule.id=original.rule_set_id;

create function public.prospect_page(p_workspace uuid,p_kind text,p_campaign uuid default null,p_person uuid default null,
 p_candidate uuid default null,p_filter text default '',p_search text default '',p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare answer jsonb;
begin
 if not coalesce(public.has_workspace_capability(p_workspace,'workspace.read'),false) then raise insufficient_privilege; end if;
 if p_offset is null or p_offset<0 then raise exception 'Invalid offset'; end if;
 if p_kind='people' then
 select coalesce(jsonb_agg(to_jsonb(row_data) order by first_discovered_at desc,id),'[]') into answer from (
 select p.* from private.person_directory p where workspace_id=p_workspace and (p_person is null or id=p_person)
 and (p_campaign is null or exists(select from public.campaign_people m where m.person_id=p.id and m.campaign_id=p_campaign))
 and strpos(lower(concat_ws(' ',display_name,channel_title,youtube_handle)),lower(p_search))>0
 and case p_filter when 'engaged' then last_engaged is not null or conversation when 'never' then last_engaged is null and not conversation else true end
 order by first_discovered_at desc,id limit 25 offset p_offset) row_data;
 elsif p_kind='candidates' then
 select coalesce(jsonb_agg(to_jsonb(row_data) order by qualified_at desc,id),'[]') into answer from (
 select * from private.prospect_directory where workspace_id=p_workspace and (p_person is null or person_id=p_person)
 and (p_candidate is null or id=p_candidate) and (p_campaign is null or campaign_id=p_campaign)
 and case p_filter when '' then true when 'resolved' then person_id is not null when 'unresolved' then person_id is null
 when 'known' then previously_discovered when 'engaged' then last_engaged is not null or conversation
 when 'never' then person_id is not null and last_engaged is null and not conversation else status=p_filter end
 order by qualified_at desc,id limit 25 offset p_offset) row_data;
 elsif p_kind='summary' then
 select jsonb_build_object('relevant',count(*) filter(where result='RELEVANT'),'people',count(distinct person_id),'candidates',count(*),
 'unresolved',count(*) filter(where person_id is null),'known',count(distinct person_id) filter(where previously_discovered)) into answer
 from private.prospect_directory where workspace_id=p_workspace and campaign_id=p_campaign;
 else raise exception 'Invalid page'; end if;
 return answer;
end $$;

do $$ declare tab text; f regprocedure;
begin
 foreach tab in array array['people','campaign_people','potential_engagements'] loop
 execute format('alter table public.%I enable row level security',tab);
 execute format('revoke all on public.%I from public,anon,authenticated',tab);
 execute format('grant select on public.%I to authenticated',tab);
 execute format('create policy prospect_member_read on public.%I for select to authenticated using(public.has_workspace_capability(workspace_id,''workspace.read''))',tab);
 end loop;
 foreach f in array array['public.prospect_page(uuid,text,uuid,uuid,uuid,text,text,int)'::regprocedure,
 'public.review_prospect(uuid,uuid,text)'::regprocedure,'public.backfill_prospects(uuid)'::regprocedure] loop
 execute format('revoke all on function %s from public,anon,service_role',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
revoke all on function private.materialize_prospect(uuid),private.prospect_evaluated(),private.prospect_observed() from public,anon,authenticated,service_role;

alter table public.people add column refresh_requested_at timestamptz;
create function public.claim_person_refresh(p_workspace uuid,p_actor uuid,p_person uuid) returns text
language plpgsql security definer set search_path='' as $$
declare channel text;
begin
 perform private.yt_actor(p_workspace,p_actor,array['owner','admin']);
 update public.people set refresh_requested_at=clock_timestamp() where id=p_person and workspace_id=p_workspace
 and coalesce(profile_last_refreshed_at,'-infinity')<now()-interval '29 days'
 and coalesce(refresh_requested_at,'-infinity')<now()-interval '1 hour' returning youtube_channel_id into channel;
 if found then
 insert into public.audit_logs(workspace_id,actor_user_id,action,target_type,target_id)
 values(p_workspace,p_actor,'prospect.refresh_requested','person',p_person);
 end if;
 return channel;
end $$;
revoke all on function public.claim_person_refresh(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_person_refresh(uuid,uuid,uuid) to service_role;



create or replace function public.phase2a_admit(
  p_workspace uuid, p_actor uuid, p_project text, p_method text, p_purpose text, p_correlation uuid,
  p_revision uuid, p_preflight_error text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz; w record; p public.quota_projects; c public.youtube_workload_controls;
  b public.quota_buckets; m public.quota_method_costs;
  v_used bigint; v_charge integer := 0; v_limit integer; v_reason text;
  v_decision text := 'BLOCK_REQUEST'; v_id uuid := gen_random_uuid();
begin
  perform private.yt_actor(p_workspace, p_actor, case when (p_purpose='VIDEO_VALIDATION' and p_method='videos.list') or (p_purpose='PROFILE_REFRESH' and p_method='channels.list') then array['owner','admin'] else array['owner'] end);
  select * into p from public.quota_projects where active and project_identifier = p_project for update;
  v_now := clock_timestamp();
  select * into w from private.yt_window(v_now);
  select * into c from public.youtube_workload_controls where workspace_id = p_workspace;
  if p.id is not null then
    select cost.* into m from public.quota_method_costs cost join public.quota_buckets bucket on bucket.id = cost.quota_bucket_id
      where bucket.quota_project_id = p.id and cost.method_name = p_method
        and v_now >= greatest(cost.effective_from,bucket.effective_from)
        and v_now < least(coalesce(cost.effective_to,'infinity'),coalesce(bucket.effective_to,'infinity'))
      order by bucket.version desc, cost.version desc limit 1;
    select * into b from public.quota_buckets where id = m.quota_bucket_id;
  end if;
  if p.id is null or m.id is null then
    v_decision := 'ADMIN_ACTION_REQUIRED'; v_reason := 'QUOTA_CONFIGURATION_MISSING';
  elsif c.pause_all
    or (p_purpose in ('SCAN','VIDEO_VALIDATION','PROFILE_REFRESH') and coalesce(c.pause_scanning,true))
    or (p_purpose = 'MONITOR' and coalesce(c.pause_monitoring,true))
    or (p_purpose = 'PUBLISH' and coalesce(c.pause_publishing,true)) then
    v_reason := 'WORKLOAD_PAUSED';
  elsif p_method = 'channels.list' and p_purpose = 'CONNECTION_VERIFY' and c.connection_revision is distinct from p_revision then
    v_reason := 'CONNECTION_CHANGED';
  elsif (p_purpose in ('VIDEO_VALIDATION','PROFILE_REFRESH') or (p_method = 'channels.list' and p_purpose = 'IDENTITY_CHECK')) and not exists (select 1 from public.youtube_connections
    where workspace_id = p_workspace and credential_revision = p_revision and connection_status = 'CONNECTED') then
    v_reason := 'CONNECTION_CHANGED';
  elsif p_preflight_error is not null then
    v_reason := p_preflight_error;
  else
    select estimated into v_used from private.yt_meter(p.id,b.bucket_key,w.starts);
    if p_purpose in ('VIDEO_VALIDATION','PROFILE_REFRESH') then
      select v_used+coalesce(sum(allocated_units),0) into v_used from public.quota_allocations
        where quota_project_id=p.id and quota_bucket_id=b.id and active and effective_from<=now() and coalesce(effective_to,'infinity')>now();
    end if;
    v_charge := case when b.limit_model = 'UNITS' then m.estimated_units else m.call_count_units end;
    v_limit := case when b.bucket_key = 'general' then least(b.configured_limit,p.planning_budget) else b.configured_limit end;
    if v_used + v_charge > v_limit or private.yt_provider_quota_stopped(p.id,b.bucket_key,w.starts) then
      v_decision := 'DEFER_UNTIL_RESET';
      v_reason := case when b.bucket_key = 'general' then 'DAILY_LIMIT_REACHED' else 'BUCKET_LIMIT_REACHED' end;
      v_charge := 0;
    elsif not ((p_method='videos.list' and p_purpose='VIDEO_VALIDATION') or (p_method='channels.list' and p_purpose in ('CONNECTION_VERIFY','IDENTITY_CHECK','PROFILE_REFRESH'))) then
      v_reason := 'METHOD_NOT_ACTIVE';
      v_charge := 0;
    else
      v_decision := case when (v_used + v_charge) * 5 >= v_limit::bigint * 4 then 'ALLOW_WITH_WARNING' else 'ALLOW' end;
      v_reason := 'ADMITTED';
    end if;
  end if;
  insert into public.api_quota_usage(id,quota_project_id,quota_bucket_id,workspace_id,method_name,purpose,
    cost_version,cost_id,estimated_units,reached_google,outcome,idempotency_key,correlation_id,
    quota_window_start,quota_reset_at,decision,charged_estimate,created_at)
  values (v_id,p.id,b.id,p_workspace,p_method,p_purpose,m.version,m.id,coalesce(m.estimated_units,0),
    case when v_reason <> 'ADMITTED' then false end,v_reason,v_id::text,p_correlation,
    w.starts,w.resets,v_decision,v_charge,v_now);
  return jsonb_build_object('attemptId',v_id,'decision',v_decision,'code',v_reason,'costVersion',m.version,'resetsAt',w.resets);
end;
$$;
