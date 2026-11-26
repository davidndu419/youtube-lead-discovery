begin;

create table public.youtube_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  connected_by_user_id uuid not null references auth.users(id) on delete restrict,
  youtube_channel_id text not null,
  channel_title text,
  channel_avatar_url text,
  encrypted_refresh_token text,
  encryption_key_version text,
  access_token_expires_at timestamptz,
  granted_scopes text[] not null default '{}',
  connection_status text not null default 'INACTIVE' check (connection_status in ('INACTIVE', 'CONNECTED', 'REAUTHORIZATION_REQUIRED', 'REVOKED')),
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, youtube_channel_id)
);

create unique index youtube_connections_one_active_per_workspace_idx
on public.youtube_connections (workspace_id)
where connection_status in ('CONNECTED', 'REAUTHORIZATION_REQUIRED');

create table public.youtube_workload_controls (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  pause_scanning boolean not null default true,
  pause_monitoring boolean not null default true,
  pause_publishing boolean not null default true,
  pause_all boolean not null default true,
  reason text,
  changed_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.keyword_profiles (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text,
  is_active boolean not null default false,
  current_version_id uuid,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);

create table public.keyword_profile_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  profile_id uuid not null references public.keyword_profiles(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  supported_languages text[] not null default '{}',
  match_configuration jsonb not null default '{}'::jsonb check (jsonb_typeof(match_configuration) = 'object'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (profile_id, version_number),
  unique (id, profile_id)
);

alter table public.keyword_profiles
add constraint keyword_profiles_current_version_fk
foreign key (current_version_id, id)
references public.keyword_profile_versions(id, profile_id)
deferrable initially deferred;

create table public.keyword_version_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  profile_version_id uuid not null references public.keyword_profile_versions(id) on delete cascade,
  keyword_text text not null check (char_length(btrim(keyword_text)) between 1 and 300),
  language_code text not null,
  keyword_type text not null default 'KEYWORD',
  match_mode text not null default 'TOKEN' check (match_mode in ('EXACT', 'PHRASE', 'TOKEN', 'FUZZY')),
  weight integer not null default 1 check (weight between -100 and 100),
  is_negative boolean not null default false,
  case_sensitive boolean not null default false,
  variant_of_id uuid references public.keyword_version_entries(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.manual_rule_sets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  version_number integer not null check (version_number > 0),
  threshold integer not null default 60 check (threshold between 0 and 100),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (workspace_id, name, version_number)
);

create table public.manual_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  rule_set_id uuid not null references public.manual_rule_sets(id) on delete cascade,
  signal_key text not null,
  weight integer not null check (weight between -100 and 100),
  match_behavior text not null default 'ANY',
  configuration jsonb not null default '{}'::jsonb check (jsonb_typeof(configuration) = 'object'),
  explanation_template text,
  created_at timestamptz not null default now(),
  unique (rule_set_id, signal_key)
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  description text,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'ACTIVE', 'PAUSED', 'STOPPED', 'COMPLETED', 'ATTENTION')),
  keyword_profile_id uuid references public.keyword_profiles(id) on delete restrict,
  keyword_profile_version_id uuid references public.keyword_profile_versions(id) on delete restrict,
  manual_rule_set_id uuid references public.manual_rule_sets(id) on delete restrict,
  processing_mode text not null default 'MANUAL' check (processing_mode in ('AI', 'MANUAL')),
  effective_processing_mode text not null default 'MANUAL' check (effective_processing_mode in ('AI', 'MANUAL')),
  publishing_mode text not null default 'MANUAL' check (publishing_mode in ('AUTOMATIC', 'APPROVAL_REQUIRED', 'MANUAL')),
  manual_score_threshold integer not null default 60 check (manual_score_threshold between 0 and 100),
  auto_fallback_enabled boolean not null default false,
  scan_mode text not null default 'ONE_TIME' check (scan_mode in ('ONE_TIME', 'CONTINUOUS')),
  monitoring_enabled boolean not null default false,
  monitoring_status text not null default 'DISABLED' check (monitoring_status in ('DISABLED', 'ACTIVE', 'PAUSED', 'STOPPED', 'ERROR')),
  monitoring_interval_minutes integer check (monitoring_interval_minutes > 0),
  initial_scan_completed boolean not null default false,
  last_scan_at timestamptz,
  last_successful_scan_at timestamptz,
  next_scan_at timestamptz,
  max_comments_per_scan integer check (max_comments_per_scan > 0),
  max_pages_per_scan integer check (max_pages_per_scan > 0),
  scan_new_comments_only boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (scan_mode = 'ONE_TIME' and monitoring_interval_minutes is null and next_scan_at is null)
    or scan_mode = 'CONTINUOUS'
  )
);

create table public.campaign_videos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  youtube_video_id text not null,
  video_url text not null,
  video_title text,
  video_description text,
  video_channel_id text,
  video_channel_title text,
  thumbnail_url text,
  published_at timestamptz,
  source_data_fetched_at timestamptz,
  source_data_last_refreshed_at timestamptz,
  source_data_status text not null default 'PENDING',
  scan_status text not null default 'PENDING',
  initial_scan_completed boolean not null default false,
  next_page_token text,
  last_observed_comment_id text,
  last_scan_at timestamptz,
  last_successful_scan_at timestamptz,
  next_scan_at timestamptz,
  current_scan_job_id uuid,
  scan_lease_expires_at timestamptz,
  pages_fetched integer not null default 0 check (pages_fetched >= 0),
  comments_fetched integer not null default 0 check (comments_fetched >= 0),
  new_comments_inserted integer not null default 0 check (new_comments_inserted >= 0),
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, youtube_video_id)
);

create table public.scan_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  campaign_video_id uuid not null references public.campaign_videos(id) on delete cascade,
  job_type text not null check (job_type in ('INITIAL_SCAN', 'RECURRING_SCAN', 'SCAN_NOW', 'RESUME')),
  status text not null default 'QUEUED' check (status in ('QUEUED', 'RUNNING', 'PAUSED', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED')),
  idempotency_key text not null,
  scheduled_for timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  checkpoint jsonb not null default '{}'::jsonb,
  next_page_token text,
  pages_completed integer not null default 0 check (pages_completed >= 0),
  comments_fetched integer not null default 0 check (comments_fetched >= 0),
  new_comments_inserted integer not null default 0 check (new_comments_inserted >= 0),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 3 check (max_attempts > 0),
  quota_estimate integer not null default 0 check (quota_estimate >= 0),
  last_error_code text,
  last_error_message text,
  lease_owner text,
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, idempotency_key)
);

alter table public.campaign_videos
add constraint campaign_videos_current_job_fk
foreign key (current_scan_job_id) references public.scan_jobs(id) on delete set null;

create unique index scan_jobs_one_active_video_idx
on public.scan_jobs (campaign_video_id)
where status in ('QUEUED', 'RUNNING');

create table public.scan_job_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  scan_job_id uuid not null references public.scan_jobs(id) on delete cascade,
  event_type text not null,
  checkpoint jsonb,
  error_code text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  youtube_channel_id text not null,
  channel_title text,
  youtube_handle text,
  channel_url text,
  custom_url text,
  avatar_url text,
  description text,
  country text,
  channel_published_at timestamptz,
  profile_fetched_at timestamptz,
  profile_last_refreshed_at timestamptz,
  profile_data_status text not null default 'PENDING',
  first_discovered_at timestamptz not null default now(),
  last_discovered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, youtube_channel_id)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  youtube_comment_id text not null,
  youtube_thread_id text not null,
  parent_youtube_comment_id text,
  youtube_video_id text not null,
  author_person_id uuid references public.people(id) on delete set null,
  author_channel_id text,
  author_display_name text,
  text_original text not null,
  published_at timestamptz not null,
  updated_at_youtube timestamptz,
  like_count integer check (like_count >= 0),
  language_code text,
  language_confidence numeric(5,4) check (language_confidence between 0 and 1),
  identity_status text not null default 'PENDING',
  qualification_status text not null default 'PENDING',
  source_data_fetched_at timestamptz not null default now(),
  source_data_last_refreshed_at timestamptz,
  source_data_status text not null default 'AVAILABLE',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, youtube_comment_id)
);

create table public.campaign_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  comment_id uuid not null references public.comments(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  keyword_profile_version_id uuid references public.keyword_profile_versions(id) on delete restrict,
  matched_keywords jsonb not null default '[]'::jsonb,
  processing_status text not null default 'PENDING',
  ai_classification text,
  ai_reason text,
  manual_score integer check (manual_score between 0 and 100),
  manual_score_explanation jsonb,
  rule_set_id uuid references public.manual_rule_sets(id) on delete restrict,
  first_reply_status text not null default 'NOT_STARTED',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, comment_id)
);

create table public.campaign_people (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  first_discovered_at timestamptz not null default now(),
  last_discovered_at timestamptz not null default now(),
  comments_discovered_count integer not null default 0 check (comments_discovered_count >= 0),
  first_reply_status text not null default 'NOT_STARTED',
  response_received boolean not null default false,
  campaign_engagement_status text not null default 'DISCOVERED',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, person_id)
);

create table public.potential_engagements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_comment_id uuid not null unique references public.campaign_comments(id) on delete cascade,
  qualification_source text not null check (qualification_source in ('AI', 'MANUAL')),
  status text not null default 'PENDING_REVIEW',
  first_reply_state text not null default 'NOT_STARTED',
  qualified_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reply_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  original_comment_id uuid not null references public.comments(id) on delete restrict,
  parent_youtube_comment_id text not null,
  reply_type text not null default 'FIRST_REPLY' check (reply_type in ('FIRST_REPLY', 'FOLLOW_UP')),
  generated_by text not null check (generated_by in ('AI', 'OPERATOR')),
  source_text text not null,
  published_text text,
  language_code text,
  publishing_status text not null default 'DRAFT',
  idempotency_key text not null,
  youtube_published_comment_id text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (workspace_id, idempotency_key)
);

create unique index reply_jobs_one_first_reply_idx
on public.reply_jobs (campaign_id, original_comment_id)
where reply_type = 'FIRST_REPLY';

create table public.monitored_threads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  original_comment_id uuid not null references public.comments(id) on delete restrict,
  top_level_youtube_thread_id text not null,
  operator_reply_job_id uuid not null references public.reply_jobs(id) on delete restrict,
  youtube_video_id text not null,
  polling_priority integer not null default 100,
  status text not null default 'AWAITING_RESPONSE',
  operator_reply_published_at timestamptz not null,
  last_checked_at timestamptz,
  reply_count integer not null default 0 check (reply_count >= 0),
  latest_reply_at timestamptz,
  next_check_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, campaign_id, original_comment_id)
);

create table public.monitor_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  monitored_thread_id uuid not null references public.monitored_threads(id) on delete cascade,
  status text not null default 'QUEUED',
  idempotency_key text not null,
  checkpoint jsonb not null default '{}'::jsonb,
  scheduled_for timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 3 check (max_attempts > 0),
  lease_owner text,
  lease_expires_at timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, idempotency_key)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  campaign_comment_id uuid not null references public.campaign_comments(id) on delete restrict,
  monitored_thread_id uuid not null unique references public.monitored_threads(id) on delete restrict,
  youtube_thread_id text not null,
  status text not null default 'ACTIVE',
  activated_at timestamptz not null,
  last_message_at timestamptz not null,
  last_checked_at timestamptz,
  unread_count integer not null default 0 check (unread_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, campaign_comment_id, youtube_thread_id)
);

create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  youtube_comment_id text not null,
  parent_youtube_comment_id text,
  author_channel_id text,
  author_person_id uuid references public.people(id) on delete set null,
  sender_type text not null check (sender_type in ('CONTACT', 'OPERATOR', 'AI')),
  original_text text not null,
  published_text text,
  language_code text,
  translation_text text,
  translation_language text,
  published_at timestamptz not null,
  publication_status text not null,
  source_data_fetched_at timestamptz,
  created_at timestamptz not null default now(),
  unique (conversation_id, youtube_comment_id)
);

create table public.message_drafts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  source_text text not null,
  translated_text text,
  translation_confirmed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  event_type text not null,
  person_id uuid references public.people(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  youtube_comment_id text,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id, event_key)
);

create table public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  in_app_enabled boolean not null default true,
  push_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id, event_type)
);

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  notification_id uuid not null references public.notifications(id) on delete cascade,
  channel text not null check (channel in ('IN_APP', 'PUSH')),
  status text not null default 'PENDING',
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error_code text,
  last_attempt_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (notification_id, channel)
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh_ciphertext text not null,
  auth_ciphertext text not null,
  encryption_key_version text not null,
  status text not null default 'ACTIVE',
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, endpoint)
);

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete set null,
  comment_id uuid references public.comments(id) on delete set null,
  provider text not null,
  model text not null,
  operation_type text not null,
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  estimated_cost numeric(12,6) not null default 0 check (estimated_cost = 0),
  success boolean not null,
  outcome text,
  error_category text,
  latency_ms integer check (latency_ms >= 0),
  request_id text,
  correlation_id uuid not null default gen_random_uuid(),
  fallback_from_provider text,
  created_at timestamptz not null default now()
);

create table public.translation_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_entity_type text not null,
  source_entity_id uuid not null,
  source_text_hash text not null,
  source_language text not null,
  target_language text not null,
  translated_text text,
  provider text not null,
  model text not null,
  normalization_version integer not null default 1 check (normalization_version > 0),
  status text not null default 'PENDING',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, source_text_hash, source_language, target_language, provider, model, normalization_version)
);

create table public.translation_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  provider text not null,
  model text not null,
  source_language text not null,
  target_language text not null,
  request_id text,
  success boolean not null,
  error_category text,
  created_at timestamptz not null default now()
);

create table public.retention_policies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  source_data_type text not null,
  policy_basis text not null,
  policy_version text not null,
  action text not null check (action in ('REFRESH', 'DELETE', 'REDACT', 'DERIVED_RETENTION')),
  refresh_within interval,
  delete_within interval,
  effective_from timestamptz not null,
  effective_to timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, source_data_type, policy_version)
);

create table public.retention_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  retention_policy_id uuid not null references public.retention_policies(id) on delete restrict,
  source_entity_type text not null,
  source_entity_id uuid not null,
  action text not null check (action in ('REFRESH', 'DELETE', 'REDACT')),
  status text not null default 'QUEUED',
  scheduled_for timestamptz not null,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  outcome_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete restrict,
  request_scope text not null,
  target_id uuid,
  status text not null default 'PENDING',
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  completion_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.quota_projects (
  id uuid primary key default gen_random_uuid(),
  project_identifier text not null unique,
  active boolean not null default false,
  quota_timezone text not null default 'America/Los_Angeles' check (quota_timezone = 'America/Los_Angeles'),
  planning_budget integer not null check (planning_budget >= 0),
  last_reconciled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.quota_buckets (
  id uuid primary key default gen_random_uuid(),
  quota_project_id uuid not null references public.quota_projects(id) on delete cascade,
  bucket_key text not null,
  limit_model text not null,
  configured_limit integer not null check (configured_limit >= 0),
  effective_from timestamptz not null,
  effective_to timestamptz,
  official_source_url text not null,
  source_checked_at timestamptz not null,
  version integer not null check (version > 0),
  created_at timestamptz not null default now(),
  unique (quota_project_id, bucket_key, version)
);

create table public.quota_method_costs (
  id uuid primary key default gen_random_uuid(),
  quota_bucket_id uuid not null references public.quota_buckets(id) on delete cascade,
  method_name text not null,
  estimated_units integer not null check (estimated_units >= 0),
  call_count_units integer not null default 1 check (call_count_units >= 0),
  effective_from timestamptz not null,
  effective_to timestamptz,
  official_source_url text not null,
  version integer not null check (version > 0),
  created_at timestamptz not null default now(),
  unique (quota_bucket_id, method_name, version)
);

create table public.quota_reservations (
  id uuid primary key default gen_random_uuid(),
  quota_project_id uuid not null references public.quota_projects(id) on delete restrict,
  quota_bucket_id uuid not null references public.quota_buckets(id) on delete restrict,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  job_id uuid,
  reservation_key text not null,
  reserved_units integer not null check (reserved_units >= 0),
  consumed_units integer not null default 0 check (consumed_units >= 0),
  released_units integer not null default 0 check (released_units >= 0),
  state text not null default 'ACTIVE',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (quota_project_id, quota_bucket_id, reservation_key),
  check (consumed_units + released_units <= reserved_units or state = 'RECONCILED')
);

create table public.api_quota_usage (
  id uuid primary key default gen_random_uuid(),
  quota_project_id uuid not null references public.quota_projects(id) on delete restrict,
  quota_bucket_id uuid not null references public.quota_buckets(id) on delete restrict,
  workspace_id uuid references public.workspaces(id) on delete set null,
  reservation_id uuid references public.quota_reservations(id) on delete set null,
  method_name text not null,
  purpose text not null,
  cost_version integer not null,
  estimated_units integer not null check (estimated_units >= 0),
  observed_units integer check (observed_units >= 0),
  reached_google boolean not null,
  outcome text not null,
  idempotency_key text not null,
  correlation_id uuid not null default gen_random_uuid(),
  quota_window_start timestamptz not null,
  created_at timestamptz not null default now(),
  unique (quota_project_id, idempotency_key)
);

create table public.quota_reconciliation_logs (
  id uuid primary key default gen_random_uuid(),
  quota_project_id uuid not null references public.quota_projects(id) on delete restrict,
  quota_bucket_id uuid not null references public.quota_buckets(id) on delete restrict,
  reporting_window_start timestamptz not null,
  reporting_window_end timestamptz not null,
  external_observed_units integer not null check (external_observed_units >= 0),
  app_recorded_units integer not null check (app_recorded_units >= 0),
  variance_units integer not null,
  source text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.quota_allocations (
  id uuid primary key default gen_random_uuid(),
  quota_project_id uuid not null references public.quota_projects(id) on delete cascade,
  quota_bucket_id uuid not null references public.quota_buckets(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete cascade,
  allocated_units integer not null check (allocated_units >= 0),
  effective_from timestamptz not null,
  effective_to timestamptz,
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index youtube_connections_workspace_idx on public.youtube_connections (workspace_id);
create index keyword_profiles_workspace_idx on public.keyword_profiles (workspace_id, created_at desc);
create index keyword_profile_versions_profile_idx on public.keyword_profile_versions (profile_id, version_number desc);
create index keyword_entries_version_idx on public.keyword_version_entries (profile_version_id);
create index manual_rule_sets_workspace_idx on public.manual_rule_sets (workspace_id, created_at desc);
create index manual_rules_rule_set_idx on public.manual_rules (rule_set_id);
create index campaigns_workspace_status_idx on public.campaigns (workspace_id, status, created_at desc);
create index campaign_videos_campaign_idx on public.campaign_videos (campaign_id);
create index campaign_videos_workspace_next_idx on public.campaign_videos (workspace_id, next_scan_at);
create index scan_jobs_due_idx on public.scan_jobs (status, scheduled_for) where status = 'QUEUED';
create index scan_jobs_lease_idx on public.scan_jobs (lease_expires_at) where status = 'RUNNING';
create index scan_jobs_campaign_video_idx on public.scan_jobs (campaign_id, campaign_video_id);
create index scan_job_events_job_idx on public.scan_job_events (scan_job_id, created_at);
create index people_workspace_discovered_idx on public.people (workspace_id, last_discovered_at desc);
create index comments_workspace_video_idx on public.comments (workspace_id, youtube_video_id, published_at desc);
create index comments_workspace_thread_idx on public.comments (workspace_id, youtube_thread_id, published_at);
create index comments_author_person_idx on public.comments (author_person_id);
create index campaign_comments_campaign_idx on public.campaign_comments (campaign_id, created_at desc);
create index campaign_comments_person_idx on public.campaign_comments (person_id);
create index campaign_people_person_idx on public.campaign_people (person_id, last_discovered_at desc);
create index potential_engagements_workspace_status_idx on public.potential_engagements (workspace_id, status, qualified_at desc);
create index reply_jobs_workspace_status_idx on public.reply_jobs (workspace_id, publishing_status, created_at);
create index monitored_threads_due_idx on public.monitored_threads (status, next_check_at);
create index monitor_jobs_due_idx on public.monitor_jobs (status, scheduled_for);
create index monitor_jobs_lease_idx on public.monitor_jobs (lease_expires_at) where status = 'RUNNING';
create index conversations_workspace_activity_idx on public.conversations (workspace_id, last_message_at desc);
create index conversation_messages_conversation_time_idx on public.conversation_messages (conversation_id, published_at);
create index message_drafts_conversation_idx on public.message_drafts (conversation_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (workspace_id, user_id, created_at desc) where read_at is null;
create index notification_preferences_user_idx on public.notification_preferences (workspace_id, user_id);
create index notification_deliveries_status_idx on public.notification_deliveries (status, created_at);
create index push_subscriptions_user_status_idx on public.push_subscriptions (workspace_id, user_id, status);
create index ai_usage_workspace_created_idx on public.ai_usage (workspace_id, created_at desc);
create index translation_records_workspace_source_idx on public.translation_records (workspace_id, source_entity_type, source_entity_id);
create index translation_usage_workspace_created_idx on public.translation_usage (workspace_id, created_at desc);
create index retention_jobs_due_idx on public.retention_jobs (status, scheduled_for);
create index deletion_requests_workspace_status_idx on public.deletion_requests (workspace_id, status, requested_at);
create index quota_buckets_project_idx on public.quota_buckets (quota_project_id, bucket_key);
create index quota_method_costs_bucket_method_idx on public.quota_method_costs (quota_bucket_id, method_name);
create index quota_reservations_active_idx on public.quota_reservations (quota_project_id, quota_bucket_id, state, expires_at);
create index api_quota_usage_window_idx on public.api_quota_usage (quota_project_id, quota_bucket_id, quota_window_start, created_at);
create index api_quota_usage_workspace_idx on public.api_quota_usage (workspace_id, created_at desc);
create index quota_reconciliation_window_idx on public.quota_reconciliation_logs (quota_project_id, quota_bucket_id, reporting_window_start);
create index quota_allocations_scope_idx on public.quota_allocations (quota_project_id, quota_bucket_id, workspace_id, campaign_id);

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'youtube_connections', 'youtube_workload_controls', 'keyword_profiles',
    'campaigns', 'campaign_videos', 'scan_jobs', 'people', 'comments',
    'campaign_comments', 'campaign_people', 'potential_engagements', 'reply_jobs',
    'monitored_threads', 'monitor_jobs', 'conversations', 'message_drafts',
    'notification_preferences', 'notification_deliveries', 'push_subscriptions',
    'translation_records', 'retention_jobs', 'deletion_requests', 'quota_projects',
    'quota_reservations', 'quota_allocations'
  ]
  loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
      v_table || '_set_updated_at',
      v_table
    );
  end loop;
end;
$$;

create trigger scan_job_events_immutable
before update or delete on public.scan_job_events
for each row execute function private.reject_immutable_change();

create trigger ai_usage_immutable
before update or delete on public.ai_usage
for each row execute function private.reject_immutable_change();

create trigger translation_usage_immutable
before update or delete on public.translation_usage
for each row execute function private.reject_immutable_change();

create trigger api_quota_usage_immutable
before update or delete on public.api_quota_usage
for each row execute function private.reject_immutable_change();

create trigger quota_reconciliation_logs_immutable
before update or delete on public.quota_reconciliation_logs
for each row execute function private.reject_immutable_change();

commit;
