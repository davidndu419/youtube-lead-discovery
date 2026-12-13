-- Execute on the confirmed DEV project after the migration. All fixtures roll back.
begin;
set local plpgsql.check_asserts = on;
do $$
declare actor uuid:=gen_random_uuid(); peer uuid:=gen_random_uuid(); ws uuid; other_ws uuid;
  project text:='scan-test-'||left(replace(gen_random_uuid()::text,'-',''),10); project_id uuid;
  lease uuid:=gen_random_uuid(); replacement uuid:=gen_random_uuid(); correlation uuid:=gen_random_uuid();
  job uuid; second_job uuid; hold uuid; second_hold uuid; rev uuid:=gen_random_uuid(); attempt uuid:=gen_random_uuid();
  items jsonb:='[{"id":"top1","thread":"thread1","parent":null,"name":"Fixture","body":"public fixture","published":"2026-11-01T10:00:00Z","updated":"2026-11-01T10:00:00Z","likes":0}]';
  info jsonb; cursor_state jsonb:='{"parents":[],"threads":"page2","threadsDone":false}'; signature record; t text;
begin
  for signature in select oid from pg_proc where pronamespace='public'::regnamespace and left(proname,8)='phase2b_' loop
    assert not has_function_privilege('authenticated',signature.oid,'execute');
    assert not has_function_privilege('anon',signature.oid,'execute');
    assert has_function_privilege('service_role',signature.oid,'execute');
  end loop;
  foreach t in array array['scan_jobs','scan_job_events','quota_reservations','api_quota_usage','campaign_videos','comments'] loop
    assert (select relrowsecurity from pg_class where oid=('public.'||t)::regclass);
    assert not has_table_privilege('authenticated','public.'||t,'INSERT,UPDATE,DELETE');
    assert not has_table_privilege('anon','public.'||t,'INSERT,UPDATE,DELETE');
  end loop;
  insert into auth.users(id,email) values(actor,actor||'@phase2b.invalid'),(peer,peer||'@phase2b.invalid');
  select initial_workspace_id into strict ws from public.user_profiles where user_id=actor;
  select initial_workspace_id into strict other_ws from public.user_profiles where user_id=peer;
  update public.quota_projects set active=false where active;
  project_id:=public.phase2a_activate_project(project,3,0,0);
  perform public.phase2a_controls(ws,actor,false,false,true,true,correlation);
  insert into public.youtube_connections(workspace_id,connected_by_user_id,youtube_channel_id,encrypted_refresh_token,encryption_key_version,
    connection_status,credential_revision) values(ws,actor,'fixture','fixture','fixture','CONNECTED',rev);
  begin
    perform public.phase2b_queue(ws,peer,'abcDEF01234','ONE_TIME',2,correlation);
    raise exception 'Workspace isolation failed';
  exception when insufficient_privilege then null; end;
  job:=public.phase2b_queue(ws,actor,'abcDEF01234','ONE_TIME',2,correlation);
  assert job=public.phase2b_queue(ws,actor,'abcDEF01234','ONE_TIME',2,gen_random_uuid());
  assert public.phase2b_claim(job,other_ws,lease) is null;
  assert public.phase2b_claim(job,ws,lease)->>'status'='LEASED';
  assert public.phase2b_claim(job,ws,replacement) is null;
  hold:=(public.phase2b_reserve(job,lease,project)->>'id')::uuid;
  assert hold is not null and hold=(public.phase2b_reserve(job,lease,project)->>'id')::uuid;
  assert (public.phase2a_status(ws,actor,project)->'quota'->>'remaining')::int=0;
  second_job:=public.phase2b_queue(ws,actor,'abcDEF01235','CONTINUOUS',1,gen_random_uuid());
  perform public.phase2b_claim(second_job,ws,replacement);
  assert public.phase2b_reserve(second_job,replacement,project)->>'code'='DAILY_LIMIT_REACHED';
  assert public.phase2a_admit(ws,actor,project,'channels.list','IDENTITY_CHECK',correlation,rev)->>'decision'='DEFER_UNTIL_RESET';
  assert public.phase2b_admit(job,lease,project,'videos.list',rev,attempt,null)->>'decision'='ALLOW';
  perform public.phase2a_finish_attempt(attempt,200,'SUCCESS',5,false,null);
  begin
    perform public.phase2b_admit(job,lease,project,'videos.list',rev,attempt,null);
    raise exception 'Duplicate dispatch admitted';
  exception when sqlstate '55000' then null; end;
  assert (select consumed_units=1 and state='RESERVED' from public.quota_reservations where id=hold);
  perform public.phase2a_controls(ws,actor,false,true,true,true,correlation);
  assert public.phase2b_admit(job,lease,project,'commentThreads.list',rev,gen_random_uuid(),null)->>'code'='WORKLOAD_PAUSED';
  perform public.phase2b_failure(job,lease,'WORKLOAD_PAUSED',false,null);
  assert (select state='RELEASED' and released_units=2 from public.quota_reservations where id=hold);
  assert (select status='DEFERRED' and failures=0 from public.scan_jobs where id=job);
  perform public.phase2a_controls(ws,actor,false,false,true,true,correlation);
  update public.quota_projects set planning_budget=30 where id=project_id;
  update public.quota_buckets set configured_limit=30 where quota_project_id=project_id and bucket_key='general';
  update public.scan_jobs set scheduled_for=now() where id=job;
  lease:=gen_random_uuid();
  perform public.phase2b_claim(job,ws,lease);
  second_hold:=(public.phase2b_reserve(job,lease,project)->>'id')::uuid;
  update public.scan_jobs set lease_expires_at=now()-interval '1 second' where id=job;
  update public.quota_reservations set expires_at=now()-interval '1 second' where id=second_hold;
  assert public.phase2b_claim(job,ws,replacement)->>'status'='LEASED';
  assert (select state='EXPIRED' and consumed_units=0 and released_units=reserved_units from public.quota_reservations where id=second_hold);
  begin
    perform public.phase2b_page(job,lease,0,items,cursor_state,true);
    raise exception 'Stale worker saved a page';
  exception when sqlstate '55000' then null; end;
  perform public.phase2b_reserve(job,replacement,project);
  assert public.phase2b_page(job,replacement,0,items,cursor_state,true)->>'status'='RUNNING';
  perform public.phase2b_failure(job,replacement,'NETWORK_TIMEOUT',true,90);
  assert (select status='DEFERRED' and scheduled_for>=now()+interval '90 seconds' and pages_completed=1 and checkpoint=cursor_state from public.scan_jobs where id=job);
  update public.scan_jobs set scheduled_for=now() where id=job;
  lease:=gen_random_uuid();perform public.phase2b_claim(job,ws,lease);perform public.phase2b_reserve(job,lease,project);
  assert public.phase2b_page(job,lease,1,items,cursor_state,true)->>'status'='PARTIAL';
  assert (select comments_fetched=2 and new_comments_inserted=1 from public.scan_jobs where id=job);
  perform public.phase2b_cancel(ws,actor,second_job);
  assert (select status='CANCELLED' from public.scan_jobs where id=second_job);
  job:=public.phase2b_queue(ws,actor,'abcDEF01234','ONE_TIME',1,gen_random_uuid());
  lease:=gen_random_uuid(); perform public.phase2b_claim(job,ws,lease);perform public.phase2b_reserve(job,lease,project);
  assert public.phase2b_page(job,lease,0,items,'{"parents":[],"threadsDone":true}',true)->>'status'='SUCCEEDED';
  assert (select comments_fetched=1 and new_comments_inserted=0 from public.scan_jobs where id=job);
  assert (select count(*)=1 from public.comments where workspace_id=ws and youtube_comment_id='top1');
  assert (select initial_scan_completed from public.campaign_videos where workspace_id=ws and youtube_video_id='abcDEF01234');
  info:=public.phase2b_guard(ws,actor,project);
  assert jsonb_array_length(info->'jobs')=3 and info->>'project'=project and jsonb_array_length(info->'buckets')=3;
  assert jsonb_array_length(public.phase2b_guard(other_ws,peer,project)->'jobs')=0;
  assert jsonb_array_length(info->'blocked')>=2;
  job:=public.phase2b_queue(ws,actor,'abcDEF01236','ONE_TIME',1,gen_random_uuid());
  lease:=gen_random_uuid();perform public.phase2b_claim(job,ws,lease);
  begin
    perform public.phase2b_scan_credential(job,lease,gen_random_uuid(),'fixture','v2',now(),array['readonly'],false);
    raise exception 'Stale credential replacement accepted';
  exception when sqlstate '55000' then null; end;
  rev:=public.phase2b_scan_credential(job,lease,rev,'rotated-fixture','v2',now(),array['readonly'],false);
  assert (select credential_revision=rev and encryption_key_version='v2' from public.youtube_connections where workspace_id=ws);
  perform public.phase2b_scan_credential(job,lease,rev,null,null,null,null,true);
  assert (select connection_status='REAUTHORIZATION_REQUIRED' and encrypted_refresh_token is null from public.youtube_connections where workspace_id=ws);
  assert (select sum(consumed_units) from public.quota_reservations where quota_project_id=project_id)=
      (select sum(charged_estimate) from public.api_quota_usage where quota_project_id=project_id);
end $$;
rollback;

