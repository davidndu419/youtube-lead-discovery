-- Supabase Cloud DEV only. Run via the explicit remote CLI target. All fixtures roll back.
begin;
set local plpgsql.check_asserts = on;

do $$
declare
  owner_id uuid := gen_random_uuid();
  admin_id uuid := gen_random_uuid();
  member_id uuid := gen_random_uuid();
  workspace uuid;
  other_workspace uuid;
  revision uuid;
  correlation uuid := gen_random_uuid();
  attempt uuid;
  failed_attempt uuid;
  operation jsonb;
  observation jsonb;
  project_code text := 'phase2a-test-' || left(replace(gen_random_uuid()::text,'-',''),12);
  project_id uuid;
  t text;
  f record;
  quota_day date := (now() at time zone 'America/Los_Angeles')::date;
begin
  foreach t in array array['youtube_connections','youtube_workload_controls','quota_projects',
    'quota_buckets','quota_method_costs','api_quota_usage','youtube_quota_outcomes','quota_reconciliation_logs']
  loop
    assert exists (select 1 from pg_class where oid = ('public.' || t)::regclass and relrowsecurity), 'RLS disabled on ' || t;
    assert not has_table_privilege('authenticated', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE'), 'Browser table grant on ' || t;
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE'), 'Anonymous table grant on ' || t;
  end loop;
  assert not has_column_privilege('authenticated', 'public.youtube_connections', 'encrypted_refresh_token', 'SELECT');
  assert not has_schema_privilege('authenticated', 'private', 'USAGE');
  for f in select p.oid, p.proname from pg_proc p where pronamespace = 'public'::regnamespace and left(proname,8) = 'phase2a_'
  loop
    assert not has_function_privilege('authenticated', f.oid, 'EXECUTE');
    assert not has_function_privilege('anon', f.oid, 'EXECUTE');
    assert has_function_privilege('service_role', f.oid, 'EXECUTE') = (f.proname <> 'phase2a_activate_project');
  end loop;
  assert not has_table_privilege('service_role','public.api_quota_usage','UPDATE,DELETE,TRUNCATE');
  assert not has_table_privilege('service_role','public.youtube_quota_outcomes','UPDATE,DELETE,TRUNCATE');
  assert not has_table_privilege('service_role','public.quota_reconciliation_logs','UPDATE,DELETE,TRUNCATE');

  insert into auth.users(id,email) values
    (owner_id, owner_id || '@phase2a.invalid'), (admin_id, admin_id || '@phase2a.invalid'),
    (member_id, member_id || '@phase2a.invalid');
  select initial_workspace_id into strict workspace from public.user_profiles where user_id = owner_id;
  select initial_workspace_id into strict other_workspace from public.user_profiles where user_id = admin_id;
  insert into public.workspace_members(workspace_id,user_id,role)
    values (workspace,admin_id,'admin'),(workspace,member_id,'member');

  -- The transaction rolls back the active flag and every fixture, even if the test fails.
  update public.quota_projects set active = false where active;
  project_id := public.phase2a_activate_project(project_code, 2, 0, 100);
  assert (select count(*) from public.quota_buckets where quota_project_id = project_id) = 3;
  assert (select count(*) from public.quota_method_costs m join public.quota_buckets b on b.id = m.quota_bucket_id
    where b.quota_project_id = project_id) = 7;
  assert (select estimated_units from public.quota_method_costs m join public.quota_buckets b on b.id = m.quota_bucket_id
    where b.quota_project_id = project_id and method_name = 'comments.insert') = 50;

  begin
    perform public.phase2a_status(other_workspace, owner_id, project_code);
    raise exception 'Cross-workspace status was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.phase2a_controls(workspace,member_id,true,true,true,true,correlation);
    raise exception 'Member controls were allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.phase2a_reconcile(workspace,member_id,project_code,'general',quota_day,3,correlation);
    raise exception 'Member reconciliation was allowed';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.phase2a_oauth_start(workspace,admin_id,repeat('a',64),'fixture-verifier',correlation);
    raise exception 'Admin OAuth was allowed';
  exception when insufficient_privilege then null;
  end;
  assert (public.phase2a_status(workspace,member_id,project_code)->'connection')::text = 'null';

  perform public.phase2a_oauth_start(workspace,owner_id,repeat('a',64),'fixture-verifier',correlation);
  assert (select count(*) from public.phase2a_oauth_consume(repeat('b',64))) = 0;
  update private.youtube_oauth_states set expires_at = now() - interval '1 second' where workspace_id = workspace;
  assert (select count(*) from public.phase2a_oauth_consume(repeat('a',64))) = 0;
  perform public.phase2a_oauth_start(workspace,owner_id,repeat('c',64),'fixture-verifier',correlation);
  select s.revision into strict revision from public.phase2a_oauth_consume(repeat('c',64)) s;
  assert (select count(*) from public.phase2a_oauth_consume(repeat('c',64))) = 0;
  operation := public.phase2a_admit(workspace,owner_id,project_code,'channels.list','CONNECTION_VERIFY',correlation,revision);
  assert operation->>'decision' = 'ALLOW', 'First admission: ' || operation::text;
  assert operation->>'costVersion' = '1', 'Cost version: ' || operation::text;
  attempt := (operation->>'attemptId')::uuid;
  assert exists (select 1 from public.api_quota_usage u where u.id=attempt and u.decision='ALLOW'),
    'Admission row is missing or has a different persisted decision: ' ||
      coalesce((select to_jsonb(u)::text from public.api_quota_usage u where u.id=attempt),'missing') || ' ' || operation::text;
  perform public.phase2a_finish_attempt(attempt,200,'SUCCESS',12,false,null);
  perform public.phase2a_finish_attempt(attempt,400,'INVALID_REQUEST',14,false,null);
  assert (select reached_google and outcome='SUCCESS' from public.youtube_quota_outcomes where attempt_id=attempt),
    'Idempotent provider outcome for ' || attempt::text || ': ' ||
      coalesce((select to_jsonb(o)::text from public.youtube_quota_outcomes o where attempt_id=attempt), 'missing');
  assert (select correlation_id = correlation and charged_estimate=1 from public.api_quota_usage where id=attempt),
    'Admission correlation or charge missing';

  perform public.phase2a_connection_save(workspace,owner_id,revision,'UC' || repeat('a',22),'Fixture channel',
    null,'fixture-ciphertext','v1',now(),array['scope'],correlation);
  select credential_revision into strict revision from public.youtube_connections where workspace_id = workspace;
  assert not (public.phase2a_status(workspace,member_id,project_code)->'connection' ? 'encrypted_refresh_token');
  begin
    insert into public.youtube_connections(workspace_id,connected_by_user_id,youtube_channel_id,connection_status,
      encrypted_refresh_token,encryption_key_version)
    values (workspace,owner_id,'UC' || repeat('b',22),'CONNECTED','fixture-ciphertext','v1');
    raise exception 'Second active connection was allowed';
  exception when unique_violation then null;
  end;

  perform public.phase2a_controls(workspace,admin_id,true,true,true,true,correlation);
  operation := public.phase2a_admit(workspace,owner_id,project_code,'channels.list','IDENTITY_CHECK',correlation,revision);
  assert operation->>'code' = 'WORKLOAD_PAUSED';
  assert (select reached_google is false and charged_estimate=0 from public.api_quota_usage where id=(operation->>'attemptId')::uuid);
  perform public.phase2a_controls(workspace,admin_id,false,true,true,true,correlation);
  assert public.phase2a_admit(workspace,owner_id,project_code,'videos.list','SCAN',correlation,revision)->>'code' = 'WORKLOAD_PAUSED';
  assert public.phase2a_admit(workspace,owner_id,project_code,'comments.list','MONITOR',correlation,revision)->>'code' = 'WORKLOAD_PAUSED';
  assert public.phase2a_admit(workspace,owner_id,project_code,'comments.insert','PUBLISH',correlation,revision)->>'code' = 'WORKLOAD_PAUSED';
  assert public.phase2a_admit(workspace,owner_id,project_code,'search.list','IDENTITY_CHECK',correlation,revision)->>'code' = 'BUCKET_LIMIT_REACHED';
  assert public.phase2a_admit(workspace,owner_id,project_code,'videos.insert','IDENTITY_CHECK',correlation,revision)->>'code' = 'METHOD_NOT_ACTIVE';
  assert public.phase2a_admit(workspace,owner_id,project_code,'channels.list','IDENTITY_CHECK',correlation,revision,'TOKEN_REFRESH_FAILED')->>'code' = 'TOKEN_REFRESH_FAILED';
  operation := public.phase2a_admit(workspace,owner_id,project_code,'channels.list','IDENTITY_CHECK',correlation,revision);
  assert operation->>'decision' = 'ALLOW_WITH_WARNING';
  failed_attempt := (operation->>'attemptId')::uuid;
  assert public.phase2a_admit(workspace,owner_id,project_code,'channels.list','IDENTITY_CHECK',correlation,revision)->>'code' = 'DAILY_LIMIT_REACHED';
  perform public.phase2a_finish_attempt(failed_attempt,null,'NETWORK_TIMEOUT',8000,true,null);
  assert (select reached_google is null from public.youtube_quota_outcomes where attempt_id=failed_attempt);
  assert (select charged_estimate=1 from public.api_quota_usage where id=failed_attempt);
  observation := public.phase2a_reconcile(workspace, admin_id, project_code,'general',quota_day,5,correlation);
  assert observation->>'recorded' = '2' and observation->>'variance' = '3';
  assert (select estimated from private.yt_meter(project_id,'general',(select starts from private.yt_window(now())))) = 5;
  begin
    update public.api_quota_usage set observed_units = 0 where id = attempt;
    raise exception 'Ledger history was rewritten';
  exception when object_not_in_prerequisite_state then null;
  end;
  begin
    delete from public.youtube_quota_outcomes where attempt_id = attempt;
    raise exception 'Ledger outcome was deleted';
  exception when object_not_in_prerequisite_state then null;
  end;
  begin
    delete from public.quota_reconciliation_logs where id = (observation->>'id')::uuid;
    raise exception 'Reconciliation was deleted';
  exception when object_not_in_prerequisite_state then null;
  end;

  assert public.phase2a_connection_refresh(workspace,owner_id,revision,null,null,null,null,null,null,true,correlation);
  assert (select encrypted_refresh_token is null and connection_status='REAUTHORIZATION_REQUIRED'
    from public.youtube_connections where workspace_id=workspace);
  operation := public.phase2a_disconnect(workspace,owner_id,correlation);
  perform public.phase2a_disconnect_finish(workspace,owner_id,(operation->>'revision')::uuid,
    (operation->>'id')::uuid,'NOT_ATTEMPTED',correlation);
  assert (select connection_status='INACTIVE' from public.youtube_connections where workspace_id=workspace);

  assert (select resets-starts from private.yt_window('2026-03-08 12:00+00')) = interval '23 hours';
  assert (select resets-starts from private.yt_window('2026-11-01 12:00+00')) = interval '25 hours';
  assert (select day from private.yt_window('2026-11-02 07:59:59+00')) = date '2026-11-01';
  assert (select seconds_remaining from private.yt_window('2026-11-02 07:59:59+00')) = 1;
  assert (select day from private.yt_window('2026-11-02 08:00:00+00')) = date '2026-11-02';
end;
$$;

rollback;
