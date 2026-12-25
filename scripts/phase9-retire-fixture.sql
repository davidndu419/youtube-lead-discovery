-- Only the confirmed memberless Phase 7 fixture. Keep the immutable evidence and its FK stub.
do $fixture$
declare w constant uuid:='c12188a4-4294-4057-bb5a-1dc41439c985'; c uuid; audits int;
begin
 perform 1 from public.workspaces where id=w and created_at='2026-12-24T09:40:24.615981+00:00' for update;
 if not found or exists(select from public.workspace_members where workspace_id=w)
 or exists(select from public.youtube_connections where workspace_id=w)
 or exists(select from public.people where workspace_id=w)
 or exists(select from public.campaigns where workspace_id=w)
 or (select count(*) from public.comments where workspace_id=w)<>1
 or (select count(*) from public.translation_usage where workspace_id=w)<>2
 or (select count(distinct error_category) from public.translation_usage where workspace_id=w and not success and estimated_cost=0 and error_category in ('OUTAGE','QUOTA'))<>2
 then raise exception 'Unexpected fixture shape'; end if;
 select id into strict c from public.comments where workspace_id=w and youtube_comment_id='p7-es-comment' and youtube_thread_id='p7-es-thread' and youtube_video_id='p7video1234';
 select count(*) into audits from public.audit_logs where workspace_id=w;
 perform private.phase9_scrub(w,c);
 update public.workspaces set name='Retired synthetic quota fixture' where id=w;
 perform private.yt_audit(w,null,'retention.fixture_redacted','{"outcome":"Redacted"}',gen_random_uuid());
 if (select count(*) from public.audit_logs where workspace_id=w)<>audits+1 or (select count(*) from public.translation_usage where workspace_id=w)<>2
 or not exists(select from public.comments where id=c and source_data_status='DELETED' and text_original='[removed]' and author_display_name is null and author_channel_id is null)
 then raise exception 'Fixture verification failed';end if;
end $fixture$;
