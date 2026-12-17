begin;

alter table public.campaigns add column paused_at timestamptz, add column stopped_at timestamptz,
  add constraint campaign_interval check (scan_mode <> 'CONTINUOUS' or
    (monitoring_interval_minutes is not null and monitoring_interval_minutes between 15 and 10080)),
  add unique(id,workspace_id);
alter table public.campaign_videos add column deactivated_at timestamptz,
  add foreign key(campaign_id,workspace_id) references public.campaigns(id,workspace_id),
  add unique(id,campaign_id,workspace_id);
alter table public.scan_jobs add foreign key(campaign_video_id,campaign_id,workspace_id)
  references public.campaign_videos(id,campaign_id,workspace_id);
create index campaign_due_videos on public.campaign_videos(next_scan_at,campaign_id)
  where campaign_id is not null and deactivated_at is null;
insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,refresh_within,delete_within,effective_from)
select field,'YouTube video snippet','phase3-v1','REFRESH',interval '29 days',interval '30 days',now()
from unnest(array['campaign_videos.video_channel_title','campaign_videos.thumbnail_url']) field;

-- Active workspace/video uniqueness also covers internal scans and other campaigns.
-- A conflict leaves the due timestamp intact so a subsequent tick can retry.
create function private.campaign_enqueue(c public.campaigns, kind text, actor uuid, request_id uuid)
returns void language plpgsql set search_path='' as $$
declare v public.campaign_videos; job uuid;
begin
  for v in select * from public.campaign_videos where campaign_id=c.id and deactivated_at is null
    and next_scan_at<=now() and current_scan_job_id is null order by next_scan_at,id for update
  loop
    insert into public.scan_jobs(workspace_id,campaign_id,campaign_video_id,youtube_video_id,
      requested_by,scan_mode,page_limit,correlation_id,idempotency_key,job_type,checkpoint)
    values(c.workspace_id,c.id,v.id,v.youtube_video_id,actor,c.scan_mode,coalesce(c.max_pages_per_scan,2),
      request_id,request_id::text||':'||v.id,case when v.last_scan_at is null then 'INITIAL_SCAN' else kind end,
      case when kind='RESUME' and v.cursor_saved_at>now()-interval '15 minutes' then v.scan_cursor else '{}'::jsonb end)
    on conflict do nothing returning id into job;
    if job is not null then
      update public.campaign_videos set current_scan_job_id=job,scan_status='QUEUED',next_scan_at=null where id=v.id;
      insert into public.scan_job_events(workspace_id,scan_job_id,event_type) values(c.workspace_id,job,'QUEUED');
    end if;
  end loop;
end $$;

-- The worker already writes its result and releases its reservation atomically.
-- Set the next due time as part of that same video update.
create function private.campaign_video_result() returns trigger language plpgsql set search_path='' as $$
declare c public.campaigns;
begin
  if old.current_scan_job_id is not null and new.current_scan_job_id is null then
    select * into c from public.campaigns where id=new.campaign_id;
    if c.status='ACTIVE' and c.scan_mode='CONTINUOUS' and new.deactivated_at is null then
      new.next_scan_at:=now()+make_interval(mins=>c.monitoring_interval_minutes);
    else new.next_scan_at:=null;
    end if;
  end if;
  return new;
end $$;
create trigger campaign_video_result before update of current_scan_job_id on public.campaign_videos
for each row when (new.campaign_id is not null) execute function private.campaign_video_result();

create function private.campaign_summary(c public.campaigns) returns void language plpgsql set search_path='' as $$
declare done boolean; due timestamptz; attempted timestamptz; succeeded timestamptz;
begin
  select min(next_scan_at) filter(where deactivated_at is null),max(last_scan_at),max(last_successful_scan_at),
    coalesce(bool_and(current_scan_job_id is null and next_scan_at is null and scan_status in
      ('SUCCEEDED','PARTIAL','FAILED','CANCELLED')) filter(where deactivated_at is null),true)
    into due,attempted,succeeded,done from public.campaign_videos where campaign_id=c.id;
  done:=done and c.scan_mode='ONE_TIME' and c.status='ACTIVE';
  update public.campaigns set last_scan_at=attempted,last_successful_scan_at=succeeded,
    next_scan_at=case when c.status='ACTIVE' and c.scan_mode='CONTINUOUS' then due end,
    status=case when done then 'COMPLETED' else status end,
    completed_at=case when done then now() else completed_at end,
    initial_scan_completed=initial_scan_completed or done where id=c.id;
end $$;

create function private.campaign_tick() returns void language plpgsql security definer set search_path='' as $$
declare c public.campaigns;
begin
  for c in select * from public.campaigns where status='ACTIVE' order by id for update skip locked loop
    if exists(select from public.youtube_workload_controls where workspace_id=c.workspace_id and not pause_all and not pause_scanning) then
      perform private.campaign_enqueue(c,'RECURRING_SCAN',c.created_by,gen_random_uuid());
    end if;
    perform private.campaign_summary(c);
  end loop;
end $$;
select cron.schedule('phase2b-dev-scan-recovery','* * * * *','select private.campaign_tick(); select private.scan_tick()');

create function public.phase3_action(p_workspace uuid,p_actor uuid,p_correlation uuid,p_campaign uuid,p_action text,p_input jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare c public.campaigns; v public.campaign_videos; interval_mins integer; j public.scan_jobs;
begin
  perform private.yt_actor(p_workspace,p_actor,array['owner','admin']);
  if p_action='create' then
    insert into public.campaigns(id,workspace_id,created_by,name,description,scan_mode,monitoring_interval_minutes)
      values(p_campaign,p_workspace,p_actor,trim(p_input->>'name'),nullif(trim(p_input->>'description'),''),
        p_input->>'mode',(p_input->>'interval')::integer) on conflict(id) do nothing;
    if not found then
      if exists(select from public.campaigns where id=p_campaign and workspace_id=p_workspace and created_by=p_actor)
        then return p_campaign; end if;
      raise exception using errcode='42501';
    end if;
  end if;
  select * into c from public.campaigns where id=p_campaign and workspace_id=p_workspace for update;
  if not found then raise exception using errcode='42501'; end if;
  -- Match the worker's job-before-video lock order during control changes.
  perform 1 from public.scan_jobs where campaign_id=c.id and status in
    ('QUEUED','DEFERRED','PAUSED','LEASED','RUNNING') order by id for update;
  if exists(select from public.audit_logs where workspace_id=p_workspace and actor_user_id=p_actor and
    target_id=c.id and correlation_id=p_correlation and action='campaign.'||p_action) then return c.id; end if;
  if p_action='edit' then
    interval_mins:=(p_input->>'interval')::integer;
    update public.campaigns set name=trim(p_input->>'name'),description=nullif(trim(p_input->>'description'),''),
      monitoring_interval_minutes=interval_mins where id=c.id;
    if interval_mins is distinct from c.monitoring_interval_minutes then
      update public.campaign_videos set next_scan_at=greatest(now(),last_scan_at+make_interval(mins=>interval_mins))
        where campaign_id=c.id and deactivated_at is null and current_scan_job_id is null and c.status='ACTIVE' and last_scan_at is not null;
      insert into public.audit_logs(workspace_id,actor_user_id,action,target_type,target_id,correlation_id)
        values(p_workspace,p_actor,'campaign.schedule_changed','campaign',c.id,p_correlation);
    end if;
  elsif p_action='add' then
    insert into public.campaign_videos(workspace_id,campaign_id,youtube_video_id,video_url,video_title,video_channel_id,published_at,
      video_channel_title,thumbnail_url,source_data_fetched_at,source_data_last_refreshed_at,source_data_status,next_scan_at)
    values(p_workspace,c.id,p_input->>'video','https://www.youtube.com/watch?v='||(p_input->>'video'),p_input->>'title',
      p_input->>'channel',(p_input->>'published')::timestamptz,p_input->>'channelTitle',p_input->>'thumbnail',
      now(),now(),'AVAILABLE',case when c.status='ACTIVE' then now() end);
  elsif p_action='remove' then
    update public.campaign_videos set deactivated_at=now(),next_scan_at=null where campaign_id=c.id and id=(p_input->>'id')::uuid and deactivated_at is null returning * into v;
    if not found then raise exception using errcode='22023'; end if;
  elsif p_action in ('start','resume','scanNow') then
    if p_action in ('start','resume') and c.status='ACTIVE' then return c.id; end if;
    if not ((p_action='start' and c.status='DRAFT') or (p_action='resume' and c.status='PAUSED') or
      (p_action='scanNow' and c.status in ('ACTIVE','COMPLETED'))) then raise exception using errcode='22023'; end if;
    if not exists(select from public.campaign_videos where campaign_id=c.id and deactivated_at is null) then
      raise exception using errcode='P0001',message='NO_VIDEOS'; end if;
    if not exists(select from public.youtube_connections where workspace_id=p_workspace and connection_status='CONNECTED') then
      raise exception using errcode='P0001',message='REAUTHORIZATION_REQUIRED'; end if;
    if not exists(select from public.youtube_workload_controls where workspace_id=p_workspace and not pause_all and not pause_scanning) then
      raise exception using errcode='P0001',message='WORKLOAD_PAUSED'; end if;
    update public.campaigns set status='ACTIVE',started_at=coalesce(started_at,now()),paused_at=null,completed_at=null,
      monitoring_enabled=scan_mode='CONTINUOUS',monitoring_status=case when scan_mode='CONTINUOUS' then 'ACTIVE' else 'DISABLED' end where id=c.id;
    update public.campaign_videos set next_scan_at=case when p_action='resume' and scan_status<>'PAUSED' and c.scan_mode='CONTINUOUS' and last_scan_at is not null
      then greatest(now(),last_scan_at+make_interval(mins=>c.monitoring_interval_minutes)) else now() end
      where campaign_id=c.id and deactivated_at is null and current_scan_job_id is null
      and (p_action<>'resume' or c.scan_mode='CONTINUOUS' or scan_status in ('PENDING','PAUSED','CANCELLED'));
  elsif p_action in ('pause','stop') then
    if (p_action='pause' and c.status='PAUSED') or (p_action='stop' and c.status='STOPPED') then return c.id; end if;
    if p_action='pause' and c.status<>'ACTIVE' then raise exception using errcode='22023'; end if;
    update public.campaigns set status=case when p_action='pause' then 'PAUSED' else 'STOPPED' end,
      monitoring_enabled=false,monitoring_status=case when p_action='pause' then 'PAUSED' else 'STOPPED' end,
      paused_at=case when p_action='pause' then now() else paused_at end,stopped_at=case when p_action='stop' then now() end where id=c.id;
    update public.campaign_videos set next_scan_at=null where campaign_id=c.id;
  elsif p_action<>'create' then raise exception using errcode='22023'; end if;
  if p_action in ('pause','stop','remove') then
    for j in select * from public.scan_jobs where campaign_id=c.id and (p_action<>'remove' or campaign_video_id=v.id)
      and status in ('QUEUED','DEFERRED','PAUSED','LEASED','RUNNING') order by id for update loop
      -- Fence the lease. A late provider result cannot write another page.
      perform private.scan_release(j.reservation_id,'RELEASED','CAMPAIGN_CONTROL');
      update public.scan_jobs set status='CANCELLED', last_error_code='CAMPAIGN_CONTROL',
        lease_owner=null,lease_expires_at=null,finished_at=now() where id=j.id;
      update public.campaign_videos set scan_status=case when p_action='pause' then 'PAUSED' else 'CANCELLED' end,
        scan_lease_expires_at=null,current_scan_job_id=null where id=j.campaign_video_id;
      insert into public.scan_job_events(workspace_id,scan_job_id,event_type) values(p_workspace,j.id,case when p_action='pause' then 'PAUSED' else 'CANCELLED' end);
    end loop;
  end if;
  select * into c from public.campaigns where id=p_campaign;
  if c.status='ACTIVE' and p_action in ('start','resume','scanNow','add') then
    perform private.campaign_enqueue(c,case p_action when 'scanNow' then 'SCAN_NOW' when 'resume' then 'RESUME' else 'INITIAL_SCAN' end,p_actor,p_correlation);
  end if;
  perform private.campaign_summary(c);
  insert into public.audit_logs(workspace_id,actor_user_id,action,target_type,target_id,correlation_id)
    values(p_workspace,p_actor,'campaign.'||p_action,'campaign',c.id,p_correlation);
  return c.id;
end $$;
revoke all on function public.phase3_action(uuid,uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.phase3_action(uuid,uuid,uuid,uuid,text,jsonb) to service_role;
revoke all on all functions in schema private from public,anon,authenticated;
-- Single validation calls charge at admission. Scan jobs continue to reserve pages.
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
  perform private.yt_actor(p_workspace, p_actor, case when p_purpose='VIDEO_VALIDATION' and p_method='videos.list' then array['owner','admin'] else array['owner'] end);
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
    or (p_purpose in ('SCAN','VIDEO_VALIDATION') and coalesce(c.pause_scanning,true))
    or (p_purpose = 'MONITOR' and coalesce(c.pause_monitoring,true))
    or (p_purpose = 'PUBLISH' and coalesce(c.pause_publishing,true)) then
    v_reason := 'WORKLOAD_PAUSED';
  elsif p_method = 'channels.list' and p_purpose = 'CONNECTION_VERIFY' and c.connection_revision is distinct from p_revision then
    v_reason := 'CONNECTION_CHANGED';
  elsif (p_purpose='VIDEO_VALIDATION' or (p_method = 'channels.list' and p_purpose = 'IDENTITY_CHECK')) and not exists (select 1 from public.youtube_connections
    where workspace_id = p_workspace and credential_revision = p_revision and connection_status = 'CONNECTED') then
    v_reason := 'CONNECTION_CHANGED';
  elsif p_preflight_error is not null then
    v_reason := p_preflight_error;
  else
    select estimated into v_used from private.yt_meter(p.id,b.bucket_key,w.starts);
    if p_purpose='VIDEO_VALIDATION' then
      select v_used+coalesce(sum(allocated_units),0) into v_used from public.quota_allocations
        where quota_project_id=p.id and quota_bucket_id=b.id and active and effective_from<=now() and coalesce(effective_to,'infinity')>now();
    end if;
    v_charge := case when b.limit_model = 'UNITS' then m.estimated_units else m.call_count_units end;
    v_limit := case when b.bucket_key = 'general' then least(b.configured_limit,p.planning_budget) else b.configured_limit end;
    if v_used + v_charge > v_limit or private.yt_provider_quota_stopped(p.id,b.bucket_key,w.starts) then
      v_decision := 'DEFER_UNTIL_RESET';
      v_reason := case when b.bucket_key = 'general' then 'DAILY_LIMIT_REACHED' else 'BUCKET_LIMIT_REACHED' end;
      v_charge := 0;
    elsif not ((p_method='videos.list' and p_purpose='VIDEO_VALIDATION') or (p_method='channels.list' and p_purpose in ('CONNECTION_VERIFY','IDENTITY_CHECK'))) then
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
commit;
