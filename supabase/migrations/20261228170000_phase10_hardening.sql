-- Small shared development tables. Abort instead of waiting behind a busy worker.
set local lock_timeout='2s';
create index retention_history_workspace on public.retention_jobs(workspace_id,updated_at desc);
create index comment_expiry on public.comments((coalesce(source_data_last_refreshed_at,source_data_fetched_at,created_at)),workspace_id) where source_data_status<>'DELETED';
create index notice_expiry on public.notifications(created_at,workspace_id);
revoke execute on function private.ai_cancel(),private.ai_discovery(),private.ai_gate(),private.ai_tick(),
private.auto_enqueue_prospect_translation(),private.detect_comment_language_on_insert(),
private.invalidate_comment_translations(),private.invalidate_message_translations(),
private.maybe_enqueue_translation(uuid,text,uuid,text,text,text,uuid),
private.translation_audit(uuid,uuid,text,text,uuid,jsonb),private.translation_cancel_on_pause()
from public,anon,authenticated;

-- Preserve the original RPC signatures and permissions. Fail closed on unexpected definitions.
do $patch$
declare body text; anchor text;
begin
 body:=pg_get_functiondef('private.evaluate_campaign_comment(public.campaign_comments,public.campaigns)'::regprocedure);
 anchor:='if campaign.keyword_profile_version_id is null then return;';
 if strpos(body,anchor)=0 then raise exception 'Unexpected evaluation function';end if;
 body:=replace(body,'exception when others then','exception when insufficient_privilege then raise; when others then');
 execute replace(body,anchor,'if public.phase9_held(campaign.workspace_id) then raise insufficient_privilege; end if; '||anchor);
 body:=pg_get_functiondef('public.prospect_page(uuid,text,uuid,uuid,uuid,text,text,integer)'::regprocedure);
 anchor:='if p_offset is null or p_offset<0 then';
 if strpos(body,anchor)=0 then raise exception 'Unexpected paging';end if;
 execute replace(body,anchor,'if length(p_search)>120 or length(p_filter)>60 then raise invalid_parameter_value;end if; '||anchor);
 body:=pg_get_functiondef('public.phase9(uuid,text,jsonb)'::regprocedure);
 anchor:=$a$'Refresh due',count(*)$a$;
 if strpos(body,anchor)=0 then raise exception 'Unexpected maintenance metrics';end if;
 execute replace(body,anchor,$a$
 'Oldest overdue (minutes)',coalesce(max(case when isfinite(fetched) then greatest(0,ceil(extract(epoch from (now()-fetched-interval '30 days'))/60)) end),0),
 'Cleanup due',count(*) filter(where fetched<=now()-interval '29 days 23 hours'),
 'Open deletion requests',(select count(*) from public.deletion_requests where workspace_id=p_workspace and status in ('PENDING','REVIEW','RUNNING')),
 'Refresh failures (24h)',(select count(*) from public.retention_jobs where workspace_id=p_workspace and action='REFRESH' and status='FAILED' and updated_at>now()-interval '24 hours'),
 'Cleanup failures (24h)',(select count(*) from public.retention_jobs where workspace_id=p_workspace and action='REDACT' and status='FAILED' and updated_at>now()-interval '24 hours'),
 'Last retention run (ms)',coalesce((select coalesce(ceil(extract(epoch from (r.end_time-r.start_time))*1000),0) from cron.job_run_details r join cron.job j using(jobid) where j.jobname='phase9-retention' and r.end_time is not null order by r.start_time desc limit 1),0),
 'Refresh due',count(*)$a$);
 -- Leave room for healthy work after a failed redaction. Keep every failed record due.
 body:=pg_get_functiondef('private.phase9_sweep(uuid)'::regprocedure);
 anchor:='order by x.fetched limit 30';
 if strpos(body,anchor)=0 then raise exception 'Unexpected retention sweep';end if;
 execute replace(body,anchor,$q$order by exists(select from public.retention_jobs bad
   where bad.workspace_id=x.w and bad.source_entity_id=x.entity and bad.status='FAILED'
   and bad.action='REDACT' and bad.created_at>now()-interval '15 minutes'),x.fetched,x.entity limit 30$q$);
 body:=pg_get_functiondef('public.phase9_refresh(uuid,text,jsonb)'::regprocedure);
 anchor:=$q$scheduled_for=now()+interval '1 hour'$q$;
 if strpos(body,anchor)=0 then raise exception 'Unexpected refresh retry';end if;
 execute replace(body,anchor,anchor||$q$+random()*interval '5 minutes'$q$);
end $patch$;

-- Rotate workspaces including repeated failures. Within each workspace remove the oldest data first.
create table private.retention_turn(workspace_id uuid primary key references public.workspaces on delete cascade,attempted_at timestamptz not null);
revoke all on private.retention_turn from public,anon,authenticated,service_role;
create or replace function private.phase9_tick() returns void language plpgsql security definer set search_path='' as $$
declare item record;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('phase10-retention',10)) then return; end if;
 for item in
 with due as (
 select x.w,min(x.fetched) oldest from private.phase9_deadlines x
 where private.restricted(x.w) or x.fetched<=now()-interval '29 days 23 hours' or (x.renewable and x.fetched<=now()-interval '29 days') group by x.w
 union all select workspace_id,lease_until from public.retention_jobs where status='RUNNING' and lease_until<=now()
 union all select workspace_id,'-infinity'::timestamptz from public.deletion_requests where status in ('PENDING','RUNNING') and request_scope in ('WORKSPACE','YOUTUBE')
 )
 select d.w from due d left join private.retention_turn t on t.workspace_id=d.w
 group by d.w,t.attempted_at order by t.attempted_at nulls first,min(d.oldest),d.w limit 50 loop
   insert into private.retention_turn values(item.w,clock_timestamp())
   on conflict(workspace_id) do update set attempted_at=excluded.attempted_at;
   begin perform private.phase9_sweep(item.w); exception when others then perform private.yt_audit(item.w,null,'retention.failed',jsonb_build_object('code',sqlstate),gen_random_uuid());end;
 end loop;
 delete from private.youtube_oauth_states where state_hash in(select state_hash from private.youtube_oauth_states where expires_at<=now() limit 100);
 update public.quota_reservations set state='EXPIRED',released_units=reserved_units-consumed_units,release_reason='LEASE_EXPIRED'
 where id in(select id from public.quota_reservations where state='RESERVED' and expires_at<=now() order by expires_at limit 100 for update skip locked);
 delete from public.retention_jobs where id in(select id from public.retention_jobs where status not in ('RUNNING','RETRY','QUEUED') and created_at<now()-interval '30 days' limit 100);
end $$;
