-- Canonical configuration and latest result stay in the Phase 1 tables.
alter table public.keyword_profile_versions add column activated_at timestamptz;
alter table public.manual_rule_sets add column profile_version_id uuid unique references public.keyword_profile_versions on delete cascade;
alter table public.manual_rules add column enabled boolean not null default true;
alter table public.keyword_version_entries add column enabled boolean not null default true,
  add column hard_exclusion boolean not null default false;
create function private.keyword_normalize(input text) returns text
language sql immutable strict set search_path='' as $$
  select btrim(regexp_replace(lower(normalize(input,NFKC) collate pg_catalog."und-x-icu"),
    '[[:punct:][:space:]]+', ' ', 'g'))
$$;
alter table public.keyword_version_entries add column normalized text generated always as (private.keyword_normalize(keyword_text)) stored;
create unique index keyword_version_unique_phrase on public.keyword_version_entries(profile_version_id,normalized);
alter table public.campaign_comments add column observation_source text not null default 'scan';
create table public.campaign_comment_evaluations (
  id uuid primary key default gen_random_uuid(),
  campaign_comment_id uuid not null references public.campaign_comments on delete cascade,
  workspace_id uuid not null references public.workspaces on delete cascade,
  version_id uuid not null references public.keyword_profile_versions,
  rule_set_id uuid not null references public.manual_rule_sets,
  result text not null check(result in ('RELEVANT','NOT_RELEVANT')),
  score integer not null check(score between 0 and 100),
  threshold integer not null check(threshold between 0 and 100),
  explanation jsonb not null,
  engine text not null default 'manual-v1',
  evaluated_at timestamptz not null default now(),
  unique(campaign_comment_id,version_id,rule_set_id)
);
alter table public.campaign_comment_evaluations enable row level security;
do $$
declare tab text;
begin
  foreach tab in array array['keyword_profiles','keyword_profile_versions','keyword_version_entries','manual_rule_sets','manual_rules','campaign_comment_evaluations'] loop
    execute format('revoke all on public.%I from public,anon,authenticated,service_role',tab);
    execute format('grant select on public.%I to authenticated,service_role',tab);
    execute format('create policy phase4_workspace_read on public.%I for select to authenticated using (public.has_workspace_capability(workspace_id,''workspace.read''))',tab);
  end loop;
end $$;

create function private.keyword_audit(w uuid, action_name text, target uuid, detail jsonb default '{}') returns void
language sql set search_path='' as $$
 insert into public.audit_logs(workspace_id,actor_user_id,action,target_type,target_id,metadata)
 values(w,auth.uid(),action_name,'keyword_management',target,detail)
$$;

-- A saved draft is a complete replacement. Locking the parent serializes numbering and publication.
create function public.save_keyword_draft(p_workspace uuid,p_name text,p_description text,p_entries jsonb,
 p_threshold integer,p_question_weight integer,p_question_enabled boolean,p_profile uuid default null,p_draft uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare profile public.keyword_profiles; version public.keyword_profile_versions; rules public.manual_rule_sets;
 e record; previous jsonb; changes jsonb;
begin
 if not coalesce(public.has_workspace_capability(p_workspace,'campaigns.manage'),false) then raise insufficient_privilege; end if;
 if p_name is null or length(btrim(p_name)) not between 1 and 120 or p_threshold is null or p_threshold not between 0 and 100
 or p_question_weight is null or p_question_weight not between -100 and 100 or p_question_enabled is null
 or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries)>500 then raise exception 'Invalid profile configuration'; end if;
 if p_profile is null then
   insert into public.keyword_profiles(workspace_id,name,description,created_by) values(p_workspace,btrim(p_name),p_description,auth.uid()) returning * into profile;
   perform private.keyword_audit(p_workspace,'keyword.profile_created',profile.id);
 else
   select * into strict profile from public.keyword_profiles where id=p_profile and workspace_id=p_workspace for update;
   if profile.name<>btrim(p_name) then perform private.keyword_audit(p_workspace,'keyword.profile_renamed',profile.id,jsonb_build_object('previous',profile.name,'name',btrim(p_name))); end if;
   update public.keyword_profiles set name=btrim(p_name),description=p_description,updated_at=now() where id=profile.id;
 end if;
 if p_draft is null then
   insert into public.keyword_profile_versions(workspace_id,profile_id,version_number,created_by)
   select p_workspace,profile.id,coalesce(max(version_number),0)+1,auth.uid() from public.keyword_profile_versions where profile_id=profile.id returning * into version;
   insert into public.manual_rule_sets(workspace_id,profile_version_id,name,version_number,threshold,created_by)
   values(p_workspace,version.id,profile.id::text,version.version_number,p_threshold,auth.uid()) returning * into rules;
   perform private.keyword_audit(p_workspace,'keyword.version_created',version.id);
 else
   select * into strict version from public.keyword_profile_versions where id=p_draft and profile_id=profile.id and activated_at is null;
   select * into strict rules from public.manual_rule_sets where profile_version_id=version.id;
   if rules.threshold<>p_threshold then perform private.keyword_audit(p_workspace,'keyword.threshold_changed',version.id,jsonb_build_object('before',rules.threshold,'after',p_threshold)); end if;
   update public.manual_rule_sets set threshold=p_threshold where id=rules.id;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('phrase',keyword_text,'kind',keyword_type,'weight',weight,'enabled',enabled,'hard',hard_exclusion,'mode',match_mode)), '[]') into previous from public.keyword_version_entries where profile_version_id=version.id;
 delete from public.keyword_version_entries where profile_version_id=version.id;
 for e in select * from jsonb_to_recordset(p_entries) as x(phrase text,kind text,weight int,enabled boolean,hard boolean,mode text) loop
   if coalesce(e.kind,'') not in ('POSITIVE','EXCLUSION') or coalesce(e.mode,'') not in ('EXACT','PHRASE') or coalesce(private.keyword_normalize(e.phrase),'')=''
     or (e.kind='POSITIVE' and (e.weight<0 or e.hard)) or (e.kind='EXCLUSION' and e.weight>0) then raise exception 'Invalid keyword configuration'; end if;
   insert into public.keyword_version_entries(workspace_id,profile_version_id,keyword_text,language_code,keyword_type,match_mode,weight,is_negative,enabled,hard_exclusion)
   values(p_workspace,version.id,e.phrase,'und',e.kind,e.mode,e.weight,e.kind='EXCLUSION',e.enabled,e.hard);
 end loop;
 select jsonb_build_object('removed',array(select value from jsonb_array_elements(previous) except select value from jsonb_array_elements(p_entries)),
 'added',array(select value from jsonb_array_elements(p_entries) except select value from jsonb_array_elements(previous))) into changes;
 if changes <> '{"added":[],"removed":[]}' then perform private.keyword_audit(p_workspace,'keyword.entries_changed',version.id,changes); end if;
 insert into public.manual_rules(workspace_id,rule_set_id,signal_key,weight,enabled)
 values(p_workspace,rules.id,'question',p_question_weight,p_question_enabled)
 on conflict(rule_set_id,signal_key) do update set weight=excluded.weight,enabled=excluded.enabled
 where (manual_rules.weight,manual_rules.enabled) is distinct from (excluded.weight,excluded.enabled);
 if found then perform private.keyword_audit(p_workspace,'keyword.rule_changed',version.id,jsonb_build_object('questionWeight',p_question_weight,'enabled',p_question_enabled)); end if;
 return version.id;
end $$;

create function public.activate_keyword_version(p_version uuid) returns void language plpgsql security definer set search_path='' as $$
declare v public.keyword_profile_versions; p public.keyword_profiles;
begin
 select * into strict v from public.keyword_profile_versions where id=p_version;
 if not coalesce(public.has_workspace_capability(v.workspace_id,'campaigns.manage'),false) then raise insufficient_privilege; end if;
 select * into strict p from public.keyword_profiles where id=v.profile_id for update;
 if p.current_version_id=v.id then return; end if;
 if exists(select from public.keyword_profile_versions where id=v.id and activated_at is not null) then raise exception 'Version already published'; end if;
 if not exists(select from public.keyword_version_entries where profile_version_id=v.id and enabled and not is_negative) then raise exception 'Add an enabled positive keyword before activation'; end if;
 update public.keyword_profile_versions set activated_at=now() where id=v.id;
 update public.manual_rule_sets set status='ACTIVE' where profile_version_id=v.id;
 update public.keyword_profiles set is_active=true,current_version_id=v.id,updated_at=now() where id=p.id;
 perform private.keyword_audit(v.workspace_id,'keyword.version_activated',v.id);
end $$;

create function public.assign_keyword_profile(p_campaign uuid,p_profile uuid) returns void language plpgsql security definer set search_path='' as $$
declare c public.campaigns; p public.keyword_profiles; r public.manual_rule_sets;
begin
 select * into strict c from public.campaigns where id=p_campaign for update;
 if not coalesce(public.has_workspace_capability(c.workspace_id,'campaigns.manage'),false) then raise insufficient_privilege; end if;
 select * into strict p from public.keyword_profiles where id=p_profile and workspace_id=c.workspace_id and is_active for share;
 select * into strict r from public.manual_rule_sets where profile_version_id=p.current_version_id and status='ACTIVE';
 update public.campaigns set keyword_profile_id=p.id,keyword_profile_version_id=p.current_version_id,manual_rule_set_id=r.id,manual_score_threshold=r.threshold where id=c.id;
 perform private.keyword_audit(c.workspace_id,'campaign.profile_assigned',c.id,jsonb_build_object('previous',c.keyword_profile_version_id,'version',p.current_version_id));
end $$;

-- The page commit uses transaction time for both the event and comment insert/refresh.
-- Ignore ambiguous timestamps and historical observations with no surviving evidence.
with saved_pages as (
 select j.workspace_id,j.youtube_video_id,e.created_at,(array_agg(j.campaign_id))[1] as campaign_id
 from public.scan_job_events e join public.scan_jobs j on j.id=e.scan_job_id
 where e.event_type='PAGE_SAVED'
 group by j.workspace_id,j.youtube_video_id,e.created_at having count(*)=1
)
insert into public.campaign_comments(workspace_id,campaign_id,comment_id,observation_source)
select distinct c.workspace_id,s.campaign_id,c.id,'legacy_page'
from saved_pages s join public.comments c on c.workspace_id=s.workspace_id and c.youtube_video_id=s.youtube_video_id
 and s.created_at in (c.created_at,c.source_data_last_refreshed_at)
where s.campaign_id is not null and c.source_data_status='AVAILABLE' on conflict(campaign_id,comment_id) do nothing;

create function private.evaluate_campaign_comment(link public.campaign_comments, campaign public.campaigns) returns void
language plpgsql set search_path='' as $$
declare body text; normalized_body text; rules public.manual_rule_sets; matches jsonb; signals jsonb; total int;
  positive boolean; blocked boolean; decision text; reason text; evidence jsonb; saved public.campaign_comment_evaluations;
begin
 if campaign.keyword_profile_version_id is null then return; end if;
 select * into saved from public.campaign_comment_evaluations where campaign_comment_id=link.id and version_id=campaign.keyword_profile_version_id and rule_set_id=campaign.manual_rule_set_id;
 if not found then
   select text_original into strict body from public.comments where id=link.comment_id and workspace_id=campaign.workspace_id and source_data_status='AVAILABLE';
   normalized_body:=private.keyword_normalize(body);
   select * into strict rules from public.manual_rule_sets where id=campaign.manual_rule_set_id and profile_version_id=campaign.keyword_profile_version_id and workspace_id=campaign.workspace_id and status='ACTIVE';
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'phrase',keyword_text,'kind',keyword_type,'weight',weight,'hard',hard_exclusion) order by normalized,id),'[]'),
     coalesce(sum(weight),0),coalesce(bool_or(not is_negative),false),coalesce(bool_or(hard_exclusion),false)
   into matches,total,positive,blocked from public.keyword_version_entries
   where profile_version_id=campaign.keyword_profile_version_id and enabled and
   case match_mode when 'EXACT' then normalized_body=normalized else strpos(' '||normalized_body||' ',' '||normalized||' ')>0 end;
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'signal',signal_key,'weight',weight) order by id),'[]'), total+coalesce(sum(weight),0)
     into signals,total from public.manual_rules where rule_set_id=rules.id and enabled and signal_key='question' and body ~ '[?？؟]';
   total:=greatest(0,least(100,total));
   decision:=case when positive and not blocked and total>=rules.threshold then 'RELEVANT' else 'NOT_RELEVANT' end;
   reason:=case when not positive then 'No positive keyword matched.' when blocked then 'A hard exclusion matched.' when total<rules.threshold then 'Score below threshold.' else 'Score meets threshold.' end;
   evidence:=jsonb_build_object('reason',reason,'keywords',matches,'rules',signals);
   insert into public.campaign_comment_evaluations(campaign_comment_id,workspace_id,version_id,rule_set_id,result,score,threshold,explanation)
   values(link.id,link.workspace_id,campaign.keyword_profile_version_id,rules.id,decision,total,rules.threshold,evidence) returning * into saved;
 end if;
 update public.campaign_comments set processing_status=saved.result,keyword_profile_version_id=saved.version_id,rule_set_id=saved.rule_set_id,
   matched_keywords=saved.explanation->'keywords',manual_score=saved.score,manual_score_explanation=saved.explanation where id=link.id;
exception when others then
 update public.campaign_comments set processing_status='EVALUATION_ERROR',manual_score=null,manual_score_explanation=null,matched_keywords='[]',
   keyword_profile_version_id=campaign.keyword_profile_version_id,rule_set_id=campaign.manual_rule_set_id where id=link.id;
end $$;

-- Preserve the validated lease, checkpoint and quota transaction. Observe a page only after it succeeds.
alter function public.phase2b_page(uuid,uuid,int,jsonb,jsonb,boolean) set schema private;
revoke all on function private.phase2b_page(uuid,uuid,int,jsonb,jsonb,boolean) from public,anon,authenticated,service_role;
create function public.phase2b_page(p_job uuid,p_owner uuid,p_index int,p_rows jsonb,p_cursor jsonb,p_threads boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare answer jsonb; campaign public.campaigns; link public.campaign_comments;
begin
 answer:=private.phase2b_page(p_job,p_owner,p_index,p_rows,p_cursor,p_threads);
 select c.* into campaign from public.campaigns c join public.scan_jobs j on j.campaign_id=c.id where j.id=p_job for share of c;
 if not found then return answer; end if;
 for link in
   insert into public.campaign_comments(workspace_id,campaign_id,comment_id)
   select distinct campaign.workspace_id,campaign.id,c.id from jsonb_array_elements(p_rows) item
   join public.comments c on c.youtube_comment_id=item->>'id' and c.workspace_id=campaign.workspace_id
   on conflict(campaign_id,comment_id) do update set observation_source='scan'
   returning *
 loop
   if link.keyword_profile_version_id is null or link.processing_status='EVALUATION_ERROR' then perform private.evaluate_campaign_comment(link,campaign); end if;
 end loop;
 return answer;
end $$;

create function public.reprocess_campaign_comments(p_campaign uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare campaign public.campaigns; link public.campaign_comments; processed integer:=0; errors integer;
begin
 select * into strict campaign from public.campaigns where id=p_campaign for update;
 if not coalesce(public.has_workspace_capability(campaign.workspace_id,'campaigns.manage'),false) then raise insufficient_privilege; end if;
 if campaign.keyword_profile_version_id is null then raise exception 'Assign a published profile first'; end if;
 for link in select cc.* from public.campaign_comments cc join public.comments c on c.id=cc.comment_id where cc.campaign_id=campaign.id
 and c.source_data_status='AVAILABLE' and (cc.keyword_profile_version_id is distinct from campaign.keyword_profile_version_id or cc.processing_status='EVALUATION_ERROR') order by cc.id for update of cc loop
   perform private.evaluate_campaign_comment(link,campaign);
   processed:=processed+1;
 end loop;
 select count(*) into errors from public.campaign_comments where campaign_id=campaign.id and processing_status='EVALUATION_ERROR';
 perform private.keyword_audit(campaign.workspace_id,'campaign.reprocessing_requested',campaign.id,jsonb_build_object('version',campaign.keyword_profile_version_id,'processed',processed,'errors',errors));
 return jsonb_build_object('processed',processed,'errors',errors);
end $$;

create function public.campaign_relevance(p_campaign uuid,p_filter text default 'ALL',p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 l.observation_source as source,e.score,e.threshold,e.explanation,v.version_number,p.name as profile
 from public.campaign_comments l join public.comments c on c.id=l.comment_id and c.workspace_id=campaign.workspace_id
 left join public.campaign_comment_evaluations e on e.campaign_comment_id=l.id and e.version_id=l.keyword_profile_version_id and e.rule_set_id=l.rule_set_id and e.result=l.processing_status
 left join public.keyword_profile_versions v on v.id=e.version_id left join public.keyword_profiles p on p.id=v.profile_id
 where l.campaign_id=p_campaign and c.source_data_status='AVAILABLE' and (p_filter='ALL' or l.processing_status=p_filter)
 order by l.id limit 50 offset p_offset) x;
 return jsonb_build_object('version',campaign.keyword_profile_version_id,'profile',campaign.keyword_profile_id,'summary',summary,'rows',rows);
end $$;
revoke all on function public.phase2b_page(uuid,uuid,int,jsonb,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.phase2b_page(uuid,uuid,int,jsonb,jsonb,boolean) to service_role;
do $$
declare f regprocedure;
begin
 for f in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
 ('save_keyword_draft','activate_keyword_version','assign_keyword_profile','reprocess_campaign_comments','campaign_relevance') loop
 execute format('revoke all on function %s from public,anon,service_role',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
revoke all on function private.evaluate_campaign_comment(public.campaign_comments,public.campaigns), private.keyword_audit(uuid,text,uuid,jsonb) from public,anon,authenticated,service_role;
insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,effective_from)
select field,'Application-derived evaluation; delete with source comment or campaign. No source text copied.','phase4-v1','DERIVED_RETENTION',now()
from unnest(array['evaluation.score','evaluation.result','evaluation.threshold','evaluation.explanation','evaluation.matched_ids','evaluation.version_references']) field;

create function public.keyword_catalog(p_workspace uuid,p_profile uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(public.has_workspace_capability(p_workspace,'workspace.read'),false) then raise insufficient_privilege; end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.name),'[]') from (
 select p.id,p.name,p.description,p.is_active,p.current_version_id,p.updated_at,
 v.version_number, count(e.id) filter(where not e.is_negative) as positives,count(e.id) filter(where e.is_negative) as exclusions,
 case when p.id=p_profile then (select jsonb_agg(jsonb_build_object('id',h.id,'number',h.version_number,'created',h.created_at,'activated',h.activated_at,
 'threshold',r.threshold,'questionWeight',m.weight,'questionEnabled',m.enabled,
 'entries',(select coalesce(jsonb_agg(jsonb_build_object('phrase',k.keyword_text,'kind',k.keyword_type,'mode',k.match_mode,'weight',k.weight,'hard',k.hard_exclusion,'enabled',k.enabled) order by k.created_at,k.id),'[]')
 from public.keyword_version_entries k where k.profile_version_id=h.id)) order by h.version_number desc)
 from public.keyword_profile_versions h join public.manual_rule_sets r on r.profile_version_id=h.id join public.manual_rules m on m.rule_set_id=r.id and m.signal_key='question' where h.profile_id=p.id) end as versions
 from public.keyword_profiles p left join public.keyword_profile_versions v on v.id=p.current_version_id left join public.keyword_version_entries e on e.profile_version_id=v.id
 where p.workspace_id=p_workspace group by p.id,v.version_number) x);
end $$;
create function public.archive_keyword_profile(p_profile uuid) returns void language plpgsql security definer set search_path='' as $$
declare p public.keyword_profiles;
begin
 select * into strict p from public.keyword_profiles where id=p_profile for update;
 if not coalesce(public.has_workspace_capability(p.workspace_id,'campaigns.manage'),false) then raise insufficient_privilege; end if;
 if not p.is_active then return; end if;
 update public.keyword_profiles set is_active=false where id=p.id;
 perform private.keyword_audit(p.workspace_id,'keyword.profile_archived',p.id);
end $$;
revoke all on function public.archive_keyword_profile(uuid),public.keyword_catalog(uuid,uuid) from public,anon,service_role;
grant execute on function public.archive_keyword_profile(uuid),public.keyword_catalog(uuid,uuid) to authenticated;
