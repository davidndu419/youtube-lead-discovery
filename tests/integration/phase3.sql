-- Cloud DEV only. No network dispatch; simulate terminal worker results in this transaction.
begin;
set local plpgsql.check_asserts=on;
do $$
declare actor uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); ws uuid;
  c uuid:=gen_random_uuid(); once_id uuid:=gen_random_uuid(); req uuid:=gen_random_uuid();
  v uuid; j public.scan_jobs; mode jsonb:='{"name":"Campaign fixture","mode":"CONTINUOUS","interval":15}';
  metadata jsonb:='{"video":"abcDEF01234","channel":"fixture","title":"First","published":"2026-01-01T00:00:00Z"}';
begin
  insert into auth.users(id,email) values(actor,actor||'@phase3.invalid'),(outsider,outsider||'@phase3.invalid');
  select initial_workspace_id into strict ws from public.user_profiles where user_id=actor;
  assert not has_function_privilege('authenticated','public.phase3_action(uuid,uuid,uuid,uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','public.phase3_action(uuid,uuid,uuid,uuid,text,jsonb)','execute');
  begin
    perform public.phase3_action(ws,actor,req,c,'create',mode||'{"interval":1}');
    raise exception 'Unsafe interval accepted';
  exception when check_violation then null; end;
  assert public.phase3_action(ws,actor,req,c,'create',mode)=c;
  assert public.phase3_action(ws,actor,req,c,'create',mode)=c;
  begin
    perform public.phase3_action(ws,outsider,req,c,'pause','{}');
    raise exception 'Cross-workspace action accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.phase3_action(ws,actor,req,c,'resume','{}');
    raise exception 'Draft resumed';
  exception when invalid_parameter_value then null; end;
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'add',metadata);
  begin
    perform public.phase3_action(ws,actor,gen_random_uuid(),c,'add',metadata);
    raise exception 'Duplicate attached';
  exception when unique_violation then null; end;
  assert not exists(select from public.scan_jobs where campaign_id=c);
  perform public.phase2a_controls(ws,actor,false,false,true,true,req);
  insert into public.youtube_connections(workspace_id,connected_by_user_id,youtube_channel_id,encrypted_refresh_token,encryption_key_version,connection_status)
    values(ws,actor,'fixture','fixture','fixture','CONNECTED');
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'start','{}');
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'start','{}');
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'scanNow','{}');
  select * into strict j from public.scan_jobs where campaign_id=c;
  assert j.job_type='INITIAL_SCAN';
  perform public.phase2b_claim(j.id,ws,gen_random_uuid());
  perform private.scan_end(j,'SUCCEEDED',null,null);
  select id into strict v from public.campaign_videos where campaign_id=c;
  assert (select next_scan_at=now()+interval '15 minutes' from public.campaign_videos where id=v);
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'edit',mode||'{"interval":30}');
  assert (select next_scan_at=now()+interval '30 minutes' from public.campaign_videos where id=v);
  update public.campaign_videos set next_scan_at=now()-interval '1 second' where id=v;
  perform public.phase2b_control(ws,actor,'scanning',true,req);
  perform private.campaign_tick();
  assert (select count(*)=1 from public.scan_jobs where campaign_id=c);
  assert (select status='ACTIVE' from public.campaigns where id=c);
  perform public.phase2b_control(ws,actor,'scanning',false,req);
  perform private.campaign_tick();
  assert (select count(*)=2 from public.scan_jobs where campaign_id=c);
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'pause','{}');
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'pause','{}');
  perform private.campaign_tick();
  assert (select count(*)=2 from public.scan_jobs where campaign_id=c);
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'resume','{}');
  assert (select count(*)=3 from public.scan_jobs where campaign_id=c);
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'stop','{}');
  perform private.campaign_tick();
  assert (select count(*)=3 from public.scan_jobs where campaign_id=c);
  perform public.phase3_action(ws,actor,gen_random_uuid(),once_id,'create','{"name":"One time","mode":"ONE_TIME"}');
  perform public.phase3_action(ws,actor,gen_random_uuid(),once_id,'add',metadata);
  perform public.phase3_action(ws,actor,gen_random_uuid(),once_id,'add',metadata||'{"video":"abcDEF01235"}');
  perform public.phase3_action(ws,actor,gen_random_uuid(),once_id,'start','{}');
  for j in select * from public.scan_jobs where campaign_id=once_id loop
    perform public.phase2b_claim(j.id,ws,gen_random_uuid());
    if j.youtube_video_id='abcDEF01235' then perform private.scan_end(j,'FAILED','COMMENTS_DISABLED',null);
    else perform private.scan_end(j,'SUCCEEDED',null,null); end if;
  end loop;
  perform private.campaign_tick();
  assert (select status='COMPLETED' and next_scan_at is null from public.campaigns where id=once_id);
  assert (select count(*)=2 from public.scan_jobs where campaign_id=once_id);
  perform public.phase3_action(ws,actor,gen_random_uuid(),once_id,'scanNow','{}');
  assert (select count(*)=4 from public.scan_jobs where campaign_id=once_id);
  perform public.phase3_action(ws,actor,gen_random_uuid(),c,'remove',jsonb_build_object('id',v));
  assert (select deactivated_at is not null from public.campaign_videos where id=v);
  assert (select count(*)=1 from public.audit_logs where target_id=c and action='campaign.schedule_changed');
end $$;
rollback;
