begin;
alter table public.reply_jobs add column authorization_revision uuid;
create or replace function public.phase8_reserve(p_job uuid,p_owner uuid,p_project text) returns void
language plpgsql security definer set search_path='' as $$
declare j public.reply_jobs; q public.quota_projects; b public.quota_buckets; cost public.quota_method_costs; w record; used bigint; rid uuid;
begin
 select * into strict j from public.reply_jobs where id=p_job and lease=p_owner and lease_until>now() and publishing_status='RESERVED' for update;
 update public.reply_jobs set authorization_revision=(select credential_revision from public.youtube_connections where workspace_id=j.workspace_id and youtube_channel_id=j.operator_channel and connection_status='CONNECTED') where id=j.id;
 select * into strict q from public.quota_projects where project_identifier=p_project and active for update;
 select * into strict b from public.quota_buckets where quota_project_id=q.id and bucket_key='general' and effective_from<=now() and coalesce(effective_to,'infinity')>now() order by version desc limit 1;
 select * into strict cost from public.quota_method_costs where quota_bucket_id=b.id and method_name='comments.insert' and effective_from<=now() and coalesce(effective_to,'infinity')>now() order by version desc limit 1;
 select * into w from private.yt_window(clock_timestamp());
 select estimated into used from private.yt_meter(q.id,b.bucket_key,w.starts);
 if used+cost.estimated_units>least(q.planning_budget,b.configured_limit) or private.yt_provider_quota_stopped(q.id,'general',w.starts) then return; end if;
 insert into public.quota_reservations(quota_project_id,quota_bucket_id,workspace_id,reply_job_id,reservation_key,reserved_units,state,expires_at,correlation_id,purpose)
 values(q.id,b.id,j.workspace_id,j.id,p_owner::text,cost.estimated_units,'RESERVED',least(w.resets,j.lease_until),j.correlation_id,'PUBLISH') returning id into rid;
 update public.reply_jobs set reservation_id=rid where id=j.id;
end $$;
create or replace function public.phase8_failure(p_job uuid,p_owner uuid,p_code text) returns void language plpgsql security definer set search_path='' as $$
declare j public.reply_jobs; m public.monitor_jobs; state text; due timestamptz:=now()+interval '15 minutes'; terminal boolean:=p_code in ('THREAD_UNAVAILABLE','COMMENTS_DISABLED');
begin
 if p_code in ('DAILY_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED') then select resets into due from private.yt_window(now()); end if;
 select * into j from public.reply_jobs where id=p_job and lease=p_owner for update;
 if found then
   update public.quota_reservations set state='RELEASED',released_units=reserved_units-consumed_units,release_reason=p_code where id=j.reservation_id and quota_reservations.state='RESERVED';
   state:=case when j.publishing_status='RECONCILING' then case when terminal then 'NEEDS_REVIEW' else 'PUBLICATION_UNKNOWN' end
     when p_code='YOUTUBE_UNAUTHORIZED' and j.publishing_status='PUBLISHING' and j.attempt_count<3 then 'QUEUED'
     when j.dispatched_at is not null and p_code not in ('YOUTUBE_UNAUTHORIZED','COMMENTS_DISABLED','THREAD_UNAVAILABLE','INVALID_REQUEST','PROVIDER_FORBIDDEN','PROVIDER_RATE_LIMIT','PROVIDER_QUOTA_EXHAUSTED') then 'PUBLICATION_UNKNOWN'
     when j.dispatched_at is null and p_code in ('PROVIDER_RATE_LIMIT','WORKLOAD_PAUSED','DAILY_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED','CONNECTION_CHANGED','NETWORK_TIMEOUT','NETWORK_FAILURE','PROVIDER_OUTAGE','WRITE_SCOPE_REQUIRED','REAUTHORIZATION_REQUIRED','QUOTA_CONFIGURATION_MISSING') then 'QUEUED'
     else 'FAILED' end;
   if (p_code in ('WRITE_SCOPE_REQUIRED','REAUTHORIZATION_REQUIRED') or (p_code='YOUTUBE_UNAUTHORIZED' and j.publishing_status='PUBLISHING')) then
     update public.youtube_connections set granted_scopes=array_remove(granted_scopes,'https://www.googleapis.com/auth/youtube.force-ssl')
     where workspace_id=j.workspace_id and youtube_channel_id=j.operator_channel and connection_status='CONNECTED' and credential_revision=j.authorization_revision;
   end if;
   update public.reply_jobs set publishing_status=state,dispatched_at=case when state='QUEUED' then null else dispatched_at end,last_error=p_code,due_at=due,lease=null,lease_until=null where id=j.id;
   if j.reply_type='FIRST_REPLY' then update public.potential_engagements set first_reply_state=state where id=j.engagement_id; end if;
   perform private.yt_audit(j.workspace_id,j.requested_by,'reply.outcome',jsonb_build_object('job',j.id,'state',state,'error',p_code),j.correlation_id);
 else
   select * into strict m from public.monitor_jobs where id=p_job and lease_owner=p_owner::text for update;
   update public.monitor_jobs set status=case when terminal then 'FAILED' else 'QUEUED' end,
     scheduled_for=greatest(due,now()+least(24,attempt_count+1)*interval '15 minutes'),attempt_count=attempt_count+1,
     checkpoint=case when p_code='INVALID_PAGE_TOKEN' then '{}' else checkpoint end,last_error_code=p_code,lease_expires_at=null,lease_owner=null where id=m.id;
   if terminal then
     update public.monitored_threads set status='THREAD_UNAVAILABLE',next_check_at=null where id=m.monitored_thread_id;
     update public.conversations set status='THREAD_UNAVAILABLE' where monitored_thread_id=m.monitored_thread_id;
   end if;
 end if;
end $$;
create or replace function private.engagement_tick() returns void language plpgsql security definer set search_path='' as $$
declare work record; token uuid;
begin
 delete from private.engagement_ticks where expires<=now();
 update public.reply_jobs set publishing_status='PUBLICATION_UNKNOWN',lease=null,lease_until=null,
   last_error='DISPATCH_INTERRUPTED',due_at=now()+interval '5 minutes' where publishing_status='PUBLISHING' and lease_until<=now();
 for work in select * from (
   (select j.id,'reply' as kind from public.reply_jobs j join public.youtube_workload_controls c using(workspace_id)
    where j.publishing_status in ('QUEUED','RESERVED','PUBLICATION_UNKNOWN','RECONCILING') and j.due_at<=now()
    and coalesce(j.lease_until,'-infinity')<=now() and not c.pause_all
    and exists(select from public.youtube_connections yc where yc.workspace_id=j.workspace_id and yc.connection_status='CONNECTED'
     and (j.dispatched_at is not null or (yc.youtube_channel_id=j.operator_channel and 'https://www.googleapis.com/auth/youtube.force-ssl'=any(yc.granted_scopes))))
    and case when j.dispatched_at is null then not c.pause_publishing else not c.pause_monitoring end
    order by j.due_at limit 1)
   union all
   (select m.id,'monitor' from public.monitor_jobs m join public.youtube_workload_controls c using(workspace_id)
    where m.status in ('QUEUED','RUNNING') and m.scheduled_for<=now() and coalesce(m.lease_expires_at,'-infinity')<=now()
    and exists(select from public.youtube_connections yc where yc.workspace_id=m.workspace_id and yc.connection_status='CONNECTED')
    and not c.pause_monitoring and not c.pause_all order by m.scheduled_for limit 1)
 ) pending loop
   token:=gen_random_uuid();
   if work.kind='reply' then update public.reply_jobs set lease=token,lease_until=now()+interval '2 minutes',
     publishing_status=case when dispatched_at is null then 'RESERVED' else 'RECONCILING' end where id=work.id;
   else update public.monitor_jobs set lease_owner=token::text,lease_expires_at=now()+interval '2 minutes',status='RUNNING' where id=work.id; end if;
   insert into private.engagement_ticks values(token,work.id,work.kind,now()+interval '1 minute');
   perform net.http_post(url:='https://kpiiaivxihdnmalrevxn.supabase.co/functions/v1/youtube/engagement-tick',
     body:=jsonb_build_object('ticket',token),timeout_milliseconds:=60000);
 end loop;
end $$;
commit;
