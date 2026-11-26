begin;

create table private.youtube_oauth_states (
  state_hash text primary key check (state_hash ~ '^[0-9a-f]{64}$'),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  revision uuid not null,
  verifier text not null,
  expires_at timestamptz not null
);
create index youtube_oauth_states_expiry_idx on private.youtube_oauth_states (expires_at);
create index youtube_oauth_states_actor_idx on private.youtube_oauth_states (actor_id);

alter table public.youtube_workload_controls
  alter column pause_all set default false,
  add column connection_revision uuid not null default gen_random_uuid(),
  add column revoke_until timestamptz;
alter table public.youtube_connections
  add column credential_revision uuid not null default gen_random_uuid(),
  add constraint youtube_connection_credential_pair
    check ((encrypted_refresh_token is null) = (encryption_key_version is null)),
  add constraint youtube_connection_requires_credential
    check ((connection_status = 'CONNECTED') = (encrypted_refresh_token is not null));

create unique index quota_single_active_project_idx on public.quota_projects (active) where active;
alter table public.quota_projects add column limits_verified_at timestamptz;
alter table public.quota_buckets
  add constraint quota_bucket_interval check (effective_to is null or effective_to > effective_from),
  add constraint quota_bucket_model check (limit_model in ('UNITS', 'CALLS')),
  add constraint quota_bucket_project_identity unique (id, quota_project_id);
alter table public.quota_method_costs
  add column source_checked_at timestamptz not null default now(),
  add constraint quota_method_interval check (effective_to is null or effective_to > effective_from);

-- A row is the immutable admission decision for one attempt. The provider outcome
-- is a separate insert keyed by the same attempt ID, including on transport failure.
alter table public.api_quota_usage
  drop constraint api_quota_usage_workspace_id_fkey,
  alter column quota_project_id drop not null,
  alter column quota_bucket_id drop not null,
  alter column cost_version drop not null,
  alter column reached_google drop not null,
  add column decision text not null default 'BLOCK_REQUEST'
    check (decision in ('ALLOW', 'ALLOW_WITH_WARNING', 'BLOCK_REQUEST', 'DEFER_UNTIL_RESET', 'ADMIN_ACTION_REQUIRED')),
  add column charged_estimate integer not null default 0 check (charged_estimate >= 0),
  add column quota_reset_at timestamptz,
  add column cost_id uuid references public.quota_method_costs(id),
  add constraint quota_attempt_bucket_project foreign key (quota_bucket_id, quota_project_id)
    references public.quota_buckets(id, quota_project_id);
create unique index quota_attempt_idempotency_idx on public.api_quota_usage (idempotency_key);
create index quota_attempt_cost_idx on public.api_quota_usage (cost_id);
create index quota_attempt_bucket_day_idx on public.api_quota_usage (quota_project_id, quota_window_start)
  include (quota_bucket_id, charged_estimate) where charged_estimate > 0;

create table public.youtube_quota_outcomes (
  attempt_id uuid primary key references public.api_quota_usage(id),
  reached_google boolean,
  outcome text not null check (outcome ~ '^[A-Z_]{2,64}$'),
  http_status integer check (http_status between 100 and 599),
  latency_ms integer not null check (latency_ms >= 0),
  retryable boolean not null,
  retry_after_seconds integer check (retry_after_seconds between 0 and 86400),
  created_at timestamptz not null default now(),
  check ((http_status is not null) = (reached_google is true))
);
alter table public.youtube_quota_outcomes enable row level security;
revoke all on public.youtube_quota_outcomes from public, anon, authenticated;
grant select on public.youtube_quota_outcomes to service_role;
create trigger youtube_quota_outcomes_immutable before update or delete on public.youtube_quota_outcomes
  for each row execute function private.reject_immutable_change();

alter table public.quota_reconciliation_logs
  drop constraint quota_reconciliation_logs_actor_user_id_fkey,
  add column workspace_id uuid,
  add column correlation_id uuid not null default gen_random_uuid(),
  alter column created_at set default clock_timestamp(),
  add constraint quota_reconciliation_window check (reporting_window_end > reporting_window_start),
  add constraint quota_reconciliation_bucket_project foreign key (quota_bucket_id, quota_project_id)
    references public.quota_buckets(id, quota_project_id);
create index quota_reconciliation_bucket_day_latest_idx on public.quota_reconciliation_logs
  (quota_project_id, quota_bucket_id, reporting_window_start, created_at desc);
revoke insert, update, delete, truncate on
  public.api_quota_usage, public.youtube_quota_outcomes, public.quota_reconciliation_logs from service_role;

create function private.yt_actor(p_workspace uuid, p_actor uuid, p_roles text[])
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.workspaces where id = p_workspace for update;
  perform 1 from public.workspace_members
    where workspace_id = p_workspace and user_id = p_actor and role = any(p_roles) for share;
  if not found then raise exception using errcode = '42501', message = 'Workspace access denied'; end if;
end;
$$;

create function private.yt_audit(p_workspace uuid, p_actor uuid, p_action text, p_meta jsonb, p_correlation uuid)
returns void language sql set search_path = '' as $$
  insert into public.audit_logs(workspace_id, actor_user_id, action, target_type, target_id, metadata, correlation_id)
  values (p_workspace, p_actor, p_action, 'youtube_integration', p_workspace, p_meta, p_correlation);
$$;

create function private.yt_window(p_time timestamptz)
returns table(day date, starts timestamptz, resets timestamptz, seconds_remaining integer)
language sql stable set search_path = '' as $$
  select d, d::timestamp at time zone 'America/Los_Angeles', reset_at,
    ceil(extract(epoch from reset_at - p_time))::integer
  from (select (p_time at time zone 'America/Los_Angeles')::date as d) as local_day
  cross join lateral (select (d + 1)::timestamp at time zone 'America/Los_Angeles' as reset_at) as boundary;
$$;

create function public.phase2a_oauth_start(p_workspace uuid, p_actor uuid, p_hash text, p_verifier text, p_correlation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_revision uuid := gen_random_uuid();
begin
  perform private.yt_actor(p_workspace, p_actor, array['owner']);
  if exists (select 1 from public.youtube_workload_controls where workspace_id = p_workspace and revoke_until > now()) then
    raise exception using errcode = '55000', message = 'Disconnect is in progress';
  end if;
  insert into public.youtube_workload_controls(workspace_id, connection_revision) values (p_workspace, v_revision)
    on conflict (workspace_id) do update set connection_revision = excluded.connection_revision;
  delete from private.youtube_oauth_states where workspace_id = p_workspace or expires_at <= now();
  insert into private.youtube_oauth_states values (p_hash, p_workspace, p_actor, v_revision, p_verifier, now() + interval '10 minutes');
  perform private.yt_audit(p_workspace, p_actor, 'youtube.connection_initiated', '{}'::jsonb, p_correlation);
end;
$$;

create function public.phase2a_oauth_consume(p_hash text)
returns table(workspace_id uuid, actor_id uuid, revision uuid, verifier text)
language plpgsql security definer set search_path = '' as $$
declare v_state private.youtube_oauth_states;
begin
  select * into v_state from private.youtube_oauth_states s where s.state_hash = p_hash and s.expires_at > now();
  if not found then return; end if;
  perform private.yt_actor(v_state.workspace_id, v_state.actor_id, array['owner']);
  return query delete from private.youtube_oauth_states s using public.youtube_workload_controls c
    where s.state_hash = p_hash and s.expires_at > now()
      and c.workspace_id = s.workspace_id and c.connection_revision = s.revision
    returning s.workspace_id, s.actor_id, s.revision, s.verifier;
end;
$$;

create function public.phase2a_connection_save(
  p_workspace uuid, p_actor uuid, p_revision uuid, p_channel text, p_title text,
  p_avatar text, p_ciphertext text, p_key_version text, p_expires timestamptz, p_scopes text[], p_correlation uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.yt_actor(p_workspace, p_actor, array['owner']);
  if not exists (select 1 from public.youtube_workload_controls
    where workspace_id = p_workspace and connection_revision = p_revision and not pause_all) then
    raise exception using errcode = '55000', message = 'Connection request superseded or paused';
  end if;
  if exists (select 1 from public.youtube_connections where workspace_id = p_workspace
    and connection_status in ('CONNECTED', 'REAUTHORIZATION_REQUIRED') and youtube_channel_id <> p_channel) then
    raise exception using errcode = '23505', message = 'Another channel is connected';
  end if;
  update public.youtube_workload_controls set connection_revision = gen_random_uuid() where workspace_id = p_workspace;
  insert into public.youtube_connections(
    workspace_id, connected_by_user_id, youtube_channel_id, channel_title, channel_avatar_url,
    encrypted_refresh_token, encryption_key_version, access_token_expires_at, granted_scopes, connection_status, last_verified_at
  ) values (p_workspace, p_actor, p_channel, p_title, p_avatar, p_ciphertext, p_key_version, p_expires, p_scopes, 'CONNECTED', now())
  on conflict (workspace_id, youtube_channel_id) do update set
    connected_by_user_id = excluded.connected_by_user_id, channel_title = excluded.channel_title,
    channel_avatar_url = excluded.channel_avatar_url, encrypted_refresh_token = excluded.encrypted_refresh_token,
    encryption_key_version = excluded.encryption_key_version, access_token_expires_at = excluded.access_token_expires_at,
    granted_scopes = excluded.granted_scopes, connection_status = 'CONNECTED', last_verified_at = now(),
    credential_revision = gen_random_uuid();
  perform private.yt_audit(p_workspace, p_actor, 'youtube.connection_established',
    jsonb_build_object('channel_id', p_channel), p_correlation);
end;
$$;

create function public.phase2a_connection_refresh(
  p_workspace uuid, p_actor uuid, p_revision uuid, p_title text, p_avatar text, p_expires timestamptz,
  p_scopes text[], p_ciphertext text, p_key_version text, p_reauthorize boolean, p_correlation uuid
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform private.yt_actor(p_workspace, p_actor, array['owner']);
  update public.youtube_connections set
    connection_status = case when p_reauthorize then 'REAUTHORIZATION_REQUIRED' else 'CONNECTED' end,
    encrypted_refresh_token = case when p_reauthorize then null else p_ciphertext end,
    encryption_key_version = case when p_reauthorize then null else p_key_version end,
    access_token_expires_at = case when p_reauthorize then null else p_expires end,
    granted_scopes = case when p_reauthorize then granted_scopes else p_scopes end,
    channel_title = case when p_reauthorize then channel_title else p_title end,
    channel_avatar_url = case when p_reauthorize then channel_avatar_url else p_avatar end,
    last_verified_at = case when p_reauthorize then last_verified_at else now() end,
    credential_revision = gen_random_uuid()
    where workspace_id = p_workspace and credential_revision = p_revision and connection_status = 'CONNECTED';
  if not found then return false; end if;
  if p_reauthorize then
    perform private.yt_audit(p_workspace, p_actor, 'youtube.reauthorization_required', '{}'::jsonb, p_correlation);
  end if;
  return true;
end;
$$;

create function public.phase2a_disconnect(p_workspace uuid, p_actor uuid, p_correlation uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_connection public.youtube_connections; v_revision uuid := gen_random_uuid();
begin
  perform private.yt_actor(p_workspace, p_actor, array['owner']);
  if exists (select 1 from public.youtube_workload_controls where workspace_id = p_workspace and revoke_until > now()) then
    raise exception using errcode = '55000', message = 'Disconnect is in progress';
  end if;
  select * into v_connection from public.youtube_connections
    where workspace_id = p_workspace and connection_status in ('CONNECTED', 'REAUTHORIZATION_REQUIRED') for update;
  delete from private.youtube_oauth_states where workspace_id = p_workspace;
  insert into public.youtube_workload_controls(
    workspace_id, connection_revision, revoke_until, reason, changed_by_user_id
  ) values (p_workspace, v_revision, now() + interval '30 seconds', 'Connection removed', p_actor)
  on conflict (workspace_id) do update set connection_revision = v_revision, revoke_until = excluded.revoke_until,
    pause_scanning = true, pause_monitoring = true, pause_publishing = true,
    reason = excluded.reason, changed_by_user_id = p_actor;
  update public.youtube_connections set connection_status = 'INACTIVE',
    encrypted_refresh_token = null, encryption_key_version = null, access_token_expires_at = null,
    credential_revision = gen_random_uuid()
    where id = v_connection.id;
  perform private.yt_audit(p_workspace, p_actor, 'youtube.disconnected', '{}'::jsonb, p_correlation);
  if v_connection.encrypted_refresh_token is not null then
    perform private.yt_audit(p_workspace, p_actor, 'youtube.revocation_requested', '{}'::jsonb, p_correlation);
  end if;
  return jsonb_build_object('revision', v_revision, 'id', v_connection.id, 'channel', v_connection.youtube_channel_id,
    'ciphertext', v_connection.encrypted_refresh_token, 'keyVersion', v_connection.encryption_key_version);
end;
$$;

create function public.phase2a_disconnect_finish(
  p_workspace uuid, p_actor uuid, p_revision uuid, p_connection uuid, p_result text, p_correlation uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_result not in ('REVOKED', 'NOT_ATTEMPTED', 'UNCONFIRMED') then raise exception 'Invalid revocation outcome'; end if;
  update public.youtube_workload_controls set revoke_until = null
    where workspace_id = p_workspace and connection_revision = p_revision and revoke_until is not null;
  if not found then return; end if;
  if p_result = 'REVOKED' then
    update public.youtube_connections set connection_status = 'REVOKED'
      where id = p_connection and workspace_id = p_workspace and connection_status = 'INACTIVE';
  end if;
  perform private.yt_audit(p_workspace, p_actor, 'youtube.revocation_outcome',
    jsonb_build_object('result', p_result), p_correlation);
end;
$$;

create function public.phase2a_controls(
  p_workspace uuid, p_actor uuid, p_all boolean, p_scanning boolean, p_monitoring boolean,
  p_publishing boolean, p_correlation uuid
) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.yt_actor(p_workspace, p_actor, array['owner','admin']);
  insert into public.youtube_workload_controls(workspace_id, pause_all, pause_scanning,
    pause_monitoring, pause_publishing, reason, changed_by_user_id)
  values (p_workspace, p_all, p_scanning, p_monitoring, p_publishing, 'Operator updated workload controls', p_actor)
  on conflict (workspace_id) do update set pause_all = p_all, pause_scanning = p_scanning,
    pause_monitoring = p_monitoring, pause_publishing = p_publishing,
    reason = excluded.reason, changed_by_user_id = p_actor;
  perform private.yt_audit(p_workspace, p_actor, 'youtube.workload_controls_changed',
    jsonb_build_object('all', p_all, 'scanning', p_scanning, 'monitoring', p_monitoring, 'publishing', p_publishing), p_correlation);
end;
$$;

-- Official defaults remain an inactive reference until an operator checks the
-- actual Google Cloud project limits and configures that exact project.
insert into public.quota_projects(project_identifier, planning_budget) values ('phase2a-reference', 10000);
insert into public.quota_buckets(quota_project_id, bucket_key, limit_model, configured_limit,
  effective_from, official_source_url, source_checked_at, version)
select p.id, b.key, b.model, b.amount, '2026-11-26 00:00:00+00',
  'https://developers.google.com/youtube/data/determine_quota_cost', '2026-11-26 00:00:00+00', 1
from public.quota_projects p
cross join (values ('general','UNITS',10000), ('search','CALLS',100), ('upload','CALLS',100)) b(key, model, amount)
where p.project_identifier = 'phase2a-reference';
insert into public.quota_method_costs(quota_bucket_id, method_name, estimated_units, call_count_units,
  effective_from, official_source_url, source_checked_at, version)
select b.id, m.method, m.units, m.calls, b.effective_from, b.official_source_url, b.source_checked_at, 1
from public.quota_buckets b join public.quota_projects p on p.id = b.quota_project_id
join (values ('general','channels.list',1,0), ('general','videos.list',1,0), ('general','commentThreads.list',1,0),
  ('general','comments.list',1,0), ('general','comments.insert',50,0), ('search','search.list',1,1),
  ('upload','videos.insert',1,1)) m(bucket,method,units,calls) on m.bucket = b.bucket_key
where p.project_identifier = 'phase2a-reference';

create function public.phase2a_activate_project(p_identifier text, p_general integer, p_search integer, p_upload integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_reference uuid;
begin
  if p_identifier !~ '^[a-z][a-z0-9-]{4,28}[a-z0-9]$' or p_identifier = 'phase2a-reference'
    or least(p_general, p_search, p_upload) < 0 then raise exception 'Invalid Google Cloud configuration'; end if;
  select id into strict v_reference from public.quota_projects where project_identifier = 'phase2a-reference' for update;
  if exists (select 1 from public.quota_projects where active) then raise exception 'An active project already exists'; end if;
  insert into public.quota_projects(project_identifier, planning_budget, active, limits_verified_at)
    values (p_identifier, p_general, true, now()) returning id into v_id;
  insert into public.quota_buckets(quota_project_id, bucket_key, limit_model, configured_limit, effective_from,
    official_source_url, source_checked_at, version)
  select v_id, bucket_key, limit_model,
    case bucket_key when 'general' then p_general when 'search' then p_search else p_upload end,
    now(), official_source_url, source_checked_at, version
  from public.quota_buckets where quota_project_id = v_reference;
  insert into public.quota_method_costs(quota_bucket_id, method_name, estimated_units, call_count_units,
    effective_from, official_source_url, source_checked_at, version)
  select b.id, m.method_name, m.estimated_units, m.call_count_units, b.effective_from,
    m.official_source_url, m.source_checked_at, m.version
  from public.quota_buckets b join public.quota_buckets ref on ref.bucket_key = b.bucket_key and ref.quota_project_id = v_reference
  join public.quota_method_costs m on m.quota_bucket_id = ref.id where b.quota_project_id = v_id;
  perform private.yt_audit(null, null, 'youtube.quota_project_activated',
    jsonb_build_object('project_id', v_id, 'general', p_general, 'search', p_search, 'upload', p_upload), gen_random_uuid());
  return v_id;
end;
$$;

create function private.yt_meter(p_project uuid, p_bucket text, p_start timestamptz)
returns table(recorded bigint, estimated bigint) language sql stable set search_path = '' as $$
  with tally as (
    select coalesce(sum(u.charged_estimate),0) as used
    from public.api_quota_usage u join public.quota_buckets b on b.id = u.quota_bucket_id
    where u.quota_project_id = p_project and u.quota_window_start = p_start
      and b.bucket_key = p_bucket and u.charged_estimate > 0
  ), latest as (
    select r.external_observed_units, r.app_recorded_units
    from public.quota_reconciliation_logs r join public.quota_buckets b on b.id = r.quota_bucket_id
    where r.quota_project_id = p_project and r.reporting_window_start = p_start and b.bucket_key = p_bucket
    order by r.created_at desc, r.id desc limit 1
  )
  select t.used, greatest(t.used, l.external_observed_units + greatest(t.used - l.app_recorded_units,0))
  from tally t left join latest l on true;
$$;

create function private.yt_provider_quota_stopped(p_project uuid, p_bucket text, p_start timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.api_quota_usage u join public.quota_buckets b on b.id = u.quota_bucket_id
    join public.youtube_quota_outcomes o on o.attempt_id = u.id
    where u.quota_project_id = p_project and b.bucket_key = p_bucket
      and u.quota_window_start = p_start and o.outcome = 'PROVIDER_QUOTA_EXHAUSTED'
  );
$$;

create function public.phase2a_admit(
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
  insert into public.api_quota_usage(quota_project_id,quota_bucket_id,workspace_id,method_name,purpose,
    cost_version,cost_id,estimated_units,reached_google,outcome,idempotency_key,correlation_id,
    quota_window_start,quota_reset_at,decision,charged_estimate,created_at)
  values (p.id,b.id,p_workspace,p_method,p_purpose,m.version,m.id,coalesce(m.estimated_units,0),
    case when v_reason <> 'ADMITTED' then false end,v_reason,v_id::text,p_correlation,
    w.starts,w.resets,v_decision,v_charge,v_now);
  return jsonb_build_object('attemptId',v_id,'decision',v_decision,'code',v_reason,'costVersion',m.version,'resetsAt',w.resets);
end;
$$;

create function public.phase2a_finish_attempt(
  p_attempt uuid, p_status integer, p_outcome text, p_latency integer, p_retryable boolean, p_retry_after integer
) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.youtube_quota_outcomes(attempt_id,reached_google,http_status,outcome,latency_ms,retryable,retry_after_seconds)
  select id,case when p_status is not null then true end,p_status,p_outcome,p_latency,p_retryable,p_retry_after
    from public.api_quota_usage where id = p_attempt and decision in ('ALLOW','ALLOW_WITH_WARNING')
    on conflict (attempt_id) do nothing;
end;
$$;

create function public.phase2a_status(p_workspace uuid, p_actor uuid, p_project text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_quota jsonb; v_connection jsonb; v_controls jsonb;
begin
  perform private.yt_actor(p_workspace,p_actor,array['owner','admin','member']);
  select jsonb_build_object('status',connection_status,'channelId',youtube_channel_id,'title',channel_title,
    'avatarUrl',channel_avatar_url,'scopes',granted_scopes,'verifiedAt',last_verified_at) into v_connection
    from public.youtube_connections where workspace_id = p_workspace
    order by (connection_status in ('CONNECTED','REAUTHORIZATION_REQUIRED')) desc, updated_at desc limit 1;
  select jsonb_build_object('all',pause_all,'scanning',pause_scanning,'monitoring',pause_monitoring,
    'publishing',pause_publishing) into v_controls from public.youtube_workload_controls where workspace_id = p_workspace;
  select jsonb_build_object('recorded',x.own_usage,'limit',lim.amount,
    'remaining',case when private.yt_provider_quota_stopped(p.id,'general',w.starts) then 0
      else greatest(0,lim.amount - g.estimated) end,'stopped',g.estimated >= lim.amount or
    private.yt_provider_quota_stopped(p.id,'general',w.starts),'resetsAt',w.resets,'day',w.day,'secondsUntilReset',w.seconds_remaining)
    into v_quota
    from public.quota_projects p
    cross join lateral private.yt_window(now()) w
    cross join lateral private.yt_meter(p.id,'general',w.starts) g
    cross join lateral (select least(p.planning_budget,b.configured_limit) as amount from public.quota_buckets b
      where b.quota_project_id = p.id and b.bucket_key = 'general' and b.effective_from <= now()
      and (b.effective_to is null or b.effective_to > now()) order by b.version desc limit 1) lim
    cross join lateral (select coalesce(sum(u.charged_estimate),0) as own_usage from public.api_quota_usage u
      join public.quota_buckets b on b.id = u.quota_bucket_id where u.quota_project_id = p.id
      and b.bucket_key = 'general' and u.quota_window_start = w.starts and u.workspace_id = p_workspace) x
    where p.active and p.project_identifier = p_project;
  return jsonb_build_object('connection',v_connection,'quota',v_quota,'controls',
    coalesce(v_controls,'{"all":false,"scanning":true,"monitoring":true,"publishing":true}'::jsonb));
end;
$$;

create function public.phase2a_reconcile(
  p_workspace uuid, p_actor uuid, p_project text, p_bucket text, p_day date,
  p_observed integer, p_correlation uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.quota_projects; b public.quota_buckets; w record; v_recorded bigint; v_id uuid;
begin
  perform private.yt_actor(p_workspace,p_actor,array['owner','admin']);
  select * into p from public.quota_projects where active and project_identifier = p_project for update;
  select * into w from private.yt_window(p_day::timestamp at time zone 'America/Los_Angeles');
  select * into b from public.quota_buckets where quota_project_id = p.id and bucket_key = p_bucket
    and effective_from < least(w.resets,clock_timestamp()) and (effective_to is null or effective_to > w.starts)
    order by version desc limit 1;
  if b.id is null or p_observed < 0 or w.starts > now() then
    raise exception using errcode = '22023', message = 'Invalid reconciliation window or bucket';
  end if;
  select recorded into v_recorded from private.yt_meter(p.id,p_bucket,w.starts);
  insert into public.quota_reconciliation_logs(quota_project_id,quota_bucket_id,reporting_window_start,
    reporting_window_end,external_observed_units,app_recorded_units,variance_units,source,actor_user_id,workspace_id,correlation_id)
  values (p.id,b.id,w.starts,w.resets,p_observed,v_recorded,p_observed-v_recorded,'GOOGLE_CLOUD_CONSOLE',p_actor,p_workspace,p_correlation)
  returning id into v_id;
  update public.quota_projects set last_reconciled_at = now() where id = p.id;
  perform private.yt_audit(p_workspace,p_actor,'youtube.quota_reconciled',
    jsonb_build_object('reconciliation_id',v_id,'bucket',p_bucket,'day',w.day,'variance',p_observed-v_recorded),p_correlation);
  return jsonb_build_object('id',v_id,'recorded',v_recorded,'observed',p_observed,'variance',p_observed-v_recorded);
end;
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as signature, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and left(p.proname, 8) = 'phase2a_'
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.signature);
    if f.proname <> 'phase2a_activate_project' then
      execute format('grant execute on function %s to service_role', f.signature);
    end if;
  end loop;
end;
$$;
revoke all on all functions in schema private from public, anon, authenticated;

commit;
