# Implementation Roadmap

## Delivery rules

This roadmap follows the mandatory sequence exactly:

`Phase 0 -> Phase 1 -> Phase 2a -> Phase 2b -> Phase 3 -> Phase 4 -> Phase 5 -> Phase 8 -> Phase 6 -> Phase 7 -> relevant Phase 9 -> Phase 10`.

Phases are not combined. A phase begins only after its dependencies and exit gate pass. Build vertical, database-backed slices; migrations/constraints/RLS precede UI; provider integrations remain behind backend adapters; tests ship with each service. Before each phase, record planned files, functions, migrations and environment-variable names. After each phase, update the README, architecture/schema documents, changelog and testing log with implementation, files, migrations, configuration names, test evidence, limitations and next phase.

The Phase 1 baseline creates the dependency-complete planned schema with dormant later-phase tables. Later phase “database” sections own activation constraints, functions, policies and any reviewed adjustments; a table's early skeleton does not mean its feature is complete.

## Approved roadmap decisions

The December 16 Phase 3 authorization narrows the historical Phase 3 plan to campaign lifecycle, video management and scheduling. Implementation and Cloud DEV acceptance work are recorded in `TESTING_LOG.md`. People and relevance workflows require separate authorization.

The 2026-11-19 architecture approval closes the pre-code gates. The modular-monolith and PostgreSQL durable-job approach, added persistence entities, immutable keyword/rule versions, progressive Google consent, field-level retention classification and initial single-operator/single-project limits are binding. Phase 8 response detection uses same-Person, same-top-level-thread, after-confirmed-first-reply semantics and does not require a new reply's `parentId` to reference the application's reply. These decisions do not change the mandatory phase order.

## Phase 0 — Greenfield foundation

**Status (2026-11-26):** complete. The intended Cloud DEV project is verified, explicit-remote migration list/dry-run/deployment succeeds, and Phase 1 has been implemented without restoring any local container dependency.

### Objective

Create a reproducible React/Supabase foundation, engineering standards, application shell and delivery pipeline without product feature implementation.

### Features and requirements

- Initialize Git, React, TypeScript and Vite.
- Configure Tailwind and accessible component primitives; establish compact responsive design tokens.
- Add routing, shell and all navigation destinations as honest “not yet available” routes, not fake dashboards.
- Configure formatting, linting, strict type checking, unit/component/E2E frameworks and build scripts.
- Configure cloud-first Supabase tooling, Edge Function layout, remote migration convention, secret handling and environment separation.
- Add `.gitignore`, safe `.env.example`, README, architecture diagram and implementation checklist.

### Frontend deliverables

- Responsive authenticated/unauthenticated shell, route boundaries, navigation, error boundary and loading primitives.
- Reusable form, table/list, dialog, status, empty/error and accessible feedback components.
- Query client, typed API-client conventions and safe Supabase client factory.

### Backend deliverables

- Source-controlled hosted Supabase configuration and an Edge Function shared skeleton for auth context, validation, structured errors and logging.
- Health endpoint and cloud-first configuration only; no YouTube/AI/translation behavior.
- Docker-free ordinary CI for formatting, lint, type checks, unit/accessibility tests, secret scanning and production build; hosted integration/deployment workflows remain separate.

### Database tables and migrations

- Remote migration runner, naming/version convention, safe seed convention and schema blueprint review.
- Only required platform extensions or a harmless migration smoke test; Phase 1 applies product tables.

### Dependencies

- Node/runtime and package-manager choice; Supabase CLI/project access; hosting and CI repositories; agreed environment names.

### Security considerations

- Separate public browser variables from server secrets; secret scanning; dependency audit baseline; restrictive CORS and security headers plan.
- No real credential in code, seed data, README, logs or committed environment files.

### Acceptance criteria

- A clean clone can install, configure safe placeholders, start the frontend, run all ordinary checks and build without Docker or a local Supabase runtime.
- Read-only Cloud DEV project identification and explicit-remote migration list/dry-run checks pass before Phase 1.
- Navigation is responsive and accessible; no route claims unimplemented functionality.
- CI fails on lint/type/test/build errors and detects accidental secret patterns.

### Testing requirements

- Smoke component/render test, routing/error-boundary tests, production build, explicit-remote migration list/dry-run against Cloud DEV, accessibility smoke and CI execution.

### Definition of completion

Foundation, standards, shell, documentation and CI are reproducible; Phase 1 work is explicitly planned. Authentication/workspace behavior is not claimed complete until Phase 1.

## Phase 1 — Workspace and authentication

**Status (2026-11-26):** implemented and validated on Supabase Cloud DEV. Authentication UI/session behavior, idempotent workspace bootstrap, active-domain RLS, dormant baseline tables, generated types, shared server authorization and isolated cross-workspace/RPC tests are complete. Hosted email delivery itself requires the deployment's Supabase Auth SMTP/redirect configuration and was tested through UI states rather than receipt of a real email.

### Objective

Deliver secure application authentication, one-owner workspace bootstrapping and database-enforced isolation, while applying the complete planned schema posture needed by later phases.

### Features and requirements

- Sign-up, sign-in, sign-out, session refresh and password recovery.
- Transactional initial workspace, owner membership and settings creation.
- Role/capability checks for `owner`, `admin`, `member`; initial release exposes no member invitation UI.
- RLS on every exposed table and clear auth loading/validation/error states.
- Foundational audit mechanism for authentication, workspace and future consequential actions.

### Frontend deliverables

- Auth routes/forms, recovery flow, protected route, workspace bootstrap/selector (single workspace initially), account menu and session-expiry behavior.
- Settings shell showing current workspace and user role.

### Backend deliverables

- Auth event/bootstrap transaction; membership/capability helpers; hardened server authorization context.
- Generated database types and scoped views/RPCs; append-only audit writer.

### Database tables and migrations

- Apply dependency-ordered baseline described in `DATABASE_SCHEMA.md`, including dormant later-phase entities.
- Activate `workspaces`, `workspace_members`, `app_settings`, foundational `audit_logs` and their indexes/triggers/policies.
- RLS enablement and default-deny browser privileges for service-only credentials, quota configuration and job internals.

### Dependencies

- Phase 0; Supabase Auth URL/email configuration; agreed initial owner onboarding behavior.

### Security considerations

- Prevent last-owner removal and unauthorized role escalation; validate redirects; rate-limit auth abuse through platform controls.
- Test browser, REST and RPC paths, not only UI route guards. Security-definer helpers have fixed `search_path` and minimum privileges.

### Acceptance criteria

- A new user authenticates, receives one owner workspace and can access only that workspace.
- User A cannot read or mutate User B data by direct API/RPC requests.
- Service-only columns/tables are not queryable with browser credentials.

### Testing requirements

- Unit tests for auth state and capability mapping; database integration matrix for anonymous/member/admin/owner and cross-workspace SELECT/INSERT/UPDATE/DELETE/RPC; recovery/session E2E.
- Traceability: acceptance scenario Y.

### Definition of completion

Auth flows, owner bootstrap, roles, RLS and adversarial isolation tests pass; all future feature work uses the shared server auth context.

## Phase 2a — YouTube OAuth, API gateway and quota ledger

**Status (2026-12-13): complete.** Live Google consent, local and Vercel channel reload/reconnect (`davidndu`, `UCCLNsTuyMFTPT3nz0QhLDJA`), Cloud DEV quota and security checks, and regression tests passed. [Live acceptance evidence](TESTING_LOG.md#2026-11-26--phase-2a-live-acceptance-evidence)

Implementation includes the protected connection, versioned quota catalogue and single transport. The exit gate includes proof from the configured DEV Google project and the designated operator's live consent and channel verification.

### Objective

Securely connect one YouTube account and establish the only permitted YouTube transport, versioned quota accounting, basic hard stops and reconciliation. Do not scan comments, reserve quota or build the operational Quota Guard page yet.

### Features and requirements

- Google OAuth state/PKCE, server-side code exchange, channel identity verification, token refresh, revocation/disconnect and reauthorization state.
- One configured Google Cloud project with applicable buckets; schema remains multi-project capable without management/switching UI.
- Versioned method-cost catalogue, Pacific quota windows, append-only request attempts and immutable reconciliation events.
- Basic project/bucket hard stops and server-enforced scan/monitor/publish/pause-all controls.
- Record blocked-before-dispatch separately from requests that may have reached Google.

### Frontend deliverables

- YouTube Connection page with connect/callback status, verified channel/avatar, granted capability summary, reconnect and safe disconnect confirmation.
- Minimal connection and quota warning banners; no scanning UI or Quota Guard control center.

### Backend deliverables

- `youtube-auth`, encrypted token repository with key versioning, and refresh/revocation circuit breaker.
- `YouTubeApiGateway` with method catalogue lookup, allow/block decision, dispatch and outcome ledger.
- Usage window calculation (`America/Los_Angeles`), project/bucket totals and manual reconciliation command.
- Dependency-boundary rule preventing feature modules from importing direct YouTube transport.

### Database tables and migrations

- Activate `youtube_connections`, `quota_projects`, `quota_buckets`, `quota_method_costs`, `api_quota_usage`, `quota_reconciliation_logs`, `youtube_workload_controls` and foundational audit coverage.
- Enforce ledger/reconciliation append-only behavior, configuration effective dates, bucket/method uniqueness and service-only access.

### Dependencies

- Phase 1; Google Cloud project/API; OAuth consent screen, redirect domains/URIs, client credentials and server encryption key; current official method/scope/quota verification.

### Security considerations

- Never return tokens to the client or log secrets; least-privilege/progressive consent; exact redirect validation; CSRF/state and replay defense; key rotation plan.
- Disconnect revokes where supported, deletes credentials, stops account workloads and requires an explicit data-retention choice.

### Acceptance criteria

- The operator connects and verifies the intended channel; refresh and revoked-consent states behave safely.
- One minimal authorized request travels through the gateway and every allowed/blocked/dispatched outcome is ledgered.
- Hard stops and pause controls are authoritative server-side; reconciliation adds immutable events without rewriting attempts.
- No code path can bypass the gateway.

### Testing requirements

- OAuth callback/state/replay, encryption repository, expiry/refresh/revoke, disconnect and secret-leak tests.
- Gateway decision, Pacific DST window, method-cost version, failed-request accounting, append-only and bypass architecture tests.
- Quota acceptance tests 1, 2, 4, 8, 9, 10, 12, 15 (basic controls).

### Definition of completion

OAuth and gateway security review passes; official configuration source/date is stored; a real minimal call is accounted for. Scanning, reservations and operational quota UI remain absent by design.

## Phase 2b — Scanning, reservations and Quota Guard UI

**Status (2026-12-13): complete.** Migrations `20261213120000` and `20261213121000` are in Cloud DEV parity, the updated `youtube` Edge Function and Vercel Quota Guard UI are deployed, reservation concurrency/lease/recovery/RLS/UI checks pass, field-level `phase2b-v1` retention policies are populated (daily execution sweep belongs to Phase 9), and two bounded one-page live scans of `M7lc1UVf-VE` completed with 10 comments stored and zero duplicates on rerun. [Phase 2b acceptance evidence](TESTING_LOG.md#2026-12-13-2300-cet--phase-2b-quota-aware-youtube-scanning-infrastructure)

### Objective

Deliver quota-safe video/comment ingestion with durable per-page checkpoints, concurrency-safe reservations and an operational Quota Guard control center.

### Features and requirements

- Strict supported YouTube URL parser; reject malformed/ambiguous input.
- Video metadata, `commentThreads.list` pagination and complete `comments.list` reply retrieval when required, all through gateway.
- Atomic idempotent reservations checked before each page; per-job pages/comments/quota caps and project/bucket stops.
- Durable jobs with per-video locks/leases, pacing, safe pause/resume, bounded retries, partial outcomes and expired-page-token overlap recovery.
- Daily basic retention/refresh/delete worker before production YouTube data is kept.
- Quota page with estimates, ledger, reservations, reconciliation variance and independent workload controls.

### Frontend deliverables

- Minimal Lead Discovery scan harness for URL validation, explicit start, limits and progress; full campaign UX follows in Phase 3.
- Quota Guard page with project/bucket window/config verification, app-recorded/reserved/reconciled values, estimated remaining label, recent decisions, paused jobs, reconciliation form and scan/monitor/publish/pause-all controls.

### Backend deliverables

- Video parser/metadata client; scheduler/dispatcher and bounded scan worker.
- Reservation transaction (`checkAndReserve`, consume, release/expire/recover), checkpoint writer and quota-aware error classifier.
- Idempotent minimal comment ingestion and per-video scan metrics; retention dispatcher and audit events.
- Mark early test-scan rows with explicit pending identity/qualification states. Phase 3 and Phase 4 must deterministically drain those states so no comment discovered before those services activate is lost or silently treated as processed.

### Database tables and migrations

- Activate `campaigns`, `campaign_videos`, `scan_jobs`, `scan_job_events`, minimal `comments`, `quota_reservations`, `retention_policies/jobs` and related RLS/indexes/functions.
- Unique campaign/video and workspace/comment keys; partial active-job uniqueness; due-job/lease/checkpoint indexes.

### Dependencies

- Phase 2a; scheduler/Cron; approved retention classification for ingested fields; controlled test videos with enabled/disabled comments.

### Security considerations

- URL and pagination-token validation; SSRF avoidance by constructing known Google endpoints; rate-limit user-triggered scans; workers recheck workspace/campaign/pause state.
- Quota configuration/reconciliation restricted to owner/admin; project internals exposed only through scoped safe views.

### Acceptance criteria

- A test video is scanned and comments are stored without duplicates; each page is independently authorized/accounted.
- Concurrent jobs cannot oversubscribe a bucket; a blocked page preserves its checkpoint and later resumes.
- Other videos continue after one failure; unknown/expired tokens recover through overlap and deduplication.
- Quota UI truthfully distinguishes estimates, reservations, external observations and variance.

### Testing requirements

- Parser table tests; pagination/full-reply fixtures; disabled/private/deleted/quota/transient error classification; concurrent reservation and lease-crash tests; partial scan/resume; expired token overlap; scheduler pacing.
- Retention refresh/delete smoke and audit evidence.
- Acceptance Q–X where applicable to scanning infrastructure; Quota Guard tests 3, 5–7, 11, 13–15.

### Definition of completion

No scanning request bypasses Quota Guard; reservation/checkpoint recovery tests pass under concurrency; operational page and server controls agree; retention baseline runs daily.

## Phase 3 — People, comments and campaigns

The authorized campaign and video management scope passed DEV acceptance on December 17, 2026. The historical plan below includes People work outside this authorization. See `TESTING_LOG.md` for the deployed scope and evidence.

### Objective

Turn ingestion into a usable campaign and central People domain with complete lifecycle controls, deduplication and cross-campaign history.

### Features and requirements

- Full campaign create/detail/list flows, multiple videos, one-time/continuous mode, independent intervals and explicit Start/Pause/Resume/Stop/Scan Now semantics.
- Per-video progress, last/next scan, partial failures, checkpoints, scan history and campaign metrics.
- Canonical People upsert only by workspace/channel ID; unresolved authors remain unresolved.
- Campaign-comment and campaign-person associations, previous-discovery/engagement indicators and duplicate-engagement safeguards.
- Backfill all Phase 2b comments awaiting identity/association through the same idempotent transaction used for newly scanned comments.

### Frontend deliverables

- Lead Discovery wizard and Campaign list/detail/monitoring views.
- People list/profile with public fields, refresh/data status, campaigns, comments, replies/history links.
- Honest per-video errors/overdue states, history and contextual controls.

### Backend deliverables

- Campaign state machine/scheduler policies, transactional Person/comment/association upsert and profile refresh.
- Aggregate queries with defined date ranges; duplicate-engagement decision service.

### Database tables and migrations

- Fully activate/refine `people`, `comments`, `campaign_comments`, `campaign_people`, campaign/video lifecycle constraints and profile/source retention fields.
- Add aggregate-safe indexes, state-transition functions and historical scan/event queries.

### Dependencies

- Phase 2b ingestion/gateway/jobs; final campaign/status transition catalogue; current channel metadata availability verified.

### Security considerations

- Workspace-scoped IDs and RLS across joins; plain-text rendering; no guessed private data; campaign control authorization and audit.

### Acceptance criteria

- Same channel across videos/campaigns produces one Person, distinct comments and correct memberships.
- Missing channel ID never merges by display name; channel name refresh preserves identity/history.
- Each campaign schedule is independent; pause/resume/stop preserves data and checkpoints; Scan Now never overlaps work.
- Partial video failure remains visible without hiding successful videos.

### Testing requirements

- Transaction/concurrency tests for Person/comment/membership upserts; unresolved identity and mutable profile refresh.
- Campaign state/schedule/aggregation tests and E2E create/control/history flow.
- Acceptance A–C, Q–X and cross-workspace variants.

### Definition of completion

Campaign and People workflows are database-backed, deduplicated and operational with accurate per-video state; no keyword qualification is claimed until Phase 4.

## Phase 4 — Keyword management and Manual Mode

The December 17 authorization covers deterministic relevance through campaign-comment review. People and Potential Engagements require separate authorization. See `TESTING_LOG.md` for acceptance evidence.

### Objective

Deliver explainable multilingual matching and deterministic, configurable qualification requiring no AI key.

### Features and requirements

- Reusable immutable-version keyword profiles with languages, exact/phrase/token boundary/configured fuzzy modes, variants, synonyms and contextual negative signals.
- Unicode/case/whitespace/punctuation normalization while preserving source; compare all profile languages.
- At least one positive keyword advances processing; one negative term never universally rejects.
- Versioned Manual rules, configurable weights/threshold (initial example only), transparent score and no double counting.
- Qualified campaign comments create Potential Engagements; below-threshold items remain filterable but not in main default list.

### Frontend deliverables

- Keyword profile/version editor, validation, version history and match preview.
- Manual rules/threshold settings and explanation preview.
- Potential Engagements list/detail with Person, original comment, video, matches, numeric score/explanation, language/history and manual reply entry point placeholder.

### Backend deliverables

- Deterministic keyword engine and Manual scorer with immutable input/output contracts.
- Qualification transaction, explicit recalculation command and idempotent Potential Engagement creation.
- Drain comments awaiting qualification through the selected immutable keyword/rule versions before enabling normal scheduled campaign processing.

### Database tables and migrations

- Activate `keyword_profiles`, `keyword_profile_versions`, `keyword_version_entries`, `manual_rule_sets`, `manual_rules`, `potential_engagements` and qualification fields/indexes.
- Campaign/scan references concrete profile/rule versions; versions immutable after use.

### Dependencies

- Phase 3 comments/campaigns; agreed normalization/fuzzy constraints and initial rule configuration.

### Security considerations

- Validate sizes/languages/weights; escape output; prevent ReDoS or unbounded fuzzy work; authorize profile/rule changes and audit versions.

### Acceptance criteria

- English, Spanish and mixed-language examples match correctly; one positive keyword is sufficient.
- Negative context is scored, not blindly excluded; explanations reproduce from stored versions.
- AI OFF requires no AI call/key and qualified comments appear only when threshold is met.
- No Hot/Warm/Cold or probability labels exist.

### Testing requirements

- Unicode/accent/punctuation/boundary/phrase/variant/mixed-language property and fixture tests; false-positive cases.
- Rule version/double-count/threshold/recalculation tests; Potential Engagement idempotency and UI filters.
- Acceptance D–G.

### Definition of completion

The end-to-end scan → match → deterministic score → Potential Engagement flow works without any AI configuration and remains historically explainable.

## Phase 5 — YouTube reply publishing

### Objective

Publish manual first replies safely through YouTube with durable approval plumbing, idempotency, rate controls and timeout reconciliation. AI-created drafts/automatic publication remain inactive until Phase 6.

### Features and requirements

- Validate authorization, source availability, duplicate history, rate/quality controls and global/campaign publishing permission.
- Durable reply job and unique business/idempotency key; `comments.insert` only through gateway with quota reservation.
- Save returned ID and thread relationship; first reply does not create a Conversation.
- On timeout, enter `PUBLICATION_UNKNOWN`, reconcile thread before retry and require attention if uncertain.
- Generic draft/approval state machine ready for later AI drafts; automatic mode hard-disabled for now.

### Frontend deliverables

- Manual composer from Potential Engagement, source context, optional saved draft, confirm/publish progress and safe retry/reconcile states.
- Approval queue shell for future generated drafts; publication status/history and global pause/rate settings.

### Backend deliverables

- `youtube-write` adapter through gateway; publication coordinator, reconciliation worker, repeated/near-identical safeguard and audit.
- Monitored-thread creation after confirmed publication without conversation activation.

### Database tables and migrations

- Activate `reply_jobs`, `monitored_threads`, publishing state constraints, idempotency/one-first-reply indexes, rate-control settings and audit coverage.

### Dependencies

- Phase 4 Potential Engagements; YouTube write scope/consent; Phase 2 reservation/gateway; verified `comments.insert` behavior and test channel.

### Security considerations

- Explicit human confirmation, server authorization, stored-XSS defense, text/length validation, anti-spam limits and immediate server-side kill switch.
- Publication audit excludes tokens and unnecessary raw provider payloads.

### Acceptance criteria

- Operator publishes one manual reply and sees the returned YouTube ID/state.
- Repeating the client/job request cannot create a second reply; timeout path reconciles before insert.
- First reply changes engagement to awaiting response but creates no active Conversation.
- Paused/unauthorized/rate-limited writes are blocked server-side.

### Testing requirements

- Preflight and state-machine unit tests; concurrent idempotency, gateway reservation, timeout-before/after acceptance and reconciliation fixtures; revoked OAuth and deleted comment.
- Controlled sandbox/test-channel E2E with cleanup documented.
- Acceptance K and O; Quota Guard publishing controls.

### Definition of completion

Manual publication is safe and auditable under retries/timeouts; monitoring relationship exists; automatic publication is demonstrably disabled pending Phase 6.

## Phase 8 — Conversation monitoring and inbox

### Objective

Detect responses through scheduled quota-aware polling, activate exactly one thread-scoped conversation/notification and deliver the manual chat-like YouTube workflow.

### Features and requirements

- Durable prioritized polling: active conversations, awaiting-response threads, then older threads.
- Retrieve all replies when required; do not trust embedded subset; compare unique IDs and ignore connected-channel messages for activation.
- Activate only on a newly observed, unprocessed response authored by the tracked Person in the same top-level thread after the application's confirmed first reply; ignore the connected operator and do not require `parentId` to equal the application reply ID.
- Timeline shows source comment, first reply and later thread comments with attribution/AI/manual labels and publication state.
- Composer reuses Phase 5 publication/reconciliation. Translation hooks exist but provider-backed preview waits for Phase 7.
- In-app response notification, unread state, filters and deep link.

### Frontend deliverables

- Conversation list/main timeline/context panel responsive layout; bubbles, labels, source links, state and original text.
- Composer/draft/retry/reconcile, unread controls and filters; notification bell/list/deep link for response events.
- Translation control displays disabled/unavailable until Phase 7 rather than mocking output.

### Backend deliverables

- Monitor scheduler/worker, complete-reply fetch through gateway, response correlator and atomic activation transaction.
- Conversation read model, unread/status operations, manual reply endpoint and idempotent notification service.

### Database tables and migrations

- Activate `monitor_jobs`, `conversations`, `conversation_messages`, `message_drafts`, `notifications` and response event/idempotency indexes.
- Thread-scoped uniqueness; separate lifecycle status and per-user unread/read state if multiple members are later enabled.

### Dependencies

- Phase 5 confirmed monitored threads; API verification of reply/thread semantics; polling budget and priorities.

### Security considerations

- Workspace/thread ownership checks, safe text rendering, notification recipient scoping and composer rate controls.
- Polling respects all gateway/pause/retention controls and never exposes a private-DM claim.

### Acceptance criteria

- First reply alone creates no inbox item. One qualifying external response creates exactly one conversation, message and notification.
- Two pollers/runs seeing the same reply produce no duplicate effects.
- Timeline is chronological, correctly attributed and thread-scoped; manual reply uses correct YouTube parent/thread and publication safeguards.

### Testing requirements

- Monitor priority/due/lease tests; embedded-incomplete/full-replies fixtures; self-message ignore; author/thread/time correlation; concurrent atomic activation; unread/deep-link UI; composer timeout reuse.
- Acceptance L–N and duplicate polling M; relevant scheduler recovery X.

### Definition of completion

Awaiting-response threads are monitored reliably and exactly-once product effects are proven; manual inbox workflow works. Translation remains visibly inactive until Phase 7.

## Phase 6 — AI Mode and provider controls

### Objective

Add free-only structured AI relevance and first-reply drafting on the shared ingestion pipeline, with controlled fallback and optional explicitly authorized automatic publication.

### Features and requirements

- `AIOrchestrator` with Gemini primary, Groq secondary, free-approved allowlist and independent global pause.
- Structured `RELEVANT`/`NOT_RELEVANT` evaluation with server validation, reason and nullable reply draft.
- Generate reply in safe detected/configured language; enforce content/length/financial-claim and anti-repetition rules.
- Track provider/model/tokens/latency/outcome/fallback and zero estimated cost.
- Eligible bounded provider fallback; optional effective Manual Mode fallback without mutating configured campaign intent/history.
- Connect AI drafts to Phase 5 approval. Enable automatic publication only through explicit global + campaign configuration and all existing safeguards.

### Frontend deliverables

- AI Control Centre with provider configuration/health, measured usage, errors, fallback/effective mode and global pause.
- Campaign AI settings, classification/reason/draft review and AI labels in Potential Engagements/conversations.
- Explicit automatic-publication enablement with warnings and kill switch.

### Backend deliverables

- Provider adapters, orchestrator, runtime output schemas, prompt/version registry, error classifier, health/circuit breaker and usage writer.
- AI task worker integrated after keyword match; qualification/draft transaction; Manual fallback routing.

### Database tables and migrations

- Activate/enrich `ai_usage`, AI task/processing fields, prompt/configuration versions, configured versus effective mode/fallback state and AI pause settings.

### Dependencies

- Phase 4 shared qualification, Phase 5 publisher, Phase 8 labels/timeline; free-tier Gemini/Groq configuration and current terms/model verification.

### Security considerations

- Server-only keys, prompt-injection-resistant data delimiting, output validation, minimized provider data, no secrets in prompts/logs, hard zero-cost allowlist.
- Automatic publication off by default; audit all settings/approvals/publications.

### Acceptance criteria

- Relevant produces one Potential Engagement and appropriate draft; irrelevant produces no reply.
- Malformed/refused output does not publish. Provider exhaustion can fall through eligible free provider then controlled Manual Mode while scans continue.
- No paid endpoint is callable; Manual fallback never auto-publishes.

### Testing requirements

- Provider contract/structured-output fixtures, classification values, safety/empty reply, error categories, bounded fallback/circuit breaker and usage accounting.
- Integration tests for approval/automatic gates, kill switch and scan continuity.
- Acceptance H and I; AI portions of J and Quota Guard independence test 14.

### Definition of completion

AI and Manual modes share ingestion but fail independently; free-only controls and publication safeguards are proven; provider state is truthful.

## Phase 7 — Independent translation

### Objective

Provide independently controlled free-only translation for incoming display and reviewed outgoing publication without changing AI or campaign mode.

### Features and requirements

- Translation ON/OFF, preferred display language, supported languages, provider, automatic/on-demand and independent pause/availability.
- Preserve original; cache translation by source hash/languages/provider/model; clear unavailable state.
- Outgoing source-to-target preview and mandatory confirmation for manual replies; persist source and published translated text.
- Separate usage/error classification; no paid fallback and no coupling to AI state.

### Frontend deliverables

- Translation Settings and usage/health view.
- Original/translation toggles in Potential Engagements and Conversations; translate-on-demand action.
- Outgoing preview/confirm workflow integrated with both first-reply and conversation composers.

### Backend deliverables

- Provider abstraction, language detection strategy, cache, translation worker/service, usage writer and pause/circuit breaker.
- Source-hash invalidation and publication integration that requires confirmed text.

### Database tables and migrations

- Activate `translation_records`, `translation_usage`, translation settings/cache uniqueness and message/reply source/published fields.

### Dependencies

- Phase 8 composer/timeline, Phase 6 coexistence testing; free-approved translation capability and supported-language verification.

### Security considerations

- Server-only provider keys, data minimization, output size/content validation and no unreviewed manual translation publication.
- Failure never overwrites source or toggles AI/campaign mode.

### Acceptance criteria

- All four AI/Translation combinations behave independently.
- Incoming failure leaves original visible with clear state; outgoing manual translation requires preview confirmation.
- Translation exhaustion pauses only translation and never calls paid capacity.

### Testing requirements

- Language/cache/hash/provider/error/usage tests; source preservation; preview-confirm gate; provider exhaustion.
- Pairwise/full matrix E2E for AI ON/OFF × Translation ON/OFF; acceptance J.

### Definition of completion

Translation works on incoming and outgoing paths, has separate settings/usage/failures and cannot mutate AI behavior or silently publish unreviewed text.

## Phase 9 — Analytics, notifications and retention

### Objective

Complete truthful analytics, full in-app notification coverage, optional browser push, mature retention/deletion, audit coverage and operational monitoring. Foundational audit/retention work already exists and is expanded, not deferred here.

### Features and requirements

- Dashboard and campaign metrics for active campaigns, scan/comment/match/qualification/People/reply/response/conversation/notification/provider/quota state with date ranges and denominators.
- Notification events for replies, scan completion/quota pause, reauthorization, AI fallback, translation failure and publication failure/unknown; preferences and delivery state.
- Optional push only after explanation and explicit browser permission; revocable subscription.
- Complete daily retention refresh/delete workflow, person/channel deletion requests, policy versioning and safe deletion audit.
- Expanded consequential audit and monitoring/alerts.

### Frontend deliverables

- Database-backed Dashboard, campaign analytics, notification center/preferences and optional push opt-in/revoke.
- Data retention/deletion settings and request/status UI; audit/operations views limited by role.

### Backend deliverables

- Aggregate queries/materialized summaries only if measured need; notification outbox/delivery worker; push adapter.
- Complete retention classifier/worker, source refresh, policy-aware redaction/delete, deletion orchestration and evidence.
- Alerts for scheduler lag, stuck leases, quota variance, OAuth failures, provider outages, unknown publications and retention backlog.

### Database tables and migrations

- Activate `notification_preferences`, `push_subscriptions`, `notification_deliveries`, completed retention/deletion entities and any aggregate views/indexes.
- Expand audit event types and immutable protections; add metric-query performance indexes.

### Dependencies

- All prior event-producing features; current policy/legal retention matrix; selected push/observability services.

### Security considerations

- Metrics and notifications remain workspace/user scoped; push endpoints protected and revocable; audit access role-limited.
- Deletion authorization, confirmation and race handling; no deleted source text retained in audit; avoid PII in telemetry.

### Acceptance criteria

- Every metric reconciles to source database records for a defined period and rates show denominators.
- Each event type creates at most one intended notification; deep links are scoped; app works without push.
- Due source data is refreshed or policy-compliantly deleted; user deletion completes and is safely evidenced.
- Operations alerts fire in controlled tests.

### Testing requirements

- Aggregate fixture reconciliation; timezone/date-boundary and denominator tests; notification event idempotency/preferences/delivery retry; push permission/revoke.
- Retention near-deadline, refreshed, unavailable, expired and deletion-request tests; audit immutability; alert drills.
- Acceptance P and dashboard/notification portions of product definition.

### Definition of completion

Metrics are explainable, notification delivery is reliable/optional by channel, retention and deletion are production-operable, and audits/alerts cover all consequential workflows.

## Phase 10 — Production hardening

### Objective

Prove security, recovery, policy compliance, reliability, accessibility and operations across the complete product before launch.

### Features and requirements

- Full acceptance suite and failure drills: RLS, OAuth expiry/revocation, quota exhaustion, provider outages, duplicate scans/polls, timeout reconciliation, unavailable comments, multilingual flows and responsive UI.
- Current official review of YouTube scopes/methods/quotas/policies, OAuth verification and AI/translation free-tier terms with dated evidence.
- Security review, performance/capacity tests, accessibility review, backup/restore test and incident/runbook readiness.

### Frontend deliverables

- Final accessibility/responsive/error-state fixes, performance budgets, safe session/integration recovery and no misleading capability/quota copy.

### Backend deliverables

- Remediate threat-model findings; tune worker concurrency/backoff; validate alerts/runbooks, restore, key rotation and deployment rollback/forward repair.
- Production configuration verification and smoke-test tooling.

### Database tables and migrations

- Only reviewed hardening migrations: constraint/index/policy fixes, retention/performance tuning and configuration verification records. No last-minute untracked schema edits.

### Dependencies

- Phases 0–9 complete; staging environment mirroring production; test channel/provider accounts; security/policy reviewers and operations owner.

### Security considerations

- Threat model OAuth/account takeover, RLS/IDOR, XSS, CSRF, SSRF, secret leakage, job tampering, replay/idempotency, supply chain and privilege escalation.
- Rotate test/production secrets as appropriate; verify logs/backups contain no forbidden credentials.

### Acceptance criteria

- Acceptance A–Y and all 15 Quota Guard scenarios pass with evidence.
- Clean production-like deployment, migration and rollback/repair rehearsal pass; backup restore meets agreed recovery objectives.
- OAuth/policy/provider reviews are current and recorded; no unresolved critical/high security issue or data-loss defect remains.
- Mobile/desktop, accessibility, scheduler backlog, outage and recovery behaviors meet agreed thresholds.

### Testing requirements

- Full unit/integration/contract/E2E/regression suites; cross-workspace adversarial tests; chaos/fault injection for provider/network/worker failure; load/backlog tests; accessibility scan plus manual keyboard/screen-reader checks.
- Backup restore, migration rehearsal, encryption-key rotation, alert/incident tabletop and post-deployment smoke.

### Definition of completion

The release satisfies the specification's 20-item definition of done and acceptance suites, operational owners accept runbooks and residual risks, documentation reflects reality, and launch approval is recorded.

## Cross-phase quality gates

- No phase closes with production mock arrays, fabricated counters or unaccounted provider calls.
- Every state-changing workflow has database constraints, idempotency, audit coverage and an actionable failure path.
- Every migration has RLS/privilege review, forward deployment notes and test evidence.
- Every provider contract has runtime validation and safe fixtures; live tests use controlled accounts and recorded evidence.
- New YouTube-derived fields join the retention classification before release.
- New API methods join the verified Quota Guard cost/bucket catalogue before they can dispatch.
- Environment variable names are documented; values never are.

## 2026-12-23 Phase 8 delivery status

The December Phase 8 brief includes manual publishing previously deferred from Phase 5. Database jobs, progressive consent, public-thread monitoring, the inbox and response notifications are implemented. Controlled first publication, write consent and a subsequent response from a distinct consenting channel remain live acceptance gates. Phase 6 awaits separate approval.

## Revised sequence ? December 24, 2026

Phase 6 AI Mode precedes Phase 7 translation, Phase 9 remaining controls, retention and compliance, Phase 10 hardening and release preparation, Phase 11 comprehensive usability redesign and Phase 12 end-to-end acceptance. Finish development and redesign before manual acceptance. Phase 8 implementation stands with controlled publishing and activation still pending. Maintain cloud, GitHub and Vercel parity each phase. See [Phase 6 controls and the deferred acceptance register](PHASE6.md).

## Phase 7 ? Independent translation

Independent translation is implemented with locked external dispatch. Live acceptance remains in Phase 12. Phase 9 requires separate operator approval. See [Phase 7](PHASE7.md).

## Phase 9 operations (2026-12-25)

Phase 9 delivers Settings, activity summaries, the publication stop, retention and compliance evidence. Account completion, legal review and live proof remain open. Keep Phase 10 hardening, Phase 11 redesign and Phase 12 acceptance separate. See the [operating guide and compliance evidence register](PHASE9.md).

## Phase 10 engineering (2026-12-28)

Review [release gates](RELEASE_READINESS.md) and [workflow inventory](UI_UX_AUDIT.md). Preserve separate Phase 11 redesign and Phase 12 live authorization. See the [Phase 10 report](PHASE10.md).

## Phase 11 operator experience (2026-12-30)

The redesign and automated validation precede separate operator acceptance. Phase 12 awaits explicit approval.

See the [redesign report and pending acceptance checklist](PHASE11.md) and [design system](DESIGN_SYSTEM.md). Technical deployment does not authorize production release.
