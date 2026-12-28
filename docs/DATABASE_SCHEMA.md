# Database Schema Plan

## Principles

### Phase 3 campaign activation

`20261216120000_phase3_campaigns.sql` adds `campaigns.paused_at`, `campaigns.stopped_at` and `campaign_videos.deactivated_at`. Composite foreign keys bind campaign, workspace, video and job. The existing unique campaign/video constraint rejects duplicate normalized IDs. Continuous intervals must be whole minutes between 15 and 10,080. One-time campaigns retain a null interval and aggregate next run.

Active video rows retain their canonical URL, YouTube snippet metadata, scan result, error code, timestamps, checkpoint, watermark and counters. Channel titles and thumbnail URLs have field-level refresh policies. Deactivation preserves the row, comments and audit history. The partial due-work index covers eligible campaign videos. The existing workspace/video job index arbitrates competing scans, including scans for different campaigns.

`private.campaign_enqueue`, `private.campaign_video_result`, `private.campaign_summary` and `private.campaign_tick` maintain job ownership, due timestamps and aggregate lifecycle. PostgreSQL stores absolute timestamps. The Pacific quota window remains independent of the interval clock.

PostgreSQL is the source of truth for domain data, durable work, idempotency, quota accounting and audit evidence. UUID primary keys, timezone-aware timestamps, foreign keys, check constraints and explicit indexes are required. Enum-like values should use PostgreSQL enums only when migrations can safely evolve them; otherwise use checked text columns.

All exposed workspace data is protected by RLS. A table either has `workspace_id` directly or is reachable through one required parent path. Service-only credential and project-quota tables are inaccessible to browser roles. Derived counters are updated transactionally or calculated; they are never trusted as the only record of fact.

## Approval status

The schema approach and the additional workflow entities below were approved on 2026-11-19. Immutable keyword-profile/manual-rule versions, progressive OAuth support, field-level retention classification and extensibility beyond the initial one-workspace/one-connection/one-project deployment are binding decisions. Multi-project administration, allocation enforcement/management and quota borrowing remain inactive initial-release capabilities.

## Schema groups

### Identity, workspace and settings

- `workspaces`: `id`, name and timestamps.
- `workspace_members`: workspace, Auth user, role and timestamps; unique `(workspace_id, user_id)`.
- `app_settings`: one row per workspace, AI/translation/publishing defaults and independent global pause controls; primary key `workspace_id`.
- `notification_preferences`: per user/workspace event and delivery choices.
- `push_subscriptions`: per user/workspace endpoint, encrypted/auth material as appropriate, status and revocation timestamps.

Owner bootstrapping must be transactional. Membership deletion cannot orphan a workspace without an owner. Role changes are audited.

### YouTube connection and policy controls

- `youtube_connections`: workspace, connected user/channel identity, encrypted refresh-token ciphertext, encryption key version, expiry, scopes, status and verification timestamps. Initially enforce at most one active connection per workspace.
- `youtube_workload_controls`: project/workspace-scoped independent scan, conversation-monitor, publishing and pause-all states with reason, actor and timestamps.

Token columns are omitted from all browser views and denied by RLS. Disconnect removes credentials while a separate retention/deletion workflow determines API-derived data treatment.

### Keyword and rule versioning

The specification's mutable `keyword_profiles.version` plus `keywords` rows is insufficient to reproduce historical explanations. Use:

- `keyword_profiles`: workspace-owned stable identity, name, description, active state and current version reference.
- `keyword_profile_versions`: immutable version number, supported languages, match configuration, creator and creation timestamp; unique `(profile_id, version_number)`.
- `keyword_version_entries`: immutable keyword text, language, type, mode, weight, negative flag, case sensitivity and variant linkage.
- `manual_rule_sets`: workspace-owned immutable scoring version, threshold/default metadata and status.
- `manual_rules`: signals, weights, match behavior and explanation template belonging to one rule-set version.

Campaign scans reference concrete keyword-profile and manual-rule-set versions. Editing creates a version; it never mutates historical evidence.

### Campaigns and durable scanning

- `campaigns`: workspace, stable profile reference/default version, processing and publishing modes, Manual threshold, fallback setting, scan mode, monitoring state/interval, limits, aggregate timestamps and lifecycle state.
- `campaign_videos`: campaign, YouTube video ID/metadata, retention timestamps/status, independent scan state, checkpoint/watermark, current job/lease, counters and last error; unique `(campaign_id, youtube_video_id)`.
- `scan_jobs`: workspace/campaign/video, type, state, scheduling, checkpoint, counters, bounded attempts, lease, quota estimate and errors.
- `scan_job_events`: append-only status/checkpoint/error history for operational diagnosis.

Prevent concurrent active work for a campaign-video with an atomic claim and, where practical, a partial unique index on active statuses. Coalesce repeated `SCAN_NOW` intent through a deterministic key.

### People, comments and qualification

- `people`: workspace and canonical YouTube channel ID plus mutable public profile and retention timestamps/status; unique `(workspace_id, youtube_channel_id)`. Missing channel IDs do not create guessed People.
- `comments`: workspace and YouTube comment/thread/video/parent identifiers, nullable Person/author channel, safe display metadata, original text, language, YouTube timestamps and retention state; unique `(workspace_id, youtube_comment_id)`.
- `campaign_comments`: campaign/comment/person, exact keyword-profile version, keyword evidence, processing status, AI result or Manual score/explanation and rule-set version; unique `(campaign_id, comment_id)`.
- `campaign_people`: campaign/person discovery and engagement summary; unique `(campaign_id, person_id)`.
- `potential_engagements`: explicit campaign-comment review workflow, qualification source, status, first-reply state and timestamps; unique `campaign_comment_id`. This resolves the specification's requirement to “create a Potential Engagement item,” which is not represented by its base table list. It may be implemented as a constrained table; a view alone is insufficient if review state is persisted.

Person and comment upserts plus campaign associations run in one transaction. Rediscovery updates permitted mutable fields/history but cannot recreate qualification, reply or notification side effects.

### Publishing, tracked threads and conversations

- `reply_jobs`: workspace/campaign/person/original comment, parent YouTube ID, generator, source/published text, language, state, unique idempotency key, published YouTube ID, attempts and timestamps. A partial unique constraint enforces one first-reply workflow per campaign/original comment unless an explicit follow-up type is used.
- `monitored_threads`: workspace, campaign, Person, original comment, top-level thread, operator reply, video, polling priority/state, publication time, last check, reply count/latest reply and next check. This is required because monitoring begins before a conversation exists.
- `monitor_jobs`: durable leased polling jobs with checkpoint, schedule, attempts and error information.
- `conversations`: workspace, Person, campaign comment and YouTube thread, lifecycle, activation/activity/check timestamps and unread count. Unique on the tracked engagement/thread, never Person alone.
- `conversation_messages`: conversation, YouTube/parent IDs, author, sender type, original/published text, language, publication/source state and timestamps; unique `(conversation_id, youtube_comment_id)`.
- `message_drafts`: optional server-side durable drafts, translation confirmation and expiry; local-only drafts need not be stored.

The first external response transaction inserts/upserts the comment, activates exactly one conversation, inserts exactly one message, inserts exactly one notification and marks the monitored thread. Unique keys make duplicate pollers harmless.

The activation predicate is explicit: the response is newly observed and unprocessed, authored by the tracked Person, belongs to the same tracked top-level YouTube thread, is published after the application's confirmed first reply, and is not authored by the connected operator. Its `parentId` need not equal the application's reply ID because the current API does not provide arbitrary nested reply linkage.

### AI and translation

- `ai_usage`: workspace/campaign/comment, provider/model/operation, token metadata, zero-cost assertion, outcome/error, latency, request/correlation and fallback fields.
- `translation_records`: workspace, source entity/type, source-text hash, original text reference, source/target languages, translated text, provider/model, state and timestamps. Unique cache identity includes source hash, languages, provider/model and normalization version.
- `translation_usage`: workspace/comment/conversation, provider/model, languages, request metadata, result/error and timestamps.

Provider configuration containing API keys remains in server secrets, not these tables. `estimated_cost` must be constrained to zero for approved production calls or requests must be blocked before dispatch.

### Notifications, audit and compliance

- `notifications`: workspace/user, idempotent event key, type, domain references, safe title/body, read and created timestamps; unique `(workspace_id, user_id, event_key)`.
- `notification_deliveries`: notification/channel, state, attempts and last error. This supplies the delivery fields required in Section 15 but missing from the base list.
- `audit_logs`: workspace when applicable, actor, action, target type/ID, safe before/after metadata, correlation ID and immutable timestamp.
- `retention_policies`: classified source-data type, verified policy basis/version, refresh/delete windows and effective dates.
- `retention_jobs`: durable refresh/delete task state, source entity, policy version, attempts and outcome.
- `deletion_requests`: request scope, actor, state, evidence timestamps and safe completion metadata.

Deletion audit facts must not retain deleted source content.

### Quota Guard

- `quota_projects`: Cloud project identifier (not secret), active state, Pacific quota timezone/window, configured planning budget and reconciliation time.
- `quota_buckets`: project, key, unit/call limit model, configured limit, effective range, official source/check date and version.
- `quota_method_costs`: method, bucket, estimated request cost/call accounting, effective range, source and version.
- `quota_reservations`: project/bucket/workspace/job, unique reservation key, estimated/consumed/released units, state and expiry.
- `api_quota_usage`: append-only project/bucket request attempt with context, method, purpose, cost version, estimated/observed units, reached-Google state, outcome, idempotency/reservation/correlation and quota window.
- `quota_reconciliation_logs`: immutable external observations, app-recorded value, variance, source, actor and reporting window.
- `quota_allocations`: planned future project/workspace/campaign allocation shape. Create the schema but leave allocation, borrowing and management UI inactive in the initial release.

Project configuration is server-managed. Workspace-attributed usage may be exposed only through scoped views. The usage ledger and reconciliation log reject updates/deletes from application roles; corrections are new immutable events.

## Required constraints and indexes

- Unique identity: workspace/channel, workspace/comment, campaign/video, campaign/comment, campaign/person, tracked thread/engagement and conversation/message.
- Idempotency: scan intent, quota reservation, API request attempt, reply job, response event and notification event.
- Check constraints: interval positive only for continuous campaigns; one-time campaigns have no recurring next run; nonnegative counters/units; consumed plus released cannot exceed reserved without an explicit reconciled state; automatic publication requires AI mode at service layer and valid setting state.
- Due-work indexes: `(status, scheduled_for)`, lease expiry, campaign/video, monitored thread next check, retention deadline and unread notification lookup.
- Query indexes: every foreign key, workspace plus timestamps, Person discovery, campaign status, comment thread/video and API ledger quota window/method/bucket.
- Append-only protection: triggers or revoked privileges for audit, quota usage and reconciliation logs.

## RLS model

1. Enable RLS before granting access on every table in exposed schemas.
2. Direct workspace tables use an `EXISTS` membership predicate based on `auth.uid()`.
3. Child tables use a stable security-definer helper only if carefully hardened with a fixed `search_path`; otherwise use explicit parent joins.
4. Role-sensitive writes require owner/admin or a documented capability. Reads remain workspace-scoped.
5. Service-role access is used only in server functions and still validates requested workspace context.
6. Credential, project-quota configuration and worker coordination tables have no direct browser policy.
7. Automated tests create two users/workspaces and attempt SELECT/INSERT/UPDATE/DELETE and RPC bypasses across boundaries.

## Migration strategy and phase ownership

The specification simultaneously requires the complete planned schema “from the beginning,” assigns campaign/comment tables to Phase 3, and requires Phase 2b to store scanned comments. Resolve this without weakening either requirement:

- Phase 0 establishes migration tooling and writes/reviews the complete schema blueprint; it does not create product tables merely to satisfy a checklist.
- Phase 1 applies the baseline schema in dependency-ordered migrations, including dormant later-phase tables and RLS posture. Only auth/workspace/settings flows are exposed.
- Each later phase applies activation migrations: missing constraints/indexes/functions/policies, provider reference data and safe schema adjustments required by working behavior. Phase 3 owns the usable People/Campaign/Comments domain even though its storage skeleton exists earlier for Phase 2b ingestion.
- Never squash production migration history. Migration documentation records forward and rollback/repair strategy.

Suggested sequence: extensions/enums; workspace/auth; settings/audit; connection; quota; campaign/jobs; people/comments/engagement; publishing/monitoring/conversations/notifications; AI/translation; retention; RLS/functions/indexes; verified seed configuration.

### Phase 1 migration status

Phase 1 is applied to the explicit Supabase Cloud DEV project through seven immutable migrations: active identity/settings/audit, the dependency-complete dormant baseline, RLS/privileges, service-role privileges, Auth-cleanup trigger compatibility, service-role owner-guard compatibility and immutable audit identifiers. The result is 44 public tables with RLS enabled. Only `workspaces`, `user_profiles`, `workspace_members`, `app_settings` and privileged `audit_logs` reads have browser grants/policies; later-phase and credential/worker/quota tables are default-deny.

Bootstrap uses an `auth.users` trigger plus retry-safe `ensure_user_workspace()`. A unique `user_profiles.initial_workspace_id`, an advisory transaction lock, membership uniqueness and one settings primary key make retries idempotent. Audit actor/workspace UUIDs deliberately remain immutable identifiers without cascading foreign keys, so deletion cannot rewrite history. Auth/account deletion must remove service-authorized memberships/profile context before deleting the Auth identity; the full user-facing deletion workflow remains Phase 9.

Cloud DEV integration creates two owners/workspaces plus admin/member fixtures, exercises anonymous and cross-workspace SELECT/INSERT/UPDATE/DELETE and direct RPC abuse, verifies bootstrap cardinality, role capabilities, audit immutability and service-only denial, then cleans all prefixed fixtures in dependency order.

### Phase 2a additions

Migration `20261126130000_phase2a_youtube_oauth_quota.sql` adds private, expiring OAuth state, a unique active quota project, revisioned connections, effective-dated cost/bucket constraints, an inactive reference catalogue, and an immutable outcome table linked one-to-one to ledger admissions. The remaining Phase 1 quota, connection, and control tables retain RLS and browser denial. Browser-safe status is assembled by a service-only RPC after checking membership. Reconciliation snapshots the ledger and adds an immutable observation rather than changing usage rows. Credential material is removed on disconnect, and audit history preserves safe identifiers.

Forward migration `20261126130100_phase2a_link_quota_outcomes.sql` makes the gateway's returned attempt UUID the primary key of the admission and rejects outcomes that reference an unknown or blocked attempt. Duplicate completion requests preserve the first recorded outcome.

### Phase 2b additions

Migration `20261213120000_phase2b_scan_engine.sql` activates the service-only scan and quota-reservation engine across `campaign_videos`, `scan_jobs`, `scan_job_events`, `quota_reservations`, `comments`, `api_quota_usage`, and `retention_policies`. It adds nullable `campaign_id` for standalone DEV scans, `scan_workspace_active_video` partial unique index preventing overlapping active/deferred scans for the same `(workspace_id, youtube_video_id)`, reservation holds (`private.yt_holds`) counted inside `private.yt_meter`, atomic `phase2b_*` RPCs (`phase2b_queue`, `phase2b_claim`, `phase2b_reserve`, `phase2b_admit`, `phase2b_video`, `phase2b_page`, `phase2b_failure`, `phase2b_cancel`, `phase2b_control`, `phase2b_guard`, `phase2b_tick`), a `pg_cron` (`* * * * *`) + `pg_net` single-use ticket dispatcher (`private.scan_ticks` / `private.scan_tick()`), and 22 `phase2b-v1` field-level `retention_policies` rows (18 `REFRESH` within 29 days / delete within 30 days; 4 `DELETE` within 30 days).

Forward migration `20261213121000_phase2b_scan_diagnostics.sql` adds lease- and revision-guarded `phase2b_scan_credential` and expands `phase2b_guard` to surface `blocked` (rejected `api_quota_usage` attempts and `DEFERRED` `scan_job_events`). All `phase2b_*` and `private.*` objects remain revoked from `public`, `anon`, and `authenticated`.

## Retention classification

Every YouTube-derived row carries fetched/refreshed timestamps and source status either directly or through a required source entity. Before production, create a field-level matrix classifying raw API data, mutable profile/video/comment metadata, application-generated workflow facts and audit facts. Attach a verified policy version and action (`refresh`, `delete`, `redact`, or allowed derived retention). The daily job operates from this matrix, not a blanket “30 days” assumption.

## Phase 4 campaign relevance

Migration `20261217120000_phase4_relevance.sql` activates the five existing keyword and Manual Mode tables. Each profile owns numbered versions. Each version has one rule set with its threshold and an optional weighted question-mark rule. Entries store the original phrase, normalized phrase, positive/exclusion type, exact/whole-phrase mode, enabled flag, signed weight and explicit hard-exclusion flag. The normalized phrase is unique within its version. Publication records the activation time and updates the profile pointer. The database locks the parent profile when allocating version numbers. Application roles can change draft contents only through the configuration RPC.

Campaigns pin a profile version and rule set. `campaign_comments` holds their latest decision and distinguishes pending and evaluation-error states. `campaign_comment_evaluations` retains one row per campaign-comment, profile version and rule set. Each row contains the engine version, evaluation time, score, threshold, decision, reason and individual matched keyword/rule identifiers and weights. Workspace, campaign, comment and profile identities resolve through the stored foreign keys. Reassigning a campaign preserves its previous decisions until explicit reprocessing.

Source text stays in `comments`. Six `phase4-v1` field policies classify the scores, results, thresholds, explanations, matched IDs and version references as derived facts tied to source lifetime. Deleting the source comment or campaign cascades to its evaluation history. The review endpoint displays available source comments only.

## Phase 5 prospect history

Migration `20261218120000_phase5_prospects.sql` activates the baseline People, membership and review tables. A usable public author channel ID is the sole external identity key within a workspace. Each campaign-person pair has one membership. Each campaign-comment has one review candidate and an immutable reference to its first qualifying evaluation. The currently selected evaluation remains on the campaign-comment. A later exclusion retains the candidate, its original evaluation and its human disposition.

Public display names, channel IDs, titles, handles, images, descriptions, URLs, country and channel publication dates use the existing 29-day refresh and 30-day deletion classification. A captured source-author name has a 30-day deletion classification and expires from the review query. Source comment fields retain their Phase 2b classifications. Internal UUIDs, relationships, discovery and observation times, review dispositions, evaluation references and audit events are application records. The planned retention worker owns physical scheduled cleanup.

Discovery totals count distinct historical campaign-comments that qualified at least once. Membership counts are updated in the materialization transaction. The People directory derives totals from relationships. Prior discovery compares the candidate's qualification time and ID with other candidates for the same Person. Campaign counts describe current history. Prior engagement requires a recorded published YouTube comment and publication time, or an actual conversation. Review actions never contribute to that history.

## Phase 8 manual publishing and monitoring

First-reply drafts reference a Potential Engagement, and follow-up drafts reference a Conversation. A submitted draft identifies one durable reply job. The first-reply index also protects each campaign and source comment. A reply reservation references its reply job and workspace separately from the scan-job foreign key. Admission locks the shared quota project, checks the method catalogue, pause state, role, current source eligibility and budget, then consumes the matching hold before provider dispatch. Undispatched holds can be released or expire.

A monitored thread records the top-level parent, original publication and both channel identities. Its monitor job retains the page cursor and lease. Ingestion locks the thread and creates the conversation, first outbound history, inbound message and per-member response notifications transactionally. Messages are unique by conversation and provider comment ID. Notification event keys are unique within each user's workspace.

Provider IDs, returned text, channel metadata and provider timestamps are subject to refresh or removal. Manual drafts, submission snapshots, job decisions, application state and internal event keys are application records. The policy catalogue records provider-field handling. Physical retention execution remains assigned to the scheduled retention phase.

## Phase 6 AI data

The app_settings AI fields now drive configuration through a capability-checked RPC. Campaigns store bounded guidance and a revision. campaign_comments keeps the current decision pointer and source independently of immutable Phase 4 scores. private.ai_jobs links a campaign comment, immutable keyword version (including exclusions), guidance snapshot, revision, operation-specific prompt and generation number. It records leases, attempts, result, provider, model and review history. private.ai_holds reserves provider requests under transaction locks. ai_usage records token metadata, outcomes and job correlation. reply_jobs.ai_origin links a submitted AI draft.

Source text and keyword matches are YouTube-derived. Treat explanations, decisions and drafts as linked derived data subject to the same refresh, deletion and revocation review. Suppress stale or unavailable source material, refresh or remove applicable data within 30 days and propagate earlier deletion requirements. Prompt versions and operator guidance are application configuration. Usage and audit metadata exclude raw payloads. Review linked metadata on deletion. No full prompts or raw responses are retained. Scheduled cleanup remains Phase 9. Keep external processing blocked and use isolated synthetic records until policy and retention requirements are met.

## Phase 7 ? Independent translation

Phase 7 adds private.translation_jobs and private.translation_holds, extends translation_records and translation_usage, and records draft confirmations, source text and provenance. Workspace reservations span both providers. See [Phase 7](PHASE7.md).

## Phase 9 operations (2026-12-25)

Migrations 20261225140000 and 20261225150000 add field classifications, unique pending jobs, leases, single-use refresh tickets, request deduplication, private.policy_hold and deadline and queue views. The private tick runs every five minutes. Preserve internal tombstones and immutable ledgers. See the [operating guide and compliance evidence register](PHASE9.md).

## Phase 10 engineering (2026-12-28)

20261228170000 adds private.retention_turn, deadline and history indexes and grant and evaluation guards. 20261228171500 adds private.provider_window with 31-day pruning. Neither table is browser accessible. See the [Phase 10 report](PHASE10.md).
