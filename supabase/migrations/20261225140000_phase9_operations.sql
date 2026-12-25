-- Phase 9. Schedule activation follows a separate impact review.
alter table public.retention_jobs add column ticket uuid unique, add column lease_until timestamptz;
create unique index retention_pending on public.retention_jobs(workspace_id,source_entity_type,source_entity_id)
 where status in ('QUEUED','RUNNING','RETRY');
create unique index deletion_active on public.deletion_requests(workspace_id,request_scope,requested_by)
 where status in ('PENDING','RUNNING','REVIEW');
alter table public.retention_policies add column classification text, add column purpose text,
 add column dependencies text, add column policy_url text;
update public.retention_policies set
 classification=case when source_data_type ~ 'usage|audit' then 'ACCOUNTABILITY' when action='DERIVED_RETENTION' then 'DERIVED' else 'YOUTUBE' end,
 purpose=case when source_data_type ~ 'usage|audit' then 'Cost and security evidence' else 'Review of current public threads' end,
 dependencies=case when source_data_type ~ 'usage|audit' then 'No source content permitted' else 'Parent expiry, deletion or consent withdrawal overrides local lifetime' end,
 policy_url='https://developers.google.com/youtube/terms/developer-policies'
where effective_to is null;
insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,delete_within,effective_from,classification,purpose,dependencies,policy_url)
select table_name||'.'||column_name,'III.E.4 / local minimization','phase9-v1',
 case when evidence then 'DERIVED_RETENTION' else 'REDACT' end,
 case when evidence then null when table_name='notifications' then interval '7 days' else interval '30 days' end,now(),
 case when evidence then 'ACCOUNTABILITY' when table_name='youtube_connections' then 'AUTHORIZED'
 when table_name in ('comments','campaign_videos','people','conversation_messages') then 'YOUTUBE' else 'DERIVED' end,
 case when evidence then 'Incident and quota reconciliation' else 'Active workspace workflow' end,
 case when evidence then 'Immutable, no source payload, retention review required' else 'Parent deletion and revocation take precedence' end,
 'https://developers.google.com/youtube/terms/developer-policies'
from (select table_name,column_name,table_name in ('audit_logs','ai_usage','translation_usage','api_quota_usage','quota_reconciliation_logs') evidence
 from information_schema.columns where table_schema in ('private','public') and table_name in
 ('comments','campaign_videos','people','conversation_messages','campaign_comments','campaign_comment_evaluations','potential_engagements','campaign_people','conversations','monitored_threads','monitor_jobs','scan_jobs','reply_jobs','message_drafts','ai_jobs','translation_records','translation_jobs','notifications','notification_deliveries','youtube_connections','audit_logs','ai_usage','translation_usage','api_quota_usage','quota_reconciliation_logs')) f
where not exists(select from public.retention_policies where source_data_type=f.table_name||'.'||f.column_name and effective_to is null);

-- No browser-accessible method can populate or lift this hold.
create table private.policy_hold(workspace_id uuid primary key references public.workspaces on delete cascade);
insert into private.policy_hold select distinct workspace_id from public.youtube_connections where connection_status='CONNECTED' union select workspace_id from public.audit_logs where action='youtube.connection_established' and workspace_id is not null;
create function private.hold_connected() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.connection_status='CONNECTED' and new.last_verified_at is not null then
   insert into private.policy_hold values(new.workspace_id) on conflict do nothing;
 end if;
 return new;
end $$;
create trigger policy_connection after insert or update of connection_status,last_verified_at on public.youtube_connections
for each row execute function private.hold_connected();

create function private.restricted(w uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.deletion_requests where workspace_id=w and request_scope in ('WORKSPACE','YOUTUBE') and
 (status in ('PENDING','RUNNING','REVIEW') or request_scope='WORKSPACE'))
$$;

-- Reserve before sending. Admission is the last decision before the gateway transport.
do $patch$
declare f text;
begin
 f:=pg_get_functiondef('public.phase8_admit(uuid,uuid,text,text,uuid,text)'::regprocedure);
 if strpos(f,'if coalesce(c.pause_all,true)')=0 then raise exception 'Unexpected publication gate'; end if;
 execute replace(f,'if coalesce(c.pause_all,true)', $x$if private.restricted(j.workspace_id)
 or not exists(select from public.comments cm where cm.workspace_id=j.workspace_id and cm.id=j.original_comment_id
 and cm.source_data_status='AVAILABLE' and coalesce(cm.source_data_last_refreshed_at,cm.source_data_fetched_at)>now()-interval '30 days')
 or (purpose='PUBLISH' and (j.created_at<now()-interval '1 day' or j.dispatched_at is not null
 or not exists(select from public.message_drafts d where d.id=j.draft_id and d.workspace_id=j.workspace_id
 and (d.use_original or d.translation_status='NONE' or (d.approved_text=j.source_text and d.translation_confirmed_by=j.requested_by
 and d.approved_text_hash=private.sha256_hex(j.source_text)))))
 ) then reason:='INVALID_REQUEST';
 elsif coalesce(c.pause_all,true)$x$);
end $patch$;

create function private.phase9_stop(w uuid) returns void language plpgsql security definer set search_path='' as $$
declare r record;
begin
 insert into public.youtube_workload_controls(workspace_id,pause_publishing) values(w,true)
 on conflict(workspace_id) do update set pause_publishing=true;
 for r in update public.reply_jobs set publishing_status='FAILED',last_error='EMERGENCY_STOP',
   lease=null,lease_until=null where workspace_id=w and dispatched_at is null and publishing_status in ('QUEUED','RESERVED')
   returning reservation_id,engagement_id,reply_type loop
   perform private.scan_release(r.reservation_id,'RELEASED','EMERGENCY_STOP');
   if r.reply_type='FIRST_REPLY' then update public.potential_engagements set first_reply_state='FAILED' where id=r.engagement_id and workspace_id=w; end if;
 end loop;
end $$;

create function private.phase9_preferences() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.notification_preferences p where p.workspace_id=new.workspace_id and p.user_id=new.user_id
    and p.event_type in ('ALL',new.event_type) and not p.in_app_enabled) then return null; end if;
 return new;
end $$;
create trigger notification_preference before insert on public.notifications for each row execute function private.phase9_preferences();
create function private.phase9_delivery() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.notification_deliveries(workspace_id,notification_id,channel,status,delivered_at,attempt_count)
 values(new.workspace_id,new.id,'IN_APP','DELIVERED',now(),1) on conflict do nothing;
 return new;
end $$;
create trigger notification_receipt after insert on public.notifications for each row execute function private.phase9_delivery();

create function private.phase9_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare rowdata jsonb:=to_jsonb(new); label text; state text:=coalesce(rowdata->>'publishing_status',rowdata->>'connection_status',rowdata->>'state',rowdata->>'status');
begin
 label:=case
 when state='REAUTHORIZATION_REQUIRED' then 'YouTube authorization needs attention'
 when state in ('PUBLICATION_UNKNOWN','NEEDS_REVIEW') then 'Review a public reply outcome'
 when rowdata->>'last_error_code' in ('DAILY_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED') or state='QUOTA_DEFERRED' then 'Allowance reached'
 when tg_table_name='scan_jobs' and state='SUCCEEDED' then 'Campaign scan completed'
 when state in ('FAILED','UNAVAILABLE','FALLBACK','MANUAL_FALLBACK') then initcap(replace(tg_table_name,'_',' '))||' needs attention' end;
 if label is not null and (tg_op='INSERT' or state is distinct from coalesce(to_jsonb(old)->>'publishing_status',to_jsonb(old)->>'connection_status',to_jsonb(old)->>'state',to_jsonb(old)->>'status')) then
 insert into public.notifications(workspace_id,user_id,event_key,event_type,title,body,campaign_id,conversation_id)
 select new.workspace_id,m.user_id,md5(m.user_id::text||new.workspace_id::text||label||coalesce(rowdata->>'campaign_id','')||current_date::text),
 'OPERATIONS',label,'Review the workspace in Settings.',(rowdata->>'campaign_id')::uuid,(rowdata->>'conversation_id')::uuid
 from public.workspace_members m where m.workspace_id=new.workspace_id and m.role in ('owner','admin') on conflict do nothing;
 end if;
 return new;
exception when others then
 insert into public.audit_logs(workspace_id,action,target_type,target_id,correlation_id)
 values(new.workspace_id,'notification.failed','workspace',new.workspace_id,gen_random_uuid());
 return new;
end $$;
do $$ declare t text; begin
 foreach t in array array['public.scan_jobs','public.reply_jobs','private.ai_jobs','private.translation_jobs','public.youtube_connections','public.retention_jobs'] loop
 execute format('create trigger operations_notice after update on %s for each row execute function private.phase9_notice()',t);
 end loop;
end $$;

-- Incoming notices without a conversation link to Operations.
do $$ declare body text:=pg_get_functiondef('public.phase8_inbox(uuid,uuid,text,uuid,integer,text)'::regprocedure);
begin
 body:=replace(body,'join public.people p on n.person_id = p.id','left join public.people p on n.person_id = p.id and p.workspace_id=n.workspace_id');
 body:=replace(body,'join public.campaigns c on c.id = n.campaign_id','left join public.campaigns c on c.id = n.campaign_id and c.workspace_id=n.workspace_id');
 execute body;
end $$;

-- A retained comment stub contains no Google identifiers. Foreign keys from immutable
-- ledgers stay intact. Reply outcomes already sent are never made dispatchable again.
create function private.phase9_scrub(w uuid, cid uuid) returns void language plpgsql security definer set search_path='' as $$
declare cs uuid[]; ds uuid[]; pid uuid; yt text;
begin
 select author_person_id,youtube_comment_id into pid,yt from public.comments where workspace_id=w and id=cid for update;
 if not found then return; end if;
 select array_agg(v.id) into cs from public.conversations v join public.campaign_comments l on l.id=v.campaign_comment_id
 where v.workspace_id=w and l.comment_id=cid;
 select array_agg(d.id) into ds from public.message_drafts d where d.workspace_id=w and (d.conversation_id=any(cs)
 or d.engagement_id in (select e.id from public.potential_engagements e join public.campaign_comments l on l.id=e.campaign_comment_id where l.comment_id=cid));
 delete from private.translation_jobs where workspace_id=w and (source_entity_id=cid or source_entity_id=any(ds) or
 source_entity_id in(select id from public.conversation_messages where conversation_id=any(cs)));
 delete from public.translation_records where workspace_id=w and (source_entity_id=cid or source_entity_id=any(ds) or
 source_entity_id in(select id from public.conversation_messages where conversation_id=any(cs)));
 delete from public.notifications where workspace_id=w and (conversation_id=any(cs) or youtube_comment_id=yt);
 delete from public.conversation_messages where workspace_id=w and conversation_id=any(cs);
 delete from public.message_drafts where workspace_id=w and id=any(ds);
 update public.quota_reservations set state='RELEASED',released_units=reserved_units-consumed_units,release_reason='SOURCE_EXPIRED'
 where workspace_id=w and state='RESERVED' and reply_job_id in(select id from public.reply_jobs where workspace_id=w and original_comment_id=cid);
 update public.reply_jobs set parent_youtube_comment_id='removed-'||id,operator_channel=null,source_text='[removed]',
 published_text=null,author_source_text=null,author_source_language=null,target_language=null,language_code=null,
 youtube_published_comment_id=null,checkpoint='{}',lease=null,lease_until=null,person_id=null,ai_origin=null,
 publishing_status=case when publishing_status='PUBLISHED' then 'PUBLISHED' when dispatched_at is not null then 'NEEDS_REVIEW' else 'FAILED' end,
 last_error='SOURCE_EXPIRED' where workspace_id=w and original_comment_id=cid;
 delete from public.monitor_jobs where workspace_id=w and monitored_thread_id in(select id from public.monitored_threads where original_comment_id=cid);
 update public.monitored_threads set tracked_channel=null,operator_channel=null,top_level_youtube_thread_id='removed-'||id,
 youtube_video_id='removed-'||id,status='CLOSED',next_check_at=null where workspace_id=w and original_comment_id=cid;
 update public.conversations set youtube_thread_id='removed-'||id,status='CLOSED',unread_count=0 where workspace_id=w and id=any(cs);
 delete from private.ai_jobs where workspace_id=w and link in(select id from public.campaign_comments where comment_id=cid);
 update public.potential_engagements set observed_author_name=null,author_snapshot_at=null,discovery_evaluation_id=null,status='DISMISSED'
 where workspace_id=w and campaign_comment_id in(select id from public.campaign_comments where comment_id=cid);
 delete from public.campaign_comment_evaluations where workspace_id=w and campaign_comment_id in(select id from public.campaign_comments where comment_id=cid);
 update public.campaign_comments set matched_keywords='[]',ai_classification=null,ai_reason=null,manual_score=null,manual_score_explanation=null,
 ai_current=null,decision_source='Manual',processing_status='NOT_RELEVANT',person_id=null where workspace_id=w and comment_id=cid;
 delete from public.campaign_comments l where workspace_id=w and comment_id=cid and not exists(select from public.conversations v where v.campaign_comment_id=l.id)
 and not exists(select from public.reply_jobs r join public.potential_engagements e on e.id=r.engagement_id where e.campaign_comment_id=l.id);
 update public.comments set youtube_comment_id='removed-'||id,youtube_thread_id='removed-'||id,parent_youtube_comment_id=null,
 youtube_video_id='removed-'||id,author_person_id=null,author_channel_id=null,author_display_name=null,text_original='[removed]',
 published_at='epoch',updated_at_youtube=null,like_count=null,language_code=null,language_confidence=null,detected_language_code=null,
 language_override=null,language_overridden_by=null,language_overridden_at=null,language_detected_at=null,language_detection_source=null,
 source_data_status='DELETED' where workspace_id=w and id=cid;
 update public.campaign_videos set last_observed_comment_id=null,scan_cursor='{}',next_page_token=null where workspace_id=w and last_observed_comment_id=yt;
 if pid is not null and not exists(select from public.comments where workspace_id=w and author_person_id=pid and source_data_status='AVAILABLE') then
   update public.people set profile_data_status='DELETED' where id=pid and workspace_id=w;
 end if;
end $$;

create function private.phase9_archival() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='people' then
   new.youtube_channel_id:='removed-'||new.id;
   new.channel_title:=null;new.youtube_handle:=null;new.channel_url:=null;new.custom_url:=null;
   new.avatar_url:=null;new.description:=null;new.country:=null;new.channel_published_at:=null;
   new.display_name:=null;new.refresh_requested_at:=null;
   delete from public.campaign_people where workspace_id=new.workspace_id and person_id=new.id;
   delete from public.notifications where workspace_id=new.workspace_id and person_id=new.id;
 elsif tg_table_name='campaign_videos' then
   update public.quota_reservations set state='RELEASED',released_units=reserved_units-consumed_units,release_reason='SOURCE_EXPIRED'
    where workspace_id=new.workspace_id and state='RESERVED' and job_id in(select id from public.scan_jobs where campaign_video_id=new.id);
   update public.scan_jobs set status='CANCELLED',youtube_video_id='removed-'||id,checkpoint='{}',next_page_token=null,
     lease_owner=null,lease_expires_at=null,last_error_message=null where workspace_id=new.workspace_id and campaign_video_id=new.id;
   new.youtube_video_id:='removed-'||new.id; new.video_url:='[removed]'; new.video_title:=null;new.video_description:=null;
   new.video_channel_id:=null;new.video_channel_title:=null;new.thumbnail_url:=null;new.published_at:=null;
   new.last_observed_comment_id:=null;new.newest_comment_at:=null;new.scan_cursor:='{}';new.next_page_token:=null;new.deactivated_at:=now();
 end if;
 return new;
end $$;
create trigger retention_person before update of profile_data_status on public.people for each row when(new.profile_data_status='DELETED') execute function private.phase9_archival();
create trigger retention_video before update of source_data_status on public.campaign_videos for each row when(new.source_data_status='DELETED') execute function private.phase9_archival();

create function private.phase9_source_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.youtube_comment_id<>'removed-'||new.id then perform private.phase9_scrub(new.workspace_id,new.id); end if;
 return null;
end $$;
create trigger source_withdrawn after update of source_data_status on public.comments for each row when(new.source_data_status in ('DELETED','PRIVATE','UNAVAILABLE','EXPIRED'))
 execute function private.phase9_source_change();

-- Single record per parent. A deletion request or confirmed unavailability overrides refresh.
create view private.phase9_deadlines as
 select workspace_id w,id entity,'comment' kind,coalesce(source_data_last_refreshed_at,source_data_fetched_at,created_at) fetched,
 false renewable from public.comments where source_data_status<>'DELETED'
 union all select workspace_id,id,'video',coalesce(source_data_last_refreshed_at,source_data_fetched_at,created_at),deactivated_at is null
 from public.campaign_videos where source_data_status<>'DELETED'
 union all select workspace_id,id,'person',coalesce(profile_last_refreshed_at,profile_fetched_at,first_discovered_at,created_at),false from public.people where profile_data_status<>'DELETED'
 union all select workspace_id,id,'connection',coalesce(last_verified_at,created_at),connection_status='CONNECTED' from public.youtube_connections
 where youtube_channel_id not like 'removed-%'
 union all select workspace_id,id,'message',coalesce(source_data_fetched_at,created_at),false from public.conversation_messages
 union all select workspace_id,id,'draft',least(created_at,expires_at-interval '30 days'),false from public.message_drafts
 union all select workspace_id,id,'cache',least(created_at,retention_expires_at-interval '30 days'),false from public.translation_records
 union all select workspace_id,id,'notice',created_at-interval '23 days',false from public.notifications;

create function private.phase9_disconnect() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.connection_status='CONNECTED' and new.connection_status<>'CONNECTED' then
   perform private.phase9_stop(new.workspace_id);
   if not private.restricted(new.workspace_id) then
    insert into public.deletion_requests(workspace_id,requested_by,request_scope,status,completion_metadata)
    values(new.workspace_id,new.connected_by_user_id,'YOUTUBE','PENDING','{"reason":"consent ended"}');
   end if;
 end if;
 return new;
end $$;
create trigger phase9_disconnect after update of connection_status on public.youtube_connections for each row execute function private.phase9_disconnect();

create function private.phase9_gate() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if private.restricted(new.workspace_id) then raise insufficient_privilege; end if;
 return new;
end $$;
do $$ declare t text; begin
 foreach t in array array['public.comments','public.campaign_videos','public.campaign_comments','public.people','public.conversations','public.conversation_messages','public.message_drafts','public.reply_jobs','public.scan_jobs','public.monitor_jobs','private.translation_jobs','private.ai_jobs','public.youtube_connections'] loop
 execute format('create trigger phase9_gate before insert on %s for each row execute function private.phase9_gate()',t);
 end loop;
end $$;

create function private.phase9_remove(w uuid,k text,e uuid) returns void language plpgsql security definer set search_path='' as $$
declare id0 uuid; code text;
begin
 if k='comment' then perform private.phase9_scrub(w,e);
 elsif k='person' then
   for id0 in select id from public.comments where workspace_id=w and author_person_id=e and source_data_status<>'DELETED' limit 50 loop
     perform private.phase9_scrub(w,id0);
   end loop;
   if not exists(select from public.comments where workspace_id=w and author_person_id=e) then
     update public.people set profile_data_status='DELETED' where workspace_id=w and id=e;
   end if;
 elsif k='video' then
   select youtube_video_id into code from public.campaign_videos where id=e and workspace_id=w for update;
   for id0 in select id from public.comments where workspace_id=w and youtube_video_id=code limit 50 loop
     perform private.phase9_scrub(w,id0);
   end loop;
   if not exists(select from public.comments where workspace_id=w and youtube_video_id=code) then
     update public.campaign_videos set source_data_status='DELETED' where id=e and workspace_id=w;
   else
     update public.campaign_videos set source_data_status='UNAVAILABLE',deactivated_at=now() where id=e and workspace_id=w;
   end if;
 elsif k='message' then
   delete from public.notifications where workspace_id=w and youtube_comment_id in(select youtube_comment_id from public.conversation_messages where workspace_id=w and id=e);
   delete from public.conversation_messages where workspace_id=w and id=e;
 elsif k='connection' then
   update public.youtube_connections set encrypted_refresh_token=null,encryption_key_version=null,access_token_expires_at=null,granted_scopes='{}',
    channel_title=null,channel_avatar_url=null,youtube_channel_id='removed-'||id,credential_revision=gen_random_uuid(),
    connection_status=case when connection_status='REVOKED' then 'REVOKED' else 'INACTIVE' end where workspace_id=w and id=e;
   delete from private.youtube_oauth_states where workspace_id=w;
 elsif k='notice' then delete from public.notifications where workspace_id=w and id=e;
 elsif k='draft' then delete from public.message_drafts where workspace_id=w and id=e;
 elsif k='cache' then delete from public.translation_records where workspace_id=w and id=e;
 end if;
 if k in ('draft','message') then
   delete from private.translation_jobs where workspace_id=w and source_entity_id=e;
   delete from public.translation_records where workspace_id=w and source_entity_id=e;
 end if;
end $$;

create function private.phase9_sweep(w uuid) returns integer language plpgsql security definer set search_path='' as $$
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
   (forced or x.fetched<=now()-interval '30 days' or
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
    if forced or d.fetched<=now()-interval '30 days' then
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
      if found then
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

create function private.phase9_tick() returns void language plpgsql security definer set search_path='' as $$
declare item record;
begin
 for item in select distinct x.w from private.phase9_deadlines x where x.fetched<=now()-interval '29 days' or private.restricted(x.w)
 union select workspace_id from public.deletion_requests where status='PENDING' and request_scope in ('WORKSPACE','YOUTUBE') limit 50 loop
   begin perform private.phase9_sweep(item.w); exception when others then perform private.yt_audit(item.w,null,'retention.failed',jsonb_build_object('code',sqlstate),gen_random_uuid());end;
 end loop;
 delete from private.youtube_oauth_states where state_hash in(select state_hash from private.youtube_oauth_states where expires_at<=now() limit 100);
 update public.quota_reservations set state='EXPIRED',released_units=reserved_units-consumed_units,release_reason='LEASE_EXPIRED'
 where id in(select id from public.quota_reservations where state='RESERVED' and expires_at<=now() order by expires_at limit 100 for update skip locked);
 delete from public.retention_jobs where id in(select id from public.retention_jobs where status not in ('RUNNING','RETRY','QUEUED') and created_at<now()-interval '30 days' limit 100);
end $$;

create function public.phase9_refresh(p_ticket uuid,p_action text,p_data jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.retention_jobs; conn public.youtube_connections; src public.campaign_videos; base timestamptz; ok boolean:=false;
begin
 select * into j from public.retention_jobs where ticket=p_ticket and status='RUNNING' and lease_until>clock_timestamp() for update;
 if not found then return null; end if;
 select * into conn from public.youtube_connections where workspace_id=j.workspace_id and connection_status='CONNECTED';
 select fetched into base from private.phase9_deadlines where w=j.workspace_id and entity=j.source_entity_id and kind=j.source_entity_type;
 if j.source_entity_type='connection' and conn.id=j.source_entity_id and p_action='verified' and base>(j.outcome_metadata->>'baseline')::timestamptz then
   update public.retention_jobs set status='SUCCEEDED',ticket=null,lease_until=null where id=j.id;return 'true';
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
revoke all on function public.phase9_refresh(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.phase9_refresh(uuid,text,jsonb) to service_role;

-- Safe operational metrics. No comment text, names, model payloads or raw audit metadata.
create view private.phase9_queue as
select workspace_id w,'phase2b-dev-scan-recovery' worker,'Scans' kind,status state,created_at entered,lease_expires_at expires from public.scan_jobs
union all select workspace_id,'phase8-dev-engagement','Publishing',publishing_status,created_at,lease_until from public.reply_jobs
union all select workspace_id,'phase8-dev-engagement','Monitoring',status,created_at,lease_expires_at from public.monitor_jobs
union all select workspace_id,'phase6-ai','AI',state,created_at,case when state='PROCESSING' then due end from private.ai_jobs
union all select workspace_id,'phase7-translation','Translation',state,created_at,lease_expires_at from private.translation_jobs
union all select workspace_id,'phase9-retention','Retention',status,created_at,lease_until from public.retention_jobs;

create function public.phase9(p_workspace uuid,p_action text default 'status',p_data jsonb default '{}')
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
   if rid is null then return '{"state":"Already requested"}';end if;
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
 return '{"state":"Accepted"}';
end $$;
revoke all on function public.phase9(uuid,text,jsonb) from public,anon,service_role;
grant execute on function public.phase9(uuid,text,jsonb) to authenticated;
revoke all on private.phase9_deadlines,private.phase9_queue,private.policy_hold from public,anon,authenticated,service_role;
do $$ declare f regprocedure;begin
 for f in select oid::regprocedure from pg_proc where pronamespace='private'::regnamespace and (proname like 'phase9_%' or proname in ('hold_connected','restricted')) loop
   execute format('revoke all on function %s from public, anon, authenticated, service_role',f);
 end loop;
end $$;

-- This service check is mandatory before scan work enters the live acquisition path.
create function public.phase9_held(p_workspace uuid) returns boolean language sql security definer stable set search_path='' as $$
 select private.restricted(p_workspace) or exists(select from private.policy_hold where workspace_id=p_workspace)
$$;
revoke all on function public.phase9_held(uuid) from public,anon,authenticated;
grant execute on function public.phase9_held(uuid) to service_role;
create function private.policy_evaluation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.manual_score_explanation is not null and public.phase9_held(new.workspace_id) then raise insufficient_privilege;end if;
 return new;
end $$;
revoke all on function private.policy_evaluation() from public,anon,authenticated,service_role;
create trigger block_derived before update of manual_score_explanation on public.campaign_comments
 for each row execute function private.policy_evaluation();

-- New configuration cancels obsolete translation work, including leases already handed out.
create function private.phase9_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update private.translation_jobs set state='CANCELLED',lease=null,lease_expires_at=null,finished_at=now()
 where workspace_id=new.workspace_id and state in ('QUEUED','PROCESSING','RETRY','QUOTA_DEFERRED');
 return new;
end $$;
revoke all on function private.phase9_changed() from public,anon,authenticated,service_role;
create trigger phase9_language_change after update on public.app_settings for each row
 when ((old.translation_provider,old.translation_fallback_provider,old.preferred_language,old.translation_outgoing_enabled)
 is distinct from (new.translation_provider,new.translation_fallback_provider,new.preferred_language,new.translation_outgoing_enabled))
 execute function private.phase9_changed();

-- Safe technical summaries for the maintenance panel.
create function public.phase9_history(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(public.has_workspace_capability(p_workspace,'audit.read'),false) then raise insufficient_privilege;end if;
 return (select coalesce(jsonb_agg(x),'[]') from (
  select source_entity_type,action,status,attempt_count,updated_at from public.retention_jobs
  where workspace_id=p_workspace order by updated_at desc limit 8)x);
end $$;
revoke all on function public.phase9_history(uuid) from public,anon,service_role;
grant execute on function public.phase9_history(uuid) to authenticated;
-- Existing immutable audit events are not rewritten. Minimize new event metadata at ingress.
create function private.phase9_minimize() returns trigger language plpgsql set search_path='' as $$
begin
 new.metadata:=new.metadata-array['channel_id','channelId','video','videoId','video_id','comment','text','body','title','email','channel','youtube_comment_id','youtube_video_id'];
 return new;
end $$;
revoke all on function private.phase9_minimize() from public,anon,authenticated,service_role;
create trigger audit_minimize before insert on public.audit_logs for each row execute function private.phase9_minimize();

-- Remove obsolete authorization state and prevent newly supplied credentials from bypassing retirement.
create trigger phase9_no_oauth before insert on private.youtube_oauth_states for each row execute function private.phase9_gate();
create trigger phase9_no_reconnect before update of connection_status on public.youtube_connections for each row when(new.connection_status='CONNECTED') execute function private.phase9_gate();

-- Every issued request checks outstanding consent. Never convert an unknown result into a refund.
do $$ declare body text;
begin
 body:=pg_get_functiondef('public.phase7_worker(uuid,text,jsonb)'::regprocedure);
 if strpos(body,'if not s.translation_enabled or s.translation_pause then')=0 then raise exception 'Unknown worker';end if;
 execute replace(body,'if not s.translation_enabled or s.translation_pause then','if private.restricted(j.workspace_id) or not s.translation_enabled or s.translation_pause then');
end $$;

-- Freeze unused internal allocations on the existing project lock, including cross-workspace holds.
create function private.phase9_allocation() returns trigger language plpgsql security definer set search_path='' as $$
declare capacity int;
begin
 perform 1 from public.quota_projects where id=new.quota_project_id and active for update;
 if not found then raise invalid_parameter_value;end if;
 select least(q.planning_budget,b.configured_limit) into strict capacity from public.quota_buckets b join public.quota_projects q on q.id=b.quota_project_id
 where b.id=new.quota_bucket_id and q.id=new.quota_project_id and b.bucket_key='general';
 if new.active and new.allocated_units+(select coalesce(sum(allocated_units),0) from public.quota_allocations
 where quota_bucket_id=new.quota_bucket_id and id<>new.id and active and tstzrange(effective_from,effective_to) && tstzrange(new.effective_from,new.effective_to))>capacity
 then raise invalid_parameter_value;end if;
 return new;
end $$;
revoke all on function private.phase9_allocation() from public,anon,authenticated,service_role;
create trigger allocation_ceiling before insert or update on public.quota_allocations for each row when(new.active) execute function private.phase9_allocation();
