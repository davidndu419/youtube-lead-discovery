begin;

alter table public.campaign_videos alter column campaign_id drop not null,
  add column newest_comment_at timestamptz,
  add column cursor_saved_at timestamptz,
  add column scan_cursor jsonb not null default '{}',
  add unique (id,workspace_id,youtube_video_id);
create unique index scan_operator_video on public.campaign_videos(workspace_id,youtube_video_id) where campaign_id is null;
alter table public.scan_jobs alter column campaign_id drop not null,
  add column youtube_video_id text,
  add column requested_by uuid references auth.users(id) on delete set null,
  add column scan_mode text not null default 'ONE_TIME' check(scan_mode in ('ONE_TIME','CONTINUOUS')),
  add column page_limit int not null default 2 check(page_limit between 1 and 10),
  add column correlation_id uuid not null default gen_random_uuid(),
  add column reservation_id uuid references public.quota_reservations(id),
  add column failures int not null default 0,
  drop constraint scan_jobs_status_check,
  add check(status in ('QUEUED','LEASED','RUNNING','PAUSED','DEFERRED','SUCCEEDED','PARTIAL','FAILED','CANCELLED'));
update public.scan_jobs j set youtube_video_id=v.youtube_video_id from public.campaign_videos v where v.id=j.campaign_video_id;
alter table public.scan_jobs alter column youtube_video_id set not null,
  add foreign key(campaign_video_id,workspace_id,youtube_video_id) references public.campaign_videos(id,workspace_id,youtube_video_id),
  add unique(id,workspace_id);
create unique index scan_workspace_active_video on public.scan_jobs(workspace_id,youtube_video_id)
  where status in ('QUEUED','LEASED','RUNNING','PAUSED','DEFERRED');
alter table public.scan_job_events add foreign key(scan_job_id,workspace_id) references public.scan_jobs(id,workspace_id);
alter table public.quota_reservations add column purpose text not null default 'SCAN',
  add column release_reason text, add column correlation_id uuid not null default gen_random_uuid(),
  add check(state in ('PENDING','ACTIVE','RESERVED','CONSUMED','RELEASED','EXPIRED','CANCELLED','RECONCILED')),
  add foreign key(job_id,workspace_id) references public.scan_jobs(id,workspace_id),
  add foreign key(quota_bucket_id,quota_project_id) references public.quota_buckets(id,quota_project_id);

-- Count live holds in the same meter used by the existing gateway and banner.
-- The recorded column remains immutable ledger usage only.
alter function private.yt_meter(uuid,text,timestamptz) rename to yt_usage;
create function private.yt_holds(p_project uuid,p_bucket text) returns bigint language sql stable set search_path='' as $$
  select coalesce(sum(r.reserved_units-r.consumed_units-r.released_units),0)::bigint
  from public.quota_reservations r join public.quota_buckets b on b.id=r.quota_bucket_id
  where r.quota_project_id=p_project and b.bucket_key=p_bucket and r.state in ('ACTIVE','RESERVED') and r.expires_at>now()
$$;
create function private.yt_meter(p_project uuid,p_bucket text,p_start timestamptz)
returns table(recorded bigint,estimated bigint) language sql stable set search_path='' as $$
  select u.recorded,u.estimated + private.yt_holds(p_project,p_bucket) from private.yt_usage(p_project,p_bucket,p_start) u
$$;

insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,refresh_within,delete_within,effective_from)
select field,'YouTube Developer Policies III.E.4 / specification section 17','phase2b-v1','REFRESH',interval '29 days',interval '30 days',now()
from unnest(array[
'comments.youtube_comment_id','comments.youtube_thread_id','comments.parent_youtube_comment_id','comments.youtube_video_id',
'comments.author_channel_id','comments.author_display_name','comments.text_original','comments.published_at','comments.updated_at_youtube','comments.like_count',
'campaign_videos.youtube_video_id','campaign_videos.video_url','campaign_videos.video_title','campaign_videos.video_channel_id','campaign_videos.published_at',
'campaign_videos.last_observed_comment_id','campaign_videos.newest_comment_at','scan_jobs.youtube_video_id'
]) field;
insert into public.retention_policies(source_data_type,policy_basis,policy_version,action,delete_within,effective_from)
select field,'Ephemeral pagination and thread identifiers','phase2b-v1','DELETE',interval '30 days',now()
from unnest(array['campaign_videos.scan_cursor','campaign_videos.next_page_token','scan_jobs.checkpoint','scan_jobs.next_page_token']) field;

create function public.phase2b_queue(p_workspace uuid,p_actor uuid,p_video text,p_mode text,p_pages int,p_correlation uuid,p_resume boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare job uuid; v public.campaign_videos;
begin
  perform private.yt_actor(p_workspace,p_actor,array['owner','admin']);
  if p_video !~ '^[A-Za-z0-9_-]{11}$' or p_mode not in ('ONE_TIME','CONTINUOUS') or p_pages not between 1 and 10 then
    raise exception using errcode='22023',message='Invalid scan input'; end if;
  select id into job from public.scan_jobs where workspace_id=p_workspace and
    (idempotency_key=p_correlation::text or (youtube_video_id=p_video and status in ('QUEUED','LEASED','RUNNING','PAUSED','DEFERRED')))
    order by created_at desc limit 1;
  if found then return job; end if;
  insert into public.campaign_videos(workspace_id,youtube_video_id,video_url) values(p_workspace,p_video,'https://www.youtube.com/watch?v='||p_video)
    on conflict(workspace_id,youtube_video_id) where campaign_id is null do nothing;
  select * into strict v from public.campaign_videos where workspace_id=p_workspace and youtube_video_id=p_video and campaign_id is null for update;
  insert into public.scan_jobs(workspace_id,campaign_video_id,youtube_video_id,requested_by,scan_mode,page_limit,correlation_id,idempotency_key,job_type,checkpoint)
    values(p_workspace,v.id,p_video,p_actor,p_mode,p_pages,p_correlation,p_correlation::text,
      case when v.initial_scan_completed then 'RECURRING_SCAN' else 'INITIAL_SCAN' end,
      case when p_resume and v.cursor_saved_at>now()-interval '15 minutes' then v.scan_cursor else '{}'::jsonb end)
    returning id into job;
  update public.campaign_videos set current_scan_job_id=job,scan_status='QUEUED' where id=v.id;
  insert into public.scan_job_events(workspace_id,scan_job_id,event_type) values(p_workspace,job,'QUEUED');
  return job;
end $$;

create function private.scan_release(p_id uuid,p_state text,p_reason text) returns void language sql set search_path='' as $$
  update public.quota_reservations set state=p_state,released_units=reserved_units-consumed_units,release_reason=p_reason
    where id=p_id and state='RESERVED'
$$;
create function private.scan_lease(p_job uuid,p_owner uuid) returns public.scan_jobs language plpgsql set search_path='' as $$
declare j public.scan_jobs;
begin
  select * into j from public.scan_jobs where id=p_job and lease_owner=p_owner::text and lease_expires_at>clock_timestamp()
    and status in ('LEASED','RUNNING') for update;
  if not found then raise exception using errcode='55000',message='Scan lease expired'; end if;
  return j;
end $$;

create function public.phase2b_claim(p_job uuid,p_workspace uuid,p_owner uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.scan_jobs;
begin
  select * into j from public.scan_jobs where id=p_job and workspace_id=p_workspace and
    ((status in ('QUEUED','DEFERRED') and scheduled_for<=now()) or (status in ('LEASED','RUNNING') and lease_expires_at<=now()))
    for update skip locked;
  if not found then return null; end if;
  perform private.scan_release(j.reservation_id,'EXPIRED','LEASE_EXPIRED');
  if j.status in ('LEASED','RUNNING') then
    update public.scan_jobs set failures=failures+1 where id=j.id returning * into j;
    if j.failures>=j.max_attempts then
      perform private.scan_end(j,case when j.pages_completed>0 then 'PARTIAL' else 'FAILED' end,'LEASE_EXPIRED',null);
      return null;
    end if;
  end if;
  update public.scan_jobs set status='LEASED',attempt_count=attempt_count+1,started_at=coalesce(started_at,now()),
    checkpoint=case when exists(select from public.campaign_videos where id=j.campaign_video_id and cursor_saved_at>now()-interval '15 minutes')
      then checkpoint else '{}'::jsonb end,
    lease_owner=p_owner::text,lease_expires_at=now()+interval '90 seconds',reservation_id=null
    where id=j.id returning * into j;
  update public.campaign_videos set last_scan_at=now(),scan_status='LEASED',scan_lease_expires_at=j.lease_expires_at where id=j.campaign_video_id;
  insert into public.scan_job_events(workspace_id,scan_job_id,event_type) values(j.workspace_id,j.id,'LEASED');
  return to_jsonb(j);
end $$;

create function public.phase2b_reserve(p_job uuid,p_owner uuid,p_project text) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.scan_jobs; p public.quota_projects; b public.quota_buckets; w record; c public.youtube_workload_controls;
  need int; cost_count int; used bigint; rid uuid; reason text; protected bigint;
begin
  j:=private.scan_lease(p_job,p_owner);
  select * into p from public.quota_projects where active and project_identifier=p_project for update;
  select * into w from private.yt_window(clock_timestamp());
  select * into b from public.quota_buckets where quota_project_id=p.id and bucket_key='general' and effective_from<=now()
    and coalesce(effective_to,'infinity')>now() order by version desc limit 1;
  select * into c from public.youtube_workload_controls where workspace_id=j.workspace_id;
  update public.quota_reservations set state='EXPIRED',released_units=reserved_units-consumed_units,release_reason='LEASE_EXPIRED'
    where quota_project_id=p.id and state='RESERVED' and expires_at<=now();
  if exists(select from public.quota_reservations where id=j.reservation_id and state='RESERVED') then
    return jsonb_build_object('id',j.reservation_id); end if;
  select count(*),sum(case when method_name='videos.list' then estimated_units else 0 end)+
    greatest(0,j.page_limit-j.pages_completed)*max(estimated_units) filter(where method_name<>'videos.list')
    into cost_count,need from (select distinct on(method_name) method_name,estimated_units from public.quota_method_costs
    where quota_bucket_id=b.id and effective_from<=now() and coalesce(effective_to,'infinity')>now()
    and method_name in ('videos.list','commentThreads.list','comments.list') order by method_name,version desc) costs;
  select estimated into used from private.yt_meter(p.id,'general',w.starts);
  select coalesce(sum(allocated_units),0) into protected from public.quota_allocations where quota_project_id=p.id and quota_bucket_id=b.id
    and active and effective_from<=now() and coalesce(effective_to,'infinity')>now();
  if not exists(select from public.workspace_members where workspace_id=j.workspace_id and user_id=j.requested_by and role in ('owner','admin')) then reason:='YOUTUBE_UNAUTHORIZED';
  elsif cost_count<>3 or b.limit_model<>'UNITS' or need<=0 then reason:='QUOTA_CONFIGURATION_MISSING';
  elsif coalesce(c.pause_scanning,true) or c.pause_all then reason:='WORKLOAD_PAUSED';
  elsif private.yt_provider_quota_stopped(p.id,'general',w.starts) or used+need+protected>least(b.configured_limit,p.planning_budget) then reason:='DAILY_LIMIT_REACHED';
  end if;
  if reason is not null then return jsonb_build_object('code',reason,'resetsAt',w.resets); end if;
  insert into public.quota_reservations(quota_project_id,quota_bucket_id,workspace_id,job_id,reservation_key,reserved_units,state,expires_at,correlation_id)
  values(p.id,b.id,j.workspace_id,j.id,p_owner::text,need,'RESERVED',least(w.resets,j.lease_expires_at),j.correlation_id) returning id into rid;
  update public.scan_jobs set status='RUNNING',reservation_id=rid,quota_estimate=quota_estimate+need where id=j.id;
  insert into public.scan_job_events(workspace_id,scan_job_id,event_type) values(j.workspace_id,j.id,'RUNNING');
  return jsonb_build_object('id',rid);
end $$;

create function public.phase2b_admit(p_job uuid,p_owner uuid,p_project text,p_method text,p_revision uuid,p_key uuid,p_preflight_error text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.scan_jobs; r public.quota_reservations; p public.quota_projects; b public.quota_buckets; m public.quota_method_costs;
  w record; controls public.youtube_workload_controls; used bigint; reason text; decision text:='BLOCK_REQUEST'; charge int:=0;
  next_call timestamptz; retry_seconds int;
begin
  j:=private.scan_lease(p_job,p_owner);
  select * into p from public.quota_projects where project_identifier=p_project and active for update;
  select * into w from private.yt_window(clock_timestamp());
  select * into r from public.quota_reservations where id=j.reservation_id and job_id=j.id and workspace_id=j.workspace_id
    and quota_project_id=p.id for update;
  select * into b from public.quota_buckets where id=r.quota_bucket_id and effective_from<=now() and coalesce(effective_to,'infinity')>now();
  select * into m from public.quota_method_costs where quota_bucket_id=b.id and method_name=p_method
    and effective_from<=now() and coalesce(effective_to,'infinity')>now() order by version desc limit 1;
  select * into controls from public.youtube_workload_controls where workspace_id=j.workspace_id for share;
  select greatest(max(u.created_at + interval '250 milliseconds') filter(where u.purpose='SCAN'),
    max(o.created_at+make_interval(secs=>coalesce(o.retry_after_seconds,5))) filter(where o.outcome='PROVIDER_RATE_LIMIT'))
    into next_call from public.api_quota_usage u left join public.youtube_quota_outcomes o on o.attempt_id=u.id
    where u.quota_project_id=p.id and u.charged_estimate>0 and u.created_at>now()-interval '25 hours';
  if exists(select from public.api_quota_usage where id=p_key) then raise exception using errcode='55000',message='Attempt already admitted'; end if;
  if p_method not in ('videos.list','commentThreads.list','comments.list') then reason:='METHOD_NOT_ACTIVE';
  elsif m.id is null then reason:='QUOTA_CONFIGURATION_MISSING';
  elsif coalesce(controls.pause_scanning,true) or controls.pause_all then reason:='WORKLOAD_PAUSED';
  elsif p_preflight_error is not null then reason:=p_preflight_error;
  elsif next_call>clock_timestamp() then reason:='PROVIDER_RATE_LIMIT'; retry_seconds:=ceil(extract(epoch from next_call-clock_timestamp()))::int;
  elsif not exists(select from public.youtube_connections where workspace_id=j.workspace_id and credential_revision=p_revision and connection_status='CONNECTED') then reason:='CONNECTION_CHANGED';
  else
    select estimated into used from private.yt_meter(p.id,b.bucket_key,w.starts);
    if r.state<>'RESERVED' or r.expires_at<=clock_timestamp() or m.estimated_units>r.reserved_units-r.consumed_units
      or used>least(p.planning_budget,b.configured_limit) or private.yt_provider_quota_stopped(p.id,b.bucket_key,w.starts) then
      reason:='DAILY_LIMIT_REACHED'; decision:='DEFER_UNTIL_RESET';
    else
      charge:=m.estimated_units; decision:='ALLOW'; reason:='ADMITTED';
      update public.quota_reservations set consumed_units=consumed_units+charge,
        state=case when consumed_units+charge=reserved_units then 'CONSUMED' else 'RESERVED' end,
        expires_at=least(w.resets,now()+interval '90 seconds') where id=r.id;
      update public.scan_jobs set lease_expires_at=now()+interval '90 seconds' where id=j.id;
      update public.campaign_videos set scan_status='RUNNING',scan_lease_expires_at=now()+interval '90 seconds' where id=j.campaign_video_id;
    end if;
  end if;
  insert into public.api_quota_usage(id,quota_project_id,quota_bucket_id,reservation_id,workspace_id,method_name,purpose,cost_version,cost_id,
    estimated_units,reached_google,outcome,idempotency_key,correlation_id,quota_window_start,quota_reset_at,decision,charged_estimate)
  values(p_key,p.id,b.id,r.id,j.workspace_id,p_method,'SCAN',m.version,m.id,coalesce(m.estimated_units,0),
    case when reason<>'ADMITTED' then false end,reason,p_key::text,j.correlation_id,w.starts,w.resets,decision,charge);
  return jsonb_build_object('attemptId',p_key,'decision',decision,'code',reason,'costVersion',m.version,'resetsAt',w.resets,'retryAfter',retry_seconds);
end $$;

create function public.phase2b_video(p_job uuid,p_owner uuid,p_title text,p_channel text,p_published timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare j public.scan_jobs;
begin
  j:=private.scan_lease(p_job,p_owner);
  update public.campaign_videos set video_title=p_title,video_channel_id=p_channel,published_at=p_published,
    source_data_fetched_at=coalesce(source_data_fetched_at,now()),source_data_last_refreshed_at=now(),source_data_status='AVAILABLE'
    where id=j.campaign_video_id;
end $$;

create function private.scan_end(j public.scan_jobs,p_status text,p_error text,p_due timestamptz) returns void language plpgsql set search_path='' as $$
begin
  perform private.scan_release(j.reservation_id,case when p_status='CANCELLED' then 'CANCELLED' else 'RELEASED' end,coalesce(p_error,p_status));
  update public.scan_jobs set status=p_status,last_error_code=p_error,lease_owner=null,lease_expires_at=null,
    scheduled_for=coalesce(p_due,scheduled_for),finished_at=case when p_due is null then now() end where id=j.id;
  update public.campaign_videos set scan_status=p_status,last_error_code=p_error,scan_lease_expires_at=null,
    next_scan_at=p_due,current_scan_job_id=case when p_due is not null then j.id end,
    initial_scan_completed=initial_scan_completed or p_status='SUCCEEDED',
    last_successful_scan_at=case when p_status='SUCCEEDED' then now() else last_successful_scan_at end,
    scan_cursor=case when p_status in ('SUCCEEDED','CANCELLED') then '{}'::jsonb else scan_cursor end,
    next_page_token=case when p_status in ('SUCCEEDED','CANCELLED') then null else next_page_token end where id=j.campaign_video_id;
  insert into public.scan_job_events(workspace_id,scan_job_id,event_type,error_code) values(j.workspace_id,j.id,p_status,p_error);
end $$;

create function public.phase2b_page(p_job uuid,p_owner uuid,p_index int,p_rows jsonb,p_cursor jsonb,p_threads boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.scan_jobs; v public.campaign_videos; row_data record; inserted int:=0; affected int; observed int:=0;
  latest timestamptz; latest_id text; cursor_state jsonb:=p_cursor; result text:='RUNNING';
begin
  j:=private.scan_lease(p_job,p_owner);
  if j.pages_completed<>p_index or p_index>=j.page_limit or jsonb_array_length(p_rows)>100 then
    raise exception using errcode='55000',message='Stale page'; end if;
  select * into strict v from public.campaign_videos where id=j.campaign_video_id for update;
  for row_data in select * from jsonb_to_recordset(p_rows) as x(id text,thread text,parent text,author text,name text,body text,published timestamptz,updated timestamptz,likes int)
  loop
    insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,parent_youtube_comment_id,youtube_video_id,author_channel_id,
      author_display_name,text_original,published_at,updated_at_youtube,like_count,source_data_last_refreshed_at)
      values(j.workspace_id,row_data.id,row_data.thread,row_data.parent,j.youtube_video_id,row_data.author,row_data.name,row_data.body,
      row_data.published,row_data.updated,row_data.likes,now()) on conflict(workspace_id,youtube_comment_id) do nothing;
    get diagnostics affected=row_count;
    if affected=0 then
      update public.comments set author_channel_id=row_data.author,author_display_name=row_data.name,text_original=row_data.body,
        updated_at_youtube=row_data.updated,like_count=row_data.likes,source_data_last_refreshed_at=now(),source_data_status='AVAILABLE'
        where workspace_id=j.workspace_id and youtube_comment_id=row_data.id and youtube_video_id=j.youtube_video_id
          and youtube_thread_id=row_data.thread and parent_youtube_comment_id is not distinct from row_data.parent;
      if not found then raise exception 'Conflicting comment identity'; end if;
    end if;
    inserted:=inserted+affected; observed:=observed+1;
    if p_threads and (latest is null or (row_data.published,row_data.id)>(latest,latest_id)) then
      latest:=row_data.published;latest_id:=row_data.id; end if;
  end loop;
  if p_threads and v.initial_scan_completed and inserted=0 and latest<=v.newest_comment_at then
    cursor_state:=cursor_state||jsonb_build_object('threads',null,'threadsDone',true);
  end if;
  update public.scan_jobs set pages_completed=pages_completed+1,comments_fetched=comments_fetched+observed,
    new_comments_inserted=new_comments_inserted+inserted,checkpoint=cursor_state,next_page_token=cursor_state->>'threads'
    where id=j.id returning * into j;
  update public.campaign_videos set scan_cursor=cursor_state,cursor_saved_at=now(),next_page_token=j.next_page_token,
    pages_fetched=pages_fetched+1,comments_fetched=comments_fetched+observed,new_comments_inserted=new_comments_inserted+inserted,
    last_observed_comment_id=case when latest is not null and (newest_comment_at is null or (latest,latest_id)>(newest_comment_at,last_observed_comment_id))
      then latest_id else last_observed_comment_id end,newest_comment_at=greatest(latest,newest_comment_at) where id=v.id;
  insert into public.scan_job_events(workspace_id,scan_job_id,event_type,metadata)
    values(j.workspace_id,j.id,'PAGE_SAVED',jsonb_build_object('page',j.pages_completed,'observed',observed,'new',inserted));
  if coalesce((cursor_state->>'threadsDone')::boolean,false) and jsonb_array_length(cursor_state->'parents')=0 then
    result:='SUCCEEDED'; perform private.scan_end(j,result,null,null);
  elsif j.pages_completed>=j.page_limit then
    result:='PARTIAL'; perform private.scan_end(j,result,'PAGE_LIMIT',null);
  end if;
  return jsonb_build_object('status',result,'cursor',cursor_state);
end $$;

create function public.phase2b_failure(p_job uuid,p_owner uuid,p_code text,p_retry boolean,p_after int) returns void
language plpgsql security definer set search_path='' as $$
declare j public.scan_jobs; due timestamptz;
begin
  j:=private.scan_lease(p_job,p_owner);
  if p_code='WORKLOAD_PAUSED' then due:=now()+interval '1 minute';
  elsif p_code in ('DAILY_LIMIT_REACHED','BUCKET_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED') then
    select resets into due from private.yt_window(now());
  elsif p_retry and j.failures+1<j.max_attempts then
    due:=now()+make_interval(secs=>greatest(coalesce(p_after,0), 5*power(2,j.failures)::int));
  end if;
  if p_code='INVALID_PAGE_TOKEN' then
    update public.scan_jobs set checkpoint='{}',next_page_token=null where id=j.id;
    update public.campaign_videos set scan_cursor='{}',next_page_token=null where id=j.campaign_video_id;
  end if;
  if p_code not in ('WORKLOAD_PAUSED','DAILY_LIMIT_REACHED','BUCKET_LIMIT_REACHED','PROVIDER_QUOTA_EXHAUSTED') then
    update public.scan_jobs set failures=failures+1 where id=j.id;
  end if;
  perform private.scan_end(j,case when due is not null then 'DEFERRED' when j.pages_completed>0 then 'PARTIAL' else 'FAILED' end,p_code,due);
end $$;

create function public.phase2b_cancel(p_workspace uuid,p_actor uuid,p_job uuid) returns void language plpgsql security definer set search_path='' as $$
declare j public.scan_jobs;
begin
  perform private.yt_actor(p_workspace,p_actor,array['owner','admin']);
  select * into j from public.scan_jobs where workspace_id=p_workspace and id=p_job and status in ('LEASED','QUEUED','RUNNING','DEFERRED') for update;
  if found then perform private.scan_end(j,'CANCELLED','OPERATOR_CANCELLED',null); end if;
end $$;

create function public.phase2b_control(p_workspace uuid,p_actor uuid,p_control text,p_paused boolean,p_correlation uuid)
returns void language plpgsql security definer set search_path='' as $$
declare c public.youtube_workload_controls;
begin
  perform private.yt_actor(p_workspace,p_actor,array['owner','admin']);
  if p_control not in ('all','scanning','monitoring','publishing') or p_paused is null then
    raise exception using errcode='22023',message='Invalid workload control'; end if;
  select * into c from public.youtube_workload_controls where workspace_id=p_workspace for update;
  perform public.phase2a_controls(p_workspace,p_actor,
    case when p_control='all' then p_paused else coalesce(c.pause_all,false) end,
    case when p_control='scanning' then p_paused else coalesce(c.pause_scanning,true) end,
    case when p_control='monitoring' then p_paused else coalesce(c.pause_monitoring,true) end,
    case when p_control='publishing' then p_paused else coalesce(c.pause_publishing,true) end,p_correlation);
end $$;

create function public.phase2b_guard(p_workspace uuid,p_actor uuid,p_project text) returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.quota_projects; w record; buckets jsonb; usage_rows jsonb; jobs jsonb; reservations jsonb; controls jsonb;
begin
  perform private.yt_actor(p_workspace,p_actor,array['owner','admin','member']);
  select * into w from private.yt_window(now());
  select * into p from public.quota_projects where active and project_identifier=p_project;
  select jsonb_agg(jsonb_build_object('name',b.bucket_key,'limit',lim.amount,'recorded',u.recorded,'reserved',h.held,
    'remaining',case when private.yt_provider_quota_stopped(p.id,b.bucket_key,w.starts) then 0 else greatest(0,lim.amount-u.estimated-h.held) end))
    into buckets from (select distinct on(bucket_key) * from public.quota_buckets where quota_project_id=p.id
      and effective_from<=now() and coalesce(effective_to,'infinity')>now() order by bucket_key,version desc) b
    cross join lateral private.yt_usage(p.id,b.bucket_key,w.starts) u
    cross join lateral (select private.yt_holds(p.id,b.bucket_key) held) h
    cross join lateral (select case when b.bucket_key='general' then least(p.planning_budget,b.configured_limit) else b.configured_limit end amount) lim;
  select jsonb_agg(to_jsonb(x)) into usage_rows from (select u.created_at,u.method_name,u.decision,u.charged_estimate,
    coalesce(o.outcome,u.outcome) outcome,u.correlation_id from public.api_quota_usage u left join public.youtube_quota_outcomes o on o.attempt_id=u.id
    where u.workspace_id=p_workspace and u.quota_project_id=p.id order by u.created_at desc limit 30) x;
  select jsonb_agg(to_jsonb(x)) into jobs from (select j.id,j.youtube_video_id,j.status,j.pages_completed,j.comments_fetched,j.new_comments_inserted,
    j.started_at,j.finished_at,j.scheduled_for,j.last_error_code,j.correlation_id,j.quota_estimate,
    (select coalesce(sum(r.consumed_units),0) from public.quota_reservations r where r.job_id=j.id) consumed
    from public.scan_jobs j where j.workspace_id=p_workspace order by j.created_at desc limit 30) x;
  select jsonb_agg(to_jsonb(x)) into reservations from (select job_id,state,reserved_units,consumed_units,released_units,expires_at,release_reason
    from public.quota_reservations where workspace_id=p_workspace and quota_project_id=p.id order by created_at desc limit 30) x;
  controls:=public.phase2a_status(p_workspace,p_actor,p_project)->'controls';
  return jsonb_build_object('project',p.project_identifier,'resetsAt',w.resets,'reconciledAt',p.last_reconciled_at,'controls',controls,
    'lastVariance',(select r.variance_units from public.quota_reconciliation_logs r where r.quota_project_id=p.id order by r.created_at desc,r.id desc limit 1),
    'buckets',coalesce(buckets,'[]'),'usage',coalesce(usage_rows,'[]'),'jobs',coalesce(jobs,'[]'),'reservations',coalesce(reservations,'[]'));
end $$;

-- A one-use ticket is scoped to an already queued job. No Google or service-role
-- credentials travel through pg_net. A lost tick can be retried the next minute.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create table private.scan_ticks(job_id uuid primary key references public.scan_jobs on delete cascade,
  ticket uuid not null unique, expires_at timestamptz not null);
create function private.scan_tick() returns void language plpgsql security definer set search_path='' as $$
declare j record; token uuid;
begin
  update public.quota_reservations set state='EXPIRED',released_units=reserved_units-consumed_units,release_reason='LEASE_EXPIRED'
    where state='RESERVED' and expires_at<=now();
  for j in select s.id from public.scan_jobs s left join public.youtube_workload_controls c on c.workspace_id=s.workspace_id
    where (s.status in ('LEASED','RUNNING') and s.lease_expires_at<=now())
    or (s.status in ('DEFERRED','QUEUED') and s.scheduled_for<=now() and
        (s.last_error_code is distinct from 'WORKLOAD_PAUSED' or (not c.pause_all and not c.pause_scanning)))
    order by s.scheduled_for limit 1
  loop
    insert into private.scan_ticks values(j.id,gen_random_uuid(),now()+interval '55 seconds')
      on conflict(job_id) do update set ticket=excluded.ticket,expires_at=excluded.expires_at
      where private.scan_ticks.expires_at<=now() returning ticket into token;
    if token is not null then
      perform net.http_post(url:='https://kpiiaivxihdnmalrevxn.supabase.co/functions/v1/youtube/tick',
        body:=jsonb_build_object('ticket',token),timeout_milliseconds:=60000);
    end if;
  end loop;
end $$;
create function public.phase2b_tick(p_ticket uuid) returns jsonb language sql security definer set search_path='' as $$
  with consumed as (delete from private.scan_ticks where ticket=p_ticket and expires_at>now() returning job_id)
    select jsonb_build_object('job',j.id,'workspace',j.workspace_id) from consumed join public.scan_jobs j on j.id=job_id
$$;
select cron.schedule('phase2b-dev-scan-recovery','* * * * *','select private.scan_tick()');

do $$
declare f record;
begin
  for f in select oid::regprocedure sig from pg_proc where pronamespace='public'::regnamespace and left(proname,8)='phase2b_'
  loop
    execute format('revoke all on function %s from public,anon,authenticated',f.sig);
    execute format('grant execute on function %s to service_role',f.sig);
  end loop;
end $$;
revoke all on all functions in schema private from public,anon,authenticated;
revoke all on private.scan_ticks from public,anon,authenticated;
commit;



