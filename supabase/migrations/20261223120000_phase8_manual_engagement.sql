begin;

alter table public.message_drafts alter conversation_id drop not null,
  add column engagement_id uuid references public.potential_engagements on delete cascade,
  add check (num_nonnulls(conversation_id,engagement_id)=1);
alter table public.reply_jobs
  add column engagement_id uuid references public.potential_engagements,
  add column conversation_id uuid references public.conversations,
  add column draft_id uuid unique references public.message_drafts on delete set null,
  add column requested_by uuid references auth.users on delete set null,
  add column operator_channel text,
  add column correlation_id uuid not null default gen_random_uuid(),
  add column reservation_id uuid references public.quota_reservations,
  add column dispatched_at timestamptz,
  add column due_at timestamptz not null default now(),
  add column lease uuid, add column lease_until timestamptz,
  add column checkpoint jsonb not null default '{}';
alter table public.monitored_threads add column tracked_channel text, add column operator_channel text;
create unique index phase8_publication_id on public.reply_jobs(workspace_id,youtube_published_comment_id);

create function public.phase8_submit(p_workspace uuid,p_actor uuid,p_target uuid,p_follow boolean,
 p_key uuid,p_text text,p_publish boolean,p_ack boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare e public.potential_engagements; cc public.campaign_comments; c public.comments;
 v public.conversations; person public.people; connection public.youtube_connections;
 d public.message_drafts; j public.reply_jobs; anchor text;
begin
 perform private.yt_actor(p_workspace,p_actor,array['owner','admin']);
 if char_length(p_text)>10000 or p_text is null or (p_publish and btrim(p_text)='') then raise exception 'INVALID_REQUEST'; end if;
 if p_follow then
   select * into strict v from public.conversations where workspace_id=p_workspace and id=p_target and status='ACTIVE';
   select * into strict e from public.potential_engagements where workspace_id=p_workspace and campaign_comment_id=v.campaign_comment_id for update;
 else
   select * into strict e from public.potential_engagements where workspace_id=p_workspace and id=p_target for update;
 end if;
 select * into strict cc from public.campaign_comments where workspace_id=p_workspace and id=e.campaign_comment_id;
 select * into strict c from public.comments where workspace_id=p_workspace and id=cc.comment_id;
 select * into person from public.people where workspace_id=p_workspace and id=cc.person_id for update;
 anchor:=coalesce(c.parent_youtube_comment_id,c.youtube_comment_id);
 select * into d from public.message_drafts where id=p_key for update;
 if found and (d.workspace_id<>p_workspace or d.created_by<>p_actor or coalesce(d.conversation_id,d.engagement_id)<>p_target) then raise insufficient_privilege; end if;
 select * into j from public.reply_jobs where workspace_id=p_workspace and draft_id=p_key;
 if found then return jsonb_build_object('state',j.publishing_status,'job',j.id); end if;
 if c.source_data_status<>'AVAILABLE' or person.id is null or person.youtube_channel_id is distinct from c.author_channel_id
   or (not p_follow and (cc.processing_status<>'RELEVANT' or e.status<>'REVIEWED')) then return '{"state":"INELIGIBLE"}'; end if;
 insert into public.message_drafts(id,workspace_id,created_by,engagement_id,conversation_id,source_text)
 values(p_key,p_workspace,p_actor,case when not p_follow then e.id end,v.id,p_text)
 on conflict(id) do update set source_text=excluded.source_text where message_drafts.workspace_id=p_workspace and message_drafts.created_by=p_actor
 and coalesce(message_drafts.conversation_id,message_drafts.engagement_id)=p_target;
 if not found then raise insufficient_privilege; end if;
 if not p_publish then return '{"state":"DRAFT"}'; end if;
 select * into connection from public.youtube_connections where workspace_id=p_workspace and connection_status='CONNECTED';
 if connection.id is null or not ('https://www.googleapis.com/auth/youtube.force-ssl'=any(connection.granted_scopes)) then return '{"state":"WRITE_SCOPE_REQUIRED"}'; end if;
 if not exists(select from public.youtube_workload_controls where workspace_id=p_workspace and not pause_all and not pause_publishing) then return '{"state":"WORKLOAD_PAUSED"}'; end if;
 if not p_follow and exists(select from public.reply_jobs where workspace_id=p_workspace and campaign_id=cc.campaign_id and original_comment_id=c.id and reply_type='FIRST_REPLY') then return '{"state":"FIRST_REPLY_EXISTS"}'; end if;
 if not p_follow and exists(select from public.conversations where workspace_id=p_workspace and person_id=person.id and status='ACTIVE') then return '{"state":"ACTIVE_CONVERSATION"}'; end if;
 if not p_follow and exists(select from public.reply_jobs where workspace_id=p_workspace and person_id=person.id and publishing_status not in ('CANCELLED','FAILED','PUBLISHED')) then return '{"state":"PUBLICATION_PENDING"}'; end if;
 if not p_follow and not p_ack and exists(select from public.reply_jobs where workspace_id=p_workspace and person_id=person.id and publishing_status='PUBLISHED') then return '{"state":"CONFIRM_PRIOR_ENGAGEMENT"}'; end if;
 if p_follow and not exists(select from public.monitored_threads where id=v.monitored_thread_id and operator_channel=connection.youtube_channel_id) then return '{"state":"CONNECTION_CHANGED"}'; end if;
 if exists(select from public.reply_jobs where workspace_id=p_workspace and parent_youtube_comment_id=anchor and lower(btrim(source_text))=lower(btrim(p_text)) and publishing_status not in ('CANCELLED','FAILED')) then return '{"state":"DUPLICATE_TEXT"}'; end if;
 insert into public.reply_jobs(workspace_id,campaign_id,person_id,original_comment_id,parent_youtube_comment_id,
 reply_type,generated_by,source_text,publishing_status,idempotency_key,draft_id,requested_by,engagement_id,conversation_id,operator_channel)
 values(p_workspace,cc.campaign_id,person.id,c.id,anchor,case when p_follow then 'FOLLOW_UP' else 'FIRST_REPLY' end,
 'OPERATOR',p_text,'QUEUED',p_key::text,p_key,p_actor,e.id,v.id,connection.youtube_channel_id) returning * into j;
 if not p_follow then update public.potential_engagements set first_reply_state='QUEUED' where id=e.id; end if;
 perform private.yt_audit(p_workspace,p_actor,'reply.submitted',jsonb_build_object('job',j.id),j.correlation_id);
 return jsonb_build_object('state','QUEUED','job',j.id);
end $$;

create function public.phase8_published(p_job uuid,p_lease uuid,p_id text,p_time timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare j public.reply_jobs; t uuid;
begin
 select * into strict j from public.reply_jobs where id=p_job and lease=p_lease and lease_until>now()
   and publishing_status in ('PUBLISHING','RECONCILING') for update;
 if p_id is null or p_time is null or p_id='' then raise exception 'INVALID_REQUEST'; end if;
 update public.reply_jobs set publishing_status='PUBLISHED',youtube_published_comment_id=p_id,published_text=source_text,
   published_at=p_time,last_error=null,lease=null,lease_until=null where id=j.id;
 if j.reply_type='FIRST_REPLY' then
   insert into public.monitored_threads(workspace_id,campaign_id,person_id,original_comment_id,top_level_youtube_thread_id,
     operator_reply_job_id,youtube_video_id,operator_reply_published_at,next_check_at,tracked_channel,operator_channel)
   select j.workspace_id,j.campaign_id,j.person_id,c.id,j.parent_youtube_comment_id,j.id,c.youtube_video_id,p_time,
     now()+interval '15 minutes',c.author_channel_id,j.operator_channel from public.comments c where c.id=j.original_comment_id returning id into t;
   insert into public.monitor_jobs(workspace_id,monitored_thread_id,idempotency_key,scheduled_for)
     values(j.workspace_id,t,t::text,now()+interval '15 minutes');
   update public.potential_engagements set first_reply_state='WAITING_FOR_RESPONSE' where id=j.engagement_id;
   update public.campaign_comments set first_reply_status='PUBLISHED' where campaign_id=j.campaign_id and comment_id=j.original_comment_id;
   update public.campaign_people set first_reply_status='PUBLISHED',campaign_engagement_status='ENGAGED' where campaign_id=j.campaign_id and person_id=j.person_id;
   perform private.yt_audit(j.workspace_id,j.requested_by,'thread.monitored',jsonb_build_object('thread',t),j.correlation_id);
 else
   insert into public.conversation_messages(workspace_id,conversation_id,youtube_comment_id,parent_youtube_comment_id,author_channel_id,sender_type,original_text,published_text,published_at,publication_status)
   values(j.workspace_id,j.conversation_id,p_id,j.parent_youtube_comment_id,j.operator_channel,'OPERATOR',j.source_text,j.source_text,p_time,'PUBLISHED');
   update public.conversations set last_message_at=greatest(last_message_at,p_time) where id=j.conversation_id;
 end if;
 perform private.yt_audit(j.workspace_id,j.requested_by,case when j.publishing_status='RECONCILING' then 'reply.reconciled' else 'reply.published' end,jsonb_build_object('job',j.id),j.correlation_id);
end $$;

create function public.phase8_observe(p_monitor uuid,p_owner uuid,p_rows jsonb,p_next text) returns void
language plpgsql security definer set search_path='' as $$
declare m public.monitor_jobs; t public.monitored_threads; j public.reply_jobs; v uuid; r record; msg uuid; due timestamptz;
begin
 select * into strict m from public.monitor_jobs where id=p_monitor and lease_owner=p_owner::text and lease_expires_at>now() for update;
 select * into strict t from public.monitored_threads where id=m.monitored_thread_id for update;
 select * into strict j from public.reply_jobs where id=t.operator_reply_job_id;
 for r in select * from jsonb_to_recordset(p_rows) as x(id text,parent text,author text,body text,published timestamptz)
   where parent=t.top_level_youtube_thread_id and author=t.tracked_channel and author<>t.operator_channel
   and published>t.operator_reply_published_at order by published,id loop
   insert into public.conversations(workspace_id,person_id,campaign_id,campaign_comment_id,monitored_thread_id,youtube_thread_id,activated_at,last_message_at)
   select t.workspace_id,t.person_id,t.campaign_id,e.campaign_comment_id,t.id,t.top_level_youtube_thread_id,r.published,r.published
   from public.potential_engagements e where e.id=j.engagement_id on conflict(monitored_thread_id) do nothing returning id into v;
   if found then
     insert into public.conversation_messages(workspace_id,conversation_id,youtube_comment_id,parent_youtube_comment_id,author_channel_id,sender_type,original_text,published_at,publication_status)
     values(t.workspace_id,v,j.youtube_published_comment_id,t.top_level_youtube_thread_id,t.operator_channel,'OPERATOR',j.source_text,j.published_at,'PUBLISHED');
     update public.monitored_threads set status='CONVERSATION_ACTIVE' where id=t.id;
     update public.potential_engagements set first_reply_state='CONVERSATION_ACTIVE' where id=j.engagement_id;
     update public.campaign_people set response_received=true,campaign_engagement_status='CONVERSATION_ACTIVE' where campaign_id=t.campaign_id and person_id=t.person_id;
     perform private.yt_audit(j.workspace_id,j.requested_by,'conversation.activated',jsonb_build_object('conversation',v),j.correlation_id);
   else select id into strict v from public.conversations where monitored_thread_id=t.id; end if;
   insert into public.conversation_messages(workspace_id,conversation_id,youtube_comment_id,parent_youtube_comment_id,author_channel_id,author_person_id,sender_type,original_text,published_at,publication_status,source_data_fetched_at)
   values(t.workspace_id,v,r.id,r.parent,r.author,t.person_id,'CONTACT',r.body,r.published,'PUBLISHED',now())
   on conflict(conversation_id,youtube_comment_id) do nothing returning id into msg;
   if found then
     update public.conversations set unread_count=unread_count+1,last_message_at=greatest(last_message_at,r.published) where id=v;
     update public.monitored_threads set latest_reply_at=greatest(latest_reply_at,r.published),reply_count=reply_count+1 where id=t.id;
     insert into public.notifications(workspace_id,user_id,event_key,event_type,person_id,campaign_id,conversation_id,youtube_comment_id,title,body)
     select t.workspace_id,w.user_id,msg::text,'PROSPECT_RESPONSE',t.person_id,t.campaign_id,v,r.id,'New public YouTube reply','A prospect replied to your conversation.'
     from public.workspace_members w where w.workspace_id=t.workspace_id on conflict do nothing;
   end if;
 end loop;
 due:=now()+case when p_next is not null then interval '1 minute' when t.operator_reply_published_at<now()-interval '7 days' then interval '1 day' else interval '1 hour' end;
 update public.monitor_jobs set status='QUEUED',scheduled_for=due,lease_owner=null,lease_expires_at=null,attempt_count=0,last_error_code=null,checkpoint=jsonb_build_object('page',p_next) where id=m.id;
 update public.monitored_threads set last_checked_at=now(),next_check_at=due where id=t.id;
end $$;

revoke all on function public.phase8_submit(uuid,uuid,uuid,boolean,uuid,text,boolean,boolean),public.phase8_published(uuid,uuid,text,timestamptz),public.phase8_observe(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.phase8_submit(uuid,uuid,uuid,boolean,uuid,text,boolean,boolean),public.phase8_published(uuid,uuid,text,timestamptz),public.phase8_observe(uuid,uuid,jsonb,text) to service_role;
-- Cron issues one expiring ticket for each leased unit of work. The Edge
-- handler exchanges it once for a separate lease before accessing the job.
create table private.engagement_ticks(ticket uuid primary key,job uuid not null,kind text not null,expires timestamptz not null);
create function private.engagement_tick() returns void language plpgsql security definer set search_path='' as $$
declare work record; token uuid;
begin
 delete from private.engagement_ticks where expires<=now();
 update public.reply_jobs set publishing_status='PUBLICATION_UNKNOWN',lease=null,lease_until=null,
   last_error='DISPATCH_INTERRUPTED',due_at=now()+interval '5 minutes' where publishing_status='PUBLISHING' and lease_until<=now();
 for work in select * from (
   (select j.id,'reply' as kind from public.reply_jobs j join public.youtube_workload_controls c using(workspace_id)
    where j.publishing_status in ('QUEUED','RESERVED','PUBLICATION_UNKNOWN','RECONCILING') and j.due_at<=now()
    and coalesce(j.lease_until,'-infinity')<=now() and not c.pause_all
    and case when j.dispatched_at is null then not c.pause_publishing else not c.pause_monitoring end
    order by j.due_at limit 1)
   union all
   (select m.id,'monitor' from public.monitor_jobs m join public.youtube_workload_controls c using(workspace_id)
    where m.status in ('QUEUED','RUNNING') and m.scheduled_for<=now() and coalesce(m.lease_expires_at,'-infinity')<=now()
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
create function public.phase8_claim(p_ticket uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare tick private.engagement_ticks; j public.reply_jobs; m public.monitor_jobs; t public.monitored_threads; owner_id uuid:=gen_random_uuid(); video text;
begin
 delete from private.engagement_ticks where ticket=p_ticket and expires>now() returning * into tick;
 if not found then return null; end if;
 if tick.kind='monitor' then
   update public.monitor_jobs set lease_owner=owner_id::text where id=tick.job and lease_owner=p_ticket::text returning * into strict m;
   select * into strict t from public.monitored_threads where id=m.monitored_thread_id;
   select * into strict j from public.reply_jobs where id=t.operator_reply_job_id;
 else
   update public.reply_jobs set lease=owner_id where id=tick.job and lease=p_ticket returning * into strict j;
 end if;
 select youtube_video_id into strict video from public.comments where id=j.original_comment_id;
 return jsonb_build_object('id',tick.job,'kind',case when tick.kind='monitor' then 'monitor' when j.dispatched_at is null then 'publish' else 'reconcile' end,
 'workspaceId',j.workspace_id,'actorId',j.requested_by,'correlationId',j.correlation_id,'lease',owner_id,'video',video,'parent',j.parent_youtube_comment_id,
 'operator',j.operator_channel,'text',j.source_text,'started',j.dispatched_at,'checkpoint',coalesce(m.checkpoint,j.checkpoint));
end $$;
create function public.phase8_admit(p_job uuid,p_owner uuid,p_method text,p_project text,p_revision uuid,p_error text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.reply_jobs; m public.monitor_jobs; c public.youtube_workload_controls; q public.quota_projects; b public.quota_buckets; cost public.quota_method_costs;
 w record; used bigint; rid uuid; attempt uuid:=gen_random_uuid(); reason text:=p_error; purpose text; charge int:=0;
begin
 select * into j from public.reply_jobs where id=p_job and lease=p_owner and lease_until>now() for update;
 if found then
   if (j.publishing_status='RESERVED' and p_method='comments.insert') then purpose:='PUBLISH';
   elsif (j.publishing_status='RECONCILING' and p_method='comments.list') then purpose:='MONITOR';
   else raise insufficient_privilege; end if;
 else
   select * into strict m from public.monitor_jobs where id=p_job and lease_owner=p_owner::text and lease_expires_at>now() and status='RUNNING' for update;
   if p_method<>'comments.list' then raise insufficient_privilege; end if;
   select r.* into strict j from public.reply_jobs r join public.monitored_threads t on t.operator_reply_job_id=r.id where t.id=m.monitored_thread_id;
   purpose:='MONITOR';
 end if;
 select * into strict q from public.quota_projects where active and project_identifier=p_project for update;
 select * into strict b from public.quota_buckets where quota_project_id=q.id and bucket_key='general' and effective_from<=now() and coalesce(effective_to,'infinity')>now() order by version desc limit 1;
 select * into strict cost from public.quota_method_costs where quota_bucket_id=b.id and method_name=p_method and effective_from<=now() and coalesce(effective_to,'infinity')>now() order by version desc limit 1;
 select * into w from private.yt_window(clock_timestamp());
 select * into c from public.youtube_workload_controls where workspace_id=j.workspace_id for share;
 select estimated into used from private.yt_meter(q.id,b.bucket_key,w.starts);
 if coalesce(c.pause_all,true) or (purpose='PUBLISH' and c.pause_publishing) or (purpose='MONITOR' and c.pause_monitoring) then reason:='WORKLOAD_PAUSED';
 elsif not exists(select from public.youtube_connections where workspace_id=j.workspace_id and credential_revision=p_revision and connection_status='CONNECTED'
   and (purpose='MONITOR' or (youtube_channel_id=j.operator_channel and 'https://www.googleapis.com/auth/youtube.force-ssl'=any(granted_scopes)))) then reason:='CONNECTION_CHANGED';
 elsif purpose='PUBLISH' and not exists(select from public.workspace_members where workspace_id=j.workspace_id and user_id=j.requested_by and role in ('owner','admin')) then reason:='YOUTUBE_UNAUTHORIZED';
 elsif purpose='PUBLISH' and exists(select from public.api_quota_usage u where workspace_id=j.workspace_id and u.purpose='PUBLISH' and charged_estimate>0 and created_at>now()-interval '1 minute') then reason:='PROVIDER_RATE_LIMIT';
 elsif private.yt_provider_quota_stopped(q.id,b.bucket_key,w.starts) or used+cost.estimated_units+
   (select coalesce(sum(allocated_units),0) from public.quota_allocations where quota_bucket_id=b.id and active and effective_from<=now() and coalesce(effective_to,'infinity')>now())
   >least(q.planning_budget,b.configured_limit) then reason:='DAILY_LIMIT_REACHED'; end if;
 if reason is null then
   charge:=cost.estimated_units;
   if purpose='PUBLISH' then
     insert into public.quota_reservations(quota_project_id,quota_bucket_id,workspace_id,job_id,reservation_key,reserved_units,state,expires_at,correlation_id)
     values(q.id,b.id,j.workspace_id,j.id,attempt::text,charge,'RESERVED',least(w.resets,j.lease_until),j.correlation_id) returning id into rid;
     update public.quota_reservations set consumed_units=charge,state='CONSUMED' where id=rid;
     update public.reply_jobs set reservation_id=rid,publishing_status='PUBLISHING',dispatched_at=clock_timestamp(),attempt_count=attempt_count+1 where id=j.id;
   end if;
 end if;
 insert into public.api_quota_usage(id,quota_project_id,quota_bucket_id,reservation_id,workspace_id,method_name,purpose,cost_version,cost_id,estimated_units,reached_google,outcome,idempotency_key,correlation_id,quota_window_start,quota_reset_at,decision,charged_estimate)
 values(attempt,q.id,b.id,rid,j.workspace_id,p_method,purpose,cost.version,cost.id,cost.estimated_units,case when reason is not null then false end,coalesce(reason,'ADMITTED'),attempt::text,j.correlation_id,w.starts,w.resets,case when reason is null then 'ALLOW' else 'BLOCK_REQUEST' end,charge);
 return jsonb_build_object('attemptId',attempt,'decision',case when reason is null then 'ALLOW' else 'BLOCK_REQUEST' end,'code',coalesce(reason,'ADMITTED'),'costVersion',cost.version,'resetsAt',w.resets);
end $$;
select cron.schedule('phase8-dev-engagement','* * * * *','select private.engagement_tick()');
revoke all on function private.engagement_tick(),public.phase8_claim(uuid),public.phase8_admit(uuid,uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.phase8_claim(uuid),public.phase8_admit(uuid,uuid,text,text,uuid,text) to service_role;
create function public.phase8_failure(p_job uuid,p_owner uuid,p_code text) returns void language plpgsql security definer set search_path='' as $$
declare j public.reply_jobs; m public.monitor_jobs; state text; due timestamptz:=now()+interval '15 minutes'; terminal boolean:=p_code in ('THREAD_UNAVAILABLE','COMMENTS_DISABLED');
begin
 if p_code in ('DAILY_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED') then select resets into due from private.yt_window(now()); end if;
 select * into j from public.reply_jobs where id=p_job and lease=p_owner for update;
 if found then
   state:=case when j.publishing_status='RECONCILING' then case when terminal then 'NEEDS_REVIEW' else 'PUBLICATION_UNKNOWN' end
     when j.dispatched_at is not null and p_code not in ('YOUTUBE_UNAUTHORIZED','COMMENTS_DISABLED','THREAD_UNAVAILABLE','INVALID_REQUEST','PROVIDER_FORBIDDEN','PROVIDER_RATE_LIMIT','PROVIDER_QUOTA_EXHAUSTED') then 'PUBLICATION_UNKNOWN'
     when j.dispatched_at is null and p_code in ('PROVIDER_RATE_LIMIT','WORKLOAD_PAUSED','DAILY_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED','CONNECTION_CHANGED','NETWORK_TIMEOUT','NETWORK_FAILURE','PROVIDER_OUTAGE','WRITE_SCOPE_REQUIRED','REAUTHORIZATION_REQUIRED') then 'QUEUED'
     else 'FAILED' end;
   if p_code in ('WRITE_SCOPE_REQUIRED','YOUTUBE_UNAUTHORIZED') and j.publishing_status<>'RECONCILING' then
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

create function public.phase8_inbox(p_workspace uuid,p_actor uuid,p_kind text,p_id uuid,p_offset int,p_search text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform private.yt_actor(p_workspace,p_actor,array['owner','admin','member']);
 if p_kind='notificationRead' then
   update public.notifications set read_at=coalesce(read_at,now()) where workspace_id=p_workspace and user_id=p_actor and id=p_id; return '{}';
 elsif p_kind='conversationRead' then
   update public.conversations set unread_count=0 where workspace_id=p_workspace and id=p_id; return '{}';
 elsif p_kind='notifications' then
   select jsonb_agg(to_jsonb(x)) into result from (select n.id,n.conversation_id,n.read_at,n.created_at,n.title,p.display_name,c.name campaign
     from public.notifications n join public.people p on n.person_id=p.id join public.campaigns c on c.id=n.campaign_id
     where n.workspace_id=p_workspace and n.user_id=p_actor order by n.created_at desc,n.id limit 25 offset p_offset) x;
 elsif p_kind='messages' then
   select jsonb_agg(to_jsonb(x) order by x.published_at,x.id) into result from (select id,sender_type,original_text,published_at,publication_status from public.conversation_messages
     where workspace_id=p_workspace and conversation_id=p_id order by published_at desc,id desc limit 50 offset p_offset) x;
 elsif p_kind='composer' then
   select jsonb_build_object('text',d.source_text,'key',d.id,'state',j.publishing_status,'reason',j.last_error,'provider',j.youtube_published_comment_id)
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
revoke all on function public.phase8_inbox(uuid,uuid,text,uuid,int,text),public.phase8_failure(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.phase8_inbox(uuid,uuid,text,uuid,int,text),public.phase8_failure(uuid,uuid,text) to service_role;
insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,refresh_within,delete_within,effective_from)
select field,'YouTube Developer Policies III.E.4','phase8-v1','REFRESH',interval '29 days',interval '30 days',now()
from unnest(array['reply_jobs.youtube_published_comment_id','reply_jobs.parent_youtube_comment_id','reply_jobs.published_at','reply_jobs.operator_channel',
'monitored_threads.tracked_channel','monitored_threads.operator_channel','monitored_threads.top_level_youtube_thread_id','monitored_threads.youtube_video_id',
'monitored_threads.operator_reply_published_at','conversation_messages.youtube_comment_id','conversation_messages.original_text','conversation_messages.parent_youtube_comment_id',
'conversation_messages.author_channel_id','conversation_messages.published_at','notifications.youtube_comment_id','conversations.youtube_thread_id']) field;
commit;
