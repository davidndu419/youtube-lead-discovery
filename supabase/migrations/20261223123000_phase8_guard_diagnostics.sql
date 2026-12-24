begin;
create or replace function private.phase2b_guard(p_workspace uuid,p_actor uuid,p_project text) returns jsonb language plpgsql security definer set search_path='' as $$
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
  select jsonb_agg(to_jsonb(x)) into usage_rows from (select u.created_at,u.method_name,u.purpose,u.decision,u.charged_estimate,
    coalesce(o.outcome,u.outcome) outcome,u.correlation_id from public.api_quota_usage u left join public.youtube_quota_outcomes o on o.attempt_id=u.id
    where u.workspace_id=p_workspace and u.quota_project_id=p.id order by u.created_at desc limit 30) x;
  select jsonb_agg(to_jsonb(x)) into jobs from (select j.id,j.youtube_video_id,j.status,j.pages_completed,j.comments_fetched,j.new_comments_inserted,
    j.started_at,j.finished_at,j.scheduled_for,j.last_error_code,j.correlation_id,j.quota_estimate,
    (select coalesce(sum(r.consumed_units),0) from public.quota_reservations r where r.job_id=j.id) consumed
    from public.scan_jobs j where j.workspace_id=p_workspace order by j.created_at desc limit 30) x;
  select jsonb_agg(to_jsonb(x)) into reservations from (select coalesce(reply_job_id,job_id) job_id,purpose,state,reserved_units,consumed_units,released_units,expires_at,release_reason
    from public.quota_reservations where workspace_id=p_workspace and quota_project_id=p.id order by created_at desc limit 30) x;
  controls:=public.phase2a_status(p_workspace,p_actor,p_project)->'controls';
  return jsonb_build_object('project',p.project_identifier,'resetsAt',w.resets,'reconciledAt',p.last_reconciled_at,'controls',controls,
    'lastVariance',(select r.variance_units from public.quota_reconciliation_logs r where r.quota_project_id=p.id order by r.created_at desc,r.id desc limit 1),
    'buckets',coalesce(buckets,'[]'),'usage',coalesce(usage_rows,'[]'),'jobs',coalesce(jobs,'[]'),'reservations',coalesce(reservations,'[]'));
end $$;
create or replace function public.phase2b_guard(p_workspace uuid,p_actor uuid,p_project text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare summary jsonb; blocked jsonb;
begin
  summary:=private.phase2b_guard(p_workspace,p_actor,p_project);
  select jsonb_agg(to_jsonb(recent)) into blocked from (
    select * from (
      select u.created_at,u.method_name as operation,u.outcome as reason,u.correlation_id
      from public.api_quota_usage u join public.quota_projects p on p.id=u.quota_project_id
      where u.workspace_id=p_workspace and p.project_identifier=p_project and u.decision not in ('ALLOW','ALLOW_WITH_WARNING')
      union all
      select e.created_at,j.youtube_video_id,e.error_code,j.correlation_id
      from public.scan_job_events e join public.scan_jobs j on j.id=e.scan_job_id
      where e.workspace_id=p_workspace and e.event_type='DEFERRED'
    ) events order by created_at desc limit 30
  ) recent;
  return summary||jsonb_build_object('blocked',coalesce(blocked,'[]'));
end $$;
commit;
