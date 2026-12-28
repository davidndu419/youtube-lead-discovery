-- Synthetic rows and all ledger entries roll back together. No provider requests.
begin;
set local plpgsql.check_asserts=on;
do $$
declare actor uuid:=gen_random_uuid(); member_id uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 w uuid; camp uuid:=gen_random_uuid(); v uuid; profile uuid; source uuid; cc uuid; e uuid; d uuid:=gen_random_uuid();
 j uuid; owner_id uuid:=gen_random_uuid(); operator_id text:='UC'||repeat('O',22); prospect text:='UC'||repeat('P',22);
 rev uuid:=gen_random_uuid(); project text; result jsonb; replies jsonb; mid uuid; conv uuid; first_time timestamptz:=now(); cost int; ticket uuid;
begin
 insert into auth.users(id,email) select id,id||'@phase8.invalid' from unnest(array[actor,member_id,outsider]) id;
 select initial_workspace_id into strict w from public.user_profiles where user_id=actor;
 insert into public.workspace_members(workspace_id,user_id,role) values(w,member_id,'member');
 perform set_config('request.jwt.claim.sub',actor::text,true);
 assert public.phase8_inbox(w,actor,'conversations',null,0,'')='[]'::jsonb;
 v:=public.save_keyword_draft(w,'Reply test','','[{"phrase":"edit","kind":"POSITIVE","weight":40,"hard":false,"mode":"PHRASE","enabled":true}]',40,0,false);
 select profile_id into profile from public.keyword_profile_versions where id=v;
 perform public.activate_keyword_version(v);
 perform public.phase3_action(w,actor,gen_random_uuid(),camp,'create','{"name":"Reply test","mode":"ONE_TIME"}');
 perform public.assign_keyword_profile(camp,profile);
 insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,author_channel_id,text_original,published_at)
 values(w,'parent','thread','abcDEF01234',prospect,'edit',now()) returning id into source;
 insert into public.campaign_comments(workspace_id,campaign_id,comment_id) values(w,camp,source) returning id into cc;
 perform public.reprocess_campaign_comments(camp);
 select id into strict e from public.potential_engagements where campaign_comment_id=cc;
 perform public.review_prospect(w,e,'REVIEWED');
 assert public.phase8_submit(w,actor,e,false,d,'Human reply',true,false)->>'state'='WRITE_SCOPE_REQUIRED';
 assert not exists(select from public.reply_jobs where workspace_id=w);
 insert into public.youtube_workload_controls(workspace_id,pause_all,pause_publishing,pause_monitoring) values(w,false,false,false)
 on conflict(workspace_id) do update set pause_all=false,pause_publishing=false,pause_monitoring=false;
 insert into public.youtube_connections(workspace_id,connected_by_user_id,youtube_channel_id,credential_revision,connection_status,granted_scopes,encrypted_refresh_token,encryption_key_version)
 values(w,actor,operator_id,rev,'CONNECTED',array['https://www.googleapis.com/auth/youtube.force-ssl'],'fixture','fixture');
 result:=public.phase8_submit(w,actor,e,false,d,'Human reply',true,false);
 assert result->>'state'='QUEUED'; j:=(result->>'job')::uuid;
 assert public.phase8_submit(w,actor,e,false,d,'Human reply',true,false)=result;
 assert (select count(*)=1 from public.reply_jobs where workspace_id=w);
 begin perform public.phase8_submit(w,member_id,e,false,gen_random_uuid(),'Denied',true,false); raise exception 'Member published'; exception when insufficient_privilege then null; end;
 begin perform public.phase8_inbox(w,outsider,'conversations',null,0,''); raise exception 'Outsider read'; exception when insufficient_privilege then null; end;
 assert not has_function_privilege('authenticated','public.phase8_published(uuid,uuid,text,timestamptz)','EXECUTE');
 assert not has_table_privilege('authenticated','public.reply_jobs','UPDATE');
 update public.reply_jobs set due_at='-infinity' where id=j;
 perform private.engagement_tick();
 select t.ticket into strict ticket from private.engagement_ticks t where t.job=j;
 result:=public.phase8_claim(ticket);
 assert result->>'kind'='publish' and (result->>'id')::uuid=j;
 assert public.phase8_claim(ticket) is null;
 owner_id:=(result->>'lease')::uuid;
 select project_identifier into strict project from public.quota_projects where active;
 update public.youtube_workload_controls set pause_publishing=true where workspace_id=w;
 assert public.phase8_admit(j,owner_id,'comments.insert',project,rev,null)->>'code'='WORKLOAD_PAUSED';
 update public.youtube_workload_controls set pause_publishing=false where workspace_id=w;
 perform public.phase8_reserve(j,owner_id,project);
 -- Phase 9 stop between reservation and dispatch. Roll back this branch to test normal publication below.
 begin
   perform public.phase9(w,'stop');
   assert exists(select from public.reply_jobs where id=j and publishing_status='FAILED' and lease is null);
   assert exists(select from public.quota_reservations where reply_job_id=j and state='RELEASED' and consumed_units=0);
   assert exists(select from public.youtube_workload_controls where workspace_id=w and pause_publishing and not pause_all and not pause_monitoring);
   raise sqlstate 'Z9001';
 exception when sqlstate 'Z9001' then null; end;
 result:=public.phase8_admit(j,owner_id,'comments.insert',project,rev,null); assert result->>'decision'='ALLOW',result::text;
 select estimated_units into strict cost from public.api_quota_usage where id=(result->>'attemptId')::uuid;
 perform public.phase2a_finish_attempt((result->>'attemptId')::uuid,null,'NETWORK_TIMEOUT',8000,false,null);
 assert (select reserved_units=cost and consumed_units=cost and state='CONSUMED' from public.quota_reservations where reply_job_id=j);
 perform public.phase8_failure(j,owner_id,'NETWORK_TIMEOUT');
 assert (select publishing_status='PUBLICATION_UNKNOWN' from public.reply_jobs where id=j);
 update public.reply_jobs set publishing_status='RECONCILING',lease=owner_id,lease_until=now()+interval '2 minutes' where id=j;
 begin perform public.phase8_admit(j,owner_id,'comments.insert',project,rev,null); raise exception 'Blind retry admitted'; exception when insufficient_privilege then null; end;
 assert public.phase8_admit(j,owner_id,'comments.list',project,rev,null)->>'decision'='ALLOW';
 perform public.phase8_published(j,owner_id,'outbound',first_time);
 assert not exists(select from public.conversations where workspace_id=w);
 select id into strict mid from public.monitor_jobs where workspace_id=w;
 update public.monitor_jobs set lease_owner=owner_id::text,lease_expires_at=now()+interval '2 minutes' where id=mid;
 replies:=jsonb_build_array(jsonb_build_object('id','unrelated','parent','parent','author','other','published',first_time+interval '2 seconds','body','hi'),
 jsonb_build_object('id','old','parent','parent','author',prospect,'published',first_time-interval '1 day','body','old'),
 jsonb_build_object('id','own','parent','parent','author',operator_id,'published',first_time+interval '1 hour','body','own'));
 perform public.phase8_observe(mid,owner_id,replies,null);
 assert not exists(select from public.conversations where workspace_id=w);
 replies:=jsonb_build_array(jsonb_build_object('id','response','parent','parent','author',prospect,'published',first_time+interval '2 seconds','body','hello'));
 for i in 1..2 loop
   update public.monitor_jobs set lease_owner=owner_id::text,lease_expires_at=now()+interval '2 minutes' where id=mid;
   perform public.phase8_observe(mid,owner_id,replies,null);
 end loop;
 select id into strict conv from public.conversations where workspace_id=w and unread_count=1;
 assert (select count(*)=2 from public.conversation_messages where conversation_id=conv);
 assert (select count(*)=1 from public.notifications where conversation_id=conv and user_id=actor);
 assert public.phase8_inbox(w,actor,'messages',conv,0,'')->0->>'sender_type'='OPERATOR';
 begin
   select jsonb_agg(jsonb_build_object('id','more-'||i,'parent','parent','author',prospect,'published',first_time+i*interval '1 minute','body','synthetic')) into replies from generate_series(1,50)i;
   for k in 1..2 loop
     update public.monitor_jobs set lease_owner=owner_id::text,lease_expires_at=now()+interval '2 minutes' where id=mid;
     perform public.phase8_observe(mid,owner_id,replies,null);
   end loop;
   assert (select count(*)=52 from public.conversation_messages where conversation_id=conv);
   assert jsonb_array_length(public.phase8_inbox(w,actor,'messages',conv,0,''))=50;
   assert jsonb_array_length(public.phase8_inbox(w,actor,'messages',conv,50,''))=2;
   assert jsonb_array_length(public.phase8_inbox(w,actor,'notifications',null,0,''))=25;
   raise sqlstate 'Z1011';
 exception when sqlstate 'Z1011' then null;end;
 perform public.phase8_inbox(w,actor,'conversationRead',conv,0,'');
 assert (select unread_count=0 from public.conversations where id=conv);
 perform public.phase8_inbox(w,member_id,'notificationRead',(select id from public.notifications where conversation_id=conv and user_id=actor),0,'');
 assert (select read_at is null from public.notifications where conversation_id=conv and user_id=actor);
 perform public.phase8_inbox(w,actor,'notificationRead',(select id from public.notifications where conversation_id=conv and user_id=actor),0,'');
 assert (select read_at is not null from public.notifications where conversation_id=conv and user_id=actor);
 assert public.phase8_submit(w,actor,conv,true,gen_random_uuid(),'Follow up',true,false)->>'state'='QUEUED';
 select id into strict j from public.reply_jobs where conversation_id=conv;
 owner_id:=gen_random_uuid();
 update public.reply_jobs set publishing_status='RESERVED',lease=owner_id,lease_until=now()+interval '2 minutes' where id=j;
 perform public.phase8_reserve(j,owner_id,project);
 perform public.phase8_failure(j,owner_id,'WRITE_SCOPE_REQUIRED');
 assert exists(select from public.quota_reservations where reply_job_id=j and state='RELEASED' and consumed_units=0);
 assert exists(select from public.youtube_connections where workspace_id=w and connection_status='CONNECTED' and not ('https://www.googleapis.com/auth/youtube.force-ssl'=any(granted_scopes)));
 assert public.phase8_submit(w,actor,conv,true,gen_random_uuid(),'Without consent',true,false)->>'state'='WRITE_SCOPE_REQUIRED';
 update public.youtube_connections set granted_scopes=array['https://www.googleapis.com/auth/youtube.readonly','https://www.googleapis.com/auth/youtube.force-ssl'],
   credential_revision=gen_random_uuid() where workspace_id=w;
 assert public.phase8_submit(w,actor,conv,true,gen_random_uuid(),'After reauthorization',true,false)->>'state'='QUEUED';
 perform public.phase9(w,'stop');
 assert not exists(select from public.reply_jobs where workspace_id=w and publishing_status in ('QUEUED','RESERVED'));
 perform private.phase9_scrub(w,source);
 assert not exists(select from public.conversation_messages where workspace_id=w);
 assert not exists(select from public.notifications where conversation_id=conv);
 assert not exists(select from public.message_drafts where workspace_id=w);
 assert not exists(select from public.reply_jobs where workspace_id=w and (published_text is not null or source_text<>'[removed]'));
 assert exists(select from public.conversations where id=conv and status='CLOSED');
 assert exists(select from public.api_quota_usage where workspace_id=w);
end $$;
rollback;
