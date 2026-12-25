create or replace view private.phase9_deadlines as
 select workspace_id w,id entity,'comment' kind,coalesce(source_data_last_refreshed_at,source_data_fetched_at,created_at) fetched,
 false renewable from public.comments where source_data_status<>'DELETED'
 union all select workspace_id,id,'video',case when source_data_status='UNAVAILABLE' then '-infinity'::timestamptz else coalesce(source_data_last_refreshed_at,source_data_fetched_at,created_at) end,deactivated_at is null
 from public.campaign_videos where source_data_status<>'DELETED'
 union all select workspace_id,id,'person',coalesce(profile_last_refreshed_at,profile_fetched_at,first_discovered_at,created_at),false from public.people where profile_data_status<>'DELETED'
 union all select workspace_id,id,'connection',coalesce(last_verified_at,created_at),connection_status='CONNECTED' from public.youtube_connections
 where youtube_channel_id not like 'removed-%'
 union all select workspace_id,id,'message',coalesce(source_data_fetched_at,created_at),false from public.conversation_messages
 union all select workspace_id,id,'draft',least(created_at,expires_at-interval '30 days'),false from public.message_drafts
 union all select workspace_id,id,'cache',least(created_at,retention_expires_at-interval '30 days'),false from public.translation_records
 union all select workspace_id,id,'notice',created_at-interval '23 days',false from public.notifications;

create or replace function private.phase9_sweep(w uuid) returns integer language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare d record; n int:=0; forced boolean; task uuid; rule uuid; tok uuid;
begin
 if not pg_try_advisory_xact_lock(hashtextextended(w::text,9)) then return 0;end if;
 forced:=private.restricted(w);

 delete from private.youtube_oauth_states where workspace_id=w and expires_at<=now();
 update public.retention_jobs set outcome_metadata=outcome_metadata-'claimed',status=case when attempt_count>=3 then 'FAILED' else 'RETRY' end,ticket=null,lease_until=null,
 scheduled_for=now()+interval '1 hour'
 where workspace_id=w and status='RUNNING' and lease_until<=now();
 for d in select * from private.phase9_deadlines x where x.w=w and
   (forced or x.fetched<=now()-interval '29 days 23 hours' or
   (x.renewable and x.fetched<=now()-interval '29 days' and exists(select from public.youtube_connections c where c.workspace_id=w and c.connection_status='CONNECTED')
    and not exists(select from public.retention_jobs j where j.workspace_id=w and j.source_entity_id=x.entity
      and (j.status='RUNNING' or j.status='RETRY' and j.scheduled_for>now() or j.status='FAILED' and j.created_at>=x.fetched))))
   order by x.fetched limit 30
 loop
  rule:=null;
    select id into strict rule from public.retention_policies where source_data_type=case d.kind
      when 'connection' then 'youtube_connections.youtube_channel_id' when 'person' then 'people.youtube_channel_id'
      when 'cache' then 'translation_records.translated_text' when 'notice' then 'notifications.title'
      when 'video' then 'campaign_videos.video_title' when 'draft' then 'message_drafts.source_text'
      when 'message' then 'conversation_messages.original_text' else 'comments.text_original' end and effective_to is null limit 1;
    begin
    if forced or d.fetched<=now()-interval '29 days 23 hours' then
      update public.retention_jobs set status='CANCELLED',ticket=null,lease_until=null where workspace_id=w and source_entity_id=d.entity and status in ('RUNNING','QUEUED','RETRY');
      perform private.phase9_remove(w,d.kind,d.entity);
      insert into public.retention_jobs(workspace_id,retention_policy_id,source_entity_type,source_entity_id,action,status,scheduled_for,attempt_count)
        values(w,rule,d.kind,d.entity,'REDACT','SUCCEEDED',now(),1);
      n:=n+1;
    else
      tok:=gen_random_uuid();
      insert into public.retention_jobs(workspace_id,retention_policy_id,source_entity_type,source_entity_id,action,status,scheduled_for,attempt_count,ticket,lease_until,outcome_metadata)
        values(w,rule,d.kind,d.entity,'REFRESH','RUNNING',now(),1,tok,now()+interval '2 minutes',jsonb_build_object('baseline',d.fetched))
        on conflict(workspace_id,source_entity_type,source_entity_id) where status in ('QUEUED','RUNNING','RETRY') do update
        set ticket=excluded.ticket,lease_until=excluded.lease_until,attempt_count=public.retention_jobs.attempt_count+1,status='RUNNING'
        where public.retention_jobs.status='RETRY' returning id into task;
      if found and task is not null then
       perform net.http_post(url:='https://kpiiaivxihdnmalrevxn.supabase.co/functions/v1/youtube/retention',
        body:=jsonb_build_object('ticket',tok),timeout_milliseconds:=45000);
      end if;
    end if;
  exception when others then
    insert into public.retention_jobs(workspace_id,retention_policy_id,source_entity_type,source_entity_id,action,status,scheduled_for,attempt_count,outcome_metadata)
      values(w,rule,d.kind,d.entity,'REDACT','FAILED',now(),1,jsonb_build_object('code',sqlstate));
    perform private.yt_audit(w,null,'retention.failed',jsonb_build_object('kind',d.kind,'code',sqlstate),gen_random_uuid());
  end;
 end loop;
 if n>0 then perform private.yt_audit(w,null,'retention.processed',jsonb_build_object('count',n),gen_random_uuid()); end if;
 if forced and not exists(select from private.phase9_deadlines x where x.w=w) then
   if exists(select from public.deletion_requests where workspace_id=w and request_scope='WORKSPACE' and status='PENDING') then
     update public.workspaces set name='Retired workspace' where id=w;
     update public.campaigns set name='Retired '||id,description=null,ai_context='{}' where workspace_id=w;
     delete from public.push_subscriptions where workspace_id=w;
     delete from public.notification_preferences where workspace_id=w;
   end if;
   update public.deletion_requests set status=case when request_scope='YOUTUBE' then 'COMPLETE' else 'REVIEW' end,
    completed_at=case when request_scope='YOUTUBE' then now() end
    where workspace_id=w and request_scope in ('YOUTUBE','WORKSPACE') and status='PENDING';
   if found then perform private.yt_audit(w,null,'deletion.sources_processed','{}',gen_random_uuid()); end if;
 end if;
 return n;
end $$;

create or replace function private.phase9_tick() returns void language plpgsql security definer set search_path='' as $$
declare item record;
begin
 for item in select distinct x.w from private.phase9_deadlines x where x.fetched<=now()-interval '29 days' or private.restricted(x.w)
 union select workspace_id from public.retention_jobs where status='RUNNING' and lease_until<=now()
 union select workspace_id from public.deletion_requests where status='PENDING' and request_scope in ('WORKSPACE','YOUTUBE') limit 50 loop
   begin perform private.phase9_sweep(item.w); exception when others then perform private.yt_audit(item.w,null,'retention.failed',jsonb_build_object('code',sqlstate),gen_random_uuid());end;
 end loop;
 delete from private.youtube_oauth_states where state_hash in(select state_hash from private.youtube_oauth_states where expires_at<=now() limit 100);
 update public.quota_reservations set state='EXPIRED',released_units=reserved_units-consumed_units,release_reason='LEASE_EXPIRED'
 where id in(select id from public.quota_reservations where state='RESERVED' and expires_at<=now() order by expires_at limit 100 for update skip locked);
 delete from public.retention_jobs where id in(select id from public.retention_jobs where status not in ('RUNNING','RETRY','QUEUED') and created_at<now()-interval '30 days' limit 100);
end $$;

create or replace function public.phase9_refresh(p_ticket uuid,p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.retention_jobs; conn public.youtube_connections; src public.campaign_videos; base timestamptz; ok boolean:=false;
begin
 select * into j from public.retention_jobs where ticket=p_ticket and status='RUNNING' and lease_until>clock_timestamp() for update;
 if not found then return null; end if;
 select * into conn from public.youtube_connections where workspace_id=j.workspace_id and connection_status='CONNECTED';
 select fetched into base from private.phase9_deadlines where w=j.workspace_id and entity=j.source_entity_id and kind=j.source_entity_type;
 if j.source_entity_type='connection' and conn.id=j.source_entity_id and p_action='verified' and base>(j.outcome_metadata->>'baseline')::timestamptz then
   update public.retention_jobs set status='SUCCEEDED',ticket=null,lease_until=null where id=j.id;return 'true'::jsonb;
 end if;
 if conn.id is null or private.restricted(j.workspace_id) or base is null or base is distinct from (j.outcome_metadata->>'baseline')::timestamptz or base<=now()-interval '30 days' then
   update public.retention_jobs set status='CANCELLED',ticket=null,lease_until=null where id=j.id;
   return null;
 end if;
 if j.source_entity_type='video' then select * into src from public.campaign_videos where workspace_id=j.workspace_id and id=j.source_entity_id and deactivated_at is null for update; end if;
 if p_action='claim' then
   if j.outcome_metadata ? 'claimed' then return null; end if;
   update public.retention_jobs set outcome_metadata=outcome_metadata||jsonb_build_object('claimed',conn.credential_revision) where id=j.id;
   return jsonb_build_object('workspaceId',j.workspace_id,'actorId',conn.connected_by_user_id,'revision',conn.credential_revision,'kind',j.source_entity_type,'video',src.youtube_video_id);
 end if;
 if j.outcome_metadata->>'claimed' is distinct from conn.credential_revision::text then return null; end if;
 if p_action='video' and src.id is not null and src.youtube_video_id=p_data->>'id' and length(p_data->>'title')>0 then
   update public.campaign_videos set video_title=p_data->>'title',video_channel_id=p_data->>'channel',video_channel_title=p_data->>'channelTitle',
    thumbnail_url=p_data->>'thumbnail',video_description=null,published_at=(p_data->>'published')::timestamptz,
    source_data_last_refreshed_at=now(),source_data_status='AVAILABLE',last_observed_comment_id=null,scan_cursor='{}',next_page_token=null where id=src.id;
   ok:=true;
 elsif p_action='unavailable' and src.id is not null then
   perform private.phase9_remove(j.workspace_id,'video',src.id);ok:=true;
 end if;
 update public.retention_jobs set ticket=null,lease_until=null,status=case when ok then 'SUCCEEDED' when attempt_count>=3 then 'FAILED' else 'RETRY' end,
 scheduled_for=now()+interval '1 hour',outcome_metadata=(outcome_metadata-'claimed')||jsonb_build_object('result',case when ok then p_action else 'failed' end)
 where id=j.id;
 return to_jsonb(ok);
end $$;

create or replace function public.phase9(p_workspace uuid,p_action text default 'status',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); manager boolean; owner_role boolean; scope text:=p_data->>'scope';
 start_at timestamptz:=now()-make_interval(days=>least(90,greatest(1,coalesce((p_data->>'days')::int,30))));
 cid uuid:=(p_data->>'campaign')::uuid; rid uuid;
begin
 if actor is null or not coalesce(public.has_workspace_capability(p_workspace,'workspace.read'),false) then raise insufficient_privilege; end if;
 manager:=coalesce(public.has_workspace_capability(p_workspace,'audit.read'),false);
 owner_role:=coalesce(public.has_workspace_capability(p_workspace,'settings.manage'),false);
 if p_action='metrics' then
   return jsonb_build_object(
    'Campaigns active',(select count(*) from public.campaigns where workspace_id=p_workspace and status='ACTIVE' and (cid is null or id=cid)),
    'Scans started',(select count(*) from public.scan_jobs where workspace_id=p_workspace and started_at>=start_at and (cid is null or campaign_id=cid)),
    'Comments linked',(select count(*) from public.campaign_comments where workspace_id=p_workspace and created_at>=start_at and (cid is null or campaign_id=cid)),
    'Replies published',(select count(*) from public.reply_jobs where workspace_id=p_workspace and published_at>=start_at and publishing_status='PUBLISHED' and (cid is null or campaign_id=cid)),
    'Conversations opened',(select count(*) from public.conversations where workspace_id=p_workspace and activated_at>=start_at and (cid is null or campaign_id=cid)),
    'Unread notices',(select count(*) from public.notifications where workspace_id=p_workspace and user_id=actor and read_at is null and (cid is null or campaign_id=cid)));
 elsif p_action='notifications' then
   if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise invalid_parameter_value;end if;
   insert into public.notification_preferences(workspace_id,user_id,event_type,in_app_enabled,push_enabled)
    values(p_workspace,actor,'ALL',(p_data->>'enabled')::boolean,false)
    on conflict(workspace_id,user_id,event_type) do update set in_app_enabled=excluded.in_app_enabled;
 elsif p_action='stop' and manager then
   perform private.phase9_stop(p_workspace);
 elsif p_action='delete' then
   if scope is null or scope not in ('WORKSPACE','YOUTUBE','ACCOUNT') or (scope<>'ACCOUNT' and not owner_role)
    or p_data->>'confirm' is distinct from 'DELETE '||scope then raise insufficient_privilege;end if;
   perform pg_advisory_xact_lock(hashtextextended(p_workspace::text,9));
   if scope<>'ACCOUNT' then
     if exists(select from public.youtube_connections where workspace_id=p_workspace and connection_status='CONNECTED') then raise exception 'Disconnect YouTube first';end if;
     perform private.phase9_stop(p_workspace);
     update public.youtube_workload_controls set pause_all=true where workspace_id=p_workspace;
     delete from private.youtube_oauth_states where workspace_id=p_workspace;
   end if;
   insert into public.deletion_requests(workspace_id,requested_by,request_scope,status) values(p_workspace,actor,scope,
    case when scope='ACCOUNT' then 'REVIEW' else 'PENDING' end) on conflict do nothing returning id into rid;
   if rid is null then return '{"state":"Already requested"}'::jsonb;end if;
   delete from public.notifications where workspace_id=p_workspace and user_id=actor;
   delete from public.push_subscriptions where workspace_id=p_workspace and user_id=actor;
 elsif p_action='status' then
   return jsonb_build_object('alerts',coalesce((select in_app_enabled from public.notification_preferences where workspace_id=p_workspace and user_id=actor and event_type='ALL'),true),
    'held',exists(select from private.policy_hold where workspace_id=p_workspace),
    'publishingPaused',coalesce((select pause_publishing or pause_all from public.youtube_workload_controls where workspace_id=p_workspace),true),
    'requests',(select coalesce(jsonb_agg(x),'[]') from (select request_scope,status,requested_at from public.deletion_requests where workspace_id=p_workspace and (requested_by=actor or owner_role) order by requested_at desc limit 10)x))
   || case when manager then jsonb_build_object(
    'maintenance',(select jsonb_build_object('Refresh due',count(*) filter(where renewable and fetched<=now()-interval '29 days'),
       'Within 24 hours of expiry',count(*) filter(where fetched<=now()-interval '29 days' and fetched>now()-interval '30 days'),
       'Expired',count(*) filter(where fetched<=now()-interval '30 days')) from private.phase9_deadlines where w=p_workspace),
    'workers',(select jsonb_agg(x order by x.kind) from (
     select v.kind,c.active,c.schedule,h.last_attempt,h.last_success,h.failures,
       count(q.state) filter(where q.state in ('QUEUED','RUNNING','PROCESSING','RESERVED','RETRY','DEFERRED','PUBLICATION_UNKNOWN')) pending,
       min(q.entered) filter(where q.state in ('QUEUED','RETRY','DEFERRED','PUBLICATION_UNKNOWN')) oldest,
       count(*) filter(where q.expires<=now() and q.state in ('LEASED','RUNNING','PROCESSING','RESERVED','RECONCILING')) stale,
       count(*) filter(where q.state in ('FAILED','NEEDS_REVIEW','UNAVAILABLE') and q.entered>now()-interval '24 hours') failed,
       count(*) filter(where q.state in ('RETRY','DEFERRED','QUOTA_DEFERRED')) retries
      from (values ('Scans','phase2b-dev-scan-recovery'),('Monitoring','phase8-dev-engagement'),('Publishing','phase8-dev-engagement'),
        ('Translation','phase7-translation'),('AI','phase6-ai'),('Retention','phase9-retention')) v(kind,worker)
      left join cron.job c on c.jobname=v.worker
      left join lateral(select max(start_time) last_attempt,max(end_time) filter(where status='succeeded') last_success,
       count(*) filter(where status='failed') failures from cron.job_run_details where jobid=c.jobid and start_time>now()-interval '24 hours')h on true
      left join private.phase9_queue q on q.kind=v.kind and q.w=p_workspace
      group by v.kind,c.active,c.schedule,h.last_attempt,h.last_success,h.failures)x),
    'audit',(select coalesce(jsonb_agg(x),'[]') from (select created_at,actor_user_id,action,correlation_id,
      coalesce(left(metadata->>'outcome',32),case when action like '%failed%' then 'Failed' else 'Recorded' end) outcome
      from public.audit_logs where workspace_id=p_workspace and action ilike '%'||left(coalesce(p_data->>'filter',''),60)||'%'
      order by created_at desc,id desc limit 10 offset least(10000,greatest(0,coalesce((p_data->>'offset')::int,0))))x))
    else '{}'::jsonb end;
 else raise insufficient_privilege;
 end if;
 insert into public.audit_logs(workspace_id,actor_user_id,action,target_type,target_id,metadata,correlation_id)
 values(p_workspace,actor,'operations.'||p_action,'workspace',coalesce(rid,p_workspace),jsonb_build_object('outcome','Accepted','scope',case when p_action='delete' then scope end),gen_random_uuid());
 return '{"state":"Accepted"}'::jsonb;
end $$;

select cron.schedule('phase9-retention','*/5 * * * *','select private.phase9_tick()');
