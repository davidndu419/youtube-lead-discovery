begin;

-- Use one ID at admission and outcome time so the gateway can link its evidence.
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
  perform private.yt_actor(p_workspace, p_actor, array['owner']);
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
    or (p_purpose = 'SCAN' and coalesce(c.pause_scanning,true))
    or (p_purpose = 'MONITOR' and coalesce(c.pause_monitoring,true))
    or (p_purpose = 'PUBLISH' and coalesce(c.pause_publishing,true)) then
    v_reason := 'WORKLOAD_PAUSED';
  elsif p_method = 'channels.list' and p_purpose = 'CONNECTION_VERIFY' and c.connection_revision is distinct from p_revision then
    v_reason := 'CONNECTION_CHANGED';
  elsif p_method = 'channels.list' and p_purpose = 'IDENTITY_CHECK' and not exists (select 1 from public.youtube_connections
    where workspace_id = p_workspace and credential_revision = p_revision and connection_status = 'CONNECTED') then
    v_reason := 'CONNECTION_CHANGED';
  elsif p_preflight_error is not null then
    v_reason := p_preflight_error;
  else
    select estimated into v_used from private.yt_meter(p.id,b.bucket_key,w.starts);
    v_charge := case when b.limit_model = 'UNITS' then m.estimated_units else m.call_count_units end;
    v_limit := case when b.bucket_key = 'general' then least(b.configured_limit,p.planning_budget) else b.configured_limit end;
    if v_used + v_charge > v_limit or private.yt_provider_quota_stopped(p.id,b.bucket_key,w.starts) then
      v_decision := 'DEFER_UNTIL_RESET';
      v_reason := case when b.bucket_key = 'general' then 'DAILY_LIMIT_REACHED' else 'BUCKET_LIMIT_REACHED' end;
      v_charge := 0;
    elsif p_method <> 'channels.list' or p_purpose not in ('CONNECTION_VERIFY','IDENTITY_CHECK') then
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

create or replace function public.phase2a_finish_attempt(
  p_attempt uuid, p_status integer, p_outcome text, p_latency integer, p_retryable boolean, p_retry_after integer
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.api_quota_usage where id = p_attempt and decision in ('ALLOW','ALLOW_WITH_WARNING');
  if not found then
    raise exception using errcode = '22023', message = 'No admitted quota attempt for this outcome';
  end if;
  insert into public.youtube_quota_outcomes(attempt_id,reached_google,http_status,outcome,latency_ms,retryable,retry_after_seconds)
  values (p_attempt,case when p_status is not null then true end,p_status,p_outcome,p_latency,p_retryable,p_retry_after)
    on conflict (attempt_id) do nothing;
end;
$$;

commit;
