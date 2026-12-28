# API and System Architecture

## Architectural stance

### Campaign operations

The authenticated `youtube` Edge Function exposes `campaignList`, `campaignDetail` and `campaignAction`. Reads resolve workspace membership and select display fields. Mutations require `campaigns.manage` and call service-only `phase3_action`, which rechecks the actor and locks the campaign. The draft UUID supports retried creation. The action and audit event commit together. Supported operations are create, edit, add, remove, start, pause, resume, stop and scanNow.

Add normalizes the supplied URL and validates the canonical ID with `YouTubeApiGateway.video`. The `VIDEO_VALIDATION` admission charges a single catalogue-priced `videos.list` call under the project lock. It checks connection revision, workload controls, holds, allocations and the Pacific quota window. Regular scans retain Phase 2b reservations and per-page admission.

The existing minute cron calls the campaign scheduler before the ticket dispatcher. Each eligible video gets an independent job. Contention with another campaign leaves the video due for a later tick. One-time completion includes partial and failed terminal outcomes. Continuous terminal results schedule another attempt from database time. Active interval edits recalculate pending recurrence from the last attempt. Claimed jobs keep their original settings.

Pause, stop and deactivation fence leases and release unused reservations. Late responses cannot commit another page. Pause retains video checkpoints and releases the workspace-wide video lock. Resume can continue a recent interrupted cursor within the existing 15-minute validity window. Stop is terminal. Scan Now can run on active and completed campaigns. Global pause blocks dispatch and preserves the campaign’s logical state. The DEV scan form is restricted to authorized operators on the designated Cloud DEV project.

Use a modular monolith around Supabase PostgreSQL and small Supabase Edge Functions. This keeps the first single-operator deployment simple while preserving explicit service boundaries. PostgreSQL is the system of record and durable coordination layer; browser requests never contain privileged provider credentials and never call YouTube write, AI or translation providers directly.

```text
React/Vite client
  -> Supabase Auth + RLS-safe reads
  -> typed application API / Edge Functions
       -> domain services
       -> PostgreSQL transactions, queues, audit and RLS
       -> YouTubeApiGateway -> YouTube Data API v3
       -> AIOrchestrator -> free-approved Gemini/Groq models
       -> TranslationService -> independently configured free provider

pg_cron/scheduler -> dispatcher functions -> leased, idempotent workers
```

Do not split these modules into independently deployed microservices initially. Each module owns contracts and business rules, but can share the runtime and database.

This baseline was approved on 2026-11-19. The initial deployment is deliberately limited to one primary operator, workspace, YouTube connection and Google Cloud project. The identifiers and boundaries remain extensible, but project administration, workload-allocation management and quota borrowing are not implemented in the initial release.

## Technology choices

- Frontend: React, TypeScript, Vite, React Router, TanStack Query, React Hook Form and Zod.
- UI: Tailwind CSS with accessible Radix-based components and a small repository-owned design system.
- Backend: Supabase Edge Functions in TypeScript/Deno plus PostgreSQL functions for atomic claims, reservations and idempotent writes.
- Database/Auth: Supabase PostgreSQL and Supabase Auth.
- Scheduling: `pg_cron` invokes short dispatchers; workers claim durable rows with leases. Each execution handles a bounded page/batch to respect serverless limits.
- Testing: Vitest and Testing Library for frontend/unit tests, isolated non-destructive database integration tests against Supabase Cloud DEV, contract tests with recorded/synthetic provider fixtures, and Playwright for critical end-to-end flows.
- Validation/observability: shared Zod contracts, structured JSON logs, correlation IDs and an error tracker/metrics sink selected during Phase 0.

Pin exact package/runtime versions in Phase 0 after compatibility verification. The specification selects product families, not timeless versions.

### Phase 0 implementation note

The browser foundation now uses React 19, Vite 8, strict TypeScript 6, Tailwind CSS 4, React Router 7, TanStack Query 5, React Hook Form 7, Zod 4 and Radix primitives, locked by `package-lock.json`. Supabase CLI structure targets Cloud DEV explicitly and a dependency-free health Edge Function is present; no application API, Auth flow or provider integration has been implemented. Vitest/Testing Library and Playwright cover the shell, semantic accessibility and desktop/mobile navigation.

### Phase 1 implementation note

The browser now has Supabase Auth sign-up/sign-in/sign-out, session restoration/refresh, recovery/update routes, a protected boundary, workspace context, centralized capabilities, account menu and a database-backed Settings view. An Auth user trigger transactionally creates the initial workspace, owner membership, safe settings and audit facts; `ensure_user_workspace()` safely resolves pre-existing users and retries.

RLS/default privileges expose only the active Phase 1 domain. Dormant future tables, encrypted credential columns, quota configuration and worker coordination have no browser grants or policies. Shared Edge Function authorization validates the bearer session, derives `user_id`, resolves membership/role through RLS, checks a centralized capability, rejects client-provided role claims and attaches correlation IDs.

## Proposed repository structure

```text
src/
  app/                 routing, providers, shell, navigation
  components/          shared accessible UI primitives
  features/            page/domain UI by feature
  hooks/               reusable client hooks
  lib/                 Supabase client, validation, errors, formatting
  services/            typed browser-side API clients only
  types/               generated DB types and shared contracts
supabase/
  functions/
    _shared/            auth context, contracts, errors, logging
    youtube-auth/
    youtube-gateway/
    campaigns/
    scan-worker/
    reply-publisher/
    conversation-monitor/
    ai-orchestrator/
    translation/
    notifications/
    retention-compliance/
  migrations/
  seed.sql              safe local-only reference data
tests/
  unit/
  integration/
  contract/
  e2e/
docs/
```

Feature UI folders may contain `components`, `queries`, `schemas` and `routes`; provider clients remain server-only under function shared modules.

## Frontend architecture

The application shell owns navigation, workspace context, responsive layout, authentication state and global integration warnings. Route-level feature modules own their forms and views. TanStack Query manages server state; durable workflow state remains in PostgreSQL, never only in browser memory.

Use generated database types for RLS-safe reads and explicit versioned request/response schemas for Edge Functions. Forms validate in the browser for usability and again on the server for authority. All screens include loading, empty, success, partial-success and actionable error states. YouTube comment text is rendered as text, not injected HTML.

The client may subscribe to safe Supabase Realtime changes for progress and notification counts. Realtime is an enhancement: polling/refetch must recover if a subscription is missed.

## Backend service boundaries

| Service                           | Owns                                                                                    | Must not own                            |
| --------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------- |
| `youtube-auth`                    | OAuth state/PKCE, callback, encrypted refresh token, refresh, revoke, channel identity  | Scanning or publishing business rules   |
| `quota-guard` / `youtube-gateway` | Method catalogue, project/bucket checks, ledger, reservations, dispatch, reconciliation | Feature qualification logic             |
| `youtube-read`                    | Typed metadata/comment requests through gateway                                         | Direct HTTP bypasses                    |
| `youtube-write`                   | Typed publication/reconciliation requests through gateway                               | Approval policy or browser calls        |
| `campaigns`                       | Campaign lifecycle, schedules, videos, scan state                                       | Raw provider secrets                    |
| `people`                          | Channel-ID identity, mutable profile refresh, history links                             | Guessing unavailable identity data      |
| `keyword-engine`                  | Unicode-safe multilingual matching and match evidence                                   | AI semantics                            |
| `manual-scoring`                  | Versioned deterministic scores and explanations                                         | Provider calls                          |
| `engagement`                      | Qualification, Potential Engagement state, duplicate-engagement checks                  | Conversation activation before response |
| `conversation-monitor`            | Due tracked-thread polling and response detection                                       | Private-message semantics               |
| `conversation-service`            | Thread timelines, unread/lifecycle state, composer workflow                             | Direct publication bypasses             |
| `ai-orchestrator`                 | Free-approved provider selection, structured outputs, usage and pause                   | Translation enablement                  |
| `translation`                     | Detection/translation/cache/usage and independent state                                 | AI qualification mode                   |
| `notifications`                   | Idempotent events, preferences, in-app and optional push delivery                       | Native YouTube notifications            |
| `retention-compliance`            | Data classification, refresh/delete tasks and deletion evidence                         | Silent indefinite API-data storage      |
| `audit-log`                       | Append-only consequential action facts                                                  | Secrets or full sensitive payloads      |

## API contract conventions

- Prefix application endpoints with `/v1` and return a consistent envelope containing `data` or a safe structured `error`.
- Every mutating request accepts/derives a workspace and checks membership server-side.
- Consequential writes accept an idempotency key. Worker requests carry job, reservation and correlation IDs.
- External responses are runtime-validated and mapped into internal types; raw provider shapes do not leak into UI contracts.
- Error objects include stable code, category, retryability, human message, correlation ID and recovery action. Stack traces and secrets remain server-side.
- Cursor pagination is used for large lists. Dashboard aggregates have explicit time ranges and denominators.

## Authentication and authorization

Supabase Auth manages application sessions, password recovery and refresh. A transaction creates the initial workspace, owner membership and settings after user creation. RLS uses membership existence checks; write policies additionally enforce role/capability rules. Edge Functions validate JWTs, derive `user_id`, resolve workspace membership and never trust a client-provided role.

Google OAuth is a separate integration identity. Use state and PKCE where supported, exact redirect URI validation, least privilege and server-side code exchange. Store only ciphertext plus key version for refresh tokens, with encryption keys outside the database. Never expose token columns through browser-accessible views. Revoked/failed refresh moves the connection to `REAUTHORIZATION_REQUIRED`, stops writes and avoids retry storms.

The connection flow should support progressive scope elevation. Read-only setup can use minimum required scopes; enabling publication requires explicit consent for the currently documented write scope. The final scope choice is a deployment verification gate.

## YouTube integration and Quota Guard

### Phase 2a implementation

The `youtube` Edge Function uses Supabase session verification for POST actions, rechecks database membership, and restricts connection changes to owners. Owner/admin controls and reconciliation and member-safe statuses are scoped by workspace. Google calls the GET callback without a Supabase bearer token. The callback atomically consumes a hashed, ten-minute state tied to the initiating owner and workspace. S256 PKCE protects the code exchange. The Edge Function encrypts the verifier, return origin, and refresh token with AES-256-GCM, fresh random nonces, versioned keys from Edge secrets, and authenticated context for the state or workspace/channel. Access tokens live in memory only.

The CORS allowlist consists of the exact loopback origin `http://127.0.0.1:5173` and the deployed origin `https://youtube-lead-discovery.vercel.app`. Responses vary by Origin. Both frontends share one registered Google callback on Supabase. The callback revalidates the origin stored in the encrypted single-use state and returns there, including when Google declines consent. The canonical Vercel origin from `YOUTUBE_APP_ORIGIN` is the fallback when no valid state supplies an origin.

Initial consent requests `youtube.readonly` with offline access and incremental authorization. The connection records the scopes Google returned. A future explicit upgrade can request `youtube.force-ssl`; a grant alone never enables a publication transport. An operator verification refreshes the access token and calls `channels.list?mine=true` once. Revoked consent transitions to reauthorization-required. Disconnect immediately clears local credentials and pauses the three account-dependent workloads, then attempts revocation and audits its outcome. It preserves application data.

`YouTubeApiGateway.dispatch` has one active operation. The database resolves catalogue versions, validates the workspace revision, and serializes admission per project. Blocked calls carry no charge estimate. An allowed admission commits its conservative charge before the HTTP request. A second immutable record stores the result and references the same attempt ID. A crash before outcome persistence leaves a visibly unresolved admission with its estimate intact. No automatic provider retries are performed. Pacific window boundaries use local midnight and the next local midnight independently, so DST produces 23- or 25-hour days as appropriate.

Reconciliation records a Google Cloud Console observation with actor, bucket and window. Admission uses the greater of the ledger estimate and the latest observation plus app admissions recorded after its baseline. A provider daily quota rejection stops the affected bucket until the next Pacific reset. Frontend displayed balances remain estimates. The legacy external verification gates are carried forward in the roadmap.

Official documentation checked **2026-11-26**. [Web server OAuth, refresh and revocation](https://developers.google.com/identity/protocols/oauth2/web-server), [YouTube scopes](https://developers.google.com/identity/protocols/oauth2/scopes#youtube), [authenticated channel lookup](https://developers.google.com/youtube/data/reference/rest/v3/channels/list), [future reply scope](https://developers.google.com/youtube/data/reference/rest/v3/comments/insert), [quota and reset](https://developers.google.com/youtube/data/determine_quota_cost), [provider errors](https://developers.google.com/youtube/data/reference/rest/v3/errors).

`YouTubeApiGateway.dispatch()` is the only transport allowed to reach YouTube. Static/dependency-boundary tests reject direct YouTube client imports elsewhere. Gateway processing is:

1. Resolve active Cloud project, quota bucket, method-cost version, quota window and pause controls.
2. Record or atomically prepare the attempt; for reservation-enabled work, consume the matching idempotent reservation.
3. Decide `ALLOW`, `ALLOW_WITH_WARNING`, `DEFER_UNTIL_RESET`, `PAUSE_JOB`, `BLOCK_REQUEST` or `ADMIN_ACTION_REQUIRED`.
4. Dispatch only when allowed, refresh OAuth server-side if required, and mark whether Google was reached.
5. Record outcome, expected/observed units, latency, retry metadata and unknown-charge states.
6. Reconcile/release reservation and return a typed provider result.

Quota windows use `America/Los_Angeles`. The UI reports app-recorded usage, reservations, reconciled observations, variance and clearly labelled estimated remaining capacity. One initial Cloud project is configured; the schema can hold more, but no project-switching, allocation or borrowing UI is built.

The version 1 reference catalogue uses a 10,000-unit general bucket. `channels.list`, `videos.list`, `commentThreads.list`, and `comments.list` each have a documented cost of 1. `comments.insert` has a documented method cost of 50. `search.list` and `videos.insert` each cost 1 in their own 100-call bucket and do not draw from the general bucket. Only `channels.list` for channel verification can dispatch. Deployments must check their actual project limits before activation. [Google quota calculator](https://developers.google.com/youtube/data/determine_quota_cost)

## Durable jobs and scheduling

Use a database outbox/queue pattern with atomic `FOR UPDATE SKIP LOCKED` claims or an equivalent PostgreSQL function. A job has `scheduled_for`, status, attempts, checkpoint, lease owner/expiry and idempotency key. Dispatchers create independently paced per-video/per-thread work. Workers re-check campaign, connection, quota and pause state after claiming.

Scanning stores a checkpoint after each page/bounded batch. A rejected page token triggers a bounded overlap scan and database deduplication. Lease expiry permits recovery. A partial or permanent video failure does not roll back successful pages or other videos.

Reply publishing uses a durable job and unique business key. After a timeout, the state becomes `PUBLICATION_UNKNOWN`; a quota-accounted reconciliation read must resolve it before another insert can be considered.

Conversation polling prioritizes active conversations, then awaiting-response threads, then old inactive work. Polling fetches complete replies when necessary, deduplicates by YouTube comment ID and atomically creates the first conversation/message/notification. Activation requires a new, unprocessed reply from the tracked Person in the same top-level thread after the confirmed first reply, excluding the connected operator. It does not require `parentId` to equal the application's reply ID.

## AI orchestration

The orchestrator maintains an allowlist of provider/model configurations explicitly approved as free. Gemini is primary and Groq secondary. Provider adapters expose health, structured relevance evaluation, first-reply generation, usage extraction and error classification. Runtime schemas reject malformed results. Retries are bounded and only eligible outage/rate/quota categories may fall back.

If both providers are unavailable and automatic Manual Mode fallback is enabled, new comments use versioned manual scoring while scanning and monitoring continue. No manual-mode reply is auto-published. Provider-measured usage and any reported free-tier limit are shown separately; absence of an authoritative remaining-quota API is stated honestly.

## Translation service

Translation has its own settings, provider adapter, cache, usage ledger, pause control and failure state even if it uses a model from the same vendor. Cache keys include source-text hash, source/target languages, provider/model and normalization version. Incoming translations and outgoing previews store original and translated text separately. Manual outgoing translations require preview confirmation.

## Error handling, logging and audit

Map external failures into stable categories: quota/rate limit, authorization, unavailable resource, disabled comments, provider outage, timeout, invalid request/schema, safety refusal and permanent policy restriction. Bounded exponential backoff applies only to retryable errors. Dead/attention states preserve context and recovery action.

Structured logs contain correlation, workspace, service, job and safe resource identifiers; they exclude tokens, API keys and full sensitive payloads. Audit events are append-only and cover OAuth, roles, campaigns, keyword/rule versions, mode/settings changes, approvals, publications, quota controls/reconciliation and deletions. Operational alerts cover stuck leases, scheduler lag, rising permanent failures, unknown publication state, retention backlog and reconciliation variance.

## Deployment topology

Supabase Cloud DEV is the authoritative development/integration backend. Vercel Preview receives only browser-safe DEV configuration, while privileged backend code and secrets remain in Supabase Edge Functions. Hosted integration tests use isolated, non-destructive data and remain separate from ordinary PR validation. All database CLI operations require an explicit remote DEV project ref; reviewed migrations remain versioned in `supabase/migrations`.

Later, use a separate Supabase Cloud PROD project and point Vercel Production to it. Vercel does not host a privileged backend. Apply migrations through protected deployment workflows with backups and rollback/runbook review. Production readiness requires OAuth consent/verification review, actual Cloud quota verification, provider free-tier review, policy/retention review, backup restore testing and alert validation.

## Phase 2b scanning

Quota Guard sends authenticated `guard`, `control`, `scan` and `cancelScan` actions to the deployed `youtube` Edge Function. Workspace members can read scoped diagnostics. Owners and admins can change a single workload control or submit a known video. The DEV trigger canonicalizes the URL before queueing. Service-only database functions own the queue, leases and reservations. No campaign is required.

A job reserves one validation request and its remaining page allowance using effective method costs. The project row serializes reservations with other gateway admissions and reconciliation. The general limit is the smaller of the bucket limit and the project planning budget. Active holds, reconciled usage and active allocations reduce admission capacity. On each allowed request the database exchanges reserved units for an immutable ledger charge in one transaction. The gateway then sends the request and appends the provider outcome. If the worker dies between admission and receiving an outcome, the estimated charge stays spent. Unused holds expire at the earlier of the lease deadline and Pacific midnight.

A partial unique index permits one outstanding job per workspace and YouTube video, including jobs awaiting retry. The worker receives a fresh lease owner for each claim. A 90-second lease is renewed at admission. Each page write validates the owner, expiry and expected page number. Comment upserts, job counters, video checkpoint, page event and terminal transition commit together. The DEV cron tick attempts one eligible job per minute with a short-lived, single-use ticket. It also releases expired holds. Paused jobs retain their checkpoint until controls permit another claim. Provider retry guidance and bounded backoff govern temporary failures.

The first scan validates the video and reads time-ordered top-level pages. Threads reporting replies enter a separate paginated `comments.list` queue, keyed by top-level comment ID. Both kinds of page count towards the same bound. Because YouTube Data API v3 rejects `youtube.readonly` OAuth tokens on `commentThreads.list` and `comments.list`, `YouTubeApiGateway` authenticates public `videos.list`, `commentThreads.list` and `comments.list` scan reads using the server-only `YOUTUBE_DATA_API_KEY` secret while verifying the workspace still holds a `CONNECTED` YouTube connection; OAuth consent remains strictly `youtube.readonly` until reply-publishing elevation. A capped job returns `PARTIAL / PAGE_LIMIT`. Operators can continue a recent partial scan or start again at the newest page. After a complete initial scan, a fully known top-level page at or before the observed timestamp bounds the overlap. The workspace/comment unique key absorbs rereads. Missing author channel IDs remain null. The worker requests plain text and preserves YouTube's original text when available, falling back to the public plain-text display value. Raw provider payloads are never logged.

Fresh scans start at the head. Explicit continuations and recovered workers use a saved cursor for up to 15 minutes. An invalid provider token clears the saved cursor before a bounded retry. `CONTINUOUS` is a supported backend job mode. Repeat submissions use the same per-video checkpoint. Campaign schedule creation is a later phase.

| Edge setting      | Default | Accepted bounds                              |
| ----------------- | ------: | -------------------------------------------- |
| `SCAN_PAGE_LIMIT` |       2 | 1–10 pages per job                           |
| `SCAN_PAGE_SIZE`  |      10 | 1–50 comments per request                    |
| `SCAN_PACING_MS`  |     750 | 250–3,000 milliseconds between page requests |

The migration seeds field-level `retention_policies` for stored comment identity, text, author metadata, timestamps, video identity and metadata, copied watermarks, and cursor contents. The refresh target is 29 days with a 30-day outer deadline. Ephemeral tokens and reply queues have a deletion policy. Source observation and refresh timestamps are separate from internal job and quota evidence. The scheduled compliance sweep belongs to Phase 9. [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies)

## Phase 4 Manual Mode contracts

Authenticated workspace readers use `keyword_catalog` and `campaign_relevance`. The latter returns campaign-wide totals and filtered pages of 50 comments. Management RPCs check `campaigns.manage` against the authenticated identity. `save_keyword_draft` validates and replaces a draft atomically. `activate_keyword_version` requires an enabled positive term. `archive_keyword_profile` removes the profile from new assignments. Existing campaigns keep their published snapshots. `assign_keyword_profile` pins a campaign to the selected profile's current published version. `reprocess_campaign_comments` evaluates eligible stored observations inside one database transaction and reports processed and error counts.

The existing service-only scan-page RPC records exact membership after the lease-checked page commit succeeds in the same transaction. Standalone scans keep their original behavior. For older campaign scans, only unambiguous page-save timestamps matching a comment's insert or last refresh on that workspace and video can recover membership. Intermediate refreshes overwritten before Phase 4 may be unrecoverable. No browser or provider request is required to score new observations.

Manual engine v1 compares NFKC-normalized, lowercased Unicode using the language-neutral ICU collation. Runs of punctuation and whitespace become one space, including apostrophes. Accents remain significant and emoji symbols can remain in the matching string. Exact mode compares the entire normalized comment. Whole-phrase mode matches a sequence bounded by spaces or text edges. Profiles can supply explicit language or spelling variants. Whole-phrase matching does not segment unspaced writing systems.

Each distinct enabled entry contributes its signed weight once. The optional question rule contributes once for a Western, full-width or Arabic question mark. The engine clamps the total to 0–100. Relevance requires a positive match, no configured hard-exclusion match and a score at or above the versioned threshold. Weighted exclusions reduce the score. For example, a whole-phrase match for “video editor” worth 40 meets a threshold of 40 even if the phrase occurs twice. A hard exclusion still overrides that score.

## Phase 5 prospect workflow

A database trigger consumes the Phase 4 campaign-comment qualification inside the scan or reprocessing transaction. It loads authoritative source metadata, upserts the workspace identity, links the campaign-comment and records the campaign membership. A source refresh with a usable channel ID can resolve an earlier candidate and records the resolution in the audit log. Missing or malformed IDs leave the candidate reviewable with unavailable identity. Conflicting existing resolved identities require investigation.

Workspace members read paginated People, candidates, detail history and campaign counts through `prospect_page`. Lists return up to 25 rows with an ID tie-breaker. Workspace-scoped SELECT policies also protect the underlying Phase 5 tables. Owner and admin users can invoke `review_prospect` or `backfill_prospects`. Review, dismissal and restoration are audited. Backfill uses stored evaluations and reports per-observation identity reuse and candidate counts.

The authenticated YouTube Edge Function accepts `refreshPerson` with a workspace and Person ID. The database verifies the actor and claims a refresh slot. Successful profiles become eligible again after 29 days, and unsuccessful attempts have a one-hour cooldown. The gateway requests the known ID via `channels.list`, validates the ID in the response and records quota admission and outcome. Directory and detail reads use stored data.

## Phase 8 manual reply pipeline

The owner explicitly requests reply consent through the existing PKCE flow. Google returns the actual scopes. The backend verifies the channel before storing the encrypted offline credential. Publishing requires `https://www.googleapis.com/auth/youtube.force-ssl`. The initial connection continues to request read-only consent.

The authenticated `manualReply` action saves a draft or submits its immutable snapshot. A PostgreSQL cron tick issues an expiring single-use worker ticket. Jobs progress through QUEUED, RESERVED and PUBLISHING. A confirmed provider ID establishes PUBLISHED. Definitive rejection can produce FAILED. A lost response or interrupted dispatch becomes PUBLICATION_UNKNOWN. Reconciliation scans all public reply pages, matching parent, operator channel, normalized exact text and a bounded dispatch time. One match confirms publication. Missing or ambiguous evidence requires review. A publisher can request another read-only check.

Cron leaves pending writes dormant while the operator connection lacks reply consent. Credential failures invalidate the matching credential revision's write grant. A newer authorization survives stale worker outcomes. Restoring consent makes an eligible queued job available to the worker again. An uncertain write can only enter the reconciliation path.

Polling uses a public API key through YouTubeApiGateway. The first check is due after 15 minutes. Subsequent checks use the workspace interval (60 minutes by default), with daily checks after seven days and one minute between pagination checkpoints. Quota exhaustion defers to the Pacific reset, while transient failures back off. Pause-all gates every dispatch. Publishing and monitoring have independent pause controls. The inbox provides paginated timelines and notifications with read actions. Unrelated participants' text is discarded after the page is inspected.

On December 23, 2026 Google documented one level of replies, 50 units for comments.insert and one unit per comments.list page. Admission uses the active versioned catalogue. [Insert](https://developers.google.com/youtube/data/reference/rest/v3/comments/insert) · [List](https://developers.google.com/youtube/data/reference/rest/v3/comments/list) · [Thread structure](https://developers.google.com/youtube/data/reference/rest/v3/commentThreads) · [Quota costs](https://developers.google.com/youtube/data/determine_quota_cost) · [Provider errors](https://developers.google.com/youtube/data/reference/rest/v3/errors)

## Phase 6

Authenticated phase6 reads workspace status and checks owner/admin capability for changes. No browser credential or decision writes. The phase6-ai minute schedule leases up to five jobs with a two-minute deadline and three attempts. The ai Edge Function uses service-only phase6_worker RPCs. The health request checks session and key presence without a provider call. All provider requests go through _shared/ai.ts. classify_v1 and reply_v1 isolate untrusted JSON from static instructions, request schema output and validate strict Zod objects. Prompt changes require a new version, a coordinated database update and explicit reprocessing.

Gemini generateContent uses the key header. Groq chat completions uses bearer authentication. Only availability failures permit provider failover. A policy block stops both. Two requests per rolling minute and a configured rolling 24-hour cap apply conservatively across shared credentials. Lost requests keep their holds. Reported tokens are observational. Local estimates cannot establish provider resets, remaining allowance or billing. See [official sources and restrictions](PHASE6.md). Approved text enters phase8_submit with a durable draft and existing quota, reconciliation and monitoring. There is no automatic dispatch route.

## Phase 7 ? Independent translation

The phase7 RPC handles workspace actions. The translation Edge Function validates health requests and uses leased tickets for phase7_worker. Phase 8 remains the sole publishing path. See [Phase 7](PHASE7.md).

## Phase 9 operations (2026-12-25)

Authenticated phase9 accepts workspace, action and data. Actions are status, metrics, notifications, stop and delete. phase9_history requires audit.read. Only the service may use phase9_refresh and phase9_held. POST /functions/v1/youtube/retention consumes an expiring ticket and obtains the workspace and credential revision server-side. Never log tickets. See the [operating guide and compliance evidence register](PHASE9.md).

## Phase 10 engineering (2026-12-28)

Session-specific caches and protected route imports bound startup work. Translation admission applies workspace and server-wide provider limits. Mutations have no automatic retries. See the [Phase 10 report](PHASE10.md).
