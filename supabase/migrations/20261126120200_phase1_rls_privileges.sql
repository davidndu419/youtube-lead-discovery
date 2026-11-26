begin;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'workspaces', 'user_profiles', 'workspace_members', 'app_settings', 'audit_logs',
    'youtube_connections', 'youtube_workload_controls', 'keyword_profiles',
    'keyword_profile_versions', 'keyword_version_entries', 'manual_rule_sets',
    'manual_rules', 'campaigns', 'campaign_videos', 'scan_jobs', 'scan_job_events',
    'people', 'comments', 'campaign_comments', 'campaign_people',
    'potential_engagements', 'reply_jobs', 'monitored_threads', 'monitor_jobs',
    'conversations', 'conversation_messages', 'message_drafts', 'notifications',
    'notification_preferences', 'notification_deliveries', 'push_subscriptions',
    'ai_usage', 'translation_records', 'translation_usage', 'retention_policies',
    'retention_jobs', 'deletion_requests', 'quota_projects', 'quota_buckets',
    'quota_method_costs', 'quota_reservations', 'api_quota_usage',
    'quota_reconciliation_logs', 'quota_allocations'
  ]
  loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format('revoke all on table public.%I from anon, authenticated', v_table);
  end loop;
end;
$$;

revoke execute on function public.is_workspace_member(uuid) from public, anon, authenticated;
revoke execute on function public.workspace_role(uuid) from public, anon, authenticated;
revoke execute on function public.has_workspace_capability(uuid, text) from public, anon, authenticated;
revoke execute on function public.ensure_user_workspace() from public, anon, authenticated;
revoke execute on function public.set_workspace_member_role(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.log_auth_event(text) from public, anon, authenticated;

grant usage on schema public to authenticated;

grant select on table public.workspaces to authenticated;
grant update (name) on table public.workspaces to authenticated;
grant select on table public.user_profiles to authenticated;
grant select on table public.workspace_members to authenticated;
grant select on table public.app_settings to authenticated;
grant update (
  ai_mode_default,
  ai_primary_provider,
  ai_fallback_provider,
  automatic_ai_fallback,
  translation_enabled,
  translation_provider,
  preferred_language,
  automatic_translation,
  default_reply_language,
  default_publishing_mode,
  manual_score_threshold,
  global_auto_publish_enabled,
  global_publish_pause
) on table public.app_settings to authenticated;
grant select on table public.audit_logs to authenticated;

grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.workspace_role(uuid) to authenticated;
grant execute on function public.has_workspace_capability(uuid, text) to authenticated;
grant execute on function public.ensure_user_workspace() to authenticated;
grant execute on function public.set_workspace_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.log_auth_event(text) to authenticated;

create policy workspaces_member_select
on public.workspaces
for select
to authenticated
using (public.is_workspace_member(id));

create policy workspaces_owner_update
on public.workspaces
for update
to authenticated
using (public.has_workspace_capability(id, 'settings.manage'))
with check (public.has_workspace_capability(id, 'settings.manage'));

create policy user_profiles_self_select
on public.user_profiles
for select
to authenticated
using (user_id = (select auth.uid()));

create policy workspace_members_member_select
on public.workspace_members
for select
to authenticated
using (public.is_workspace_member(workspace_id));

create policy app_settings_member_select
on public.app_settings
for select
to authenticated
using (public.has_workspace_capability(workspace_id, 'settings.read'));

create policy app_settings_owner_update
on public.app_settings
for update
to authenticated
using (public.has_workspace_capability(workspace_id, 'settings.manage'))
with check (public.has_workspace_capability(workspace_id, 'settings.manage'));

create policy audit_logs_privileged_select
on public.audit_logs
for select
to authenticated
using (
  workspace_id is not null
  and public.has_workspace_capability(workspace_id, 'audit.read')
);

comment on table public.youtube_connections is
  'Phase 1 dormant baseline. Credential-bearing rows have no browser grants or RLS policies.';
comment on table public.quota_projects is
  'Phase 1 dormant baseline. Project quota configuration is service-only.';
comment on table public.scan_jobs is
  'Phase 1 dormant baseline. Worker coordination is service-only until its activation phase.';

commit;
