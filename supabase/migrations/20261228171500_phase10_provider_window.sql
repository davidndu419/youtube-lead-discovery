-- The server credential is shared across workspaces. Preserve the existing lower
-- workspace limits. This local ceiling is not evidence of a free provider tier.
set local lock_timeout='2s';
create table private.provider_window(
 hold_id uuid primary key, provider text not null, units integer not null check(units>=0),
 admitted_at timestamptz not null);
revoke all on private.provider_window from public,anon,authenticated,service_role;
create index provider_window_clock on private.provider_window(admitted_at);
insert into private.provider_window
 select id,provider,character_estimate,created_at from private.translation_holds
 where status<>'RELEASED' and created_at>now()-interval '31 days';
create function private.track_provider_window() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='RELEASED' then
   delete from private.provider_window where hold_id=new.id;
 else
   insert into private.provider_window values(new.id,new.provider,new.character_estimate,new.created_at)
   on conflict(hold_id) do update set units=greatest(private.provider_window.units,excluded.units);
 end if;
 return new;
end $$;
revoke all on function private.track_provider_window() from public,anon,authenticated,service_role;
create trigger provider_window after insert or update on private.translation_holds for each row execute function private.track_provider_window();

do $patch$
declare worker text:=pg_get_functiondef('public.phase7_worker(uuid,text,jsonb)'::regprocedure);
 tick text:=pg_get_functiondef('private.phase9_tick()'::regprocedure);
 anchor text:='v_chars := greatest(1, char_length(v_text));';
begin
 if strpos(worker,anchor)=0 or strpos(tick,'delete from private.youtube_oauth_states')=0 then raise exception 'Unexpected worker definition';end if;
 execute replace(worker,anchor,anchor||$guard$
    perform pg_advisory_xact_lock(hashtextextended('translation-provider:'||v_vendor,10));
    if exists(select from public.translation_usage where provider=v_vendor and error_category in ('RATE_LIMIT','QUOTA') and created_at>now()-interval '5 minutes')
      or (select count(*) from private.provider_window where provider=v_vendor and admitted_at>clock_timestamp()-interval '1 minute')>=5
      or (select coalesce(sum(units),0) from private.provider_window where provider=v_vendor and admitted_at>clock_timestamp()-interval '31 days')+v_chars>500000
    then return 'false'::jsonb;end if;
 $guard$);
 execute replace(tick,'delete from private.youtube_oauth_states',$guard$
 delete from private.provider_window where hold_id in(select hold_id from private.provider_window where admitted_at<=now()-interval '31 days' limit 200);
 delete from private.youtube_oauth_states$guard$);
end $patch$;
