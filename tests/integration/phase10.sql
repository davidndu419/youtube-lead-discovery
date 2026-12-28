-- No committed records, credentials or network dispatches.
begin;
set local plpgsql.check_asserts=on;
set local statement_timeout='15s';
do $$
declare actor uuid:=gen_random_uuid(); w uuid; n int; camp public.campaigns; link public.campaign_comments; started timestamptz;
begin
 insert into auth.users(id,email) values(actor,actor||'@phase10.invalid');
 select initial_workspace_id into strict w from public.user_profiles where user_id=actor;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 assert not exists(select from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace) and prosecdef and has_function_privilege('anon',oid,'execute'));
 assert not exists(select from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity);
 insert into private.policy_hold values(w);
 camp.workspace_id:=w;
 begin perform private.evaluate_campaign_comment(link,camp);raise exception 'Hold bypass';exception when insufficient_privilege then null;end;
 begin perform public.prospect_page(w,'people',p_search=>repeat('x',121));raise exception 'Oversized search';exception when invalid_parameter_value then null;end;
 foreach n in array array[10,60,120] loop
 insert into public.comments(workspace_id,youtube_comment_id,youtube_thread_id,youtube_video_id,text_original,published_at,source_data_fetched_at)
 select w,'c'||i,'t'||i,'abcDEF01234','Synthetic',now(),now()-interval '31 days' from generate_series(1,n)i
 on conflict(workspace_id,youtube_comment_id) do nothing;
 assert (public.phase9(w)->'maintenance'->>'Expired')::int=n;
 end loop;
 started:=clock_timestamp();
 for i in 1..4 loop
 assert private.phase9_sweep(w)=30;
 assert (public.phase9(w)->'maintenance'->>'Expired')::int=120-i*30;
 end loop;
 assert private.phase9_sweep(w)=0;
 assert (select count(*)=120 from public.retention_jobs where workspace_id=w and status='SUCCEEDED');
 perform set_config('phase10.duration',extract(epoch from clock_timestamp()-started)::text,true);
end $$;
select current_setting('phase10.duration') as seconds_for_120;
rollback;
