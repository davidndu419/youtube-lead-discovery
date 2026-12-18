-- Rollback only. No provider credentials or network calls.
begin;
set local plpgsql.check_asserts=on;
do $$
declare owner_id uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); member_id uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 w uuid; c uuid:=gen_random_uuid(); v1 uuid; v2 uuid; p uuid; missing uuid; job uuid; lease uuid:=gen_random_uuid(); payload jsonb; cfg jsonb; result jsonb;
begin
 insert into auth.users(id,email) select id,id||'@phase4.invalid' from unnest(array[owner_id,admin_id,member_id,outsider]) id;
 select initial_workspace_id into strict w from public.user_profiles where user_id=owner_id;
 insert into public.workspace_members(workspace_id,user_id,role) values(w,admin_id,'admin'),(w,member_id,'member');
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 perform public.phase3_action(w,owner_id,gen_random_uuid(),c,'create','{"name":"Fixture","mode":"ONE_TIME"}');
 perform public.phase3_action(w,owner_id,gen_random_uuid(),c,'add','{"video":"abcDEF01234","channel":"fixture","title":"First","published":"2026-01-01T00:00:00Z"}');
 perform public.phase2a_controls(w,owner_id,false,false,true,true,gen_random_uuid());
 insert into public.youtube_connections(workspace_id,connected_by_user_id,youtube_channel_id,encrypted_refresh_token,encryption_key_version,connection_status)
 values(w,owner_id,'fixture','fixture','fixture','CONNECTED');
 perform public.phase3_action(w,owner_id,gen_random_uuid(),c,'start','{}');
 select id into strict job from public.scan_jobs where campaign_id=c;
 perform public.phase2b_claim(job,w,lease);
 select jsonb_agg(jsonb_build_object('phrase',s,'kind',case when n<5 then 'POSITIVE' else 'EXCLUSION' end,'enabled',n<>4,'weight',weight,'hard',n=5,'mode','PHRASE'))
 into cfg from (values(1,'video editor',40),(2,'busco',20),(3,'edição',60),(4,'ignored',80),(5,'hire me',0),(6,'portfolio',-30)) t(n,s,weight);
 set local role authenticated;
 v1:=public.save_keyword_draft(w,'Editors','Fixture',cfg,40,15,true);
 select profile_id into strict p from public.keyword_profile_versions where id=v1;
 begin
 perform public.save_keyword_draft(w,'Editors','',cfg||jsonb_build_array(cfg->0||'{"phrase":"VIDEO   EDITOR!"}'),40,15,true,p,v1);
 raise exception 'Duplicate accepted'; exception when unique_violation then null; end;
 perform public.activate_keyword_version(v1);
 begin
 perform public.save_keyword_draft(w,'Editors','',cfg,20,0,false,p,v1);
 raise exception 'Activated version mutated'; exception when no_data_found then null; end;
 perform public.assign_keyword_profile(c,p);
 select jsonb_agg(jsonb_build_object('id','test'||n,'thread','thread'||n,'name','Fixture','body',body,'published','2026-12-01T00:00:00Z')) into payload
 from (values(1,'VIDEO   editor!'),(2,'busco video-editor?'),(3,'video editor hire me'),(4,'ignored?'),(5,'video editorial'),(6,'video editor portfolio'),(7,U&'edic\0327a\0303o'),(8,'busco?')) t(n,body);
 reset role;
 perform public.phase2b_page(job,lease,0,payload,'{"parents":[],"threadsDone":true}',true);
 set local role authenticated;
 result:=public.campaign_relevance(c);
 assert result->'summary'='{"observed":8,"relevant":3,"irrelevant":5,"errors":0}';
 assert (select count(*)=8 from public.campaign_comment_evaluations where version_id=v1);
 assert (select score=75 and jsonb_array_length(explanation->'keywords')=2 from public.campaign_comment_evaluations where version_id=v1 and score=75);
 assert (public.reprocess_campaign_comments(c)->>'processed')::int=0;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 v2:=public.save_keyword_draft(w,'Editors','Fixture',cfg,70,15,false,p);
 perform public.activate_keyword_version(v2);
 assert public.campaign_relevance(c)->>'version'=v1::text;
 perform public.assign_keyword_profile(c,p);
 assert (public.reprocess_campaign_comments(c)->>'processed')::int=8;
 assert (public.reprocess_campaign_comments(c)->>'processed')::int=0;
 assert (select count(*)=16 from public.campaign_comment_evaluations where workspace_id=w);
 assert jsonb_array_length(public.campaign_relevance(c,'RELEVANT')->'rows')=0;
 assert jsonb_array_length(public.keyword_catalog(w,p)->0->'versions')=2;
 missing:=public.save_keyword_draft(w,'Empty','','[]',40,0,false);
 begin perform public.activate_keyword_version(missing); raise exception 'Empty activated'; exception when raise_exception then if sqlerrm<>'Add an enabled positive keyword before activation' then raise; end if; end;
 -- Draft threshold edits are audited and remain separate from the published rule set.
 perform public.save_keyword_draft(w,'Empty','Changed','[]',0,-10,true,
   (select profile_id from public.keyword_profile_versions where id=missing),missing);
 begin
   perform public.save_keyword_draft(w,'Invalid','','[]',101,0,false);
   raise exception 'Invalid threshold accepted';
 exception when raise_exception then if sqlerrm<>'Invalid profile configuration' then raise; end if; end;
 perform public.archive_keyword_profile(p);
 assert (select not is_active from public.keyword_profiles where id=p);
 begin perform public.assign_keyword_profile(c,p); raise exception 'Archived profile assigned'; exception when no_data_found then null; end;
 assert public.campaign_relevance(c)->>'version'=v2::text;
 assert exists(select from public.audit_logs where action='keyword.threshold_changed' and target_id=missing);
 assert exists(select from public.audit_logs where action='keyword.profile_archived' and target_id=p);
 perform set_config('request.jwt.claim.sub',member_id::text,true);
 assert jsonb_array_length(public.keyword_catalog(w))=2;
 begin perform public.assign_keyword_profile(c,p); raise exception 'Member assigned'; exception when insufficient_privilege then null; end;
 begin perform public.save_keyword_draft(w,'Member','','[]',40,0,false); raise exception 'Member created'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 assert not exists(select from public.campaign_comment_evaluations where workspace_id=w);
 assert not exists(select from public.keyword_profiles where id=p);
 begin perform public.campaign_relevance(c); raise exception 'Outsider read'; exception when insufficient_privilege then null; end;
 reset role;
 assert not has_function_privilege('anon','public.keyword_catalog(uuid,uuid)','execute');
 assert not has_table_privilege('authenticated','public.keyword_version_entries','update');
 assert exists(select from public.audit_logs where action='keyword.entries_changed' and target_id=v1);
 assert exists(select from public.audit_logs where action='campaign.profile_assigned' and target_id=c);
 assert not exists(select from public.people where workspace_id=w);
 -- The three original qualifications remain traceable after v2 filters every comment.
 assert (select count(*)=3 from public.potential_engagements pe
 join public.campaign_comment_evaluations e on e.id=pe.discovery_evaluation_id
 where pe.workspace_id=w and e.version_id=v1 and e.result='RELEVANT');
 assert (select count(*)=3 from public.potential_engagements where workspace_id=w);
end $$;
rollback;
