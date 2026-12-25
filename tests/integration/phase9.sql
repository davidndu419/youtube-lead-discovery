begin;
set local plpgsql.check_asserts=on;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); w uuid; z uuid; c uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); cp uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); res jsonb; token uuid;
begin
 insert into auth.users(id,email) values(a,a||'@phase9.invalid'),(b,b||'@phase9.invalid');
 select initial_workspace_id into strict w from public.user_profiles where user_id=a;
 select initial_workspace_id into strict z from public.user_profiles where user_id=b;
 assert not has_function_privilege('anon','public.phase9(uuid,text,jsonb)','execute');
 assert not has_function_privilege('authenticated','private.phase9_sweep(uuid)','execute');
 assert not has_function_privilege('authenticated','public.phase9_refresh(uuid,text,jsonb)','execute');
 perform set_config('request.jwt.claim.sub',a::text,true);
 assert public.phase9(w)->'audit' is not null;
 assert public.phase9_history(w)='[]'::jsonb;
 assert not has_table_privilege('authenticated','public.deletion_requests','INSERT');
 assert not has_table_privilege('authenticated','public.retention_jobs','UPDATE');
 assert not has_table_privilege('authenticated','public.quota_allocations','UPDATE');
 begin perform public.phase9(w,'unlock');raise exception 'unlock';exception when insufficient_privilege then null;end;
 begin perform public.phase9(w,'delete','{"scope":"YOUTUBE","confirm":"DELETE"}');raise exception 'confirmation';exception when insufficient_privilege then null;end;

 begin perform public.phase9(z,'stop');raise exception 'isolation';exception when insufficient_privilege then null;end;
 insert into public.workspace_members(workspace_id,user_id,role) values(w,b,'member');
 perform set_config('request.jwt.claim.sub',b::text,true);
 assert public.phase9(w)->'audit' is null;
 begin perform public.phase9_history(w);raise exception 'diagnostics';exception when insufficient_privilege then null;end;
 begin perform public.phase9(w,'stop');raise exception 'member stop';exception when insufficient_privilege then null;end;
 begin perform public.phase9(w,'delete','{"scope":"WORKSPACE","confirm":"DELETE WORKSPACE"}');raise exception 'member deletion';exception when insufficient_privilege then null;end;
 update public.workspace_members set role='admin' where workspace_id=w and user_id=b;
 perform public.phase9(w,'stop');
 assert (public.phase9(w)->>'publishingPaused')::boolean;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.phase9(w,'notifications','{"enabled":false}');
 insert into public.notifications(workspace_id,user_id,event_key,event_type,title,body) values(w,a,'x','OPERATIONS','test','test');
 assert not exists(select from public.notifications where workspace_id=w and user_id=a);
 perform public.phase9(w,'notifications','{"enabled":true}');
 insert into public.notifications(workspace_id,user_id,event_key,event_type,title,body) values(w,a,'x','OPERATIONS','test','test');
 assert exists(select from public.notification_deliveries where workspace_id=w);
 insert into public.campaigns(id,workspace_id,name,created_by) values(cp,w,'Retention',a);
 insert into public.campaign_videos(id,workspace_id,campaign_id,youtube_video_id,video_url,source_data_fetched_at)
 values(v,w,cp,'abcDEF01234','fixture',now()-interval '29 days 1 hour');
 insert into public.people(id,workspace_id,youtube_channel_id,display_name) values(p,w,'UC'||repeat('P',22),'Test');
 insert into public.comments(id,workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,author_person_id,text_original,published_at)
 values(c,w,'fixture','thread','abcDEF01234',p,'Synthetic',now());
 insert into public.translation_records(workspace_id,source_entity_type,source_entity_id,source_text_hash,source_language,target_language,translated_text,provider,model,status)
 values(w,'comment',c,'fixture','en','fr','Bonjour','deepl_free','deepl-v2-free','COMPLETED');
 assert private.phase9_sweep(w)=0;
 assert (public.phase9(w)->'maintenance'->>'Refresh due')::int=1;
 insert into public.youtube_connections(workspace_id,connected_by_user_id,youtube_channel_id,credential_revision,connection_status,granted_scopes,encrypted_refresh_token,encryption_key_version)
 values(w,a,'UC'||repeat('K',22),gen_random_uuid(),'CONNECTED','{}','fixture','1');
 update public.youtube_connections set last_verified_at=now() where workspace_id=w;
 assert public.phase9_held(w);
 perform private.phase9_sweep(w);
 select ticket into strict token from public.retention_jobs where workspace_id=w and source_entity_id=v;
 assert public.phase9_refresh(token,'claim')->>'kind'='video';
 assert public.phase9_refresh(token,'claim') is null;
 update public.retention_jobs set lease_until=now()-interval '1 second' where ticket=token;
 perform private.phase9_sweep(w);
 assert public.phase9_refresh(token,'claim') is null;
 update public.retention_jobs set scheduled_for=now() where workspace_id=w;
 perform private.phase9_sweep(w);
 select ticket into strict token from public.retention_jobs where workspace_id=w and source_entity_id=v;
 perform public.phase9_refresh(token,'claim');
 perform public.phase9_refresh(token,'failure');
 assert (select source_data_last_refreshed_at is null from public.campaign_videos where id=v);
 update public.retention_jobs set scheduled_for=now() where workspace_id=w;
 perform private.phase9_sweep(w);
 select ticket into strict token from public.retention_jobs where workspace_id=w and source_entity_id=v;
 perform public.phase9_refresh(token,'claim');
 assert public.phase9_refresh(token,'video','{"id":"abcDEF01234","title":"Fresh","channel":"abc","published":"2026-01-01"}')='true'::jsonb;
 assert (select source_data_last_refreshed_at=now() from public.campaign_videos where id=v);
 update public.comments set source_data_fetched_at=now()-interval '31 days' where id=c;
 update public.youtube_workload_controls set pause_all=true where workspace_id=w;
 assert private.phase9_sweep(w)=1;
 assert private.phase9_sweep(w)=0;
 assert not exists(select from public.translation_records where workspace_id=w);
 assert (select text_original='[removed]' from public.comments where id=c);
 assert (select display_name is null from public.people where id=p);
 perform public.phase2a_disconnect(w,a,gen_random_uuid());
 assert exists(select from public.deletion_requests where workspace_id=w);
 perform private.phase9_sweep(w);
 assert not exists(select from public.retention_jobs where workspace_id=w and status='FAILED');
 assert (select status='COMPLETE' from public.deletion_requests where workspace_id=w);
 perform public.phase9(w,'delete','{"scope":"WORKSPACE","confirm":"DELETE WORKSPACE"}');
 perform public.phase9(w,'delete','{"scope":"WORKSPACE","confirm":"DELETE WORKSPACE"}');
 assert (select count(*)=1 from public.deletion_requests where workspace_id=w and request_scope='WORKSPACE');
 perform private.phase9_sweep(w);
 assert exists(select from public.audit_logs where workspace_id=w and action='operations.delete');
 assert not exists(select from public.deletion_requests where workspace_id=z);
 begin insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,text_original,published_at)
 values(w,'stale','thread','abcDEF01234','Stale',now());raise exception 'stale recreation'; exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.phase9(z,'delete','{"scope":"ACCOUNT","confirm":"DELETE ACCOUNT"}');
 assert exists(select from public.deletion_requests where workspace_id=z and requested_by=b and status='REVIEW');

end $$;
rollback;
