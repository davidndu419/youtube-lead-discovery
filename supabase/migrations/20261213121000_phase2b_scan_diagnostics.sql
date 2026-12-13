begin;

-- A worker may receive a replacement refresh token from Google. Only its
-- current lease and the exact credential revision it used authorize the change.
create function public.phase2b_scan_credential(p_job uuid,p_owner uuid,p_revision uuid,p_ciphertext text,
  p_version text,p_expires timestamptz,p_scopes text[],p_reauthorize boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare j public.scan_jobs; revision uuid;
begin
  j:=private.scan_lease(p_job,p_owner);
  if not p_reauthorize and (p_ciphertext is null or p_version is null) then raise exception 'Missing replacement credential'; end if;
  update public.youtube_connections set connection_status=case when p_reauthorize then 'REAUTHORIZATION_REQUIRED' else 'CONNECTED' end,
    encrypted_refresh_token=case when not p_reauthorize then p_ciphertext end,
    encryption_key_version=case when not p_reauthorize then p_version end,
    access_token_expires_at=case when not p_reauthorize then p_expires end,
    granted_scopes=case when p_reauthorize then granted_scopes else p_scopes end,credential_revision=gen_random_uuid()
    where workspace_id=j.workspace_id and credential_revision=p_revision and connection_status='CONNECTED'
    returning credential_revision into revision;
  if revision is null then raise exception using errcode='55000',message='Credential changed'; end if;
  if p_reauthorize then perform private.yt_audit(j.workspace_id,null,'youtube.reauthorization_required',
    jsonb_build_object('scan_job_id',j.id),j.correlation_id); end if;
  return revision;
end $$;

-- Keep rejected attempts and earlier defer events visible even after a job
-- recovers or the regular activity list fills with successful calls.
alter function public.phase2b_guard(uuid,uuid,text) set schema private;
create function public.phase2b_guard(p_workspace uuid,p_actor uuid,p_project text) returns jsonb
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
revoke all on function public.phase2b_guard(uuid,uuid,text),
  public.phase2b_scan_credential(uuid,uuid,uuid,text,text,timestamptz,text[],boolean) from public,anon,authenticated;
grant execute on function public.phase2b_guard(uuid,uuid,text),
  public.phase2b_scan_credential(uuid,uuid,uuid,text,text,timestamptz,text[],boolean) to service_role;
commit;

