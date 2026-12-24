begin;
create or replace function public.phase8_failure(p_job uuid,p_owner uuid,p_code text) returns void language plpgsql security definer set search_path='' as $$
declare j public.reply_jobs; m public.monitor_jobs; state text; due timestamptz:=now()+interval '15 minutes'; terminal boolean:=p_code in ('THREAD_UNAVAILABLE','COMMENTS_DISABLED');
begin
 if p_code in ('DAILY_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED') then select resets into due from private.yt_window(now()); end if;
 select * into j from public.reply_jobs where id=p_job and lease=p_owner for update;
 if found then
   update public.quota_reservations set state='RELEASED',released_units=reserved_units-consumed_units,release_reason=p_code where id=j.reservation_id and quota_reservations.state='RESERVED';
   state:=case when j.publishing_status='RECONCILING' then case when terminal then 'NEEDS_REVIEW' else 'PUBLICATION_UNKNOWN' end
     when j.dispatched_at is not null and p_code not in ('YOUTUBE_UNAUTHORIZED','COMMENTS_DISABLED','THREAD_UNAVAILABLE','INVALID_REQUEST','PROVIDER_FORBIDDEN','PROVIDER_RATE_LIMIT','PROVIDER_QUOTA_EXHAUSTED') then 'PUBLICATION_UNKNOWN'
     when j.dispatched_at is null and p_code in ('PROVIDER_RATE_LIMIT','WORKLOAD_PAUSED','DAILY_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED','CONNECTION_CHANGED','NETWORK_TIMEOUT','NETWORK_FAILURE','PROVIDER_OUTAGE','WRITE_SCOPE_REQUIRED','REAUTHORIZATION_REQUIRED','QUOTA_CONFIGURATION_MISSING') then 'QUEUED'
     else 'FAILED' end;
   if (p_code='WRITE_SCOPE_REQUIRED' or (p_code='YOUTUBE_UNAUTHORIZED' and j.publishing_status='PUBLISHING')) then
     update public.youtube_connections set granted_scopes=array_remove(granted_scopes,'https://www.googleapis.com/auth/youtube.force-ssl')
     where workspace_id=j.workspace_id and youtube_channel_id=j.operator_channel and connection_status='CONNECTED';
   end if;
   update public.reply_jobs set publishing_status=state,last_error=p_code,due_at=due,lease=null,lease_until=null where id=j.id;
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
commit;
