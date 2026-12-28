begin;
set local plpgsql.check_asserts=on;
do $$
declare actor uuid:=gen_random_uuid(); w uuid; c uuid:=gen_random_uuid(); profile uuid; version uuid; source uuid; link uuid;
 candidate uuid; token uuid; v jsonb; n int; job uuid;
begin
 insert into auth.users(id,email) values(actor,actor||'@phase6.invalid');
 select initial_workspace_id into strict w from public.user_profiles where user_id=actor;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 assert not has_function_privilege('anon','public.phase6(uuid,text,jsonb)','execute');
 assert not has_function_privilege('authenticated','public.phase6_worker(uuid,text,jsonb)','execute');
 assert not has_table_privilege('authenticated','public.ai_usage','insert');
 assert not has_table_privilege('authenticated','private.ai_jobs','update');
 assert not (public.phase6(w)->>'enabled')::boolean;
 perform public.phase6(w,'configure','{"enabled":true,"fallback":true,"primary":"Gemini","limit":1,"automatic":false,"mode":"APPROVAL_REQUIRED","generation":false,"classification":false}');
 version:=public.save_keyword_draft(w,'AI test','','[{"phrase":"edit","kind":"POSITIVE","weight":40,"hard":false,"mode":"PHRASE","enabled":true},{"phrase":"block","kind":"EXCLUSION","weight":-10,"hard":true,"mode":"PHRASE","enabled":true}]',60,0,false);
 select profile_id into strict profile from public.keyword_profile_versions where id=version;
 perform public.activate_keyword_version(version);
 perform public.phase3_action(w,actor,gen_random_uuid(),c,'create',jsonb_build_object('name','AI test','mode','ONE_TIME'));
 perform public.assign_keyword_profile(c,profile);
 perform public.phase6(w,'guidance',jsonb_build_object('campaign',c,'context','{"objective":"Editing requests"}'::jsonb));
 for n in 1..3 loop
 insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,author_channel_id,text_original,published_at)
 values(w,'ai'||n,'t'||n,'abcDEF01234','UC'||repeat('A',22),case n when 1 then 'unrelated' when 2 then 'edit block' else 'edit' end,now()) returning id into source;
 insert into public.campaign_comments(workspace_id,campaign_id,comment_id) values(w,c,source) returning id into link;
 end loop;
 perform public.reprocess_campaign_comments(c);
 perform public.phase6(w,'reprocess',jsonb_build_object('campaign',c));
 assert (select count(*)=1 from private.ai_jobs where workspace_id=w);
 -- Synthetic mixed queues. Roll back before exercising individual dispatch rules.
 begin
   for n in 1..30 loop
    insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,author_channel_id,text_original,published_at)
     values(w,'load-'||n,'thread-'||n,'abcDEF01234','UC'||lpad(n::text,22,'0'),'edit',now()) returning id into source;
    insert into public.campaign_comments(workspace_id,campaign_id,comment_id) values(w,c,source);
    insert into private.translation_jobs(workspace_id,source_entity_type,source_entity_id,source_text_hash,source_language,target_language,idempotency_key)
     values(w,'comment',source,private.sha256_hex('edit'),'en','fr',source::text);
    insert into public.campaign_videos(workspace_id,campaign_id,youtube_video_id,video_url,next_scan_at)
     values(w,c,lpad(n::text,11,'0'),'fixture-'||n,now());
   end loop;
   perform private.campaign_enqueue((select x from public.campaigns x where id=c),'INITIAL_SCAN',actor,gen_random_uuid());
   perform public.reprocess_campaign_comments(c);
   assert (select count(*)=31 from private.ai_jobs where workspace_id=w);
   assert (select count(*)=30 from private.translation_jobs where workspace_id=w);
   assert (select count(*)=30 from public.scan_jobs where workspace_id=w);
   assert (select count(*)=91 from private.phase9_queue where private.phase9_queue.w=(select initial_workspace_id from public.user_profiles where user_id=actor));
   raise sqlstate 'Z1010';
 exception when sqlstate 'Z1010' then null;end;
 update private.ai_jobs set state='PROCESSING',lease=gen_random_uuid(),attempts=1,due=now()+interval '1 minute' where workspace_id=w returning lease into strict token;
 assert public.phase6_worker(token,'claim')->'task'->>'comment'='edit';
 assert public.phase6_worker(token,'reserve','{"provider":"Gemini"}')='true';
 assert public.phase6_worker(token,'reserve','{"provider":"Gemini"}')='false';
 perform public.phase6_worker(token,'record','{"provider":"Gemini","input":10,"output":5,"value":{"classification":"RELEVANT","reason":"Requested editing."}}');
 select id into strict candidate from public.potential_engagements where campaign_comment_id=link and qualification_source='AI';
 perform public.review_prospect(w,candidate,'REVIEWED');
 v:=jsonb_build_object('candidate',candidate);
 perform public.phase6(w,'generate',v);
 update private.ai_jobs set state='PROCESSING',lease=gen_random_uuid(),attempts=1,due=now()+interval '1 minute' where workspace_id=w and prompt='reply_v1' returning lease,id into strict token,job;
 assert public.phase6_worker(token,'reserve','{"provider":"Gemini"}')='false';
 assert public.phase6_worker(token,'reserve','{"provider":"Groq"}')='true';
 perform public.phase6_worker(token,'record','{"provider":"Groq","value":{"reply":"What style do you prefer?"}}');
 v:=v||jsonb_build_object('job',job,'text','What format would help?');
 perform public.phase6(w,'edit',v);
 assert public.phase6(w,'status',v)->'recent'->0->>'final_text'='What format would help?';
 perform public.phase6(w,'reject',v);
 begin perform public.phase6(w,'approve',v); raise exception 'Rejected draft accepted'; exception when invalid_parameter_value then null; end;
 perform public.phase6(w,'generate',v);
 assert not exists(select from public.reply_jobs where workspace_id=w);
 update private.ai_jobs set state='PROCESSING',lease=gen_random_uuid(),attempts=1,due=now()+interval '1 minute' where workspace_id=w and prompt='reply_v1' and generation=2 returning lease,id into strict token,job;
 update public.app_settings set ai_limit=5 where workspace_id=w;
 assert public.phase6_worker(token,'reserve','{"provider":"Groq"}')='true';
 perform public.phase6_worker(token,'record','{"provider":"Groq","value":{"reply":"What format do you prefer?"}}');
 v:=v||jsonb_build_object('job',job);
 insert into public.youtube_workload_controls(workspace_id,pause_all,pause_publishing,pause_monitoring) values(w,false,false,false)
 on conflict(workspace_id) do update set pause_all=false,pause_publishing=false,pause_monitoring=false;
 insert into public.youtube_connections(workspace_id,connected_by_user_id,youtube_channel_id,credential_revision,connection_status,granted_scopes,encrypted_refresh_token,encryption_key_version)
 values(w,actor,'UC'||repeat('O',22),gen_random_uuid(),'CONNECTED',array['https://www.googleapis.com/auth/youtube.force-ssl'],'fixture','fixture');
 assert public.phase6(w,'approve',v)->>'state'='QUEUED';
 assert public.phase6(w,'approve',v)->>'state'='Already approved';
 assert (select count(*)=1 from public.reply_jobs where workspace_id=w and source_text=v->>'text' and generated_by='AI');
 begin perform public.phase6(w,'edit',v);raise exception 'Edited approved text';exception when invalid_parameter_value then null;end;
 perform public.phase6(w,'guidance',jsonb_build_object('campaign',c,'context','{"objective":"New objective"}'::jsonb));
 perform public.phase6(w,'reprocess',jsonb_build_object('campaign',c));
 update private.ai_jobs set state='PROCESSING',lease=gen_random_uuid(),due=now()+interval '1 minute' where workspace_id=w and revision=3 returning lease into strict token;
 perform public.phase6_worker(token,'fail','{"error":"POLICY_BLOCKED"}');
 assert (select decision_source='Manual fallback' and processing_status='NOT_RELEVANT' from public.campaign_comments where id=link);
 assert (select status='REVIEWED' from public.potential_engagements where id=candidate);
 -- Simulate a worker interruption and disable AI while a replacement holds the lease.
 perform public.phase6(w,'guidance',jsonb_build_object('campaign',c,'context','{"objective":"Cancellation fixture"}'::jsonb));
 perform public.phase6(w,'reprocess',jsonb_build_object('campaign',c));
 update private.ai_jobs set state='PROCESSING',attempts=3,lease=gen_random_uuid(),due=now()-interval '1 minute'
 where workspace_id=w and revision=4 returning lease into strict token;
 begin perform public.phase6_worker(token,'claim');raise exception 'Expired worker admitted';exception when no_data_found then null;end;
 update private.ai_jobs set due=now()+interval '1 minute' where lease=token;
 update public.app_settings set ai_mode_default='MANUAL' where workspace_id=w;
 assert (select state='CANCELLED' and lease is null from private.ai_jobs where workspace_id=w and revision=4);
 assert (select processing_status='NOT_RELEVANT' and decision_source='Manual' from public.campaign_comments where id=link);
 assert (select count(*)=1 from private.ai_jobs where workspace_id=w and classification='RELEVANT');
 assert (select count(*)=3 from public.ai_usage where workspace_id=w);
 begin perform public.phase6_worker(token,'record','{"provider":"Gemini"}');raise exception 'Cancelled worker admitted';exception when no_data_found then null;end;
end $$;
rollback;
