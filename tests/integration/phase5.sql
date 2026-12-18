-- Run inside one transaction on DEV. All fixtures and audit events roll back.
begin;
set local plpgsql.check_asserts=on;
do $$
declare actor uuid:=gen_random_uuid(); admin_id uuid:=gen_random_uuid(); member_id uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 w uuid; campaigns uuid[]:='{}'; c uuid; version uuid; profile uuid; source uuid; link uuid; unresolved uuid; candidate uuid; pid uuid;
 report jsonb; label text; channel text; t text; n int;
begin
 insert into auth.users(id,email) select id,id||'@phase5.invalid' from unnest(array[actor,admin_id,member_id,outsider]) id;
 select initial_workspace_id into strict w from public.user_profiles where user_id=actor;
 insert into public.workspace_members(workspace_id,user_id,role) values(w,admin_id,'admin'),(w,member_id,'member');
 perform set_config('request.jwt.claim.sub',actor::text,true);
 version:=public.save_keyword_draft(w,'Fixture prospects','','[{"phrase":"edit","kind":"POSITIVE","weight":40,"hard":false,"mode":"PHRASE","enabled":true}]',40,0,false);
 select profile_id into strict profile from public.keyword_profile_versions where id=version;
 perform public.activate_keyword_version(version);
 for n in 1..3 loop
   c:=gen_random_uuid(); campaigns:=array_append(campaigns,c);
   perform public.phase3_action(w,actor,gen_random_uuid(),c,'create',jsonb_build_object('name','Campaign '||n,'mode','ONE_TIME'));
   perform public.assign_keyword_profile(c,profile);
 end loop;
 for n in 1..14 loop
   c:=campaigns[1+mod(n,3)]; channel:=case when n<=10 then 'UC'||repeat('A',22) when n=11 then 'UC'||repeat('B',22) when n=14 then 'invalid' end;
   insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,author_display_name,author_channel_id,text_original,published_at)
   values(w,'c'||n,'t'||n,'abcDEF01234','Same display name',channel,case when n=13 then 'unrelated' else 'edit' end,now()) returning id into source;
   insert into public.campaign_comments(workspace_id,campaign_id,comment_id) values(w,c,source) returning id into link;
   if n=12 then unresolved:=source; end if;
 end loop;
 foreach c in array campaigns loop perform public.reprocess_campaign_comments(c); end loop;
 -- Recreate the pre-Phase-5 situation for one later historical source.
 alter table public.campaign_comments disable trigger prospect_evaluated;
 insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,text_original,published_at)
 values(w,'historical','historical','abcDEF01234','edit',now()) returning id into source;
 insert into public.campaign_comments(workspace_id,campaign_id,comment_id) values(w,campaigns[1],source);
 perform public.reprocess_campaign_comments(campaigns[1]);
 alter table public.campaign_comments enable trigger prospect_evaluated;
 assert (select count(*)=2 from public.people where workspace_id=w);
 select id into strict pid from public.people where workspace_id=w and youtube_channel_id='UC'||repeat('A',22);
 assert (select count(*)=3 and sum(comments_discovered_count)=10 from public.campaign_people where person_id=pid);
 assert (select count(*)=13 from public.potential_engagements where workspace_id=w);
 assert jsonb_array_length(public.prospect_page(w,'candidates',p_filter=>'unresolved'))=2;
 assert jsonb_array_length(public.prospect_page(w,'candidates',p_filter=>'known'))=9;
 assert jsonb_array_length(public.prospect_page(w,'people',p_search=>'same DISPLAY'))=2;
 assert jsonb_array_length(public.prospect_page(w,'people',p_offset=>25))=0;
 report:=public.backfill_prospects(w);
 assert report='{"processed":14,"peopleCreated":0,"peopleReused":11,"unresolved":3,"membershipsCreated":0,"candidatesCreated":1,"duplicatesAvoided":13}';
 assert (public.backfill_prospects(w)->>'duplicatesAvoided')::int=14;
 update public.comments set author_channel_id='UC'||repeat('A',22),source_data_last_refreshed_at=now() where id=unresolved;
 assert exists(select from public.audit_logs where workspace_id=w and action='prospect.identity_resolved');
 assert jsonb_array_length(public.prospect_page(w,'candidates',p_filter=>'unresolved'))=2;
 assert (select sum(comments_discovered_count)=11 from public.campaign_people where person_id=pid);
 select pe.id into strict candidate from public.potential_engagements pe join public.campaign_comments cc on cc.id=pe.campaign_comment_id where cc.comment_id=unresolved;
 set local role authenticated;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 foreach label in array array['REVIEWED','DISMISSED','PENDING_REVIEW'] loop perform public.review_prospect(w,candidate,label); end loop;
 assert (select count(*)=3 from public.audit_logs where action='prospect.review_changed' and target_id=candidate);
 assert (public.prospect_page(w,'candidates',p_candidate=>candidate)->0->>'result')='RELEVANT';
 assert jsonb_array_length(public.prospect_page(w,'people',p_filter=>'engaged'))=0;
 -- A previously non-qualifying source enters review under a newly assigned version.
 version:=public.save_keyword_draft(w,'New qualification','','[{"phrase":"unrelated","kind":"POSITIVE","weight":40,"hard":false,"mode":"PHRASE","enabled":true}]',40,0,false);
 perform public.activate_keyword_version(version);
 select profile_id into strict profile from public.keyword_profile_versions where id=version;
 perform public.assign_keyword_profile(campaigns[2],profile);
 perform public.reprocess_campaign_comments(campaigns[2]);
 assert exists(select from jsonb_array_elements(public.prospect_page(w,'candidates',campaigns[2])) item where item->>'body'='unrelated' and item->>'result'='RELEVANT');
 perform set_config('request.jwt.claim.sub',member_id::text,true);
 assert (select count(*)=2 from public.people where workspace_id=w);
 begin perform public.review_prospect(w,candidate,'DISMISSED'); raise exception 'Member wrote'; exception when insufficient_privilege then null; end;
 begin perform public.backfill_prospects(w); raise exception 'Member backfilled'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 assert not exists(select from public.campaign_people where workspace_id=w);
 assert not exists(select from public.people where id=pid);
 assert not exists(select from public.potential_engagements where id=candidate);
 begin perform public.prospect_page(w,'people',p_person=>pid); raise exception 'Workspace isolation failed'; exception when insufficient_privilege then null; end;
 reset role;
 foreach t in array array['people','campaign_people','potential_engagements'] loop
 assert not has_table_privilege('anon','public.'||t,'SELECT');
 assert not has_table_privilege('authenticated','public.'||t,'INSERT,UPDATE,DELETE');
 end loop;
 assert not has_function_privilege('authenticated','private.materialize_prospect(uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.review_prospect(uuid,uuid,text)','EXECUTE');
 perform set_config('request.jwt.claim.sub',actor::text,true);
 with added as (
   insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,
     author_channel_id,text_original,published_at)
   select w,'page-'||seq.idx,'page-'||seq.idx,'abcDEF01234','UC'||lpad(seq.idx::text,22,'0'),'edit',now()
   from generate_series(1,27) as seq(idx) returning id
 )
 insert into public.campaign_comments(workspace_id,campaign_id,comment_id)
 select w,campaigns[1],id from added;
 perform public.reprocess_campaign_comments(campaigns[1]);
 assert jsonb_array_length(public.prospect_page(w,'people'))=25;
 assert jsonb_array_length(public.prospect_page(w,'people',p_offset=>25))=4;
 assert jsonb_array_length(public.prospect_page(w,'candidates'))=25;
 assert jsonb_array_length(public.prospect_page(w,'candidates',p_offset=>25))=17;
 assert not exists(select from jsonb_array_elements(public.prospect_page(w,'people')) a
 join jsonb_array_elements(public.prospect_page(w,'people',p_offset=>25)) b on a->>'id'=b->>'id');
end $$;
rollback;
