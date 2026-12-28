# YouTube Lead Discovery & Engagement Platform

## Technical Product Specification, System Logic and Development Guidelines

**Document purpose:** This is the implementation specification for the
first production-ready version of the application. Treat it as the
source of truth for product behaviour, database design, processing
rules, integrations, security and acceptance tests.

------------------------------------------------------------------------

# 0. Project starting point: greenfield build

**This is a completely new project. There is no existing codebase, application, database, repository, UI, or backend to preserve.** Development must start from an empty project and create the complete foundation before implementing product features.

The coding IDE must not waste time auditing a nonexistent application, searching for existing components, or assuming that routes, tables, environment configuration, integrations, or business logic already exist. Create the repository, project structure, application code, database schema, migrations, security policies, backend services, tests, and deployment configuration from scratch.

Use the technology stack and product behaviour in this document as the baseline. If a technical choice must change because of a verified platform limitation, explain the reason and update the architecture before proceeding. Do not silently omit requirements or replace real functionality with mock data.

### Greenfield development expectations

1. Create a new Git repository and initialise the application with the selected frontend stack.
2. Establish a clear, maintainable folder structure for frontend, backend/server functions, shared types, database migrations, tests and documentation.
3. Create and configure the Supabase project, database, Auth, Row Level Security (RLS), storage only if needed, and server-side functions.
4. Create every required database table, relationship, index, constraint, enum and migration from the specification.
5. Establish local development, environment-variable examples, secret handling, deployment and production configuration.
6. Build the application shell and design system before feature screens.
7. Implement features in the development phases below, with working database-backed functionality and tests at every stage.
8. Keep a `README` with setup instructions, architecture overview, required environment variable names, migration instructions, test commands and deployment steps. Never put real secret values in the README or source control.
9. Maintain an `.env.example` containing variable names and safe placeholders only. Add real `.env` files to `.gitignore`.
10. Do not claim a feature is complete until its backend, database, UI, error states and relevant tests work together.

**Starting assumption:** the first development task is project initialisation and foundation setup, not feature coding against an existing application.

------------------------------------------------------------------------

# 1. Product definition

Build a web application that discovers potentially relevant people from
public YouTube video comments, stores their YouTube identity and
campaign history, and helps the operator engage with them through
YouTube comments.

This is not merely a comment scraper. It is a multilingual
prospect-discovery and engagement CRM whose initial data source is
YouTube.

The application must support: - Multiple campaigns, each based on one or
more YouTube video URLs. - User-managed multilingual keyword profiles. -
AI-assisted relevance evaluation and first-reply generation. - A
separate Manual Mode with configurable rule-based relevance scoring. -
Translation as an independent feature, not coupled to AI Mode. - A
central People database that deduplicates YouTube commenters. -
Campaign-specific Potential Engagers lists. - A separate WhatsApp-style
Conversations inbox that activates only after a person responds to the
operator's published comment. - In-app notifications and optional
browser push notifications. - Usage monitoring and a strict \$0
API-spend policy. - A multi-user-ready data model, even though the first
deployment is initially for one operator.

## 1.1 Non-negotiable product rules

1.  **One YouTube channel ID maps to one central Person record per
    application workspace.** Never use display name or handle as the
    identity key.
2.  **Campaign membership is separate from the central Person record.**
    One person can appear in many campaigns without duplicate Person
    records.
3.  **Potential Engagements and Conversations are different workflows
    and different screens.**
4.  A person enters the active Conversations inbox only after the person
    replies to a comment/reply published by the connected YouTube
    account.
5.  AI Mode and Translation are independent settings.
6.  AI Mode OFF must not stop scanning, keyword matching, rule scoring,
    manual replies or conversation monitoring.
7.  Translation ON must not turn AI Mode ON.
8.  Translation failure must not switch AI Mode or campaign processing
    mode.
9.  Never silently call a paid model, paid translation API, or paid
    fallback. No auto-upgrade and no auto-purchase.
10. Never publish a reply twice because of a retry, refresh, duplicate
    scan or network timeout.
11. Preserve source-language text. A translation is an additional
    representation, never a replacement.
12. Never claim that YouTube reply detection is instantaneous. Use
    scheduled polling unless YouTube adds a supported comment-reply
    notification mechanism.
13. Respect YouTube API Services policies, quotas, OAuth requirements,
    data-retention and deletion requirements. Do not assume public
    YouTube API data can be retained indefinitely without refresh.
14. Do not build scraping through browser automation as a substitute for
    the official API. Use the official YouTube Data API and handle
    unavailable or restricted data honestly.

------------------------------------------------------------------------

# 2. Technology architecture

Use the following architecture as the baseline for this new greenfield application. There is no existing repository or implementation to reuse. Create the architecture and all required components from scratch. Do not introduce unnecessary complexity, but do implement the complete security, data and service boundaries described here.

## 2.1 Recommended stack for the new application

-   Frontend: React, TypeScript and Vite.
-   Styling: Tailwind CSS with a consistent component library/design system selected and installed during Phase 0.
-   Server state: TanStack Query or the repository's established
    equivalent.
-   Backend and database: Supabase PostgreSQL.
-   Authentication: Supabase Auth for application users.
-   Server-side operations: Supabase Edge Functions or a secure server
    runtime.
-   Scheduled jobs: Supabase Cron/pg_cron plus Edge Functions, or
    another reliable scheduler.
-   YouTube integration: YouTube Data API v3.
-   YouTube account authorisation: Google OAuth 2.0.
-   AI providers: Gemini as primary and Groq as secondary, using free
    access only.
-   Translation: an independently configured translation
    provider/service. It may use a free AI provider, but it must have
    its own enable/disable setting, usage accounting and failure state.
-   Hosting: existing hosting provider, with secrets stored only in
    server-side environment variables.
-   Source control: Git.

Do not expose Google OAuth client secrets, refresh tokens, Gemini keys,
Groq keys, Supabase service-role keys or other privileged secrets in
browser code.

## 2.2 Logical service boundaries

Create independent modules/services for:

1.  `youtube-auth`: OAuth connection, token refresh, disconnect and
    account identity.
2.  `youtube-read`: video metadata, comment threads, replies and channel
    profile retrieval.
3.  `youtube-write`: publish replies and verify publication.
4.  `campaigns`: campaign creation, campaign-video association, scan
    lifecycle.
5.  `people`: canonical YouTube channel profiles and profile refresh.
6.  `keyword-engine`: multilingual keyword matching, variants and
    exclusions.
7.  `manual-scoring`: deterministic relevance score and explanation.
8.  `ai-orchestrator`: AI provider selection, relevance evaluation and
    first-reply generation.
9.  `translation`: language detection, translation requests, caching and
    translation settings.
10. `engagement`: campaign-person membership, qualification and
    first-reply workflow.
11. `conversation-monitor`: detect new replies to the operator's
    published comments.
12. `conversation-service`: build conversation timelines and send manual
    replies.
13. `notifications`: in-app notifications and optional browser push.
14. `usage-metering`: AI provider requests, token counts, provider
    quota/error tracking and hard \$0 controls.
15. `quota-guard`: the only permitted gateway for YouTube Data API
    requests; project/bucket accounting, estimates, reservations,
    workload allocations, hard stops and reconciliation.
16. `retention-compliance`: refresh/delete YouTube API data according to
    current policy.
17. `audit-log`: record consequential actions and state transitions.

The frontend must call application backend services. It must not call
privileged YouTube write endpoints or AI provider APIs directly.

------------------------------------------------------------------------

# 3. User experience and navigation

Use a clean, compact CRM interface. Avoid oversized dashboard cards,
excessive charts and clutter. The application is desktop-first but must
remain usable on mobile.

Main navigation:

1.  Dashboard
2.  Lead Discovery
3.  Campaigns
4.  Potential Engagements
5.  People
6.  Conversations
7.  Notifications
8.  Keyword Management
9.  AI Control Centre
10. Translation Settings
11. YouTube Connection
12. Quota Guard
13. Settings

## 3.1 Dashboard

Show: - Active campaigns. - Videos scanned. - Comments retrieved. -
Keyword matches. - AI-qualified comments. - Manual-mode comments above
threshold. - People discovered. - New people this period. - First
replies published. - People who responded. - Active conversations
requiring attention. - Unread notifications. - Current AI provider
status. - Translation status. - API quota/usage warnings.

Every metric must be derived from database records, not hard-coded
counters. Define the date range and denominator for every rate.

## 3.2 Lead Discovery

Allow the operator to: - Create a campaign. - Enter a campaign name and
optional description. - Paste one or more YouTube video URLs. - Validate
each URL and extract the video ID. - Select a keyword profile. - Select
AI Mode or Manual Mode for the campaign, or inherit the global
default. - Select reply publishing behaviour. - Start, pause, resume or
cancel scanning. - View scan progress, pages fetched, comments
processed, skipped items and errors.

Validate that each URL is a supported YouTube video URL. Reject
malformed URLs and do not guess video IDs.

## 3.3 Campaigns

Each campaign has: - Name, description, status and creation date. -
Associated videos. - Selected keyword profile and snapshot/version. -
Processing mode. - Publishing mode. - Scan mode (`ONE_TIME` or
`CONTINUOUS`). - Monitoring enabled/paused/stopped state. - Configurable
monitoring interval. - Last scan, last successful scan and next scan
information. - Scan history. - Campaign-specific Potential Engagers. -
Campaign metrics. - Errors and quota warnings.

Every campaign owns its monitoring configuration. For example, one
campaign may monitor five videos hourly while another monitors three
videos every three hours. Do not apply one global interval to every
campaign unless the operator explicitly chooses a global default.

A campaign must retain a snapshot/reference to the keyword profile
version used during each scan, so historical processing can be
explained.

## 3.4 Potential Engagements

This is the campaign-level review list. It is not the Conversations
inbox.

Show people/comments that passed the relevant campaign processing
rules: - In AI Mode: only comments AI marked Relevant. - In Manual Mode:
comments whose rule score meets the configured threshold.

Each row/card should show: - Person's channel name and handle. -
Avatar. - Original comment. - Comment date. - Video title and link. -
Matched keywords. - AI result or manual score and explanation. -
Language. - Whether the person was previously discovered or engaged. -
First-reply status. - View on YouTube action. - Reply action when manual
action is required.

Do not create Hot/Warm/Cold tiers or A/B/C lead categories. A numeric
rule score with an explanation is allowed in Manual Mode.

## 3.5 People

This is the central, deduplicated YouTube commenter database.

A Person profile must show: - YouTube identity and public channel
fields. - First and last discovered dates. - Campaigns encountered. -
Comments discovered. - Replies published by the connected account. -
Replies received from the person. - Current and previous engagement
statuses. - Conversation history links. - Profile refresh timestamp. -
Data availability/retention status.

A Person can be associated with multiple campaigns. Do not copy a new
Person record into every campaign.

## 3.6 Conversations

This is a separate messaging-style interface.

The inbox must only contain a conversation after the commenter has
replied to a comment published by the connected YouTube account.

Layout: - Left sidebar: conversation list. - Main panel: chronological
message timeline. - Bottom: message composer. - Optional right-side
context panel: Person profile, campaign and source video.

Message bubbles: - Other person's comments: left aligned. - Operator's
replies: right aligned. - AI-authored first reply: right aligned and
visibly labelled `AI`. - Operator-authored reply: right aligned and
labelled `You` or `Manual`. - Translations: expandable or toggleable,
never replace original text. - Publication state: pending, published,
failed, deleted/unavailable where known.

The messaging UI is a presentation layer over YouTube comment threads.
Do not represent it as a private direct-message system. The actual
messages are YouTube comments/replies.

## 3.7 Notifications

Provide: - In-app notification bell and unread count. - Notification
list with timestamp and read/unread state. - Clicking a reply
notification opens the correct conversation. - Optional browser push
notifications after explicit browser permission. - Notification
preferences for new replies, scan completion, AI quota exhaustion and
integration errors.

The website cannot create or control notifications inside the native
YouTube mobile app. YouTube controls its own app notifications. The
website can independently notify the operator when its own polling
process detects a reply.

------------------------------------------------------------------------

# 4. YouTube account connection and permissions

## 4.1 OAuth connection

Provide a `Connect YouTube` flow using Google OAuth 2.0.

Request only scopes needed for the selected features. Publishing replies
requires the appropriate YouTube write scope, currently documented as
`https://www.googleapis.com/auth/youtube.force-ssl`. Verify current
Google scope requirements before deployment.

After consent: 1. Exchange the authorisation code on the server. 2.
Retrieve the authorised channel identity using the YouTube API. 3. Store
the connected channel ID and display identity. 4. Encrypt refresh tokens
at rest using a server-side encryption key or managed secret facility.
5. Store token expiry and granted scopes. 6. Never return refresh tokens
to the browser. 7. Refresh access tokens server-side. 8. If refresh
fails or consent is revoked, mark the connection as requiring
re-authorisation. 9. Stop write operations while unauthorised; do not
repeatedly retry a revoked token.

Show the connected YouTube channel name and avatar so the operator can
verify which account will publish replies.

## 4.2 Disconnect

When the operator disconnects: - Stop all scheduled monitoring and
publishing for that account. - Revoke the token where supported. -
Delete stored OAuth credentials and encrypted refresh token. - Preserve
or delete campaign and YouTube-derived records according to the user's
explicit choice and applicable API policies. - Explain that
disconnecting the app does not delete comments from YouTube.

## 4.3 Read versus write permissions

Public video comments can be read through the YouTube Data API where
available. Publishing replies requires an authorised account and write
permission.

Never assume that an API key alone can publish replies.

------------------------------------------------------------------------

# 5. Campaign and video scanning logic

## 5.1 Campaign creation sequence

1. Operator selects `New Campaign`.
2. Operator enters campaign name and optional description.
3. Operator pastes one or more YouTube video URLs.
4. Backend validates each URL and extracts the video ID.
5. Backend fetches video metadata where available: title, channel ID,
   channel title, thumbnail and published date.
6. Operator selects a keyword profile.
7. Operator selects processing mode: AI Mode ON or Manual Mode.
8. Operator selects first-reply publishing setting: Automatic (AI Mode
   only, if explicitly authorised), Approval Required or Manual.
9. Operator selects scan mode:
   - `ONE_TIME`: scan the available comments once, then mark the scan
     complete. No recurring scan is scheduled.
   - `CONTINUOUS`: perform an initial scan of all campaign videos, then
     continue checking for newly available comments at the campaign's
     configured interval. Continuous monitoring is the recommended
     default, but the operator can disable it.
10. For continuous mode, operator selects a monitoring interval. Offer
    practical presets such as 15 minutes, 30 minutes, 1 hour, 3 hours,
    6 hours, 12 hours and 24 hours, plus a validated custom interval.
11. Operator may set a per-scan comment/page limit and quota budget.
12. Save campaign and video records. Start scanning only after explicit
    operator action.

## 5.2 Initial scan and recurring monitoring

For `ONE_TIME`, queue one initial scan job for each campaign video. Once
all video jobs reach a terminal state, mark the campaign scan complete.

For `CONTINUOUS`, activation must queue an initial scan for every
associated video. After the initial scan has been attempted for all
videos, schedule recurring scan jobs according to the campaign's
monitoring interval. Each recurring cycle checks every active video in
the campaign for newly available comments. The interval belongs to the
campaign, not to the whole application.

A campaign containing five videos monitors all five videos. The backend
must queue and stagger the video jobs rather than issuing all requests
simultaneously. Staggering must still aim to complete the campaign's
video checks within the configured monitoring cycle, subject to quota,
provider limits and job backlog. One video's failure must not prevent the
remaining videos from being scanned.

The campaign controls have distinct meanings:

- `Start`: activate the campaign and queue its initial scan. For
  continuous mode, also enable recurring monitoring.
- `Pause`: stop dispatching future scheduled scans and pause queued work
  safely. Preserve all comments, people, associations, scan history and
  checkpoints. A currently executing request may finish or be safely
  checkpointed before the worker releases its lease.
- `Resume`: continue from saved checkpoints and schedule future scans;
  do not restart from the beginning unnecessarily.
- `Stop`: disable recurring monitoring and end future scheduled scans.
  Preserve all historical data. A stopped campaign must require an
  explicit operator action to start again.
- `Scan Now`: enqueue an immediate scan for the campaign's active
  videos, regardless of the normal next-scan time. It must not create
  overlapping jobs for videos already being scanned; coalesce or queue
  the request safely.

Pausing or stopping monitoring must never delete records or erase scan
history. If the application or worker is temporarily offline, due jobs
must remain durable and resume when workers return. The scheduler should
avoid a burst of simultaneous catch-up requests; apply queue pacing and
quota controls.

## 5.3 Per-video scan state and checkpoints

Each video associated with a campaign has independent scan state. Track
at minimum:

- `scan_status` and most recent error code/message.
- `last_scan_at` and `last_successful_scan_at`.
- `next_scan_at` when continuous monitoring is active.
- Current scan job ID and lease/lock information where applicable.
- Pagination token/checkpoint and pages completed for an in-progress
  scan.
- Initial-scan completion state.
- Last observed comment identifiers or a suitable cursor/watermark.
- Counts of comments fetched, newly inserted, already known, skipped and
  failed.

A campaign's `last_scan_at` should reflect the latest attempt across its
videos; `last_successful_scan_at` should reflect the latest successful
video scan. Also expose per-video timestamps so aggregate campaign
status does not hide a failed or overdue video. Compute the next
campaign scan from the configured interval and scheduler policy, while
retaining each video's actual next scheduled time.

Do not assume the YouTube Data API supports an arbitrary
`publishedAfter` filter for comment threads. Verify current API
capabilities. Use supported ordering/pagination, persisted comment IDs,
checkpoints and bounded recent-page polling to identify newly observed
comments. If the scan reaches a configured page/comment/quota limit,
persist the checkpoint and report a partial scan rather than falsely
marking it complete. A later job must safely continue or perform a
recent-page overlap check to catch comments inserted between runs.

## 5.4 Scan execution

Use `commentThreads.list` for video comment threads. Paginate through
`nextPageToken` until there are no more pages or the operator's
configured limit/quota guard is reached. Use `comments.list` with the
top-level comment ID as `parentId` when complete replies for a tracked
thread are needed; paginate as necessary.

Important:

- A `commentThread` response may include only a subset of replies.
- Use comment IDs and database uniqueness constraints to avoid
  reprocessing previously stored comments.
- Treat repeated retrieval of an existing comment as an update/refresh
  where permitted, not as a new discovery event.
- Do not assume page tokens remain valid indefinitely. If a token is
  rejected or expires, recover using a safe recent-page overlap scan and
  deduplication rather than losing the video permanently.
- Handle disabled comments, unavailable videos, private/deleted
  content, permission errors and quota errors as distinct outcomes.
- Store durable checkpoints after each successfully processed page or
  bounded batch.
- Continue scanning other campaign videos when one video fails.
- Use bounded retries with exponential backoff for transient failures;
  do not retry permanent errors indefinitely.
- Prevent overlapping scan jobs for the same campaign-video pair.

## 5.5 Comment ingestion pipeline

Every new comment found by either the initial scan, a recurring scan or
`Scan Now` must enter the same processing pipeline:

1. Validate that the comment has an ID.
2. Extract the author channel ID when supplied.
3. If channel ID is unavailable, do not merge profiles based only on
   display name. Store the comment with an unresolved-author state if
   useful.
4. Upsert the Person using `(workspace_id, youtube_channel_id)` as the
   unique identity key when available.
5. Upsert the Comment using `(workspace_id, youtube_comment_id)` as the
   unique key.
6. Create the campaign-comment association if it does not already
   exist.
7. Record original text and available source metadata, subject to
   YouTube API data-retention rules.
8. Record API retrieval/update timestamps.
9. Detect language and run the campaign's active keyword profile.
10. Route a positive keyword match to the campaign's selected AI or
    Manual processing mode.
11. Store qualification result and explanation, then create a
    Potential Engagement item only when it meets that mode's rules.

Recurring scans must not create duplicate comments, people,
campaign associations, potential-engagement records, first-reply jobs
or notifications. Rediscovering a known person updates discovery
history and adds genuinely new comment records, but does not
automatically trigger another reply. Before creating any reply workflow,
check the campaign/comment and person/thread engagement history and
require the configured duplicate-engagement safeguards or explicit
operator decision for repeat engagement.

## 5.6 Campaign monitoring dashboard

The campaign list and campaign detail view must show:

- Campaign status: draft, queued, scanning, monitoring, paused,
  stopped, completed, partially failed or needs attention.
- Scan mode and monitoring interval.
- Number of videos monitored and each video's scan status.
- Last scan and last successful scan.
- Next scheduled scan (or `Not scheduled` for one-time, paused or
  stopped campaigns).
- New comments discovered in the selected period.
- Potential Engagements created and People discovered.
- Pages/comments processed, partial scans and quota consumption where
  available.
- Current errors, retry state and quota warnings.
- `Scan Now`, `Pause`, `Resume` and `Stop` controls according to state.

Do not display a fabricated next-scan time. Derive it from persisted
scheduled jobs. If a video is overdue, show that state explicitly.

# 6. Person profile data model and identity rules

Store available public YouTube channel fields, but do not assume every
field is always available.

Recommended fields: - `youtube_channel_id` (required canonical external
identifier). - `channel_title` (YouTube channel display name). -
`youtube_handle` (for example `@MariaInvests`, when exposed by the
API). - `channel_url` (canonical channel URL when
constructible/available). - `custom_url` (only if returned by a
supported API field). - `avatar_url` (available thumbnail URL). -
`description` (if retrieved and permitted). - `country` (only if
publicly returned). - `published_at` (channel creation date if
available). - `profile_fetched_at`. - `profile_last_refreshed_at`. -
`profile_data_status`. - `first_discovered_at`. -
`last_discovered_at`. - `created_at`, `updated_at`.

Do not invent a username, handle, email address, phone number, real
name, location or other identity detail. Store null when unavailable.

The channel ID is the identity key. Channel title and handle are mutable
display fields.

Separate: 1. YouTube-sourced profile data. 2. Application-generated
engagement history.

Do not overwrite application history when refreshing a YouTube profile.

------------------------------------------------------------------------

# 7. Multilingual keyword management

## 7.1 Keyword profiles

Allow the operator to create reusable keyword profiles, for example: -
Spanish Stock Investors - Beginner Investors - General Investing -
Portuguese Investing

A campaign selects one profile. The operator can reuse the same profile
in multiple campaigns.

A keyword profile contains: - Name and description. - Supported
languages. - Positive keywords/phrases. - Negative/exclusion terms. -
Variants and synonyms. - Match mode. - Active/inactive state. -
Weight/score configuration for Manual Mode. - Version number and
timestamps.

## 7.2 Keyword record

Each keyword record should include: - `keyword_text`. - `language_code`
(ISO language code where known). - `keyword_type`: exact, phrase, token,
variant, synonym or exclusion. - `match_mode`: exact, phrase,
token-boundary or configured fuzzy match. - `weight`. - `is_negative`. -
`is_active`. - `case_sensitive` (default false). - `created_at`,
`updated_at`.

Support multiple languages in the same profile. English and Spanish are
initial examples, not hard-coded application languages.

Examples:

  English               Spanish
  --------------------- -------------------------
  invest                invertir
  investing             inversión
  stocks                acciones
  buy shares            comprar acciones
  investment platform   plataforma de inversión
  start investing       empezar a invertir
  how do I invest       cómo puedo invertir

## 7.3 Matching rules

-   A comment needs to match at least one active positive keyword to
    proceed.
-   Do not require a percentage of the keyword library to match.
-   Support phrase matching and word boundaries.
-   Normalise case, whitespace and Unicode carefully.
-   Preserve original text.
-   Support common accent and punctuation variants without destroying
    meaning.
-   Support configured morphological variants; do not blindly stem every
    language.
-   Avoid substring false positives (for example, matching `invest`
    inside an unrelated longer word).
-   Record exactly which keyword and rule matched.
-   Evaluate negative terms as contextual signals, not universal
    rejection rules. A person asking how to avoid investment scams may
    still be relevant.
-   Do not restrict matching only to the detected comment language.
    Compare against all active keywords/variants in the selected
    profile, because comments may mix languages or language detection
    may be uncertain.

## 7.4 Keyword profile versioning

When a campaign starts a scan, record the keyword profile version used.
If the operator edits the profile later, do not silently rewrite
historical match explanations. New scans use the new version.

------------------------------------------------------------------------

# 8. AI Mode

AI Mode is responsible for contextual relevance evaluation and
optionally generating the first reply. It is not responsible for the
shared ingestion pipeline.

## 8.1 AI Mode ON workflow

1.  Comment passes the keyword matcher.
2.  Build a structured AI input containing:
    -   Video title and description when available.
    -   Original comment text.
    -   Detected language and confidence.
    -   Matched keywords.
    -   Relevant parent/thread context where available.
    -   Campaign context.
    -   Strict instruction to classify only `RELEVANT` or
        `NOT_RELEVANT`.
3.  Send request through the central AI orchestrator.
4.  Validate structured response.
5.  Save provider, model, result, reason, request ID, usage and
    timestamp.
6.  If `NOT_RELEVANT`, mark it and do not publish.
7.  If `RELEVANT`, create a potential-engagement record.
8.  If publishing mode is `Approval required`, generate a reply draft
    and wait.
9.  If publishing mode is `Automatic`, generate the first reply in the
    commenter's language and publish only if automatic publishing is
    enabled, the account is authorised and all safety/policy checks
    pass.
10. If publishing mode is `Manual`, show the qualified comment and let
    the operator compose the first reply.
11. After a successful first reply, create/update a monitored reply
    relationship. Do not activate the conversation inbox yet.
12. Activate the conversation only after the commenter responds to the
    operator's reply.

## 8.2 AI output contract

Use structured JSON, for example:

``` json
{
  "classification": "RELEVANT",
  "reason": "The commenter explicitly asks how to begin investing in shares.",
  "detected_language": "es",
  "reply_draft": "¡Hola! ..."
}
```

For irrelevant comments, `reply_draft` must be null.

Validate the response server-side. Reject malformed output, unsupported
classification values, empty reply text or responses that violate
length/content rules.

No Hot/Warm/Cold categories. No A/B/C labels. Only Relevant/Not
Relevant.

## 8.3 AI reply behaviour

-   Generate in the detected comment language where confidence is
    sufficient.
-   If language detection is uncertain, request a safe language choice
    or use the campaign's configured reply language.
-   Do not make guaranteed-return claims, financial promises, misleading
    claims or pretend to be a licensed adviser.
-   Do not invent facts about the operator's company, products, fees,
    investment returns or regulatory status.
-   Avoid repetitive templated replies.
-   Avoid deceptive personalisation.
-   Respect YouTube policies against spam, deceptive practices and
    unsolicited bulk promotion.
-   Automatic publishing must be an explicit setting, not the default
    during initial testing.
-   Provide a kill switch to disable automatic publishing immediately.

------------------------------------------------------------------------

# 9. Manual Mode and rule-based relevance scoring

Manual Mode must continue to work when AI is disabled, unavailable or
out of free quota.

## 9.1 Manual Mode workflow

1.  Comment passes keyword matching.
2.  Rule engine evaluates the comment.
3.  Calculate numeric relevance score.
4.  Save score and full explanation.
5.  If score is below threshold, keep it in a lower-priority/filtered
    state and do not show it in the main Potential Engagements list by
    default.
6.  If score meets threshold, show it in Potential Engagements.
7.  Operator reviews the original comment and context.
8.  Operator decides whether to reply.
9.  Operator writes and publishes the first reply manually.
10. Monitor for the commenter's response.
11. Activate Conversations only after a response is detected.

## 9.2 Initial scoring configuration

The following are starting examples, not final scientifically validated
weights. Store weights and threshold in configuration so they can be
tuned.

Positive signals: - Primary investment term: +20. - Investment-intent
phrase: +25. - Direct investment question: +15. - Explicit desire to
start investing: +25. - Mentions buying/owning shares: +20. - Mentions
an investment platform: +15. - Beginner-investor language: +15. -
Relevant video-topic context: +10.

Negative signals: - Clearly unrelated use of a keyword: -30. -
Explicitly dismissive or unrelated context: -25. - Spam-like repeated
text: configurable penalty. - Strongly contradictory context:
configurable penalty.

Use a configurable threshold, initially 40 if testing supports it. Do
not hard-code it.

Show an explanation such as:
`Score 55: matched "comprar acciones" (+25), investment question (+15), beginner intent (+15).`

The rule engine is heuristic. It does not understand semantics like a
language model. The operator remains the final decision-maker.

## 9.3 Rule engine requirements

-   Use deterministic rules.
-   Keep scoring transparent and explainable.
-   Avoid counting the same semantic signal multiple times without a
    deliberate rule.
-   Apply negative signals carefully.
-   Store rule-set version with every score.
-   Allow threshold and weights to be adjusted.
-   Recalculate only when explicitly requested or when a new scan uses a
    new rule version.
-   Never label scores as certainty or probability unless statistically
    calibrated.

------------------------------------------------------------------------

# 10. AI provider control and \$0 spending policy

## 10.1 Central provider abstraction

All AI calls must go through one backend `AIOrchestrator`. Business
logic must not directly call Gemini or Groq.

Provider interface should support: - `healthCheck()` -
`evaluateRelevance(input)` - `generateFirstReply(input)` - Optional
translation capability only if configured for translation. -
`getUsageMetadata(response)` - `classifyError(error)`

## 10.2 Provider policy

-   Gemini is primary.
-   Groq is secondary.
-   Only providers/models explicitly marked free and approved in
    configuration may be used.
-   Never select a paid model automatically.
-   Never auto-purchase credits.
-   Never upgrade a plan.
-   Never fall back to a paid endpoint.
-   When free quota is exhausted, stop AI requests and continue Manual
    Mode if fallback is enabled.

Free tiers, model availability, quotas and provider terms can change. Do
not hard-code old quota numbers as guaranteed. Verify provider terms at
deployment and expose configuration.

## 10.3 Error classification

Distinguish: - Quota exhausted / rate limited. - Authentication or
invalid key. - Model unavailable. - Temporary provider outage. - Network
timeout. - Invalid request / schema error. - Safety refusal.

Do not switch to Manual Mode for every error. For example, a malformed
request should be logged and fixed rather than silently treated as quota
exhaustion.

## 10.4 Automatic fallback

If enabled: 1. Try Gemini. 2. If the error is an eligible
quota/rate-limit/provider-unavailable error, try Groq only if it is
configured, available and free. 3. If Groq is also
unavailable/exhausted, pause AI processing for the affected task. 4. Set
campaign processing to Manual Mode for new comments if the operator
enabled automatic fallback. 5. Show a dashboard warning:
`AI unavailable — Manual Mode activated`. 6. Preserve all keyword
matching, manual scoring, scanning, storage and monitoring. 7. Do not
auto-publish a manual-mode reply. 8. Allow operator to restore AI Mode
manually or after a controlled health check.

A provider outage must not cause an infinite retry loop.

## 10.5 Usage tracking

Record: - Provider and model. - Operation type. - Request timestamp. -
Campaign ID and comment ID when relevant. - Input/output token counts if
returned. - Estimated cost (must remain zero for approved free use). -
Success/failure. - Error category. - Latency. - Fallback event.

Do not claim exact remaining provider quota unless the provider exposes
reliable quota information. Show app-measured usage separately from
provider-reported quota.

------------------------------------------------------------------------

# 11. Translation as an independent subsystem

Translation has its own settings and service state.

## 11.1 Independent controls

Provide: - Translation ON/OFF. - Preferred display language (initial
default: English). - Supported language list. - Translation provider
selection. - Translation usage and availability. - Translate-on-demand
versus automatic translation preference.

AI Mode and Translation must never control each other.

Examples: - AI Mode OFF + Translation ON: comments can be translated
while the operator manually evaluates and replies. - AI Mode ON +
Translation OFF: AI can evaluate and reply in the detected language,
while the UI displays original text only. - AI Mode OFF + Translation
OFF: manual scoring and original text only.

## 11.2 Translation workflow

For an incoming comment: 1. Preserve original text. 2. Detect source
language. 3. If translation is ON and target language differs, request
translation from the translation service. 4. Save translation separately
with source/target language, provider, model, timestamp and source-text
hash. 5. Show original and translated text with a toggle/expand control.
6. If translation fails or quota is exhausted, show original text and a
clear `Translation unavailable` state.

For an operator reply: 1. Operator writes in preferred language. 2. If
translation is ON and target language differs, translate before
publishing. 3. Show translated preview. 4. Require operator confirmation
before publishing manual replies. 5. Save both operator-authored source
text and published translated text. 6. Publish the approved text to
YouTube.

Do not silently publish an unreviewed translation for manual replies.

## 11.3 Translation independence and cost

Translation may use an AI model behind its own service abstraction, but
it must not be treated as the AI qualification/reply mode. Give it
independent quota accounting and an independent OFF state.

If all free translation capacity is exhausted, translation pauses. It
must not silently use a paid API.

------------------------------------------------------------------------

# 12. First-reply workflow and publishing controls

The system must distinguish a discovered comment from a published reply.

## 12.1 Reply publishing modes

-   `AUTOMATIC`: AI-generated first reply may be published automatically
    only when AI Mode is ON and automatic publishing is explicitly
    enabled.
-   `APPROVAL_REQUIRED`: AI drafts a reply; operator approves before
    publishing.
-   `MANUAL`: operator writes the first reply.

In Manual Mode, first replies are always manual.

## 12.2 Publishing process

1.  Confirm YouTube OAuth is valid.
2.  Confirm comment is still available and replyable.
3.  Confirm no first reply has already been published by this
    application for this campaign/comment workflow.
4.  Apply safety, duplicate and rate-limit checks.
5.  Create a durable `reply_job` with a unique idempotency key.
6.  Call YouTube `comments.insert` with the correct `parentId` and
    approved text.
7.  Save returned YouTube comment ID and response.
8.  Mark job `PUBLISHED`.
9.  Create/update the monitored thread relationship.
10. Mark the campaign-person engagement as replied.
11. Do not yet create an active conversation unless the commenter has
    responded.

If the request times out after submission, do not blindly retry. First
reconcile by retrieving the thread and checking whether the reply
exists. If uncertain, mark as `PUBLICATION_UNKNOWN` and require
reconciliation to avoid duplicates.

## 12.3 Rate and quality safeguards

-   Add configurable per-campaign and global posting limits.
-   Add a minimum interval between automated replies.
-   Detect repeated or near-identical reply drafts.
-   Allow an immediate global pause.
-   Keep an audit log of every published reply.
-   Do not treat any chosen number of daily replies as guaranteed
    policy-safe. Review YouTube policies and current quota limits.
-   Do not automate unsolicited bulk promotional replies.

------------------------------------------------------------------------

# 13. Central People database and campaign membership

## 13.1 Core principle

A YouTube channel ID is the canonical identity. A Person is global
within a workspace; campaign membership is a separate join record.

## 13.2 When to create or update a Person

When a comment arrives: 1. Read its author channel ID. 2. If present,
search/upsert Person using workspace + channel ID. 3. If new, create
Person and record first-discovered timestamp. 4. If existing, refresh
mutable fields when current API data is available. 5. Update
last-discovered timestamp. 6. Create campaign membership if missing. 7.
Associate comment with that membership. 8. Preserve all existing
campaign and engagement history.

If channel ID is absent, do not guess identity from channel title. Keep
author unresolved until a reliable ID is available.

## 13.3 Person profile fields

YouTube-sourced fields, only when available: - Channel ID. - Channel
title. - YouTube handle. - Channel URL. - Custom URL, if returned. -
Avatar/thumbnail URL. - Description. - Country. - Channel creation
date. - Profile last-fetched timestamp. - Source data status.

Application-generated fields: - First discovered at. - Last discovered
at. - Number of campaigns encountered. - Number of comments
discovered. - Number of first replies published. - Number of replies
received. - Last engagement date. - Last interaction date. - Current
engagement summary.

Do not store guessed private information such as email, phone number or
real-world identity.

## 13.4 Campaign-specific potential engager list

A person may appear in multiple campaign lists. Each membership record
should contain: - Campaign ID. - Person ID. - First discovered in
campaign. - Last discovered in campaign. - Number of comments in
campaign. - Matched comments. - Processing outcome. - AI result or
manual score. - First reply status. - Whether person responded. -
Campaign-specific status.

When a person is found again in another campaign, show
`Previously discovered` or `Previously engaged` and link to their
history. Do not automatically message them again.

------------------------------------------------------------------------

# 14. Conversation activation and WhatsApp-style inbox

## 14.1 Critical activation rule

A person must not enter the active Conversations inbox merely because: -
They commented on a video. - Their comment matched a keyword. - AI
marked the comment Relevant. - The operator published the first reply.

The conversation becomes active only when the person posts a new reply
to the operator's published reply/comment.

## 14.2 How to detect a response

For every published first reply, store: - Original comment ID. -
Operator's published reply ID. - Top-level thread ID / parent ID. -
Person/channel ID. - Campaign ID. - Video ID. - Published timestamp. -
Last checked timestamp. - Last known reply count. - Latest known reply
ID.

Scheduled monitor: 1. Select active monitored threads due for polling.
2. Retrieve the relevant comment thread/replies using YouTube Data API.
3. Fetch all replies when required; do not assume the embedded `replies`
array is complete. 4. Compare returned comment IDs with stored comment
IDs. 5. Identify newly observed replies. 6. Ignore replies authored by
the connected channel when determining whether the other person
responded. 7. Verify that the new reply belongs to the tracked thread
and is not already processed. 8. Save the reply. 9. Create a
notification. 10. Activate or update the conversation. 11. Update
`last_checked_at`, reply count and latest reply ID.

A reply event must be idempotent. The same reply discovered by two
polling runs must create only one message and one notification.

## 14.3 Polling limitations

The standard YouTube Data API push-notification mechanism documented for
channel feeds concerns channel uploads and video metadata changes; do
not assume it sends notifications for comment replies.

Use scheduled polling with sensible intervals and quota-aware
prioritisation. Poll threads with active conversations more frequently
than old threads awaiting their first response, subject to configured
quota limits.

The website cannot push a notification into the native YouTube app. It
can provide its own in-app and browser notifications.

## 14.4 Conversation message timeline

The timeline should show: - The original video comment that started the
engagement. - The operator's first reply. - The commenter's subsequent
replies. - The operator's later replies. - Any further comments in the
tracked YouTube thread that are relevant to this exchange.

Every message must store its YouTube comment ID, parent ID, author
channel ID, timestamp and source thread.

Do not fabricate a private chat structure that does not exist on
YouTube. The interface may be chat-like, but the underlying source is
the YouTube comment thread.

## 14.5 Message composer

When operator writes a reply: 1. Store draft locally or server-side as a
draft. 2. If translation is enabled and needed, request translation. 3.
Show source and translated preview. 4. Operator confirms. 5. Publish
using the correct YouTube parent comment ID. 6. Save the returned
comment ID. 7. Add the message to the timeline. 8. Update conversation
activity. 9. If publication fails, keep the draft and show a
retry/reconcile option.

## 14.6 Conversation statuses

Suggested statuses: - `AWAITING_PERSON_RESPONSE` - `NEW_RESPONSE` -
`NEEDS_ATTENTION` - `OPERATOR_REPLIED` - `COMPLETED` - `UNAVAILABLE` -
`ARCHIVED`

The first three are useful for inbox sorting. The conversation is
created/activated on the first response from the other person.

Provide unread state separately from lifecycle status.

------------------------------------------------------------------------

# 15. Notifications

Create in-app notifications for: - New reply from a potential engager. -
New reply in an active conversation. - Scan completed. - Scan paused due
to quota. - YouTube account needs reauthorisation. - AI quota exhausted
and Manual Mode activated. - Translation unavailable. - Publishing
failed or publication state unknown.

Notification fields: - Workspace ID. - User ID. - Event type. - Person
ID. - Campaign ID. - Conversation ID. - YouTube comment ID. -
Title/body. - Created timestamp. - Read timestamp. - Delivery channels
and delivery status.

Optional browser push: - Request browser permission only after
explaining why. - Store push subscription securely. - Allow the user to
revoke it. - Do not make browser push a requirement for the app to
function.

------------------------------------------------------------------------

# 16. Data model

Use PostgreSQL with foreign keys, indexes, constraints and migrations.
Names below are logical recommendations; adapt to the repository's
naming conventions without weakening the relationships.

## 16.1 `workspaces`

-   `id` UUID primary key
-   `name`
-   `created_at`
-   `updated_at`

## 16.2 `workspace_members`

-   `id`
-   `workspace_id`
-   `user_id`
-   `role` (owner/admin/member)
-   `created_at` Unique `(workspace_id, user_id)`.

## 16.3 `youtube_connections`

-   `id`
-   `workspace_id`
-   `connected_by_user_id`
-   `youtube_channel_id`
-   `channel_title`
-   `channel_avatar_url`
-   `encrypted_refresh_token`
-   `access_token_expires_at`
-   `granted_scopes`
-   `connection_status`
-   `last_verified_at`
-   `created_at`
-   `updated_at`

Never expose encrypted tokens to frontend queries.

## 16.4 `keyword_profiles`

-   `id`
-   `workspace_id`
-   `name`
-   `description`
-   `version`
-   `is_active`
-   `created_by`
-   `created_at`
-   `updated_at`

## 16.5 `keywords`

-   `id`
-   `profile_id`
-   `keyword_text`
-   `language_code`
-   `keyword_type`
-   `match_mode`
-   `weight`
-   `is_negative`
-   `is_active`
-   `created_at`
-   `updated_at`

## 16.6 `campaigns`

-   `id`
-   `workspace_id`
-   `name`
-   `description`
-   `status`
-   `keyword_profile_id`
-   `keyword_profile_version`
-   `processing_mode` (`AI` or `MANUAL`)
-   `publishing_mode` (`AUTOMATIC`, `APPROVAL_REQUIRED`, `MANUAL`)
-   `manual_score_threshold`
-   `auto_fallback_enabled`
-   `scan_mode` (`ONE_TIME` or `CONTINUOUS`)
-   `monitoring_enabled`
-   `monitoring_status` (`DISABLED`, `ACTIVE`, `PAUSED`, `STOPPED`, `ERROR`)
-   `monitoring_interval_minutes` (nullable for one-time mode)
-   `initial_scan_completed`
-   `last_scan_at`
-   `last_successful_scan_at`
-   `next_scan_at`
-   `max_comments_per_scan`
-   `scan_new_comments_only`
-   `created_by`
-   `started_at`
-   `completed_at`
-   `created_at`
-   `updated_at`

## 16.7 `campaign_videos`

-   `id`
-   `campaign_id`
-   `youtube_video_id`
-   `video_url`
-   `video_title`
-   `video_description` (only if stored as permitted and refreshed under
    policy)
-   `video_channel_id`
-   `video_channel_title`
-   `thumbnail_url`
-   `published_at`
-   `scan_status`
-   `initial_scan_completed`
-   `next_page_token` / durable checkpoint data
-   `last_observed_comment_id` or equivalent safe cursor
-   `last_scan_at`
-   `last_successful_scan_at`
-   `next_scan_at`
-   `current_scan_job_id`
-   `scan_lease_expires_at`
-   `pages_fetched`
-   `comments_fetched`
-   `new_comments_inserted`
-   `last_error_code`
-   `created_at`
-   `updated_at`

Unique `(campaign_id, youtube_video_id)`.

## 16.8 `scan_jobs`

Use a durable queue table (or an equivalent reliable queue service) for
initial, recurring and operator-triggered scans. Suggested fields:

- `id`
- `workspace_id`
- `campaign_id`
- `campaign_video_id`
- `job_type` (`INITIAL_SCAN`, `RECURRING_SCAN`, `SCAN_NOW`, `RESUME`)
- `status` (`QUEUED`, `RUNNING`, `PAUSED`, `SUCCEEDED`, `PARTIAL`, `FAILED`, `CANCELLED`)
- `scheduled_for`
- `started_at`
- `finished_at`
- `checkpoint` / `next_page_token`
- `pages_completed`
- `comments_fetched`
- `new_comments_inserted`
- `attempt_count`
- `max_attempts`
- `last_error_code`
- `last_error_message`
- `lease_owner`
- `lease_expires_at`
- `created_at`
- `updated_at`

Add indexes for due queued jobs, campaign/video lookup and workspace
scoping. Use a transaction, advisory lock or equivalent atomic claim
mechanism so two workers cannot process the same campaign-video scan
concurrently. Ensure the queue can recover jobs whose worker lease
expires after a crash. Coalesce duplicate `Scan Now` requests where a
job for that video is already running or queued.

## 16.9 `people`

-   `id`
-   `workspace_id`
-   `youtube_channel_id`
-   `channel_title`
-   `youtube_handle`
-   `channel_url`
-   `custom_url`
-   `avatar_url`
-   `description`
-   `country`
-   `channel_published_at`
-   `profile_fetched_at`
-   `profile_last_refreshed_at`
-   `profile_data_status`
-   `first_discovered_at`
-   `last_discovered_at`
-   `created_at`
-   `updated_at`

Unique `(workspace_id, youtube_channel_id)`.

## 16.10 `comments`

-   `id`
-   `workspace_id`
-   `youtube_comment_id`
-   `youtube_thread_id`
-   `parent_comment_id`
-   `youtube_video_id`
-   `author_person_id` nullable
-   `author_channel_id` nullable
-   `author_display_name`
-   `text_original`
-   `published_at`
-   `updated_at_youtube`
-   `like_count` only if needed and refreshed under policy
-   `language_code`
-   `language_confidence`
-   `source_data_fetched_at`
-   `source_data_last_refreshed_at`
-   `source_data_status`
-   `created_at`
-   `updated_at`

Unique `(workspace_id, youtube_comment_id)`.

## 16.11 `campaign_comments`

-   `id`
-   `campaign_id`
-   `comment_id`
-   `person_id` nullable
-   `keyword_profile_version`
-   `matched_keywords` JSONB
-   `processing_status`
-   `ai_classification`
-   `ai_reason`
-   `manual_score`
-   `manual_score_explanation` JSONB
-   `rule_set_version`
-   `first_reply_status`
-   `created_at`
-   `updated_at`

Unique `(campaign_id, comment_id)`.

## 16.12 `campaign_people`

-   `id`
-   `campaign_id`
-   `person_id`
-   `first_discovered_at`
-   `last_discovered_at`
-   `comments_discovered_count`
-   `first_reply_status`
-   `response_received`
-   `campaign_engagement_status`
-   `created_at`
-   `updated_at`

Unique `(campaign_id, person_id)`.

## 16.13 `reply_jobs`

-   `id`
-   `workspace_id`
-   `campaign_id`
-   `person_id`
-   `original_comment_id`
-   `parent_youtube_comment_id`
-   `generated_by` (`AI` or `OPERATOR`)
-   `source_text`
-   `published_text`
-   `language_code`
-   `publishing_status`
-   `idempotency_key`
-   `youtube_published_comment_id`
-   `attempt_count`
-   `last_error`
-   `created_at`
-   `published_at`
-   `updated_at`

Unique idempotency key. Enforce only one first-reply job per defined
campaign/original-comment workflow unless the operator explicitly
creates a separate follow-up.

## 16.14 `conversations`

-   `id`
-   `workspace_id`
-   `person_id`
-   `campaign_id`
-   `campaign_comment_id`
-   `youtube_thread_id`
-   `status`
-   `activated_at`
-   `last_message_at`
-   `last_checked_at`
-   `unread_count`
-   `created_at`
-   `updated_at`

Unique relationship according to the tracked thread/engagement. Do not
accidentally merge separate conversations from different video threads
into one message timeline. A Person can have multiple conversations.

## 16.15 `conversation_messages`

-   `id`
-   `conversation_id`
-   `youtube_comment_id`
-   `parent_youtube_comment_id`
-   `author_channel_id`
-   `author_person_id` nullable
-   `sender_type` (`CONTACT`, `OPERATOR`, `AI`)
-   `original_text`
-   `published_text`
-   `language_code`
-   `translation_text`
-   `translation_language`
-   `published_at`
-   `publication_status`
-   `source_data_fetched_at`
-   `created_at`

Unique `(conversation_id, youtube_comment_id)`.

## 16.16 `notifications`

-   `id`
-   `workspace_id`
-   `user_id`
-   `event_type`
-   `person_id`
-   `campaign_id`
-   `conversation_id`
-   `youtube_comment_id`
-   `title`
-   `body`
-   `read_at`
-   `created_at`

## 16.17 `ai_usage`

-   `id`
-   `workspace_id`
-   `campaign_id`
-   `comment_id`
-   `provider`
-   `model`
-   `operation_type`
-   `input_tokens`
-   `output_tokens`
-   `estimated_cost`
-   `success`
-   `error_category`
-   `latency_ms`
-   `created_at`

## 16.18 `translation_usage`

-   `id`
-   `workspace_id`
-   `comment_id`
-   `conversation_id`
-   `provider`
-   `model`
-   `source_language`
-   `target_language`
-   `success`
-   `error_category`
-   `created_at`

## 16.19 `app_settings`

-   `workspace_id`
-   `ai_mode_default`
-   `ai_primary_provider`
-   `ai_fallback_provider`
-   `automatic_ai_fallback`
-   `translation_enabled`
-   `translation_provider`
-   `preferred_language`
-   `automatic_translation`
-   `default_reply_language`
-   `default_publishing_mode`
-   `manual_score_threshold`
-   `global_auto_publish_enabled`
-   `global_publish_pause`
-   `created_at`
-   `updated_at`

## 16.20 `audit_logs`

Record security- and business-critical actions: - OAuth
connect/disconnect. - Campaign create/start/pause/delete. - Keyword
profile changes. - AI/manual mode changes. - Translation setting
changes. - Reply draft approval. - Reply publication. - Global
publishing pause. - Data deletion requests. - User/role changes.

Do not store secrets or full OAuth tokens in logs.

------------------------------------------------------------------------

# 17. Retention, refresh and YouTube API policy compliance

This section is mandatory. The application must not implement an
assumption that all YouTube API data can be kept forever.

YouTube API Services policies impose storage and refresh requirements
for API data. Public/non-authorized API data is generally subject to a
maximum 30-calendar-day storage period before deletion or refresh.
Certain authorised data has its own consent-related conditions and also
requires refresh or deletion within the applicable period. Policy
requirements can change; review the current official policy before
launch.

Implementation requirements: 1. Store `source_data_fetched_at` and
`source_data_last_refreshed_at` for every YouTube-derived record. 2. Run
a scheduled retention/compliance job daily. 3. Refresh data before it
reaches the applicable policy deadline where refresh is permitted and
useful. 4. If refresh fails or the source item is no longer available,
apply the policy-compliant deletion/retention rule. 5. Delete expired
YouTube-derived data when required. 6. Do not confuse internal
app-generated audit facts with raw YouTube API data. Have a legal/policy
review of which derived records can be retained and for how long. 7.
Provide a user-requested deletion mechanism for data related to a
person/channel where required. 8. Make clear that deleting data in this
app does not delete the original YouTube comment. 9. Keep a deletion
audit event without retaining the deleted content itself. 10. Re-check
current YouTube policies and API terms before release and periodically
thereafter.

The People database should preserve useful internal relationship history
where permitted, but it must not become a workaround for YouTube API
retention rules. Refresh mutable public profile fields and apply
data-retention rules to comments, channel metadata and other API-derived
fields.

------------------------------------------------------------------------

# 18. Quotas, scheduling and background jobs

## 18.1 Campaign scan scheduler and durable jobs

Use a queue or durable job table. Do not run long scans in a browser
request. The scheduler must evaluate each campaign independently and
create due work for every associated video according to that campaign's
scan mode and interval. One-time campaigns receive no recurring jobs.
Continuous campaigns receive an initial scan followed by recurring
checks. Pause/stop state must be checked again by workers before they
begin processing a job.

Schedule and stagger per-video jobs to avoid simultaneous bursts. Use
atomic job claiming, leases/locks, idempotency keys and bounded retries.
A worker crash must not lose a job: an expired lease makes it eligible
for safe recovery from its persisted checkpoint. Do not allow two active
workers to scan the same campaign-video pair at once.

A scan job should track: - Workspace, campaign and campaign-video. -
Job type (initial, recurring, Scan Now or resume). - Status and scheduled
execution time. - Page token/checkpoint. - Pages completed. - Comments
fetched and newly inserted. - Started/finished timestamps. - Retry
count and maximum attempts. - Lease owner/expiry. - Last error. - Quota
estimate. Persist checkpoints after each page or bounded batch.

Use bounded retries with exponential backoff for transient failures. Do
not retry permanent errors indefinitely.

## 18.2 Reply-monitor jobs

Prioritise: 1. Threads with active conversations. 2. Threads where the
first reply is awaiting a response. 3. Older/inactive threads at a lower
frequency.

Use last checked time and API quota budget to schedule polling. Prevent
overlapping jobs for the same thread.

## 18.3 Quota Guard: purpose and non-negotiable architecture

Quota Guard is a foundational backend control plane, not merely a usage
chart or settings page. Its purpose is to protect the shared YouTube Data
API quota allocation, prioritise high-value work, prevent accidental
quota exhaustion and allow scans and conversation monitoring to resume
safely.

All YouTube Data API requests, including reads, writes, retries,
reconciliation requests and reply polling, MUST pass through one central
backend `QuotaGuard`/`YouTubeApiGateway`. No frontend component, worker,
feature module or service may call the YouTube API directly or bypass
quota accounting. The gateway must:

1. Identify the Google Cloud project and applicable quota bucket for
every request.
2. Identify the API method, request purpose, workspace, campaign,
video/thread and initiating job where available.
3. Estimate the request cost before dispatch using a configurable,
versioned method-cost catalogue.
4. Check the applicable project/bucket budget, active reservations (once
introduced), rate limits and hard-stop rules. Internal workload
allocations, protected reserves and borrowing are later-stage features
and must not be required for the initial single-project release.
5. Record the request attempt before or atomically with dispatch so
crashes do not silently lose accounting events.
6. Dispatch only when policy permits; otherwise defer, reject or pause
the job with a clear reason.
7. Record response status, latency, outcome, expected cost, observed
cost where known, retry information and reconciliation state.
8. Release or reconcile internal reservations after completion or
failure.
9. Persist enough job and pagination state to resume safely.
10. Expose an auditable explanation for every allow, defer, pause or
block decision.

A request that is rejected before reaching Google should be recorded as
blocked but must not be counted as a confirmed Google API call. A request
that reaches Google and fails may still consume quota. Do not assume a
failed request is free.

## 18.4 Project-level quota accounting and quota buckets

Quota is associated with the Google Cloud project and its API quota
configuration, not independently granted to each workspace. If several
workspaces use credentials from the same Google Cloud project, they
share the same applicable project quota. The system must therefore maintain one authoritative project-level
account. The schema may support additional projects and future
workspace, campaign and workload allocations, but the initial product
will configure one Google Cloud project and one workspace. Do not build
project switching or allocation-management workflows for the first
release.

Keep the data model capable of representing multiple Google Cloud
projects, but implement and operate only one configured project in the
initial release. A `quota_project`/`quota_projects` record identifies
the configured Google Cloud project without storing secrets. Each
project can have multiple `quota_buckets` because some API methods may
have separate quota limits or buckets. Do not build multi-project
selection, administration or switching UI initially, and do not assume
every method draws from one universal bucket.

At the time this specification was reviewed, Google's published
YouTube Data API documentation described the standard default daily
allocation as 10,000 units for most methods, with separate daily limits
for certain methods such as `search.list` and `videos.insert`. The
published method costs included:

| API method | Published cost / limit model to use as initial configuration |
|---|---:|
| `commentThreads.list` | 1 unit per request |
| `comments.list` | 1 unit per request |
| `videos.list` | 1 unit per request |
| `channels.list` | 1 unit per request |
| `comments.insert` | 50 units per request |
| `search.list` | 1 unit per request, with a separate default 100-calls/day bucket |

These are configuration starting points, not permanent constants or
guarantees. `search.list` must NOT be incorrectly modelled as a
100-unit request: its published request cost is 1 unit, while its
separate default daily call limit is 100. The application normally
receives video URLs from the operator and should not need `search.list`
for its core discovery workflow.

Important accounting rules:

- Every paginated API request is a separate request and consumes quota
  according to its method cost.
- Invalid requests and requests that return errors can still consume at
  least the applicable minimum quota charge; account for attempts that
  reached Google.
- Do not infer remaining quota from a successful API response. The
  YouTube Data API does not provide a reliable per-response remaining
  daily quota balance.
- The application can calculate its own estimated usage from recorded
  requests, but this is not an authoritative Google-reported balance.
- Google Cloud Console quota metrics are the external reconciliation
  reference. Console reporting may lag and may not map perfectly to the
  application's internal attribution.
- Re-check official Google documentation and the actual Cloud project
  quota configuration before deployment and periodically thereafter.
- Store the source and effective date/version of each method-cost
  configuration so historical calculations remain explainable.

Daily reset handling must use the documented Pacific Time reset and the
IANA time zone `America/Los_Angeles`, not a fixed UTC offset. This
handles daylight-saving changes. Calculate and persist each project's
current quota window boundaries.

## 18.5 Internal allocations, reserves and borrowing (later-stage capability)

The first deployment is expected to use one Google Cloud project and
one workspace operated by a single primary operator. Do not build a
complex allocation-management workflow before the core quota controls
are working.

**Initial implementation:** use the project/bucket ledger, atomic
reservations, project and job hard stops, reconciliation, and server-side
pause/resume controls. Do not require workload allocations or borrowing
for the first usable release. The allocation tables and fields remain in
the planned schema so the system can grow without a redesign, but their
management UI and enforcement logic may remain inactive initially.

**Later-stage implementation:** when multiple workspaces, operators or
competing workloads make prioritisation necessary, activate configurable
internal allocations for workload categories such as:

- Initial and recurring campaign scans.
- Conversation and awaiting-response polling.
- Reply publishing and publication reconciliation.
- Video/channel metadata and other supporting reads.
- Emergency safety buffer.

An example configuration for a 10,000-unit planning budget could be
6,000 units for scanning, 2,000 for conversation monitoring, 1,000 for
reply publishing and 1,000 as an emergency buffer. This is only an
internal allocation example. It does not mean Google has reserved these
amounts or guarantees that the project can spend them.

Later-stage requirements, to be implemented only when the product
needs multi-workspace or workload prioritisation:

1. Allow project administrators to configure allocation amounts and
   percentages; validate that allocations do not exceed the configured
   planning budget unless an explicit overflow policy is enabled.
2. Keep any configured emergency buffer protected by default. Only
   explicitly authorised high-priority work may consume it.
3. Support optional controlled borrowing from unused internal
   allocations, with configurable limits, priority rules and audit
   events. Borrowing must never exceed the project's estimated
   available quota or override a project/bucket hard limit.
4. Enforce project-level checks before any future workspace or campaign
   allocation checks.
5. Show the difference between Google's project quota limit, the
   application's internal planning budget and any future internal
   allocations.
6. Do not label an internal allocation as a Google quota reservation.

## 18.6 Preflight estimates, reservations and safe execution

Before dispatching a scan or monitoring job, estimate its likely quota
cost. Estimates must account for:

- The API methods expected in the workflow.
- The number of pages already known and the maximum pages configured.
- The possibility that additional pages will be required.
- Supporting metadata calls, reply retrieval and retries.
- The method-specific cost and quota bucket for each call.
- Existing reservations and higher-priority scheduled work.

The operator must be able to configure maximum pages, maximum comments
or a maximum estimated quota budget per scan/job. Where the final page
count is unknown, use a conservative bounded estimate and enforce the
limit incrementally before every page request. Do not treat a one-page
estimate as the cost of an unbounded scan.

Use internal `quota_reservations` to prevent concurrent workers from
all spending the same estimated remaining budget. These are application
bookkeeping reservations only; they do not reserve quota with Google.
Reservations must have expiry/recovery rules, be idempotent, and be
released or reconciled when the job completes, is cancelled or loses
its lease. Avoid double-counting a reservation and the corresponding
completed request.

For paginated scans:

1. Check quota before each page request, not only at job start.
2. Persist the page token/checkpoint and completed-page metrics after
   every successful page or bounded batch.
3. If the next page would exceed a budget, pause the job cleanly before
   making that request.
4. Preserve the checkpoint and show the operator why the job paused.
5. Resume from the persisted checkpoint when quota becomes available or
   the operator changes the budget.
6. Never discard already-ingested comments because a later page was
   blocked.

For reply publishing, reserve sufficient internal budget before a
`comments.insert` attempt. Since publishing is a high-cost and
consequential action, it must respect a configurable publishing reserve
and a global publishing kill switch. If the result is uncertain after a
timeout, reconcile with YouTube before retrying; do not blindly issue a
second insert. Reconciliation reads also pass through Quota Guard.

## 18.7 Request accounting, estimates and reconciliation

Maintain distinct measures; do not collapse them into one misleading
"exact remaining quota" number:

- `estimated_units`: expected units based on the configured method-cost
  catalogue.
- `app_recorded_units`: units attributed by this application to
  requests that were dispatched or are confirmed to have reached Google.
- `reserved_units`: currently held internal estimates for active jobs.
- `reconciled_units`: externally reconciled usage entered or imported
  from Google Cloud Console metrics, where available.
- `unattributed_or_adjustment_units`: difference between external
  project-level observations and application-attributed usage.
- `estimated_remaining_units`: a clearly labelled estimate, calculated
  from the configured project limit and the best available usage and
  reservation data. Never present it as an authoritative Google value.

For uncertain failures, record the expected method cost and mark the
actual charge as unknown until reconciliation. Do not silently record
zero units merely because the application did not receive a successful
response.

Provide a manual reconciliation workflow in which an authorised
operator can enter or import a Google Cloud Console usage observation,
its project, quota metric/bucket, reporting window, observation time
and source. Store the adjustment as an immutable reconciliation event;
do not overwrite the raw request ledger. If automated import is added,
use only an officially supported source and keep the manual path.

Every request ledger event should include, where applicable:

- Google Cloud project and quota bucket.
- API method and configured method-cost version.
- Workspace, campaign, campaign-video, conversation/thread and job IDs.
- Request purpose/category and caller service.
- Request timestamp and quota-window identifier.
- Estimated units and reconciled/observed units if known.
- Attempt number, HTTP/API outcome, error category and latency.
- Whether the request reached Google, if determinable.
- Idempotency key and correlation/request ID.
- Reservation ID and reconciliation status.

## 18.8 Quota Guard database model

Implement the following tables or equivalent strongly constrained
entities. All workspace-attributed records must be protected by RLS;
project-level records must be accessible only through authorised
server-side operations and appropriately scoped administrative views.

### `quota_projects`

- `id` (primary key).
- `google_cloud_project_id` (unique identifier; not a secret).
- `display_name`.
- `is_active`.
- `quota_timezone` (default `America/Los_Angeles`).
- `daily_reset_policy` and calculated current-window start/end.
- `configured_daily_budget_units` (internal planning value).
- `last_reconciled_at`.
- `created_at`, `updated_at`.

### `quota_buckets`

- `id`, `quota_project_id`.
- `bucket_key` (for example, default data API bucket or search-list
  bucket).
- `display_name`, `limit_type` (units/day, calls/day or other verified
  limit type).
- `configured_limit`, `effective_from`, `effective_until`.
- `source_url`, `source_checked_at`, `configuration_version`.
- `is_active`, timestamps.

### `quota_method_costs`

- `id`, `quota_project_id` or global configuration scope.
- `api_method`, `quota_bucket_id`.
- `estimated_units_per_request` and optional call-limit accounting.
- `effective_from`, `effective_until`, `source_url`,
  `source_checked_at`, `configuration_version`.
- `is_active`.

### `quota_allocations`

- `id`, `quota_project_id`, optional `workspace_id` and optional
  `campaign_id`.
- `allocation_category` (scan, conversation_monitoring, publishing,
  metadata, emergency_buffer, other).
- `allocated_units`, `priority`, `can_borrow`, `borrow_limit_units`.
- `effective_from`, `effective_until`, `created_by`, timestamps.

### `quota_reservations`

- `id`, `quota_project_id`, `quota_bucket_id`, `workspace_id`,
  optional `campaign_id`, `job_id`.
- `reservation_key` (unique idempotency key).
- `estimated_units`, `consumed_units`, `released_units`.
- `status` (reserved, partially_consumed, consumed, released, expired).
- `expires_at`, `created_at`, `updated_at`.

### `api_quota_usage`

- `id`, `quota_project_id`, `quota_bucket_id`, optional workspace,
  campaign, video, conversation and job references.
- `api_method`, `request_purpose`, `caller_service`.
- `estimated_units`, `observed_units` (nullable),
  `accounting_status` (estimated, dispatched, failed_unknown,
  reconciled, blocked_before_dispatch).
- `request_reached_google` (nullable boolean).
- `http_status`, `error_category`, `latency_ms`, `attempt_number`.
- `idempotency_key`, `reservation_id`, `request_timestamp`,
  `quota_window_start`, `quota_window_end`.
- `method_cost_configuration_version`, timestamps.

### `quota_reconciliation_logs`

- `id`, `quota_project_id`, `quota_bucket_id`.
- `reporting_window_start`, `reporting_window_end`.
- `externally_reported_units` or calls, `app_recorded_units` at
  reconciliation time, `adjustment_units`.
- `source` (manual_console_entry or verified_import),
  `source_reference`, `observed_at`, `entered_by`, `notes`.
- Immutable creation timestamp.

Use foreign keys, indexes, uniqueness constraints, check constraints
and append-only audit behaviour where appropriate. This is a greenfield
application: create the quota schema through the project's initial
migration sequence. Do not search for, assume, or attempt to migrate an
existing quota schema.

## 18.9 Quota Guard service behaviour and control states

Expose a central service interface similar to:

- `estimateRequest(method, context)`.
- `checkAndReserve(method, context, idempotencyKey)`.
- `dispatch(request, reservation)`.
- `recordOutcome(request, responseOrError)`.
- `releaseReservation(reservationId, reason)`.
- `getProjectUsage(projectId, quotaWindow)`.
- `reconcileProjectUsage(projectId, observation)`.
- `pauseWorkload(scope, reason)` and `resumeWorkload(scope)`.

Implement explicit states such as `ALLOW`, `ALLOW_WITH_WARNING`,
`DEFER_UNTIL_RESET`, `PAUSE_JOB`, `BLOCK_REQUEST` and
`ADMIN_ACTION_REQUIRED`. Initial decisions must enforce the project and bucket hard limits,
atomic reservations, per-job caps, concurrency safety and operator
kill switches. Internal allocation, reserve-protection and borrowing
rules are later-stage extensions and must not be prerequisites for the
initial single-project, single-workspace release.

When a quota threshold is reached:

1. Stop dispatching the affected low-priority requests.
2. Pause the affected job at its latest safe checkpoint.
3. Keep other eligible workloads running if their separate bucket and
   project budget permit it.
4. Prioritise active conversations and approved reply workflows only
   within their configured reserves and safety limits.
5. Do not allow high-priority work to bypass the actual project/bucket
   limit.
6. Notify the operator with the affected project, bucket, workload,
   estimated usage, reset time and available recovery actions.
7. Resume eligible queued jobs after the quota window resets or after an
   authorised budget/configuration change.

Add global and scoped controls to pause scanning, pause conversation
polling and pause publishing independently. Provide an emergency
"Pause all YouTube API activity" control. All controls must be enforced
server-side, not only by disabling UI buttons.

## 18.10 Quota Guard user interface

Add a Quota Guard page/control centre showing:

- Google Cloud project identity and active quota window.
- Configured project/bucket limits and last configuration verification.
- Application-recorded usage, internal reservations and estimated
  remaining amount, with explicit labels explaining that the remaining
  figure is an estimate.
- Last external reconciliation timestamp and any unexplained variance.
- Usage by API method and bucket in the initial release. Workload,
campaign and workspace breakdowns can be expanded when those
operational dimensions become useful.
- In the initial release, show the project/bucket budget and active
  reservations; allocation and borrowing panels may be marked as
  planned/disabled until the later-stage capability is implemented.
- Active jobs paused/deferred by quota, their checkpoints and next
  eligible run time.
- Recent quota warnings, blocks, failures and reconciliation events.
- Controls to pause/resume scanning, monitoring and publishing
  independently, plus the emergency global pause.
- Controls for per-job limits and hard-stop thresholds, restricted to
  authorised roles. Internal allocation and borrowing controls are a
  later-stage capability and must not block the initial release.
- A manual reconciliation action with source and reporting-window
  details.

Avoid presenting a single exact-looking "quota remaining" counter
unless it is explicitly labelled as an application estimate. Show
Google Cloud Console as the source for externally reported project
usage.

## 18.11 Relationship to AI and translation usage

YouTube Data API quota, AI provider quota and translation usage are
separate accounting systems. Do not combine them into one quota number.

- YouTube Data API usage is tracked by `QuotaGuard` and Google Cloud
  project/bucket.
- AI usage is tracked by `AIOrchestrator` and provider/model, including
  requests, tokens where provided, errors and free-tier limits.
- Translation usage is tracked independently by the translation
  subsystem, even if it uses an AI provider.

Each subsystem must have its own hard-stop controls and free-only
policy. An AI or translation quota failure must not consume or disable
YouTube quota controls, and a YouTube quota pause must not be reported
as an AI provider failure.

## 18.12 Official documentation verification

Before implementation is considered production-ready, verify current
method costs, project quota limits, bucket configuration, reset timing
and API requirements against the official sources and the actual Google
Cloud project. At minimum consult:

- YouTube Data API quota calculator and quota documentation:
  https://developers.google.com/youtube/v3/determine_quota_cost
- YouTube Data API `comments.insert` method reference:
  https://developers.google.com/youtube/v3/docs/comments/insert
- YouTube Data API overview and quota guidance:
  https://developers.google.com/youtube/v3/getting-started

Do not treat the initial values in this specification as a substitute
for that verification. Record the date, source and configuration
version used at deployment.

------------------------------------------------------------------------

# 19. Security and multi-user readiness

Even if the first version is used by one operator, implement
workspace-level isolation from day one.

1.  Every business record must include `workspace_id` directly or
    through a parent relationship.
2.  Enable Supabase Row Level Security on every exposed table.
3.  Write policies so users can only access workspaces where they are
    members.
4.  Never rely only on frontend route guards.
5.  Keep service-role operations server-side.
6.  Validate workspace membership inside Edge Functions.
7.  Encrypt OAuth refresh tokens.
8.  Keep API keys in server-side secrets.
9.  Validate and sanitise all user input.
10. Protect against XSS when displaying comment text; render plain text
    safely.
11. Apply rate limits to user-triggered scans and publishing.
12. Use audit logs for important actions.
13. Do not log access tokens, refresh tokens, API keys or sensitive
    payloads.
14. Add tests for cross-workspace access denial.
15. Use least-privilege roles and scopes.

------------------------------------------------------------------------

# 20. Error states and recovery

The UI must explain failures in actionable language.

Examples: - `Comments are disabled for this video.` -
`This video could not be found or is unavailable.` -
`YouTube authorisation expired. Reconnect your account to publish replies.` -
`YouTube API quota reached. Scanning is paused and can resume later.` -
`AI quota exhausted. Manual Mode is active.` -
`Translation is temporarily unavailable. Original text is still available.` -
`Reply publication status is uncertain. Checking YouTube before retrying to prevent a duplicate.` -
`This commenter’s channel ID was not returned. Their identity could not be safely deduplicated.`

Every failed job must have: - Error category. - Human-readable
message. - Retryable flag. - Last attempt. - Retry count. - Related
campaign/comment/person. - Recovery action.

Do not display raw provider stack traces or secrets to the user.

------------------------------------------------------------------------

# 21. Development phases and implementation order

Build in vertical slices. Do not build every screen with mock data and
postpone backend logic.

### Required execution order

The phase numbers identify feature groups; they do not require the
numeric sequence to be followed rigidly. The mandatory implementation
sequence for the first usable release is:

1. Phase 0: Greenfield project setup and technical foundation.
2. Phase 1: Workspace data model and authentication.
3. Phase 2a: YouTube OAuth, central API gateway and quota ledger.
4. Phase 2b: Comment scanning, reservations, hard stops and the first
   operational Quota Guard page.
5. Phase 3: People, comments and campaigns.
6. Phase 4: Keyword management and Manual Mode.
7. Phase 5: YouTube reply publishing.
8. Phase 8: Conversation monitoring and inbox.
9. Phase 6: AI Mode and provider controls.
10. Phase 7: Independent translation.
11. The relevant Phase 9 analytics, notifications and retention work,
    followed by Phase 10 production hardening.

This order deliberately delivers the reliable core workflow first:
connect YouTube, discover and store comments, match keywords, review
potential engagements, publish a first reply, and detect/respond to
subsequent comments. AI Mode and Translation remain required product
features; they are scheduled after the core loop, not removed or
optional.

The following are foundational and must not be deferred to a late
analytics phase: Quota Guard request gateway and accounting (Section
18), the basic daily YouTube data-retention/refresh job (Section 17),
OAuth verification and secure token handling, workspace RLS, and audit
logging for consequential operations. Create the complete planned
schema from the beginning, including AI and translation tables, so
later phases can activate those services without redesigning the data
model. It is acceptable for later-phase UI and processing to remain
inactive until their implementation phase, but not to omit their
schema or security design.

## Phase 0 --- Greenfield project setup and technical foundation

1. Create the new Git repository and initialise the React + TypeScript + Vite application.
2. Configure linting, formatting, type-checking, build scripts and a test framework.
3. Establish the agreed folder structure for pages, components, features, hooks, services, shared types, validation schemas and utilities.
4. Create the Supabase project and configure local/development environments.
5. Configure Supabase Auth, database access, server-side functions and secret management.
6. Create `.env.example` and `.gitignore`; ensure real credentials cannot be committed or exposed to the browser.
7. Create the initial database migration framework and establish a migration naming/versioning convention.
8. Create the application shell, routing, responsive layout, navigation and foundational design tokens/components.
9. Add a README with exact setup, run, test, migration and deployment instructions.
10. Produce a concise architecture diagram and implementation checklist based on this specification.
11. Verify that a clean clone can be installed, configured with the required secrets, started locally, tested and built successfully.

**Exit criteria:** a functioning, documented greenfield application foundation exists; authentication and workspace isolation are implemented and tested before feature development proceeds.

## Phase 1 --- Workspace data model and authentication

1. Implement Supabase Auth sign-up, sign-in, sign-out, session refresh and password recovery flows.
2. Create the workspace and workspace-membership schema, including the initial single-operator workspace experience.
3. Add roles and membership checks in server-side operations.
4. Enable RLS on all workspace-owned tables and add policies before exposing data access to the frontend.
5. Add initial user settings persistence.
6. Test that an authenticated user can access only records belonging to their workspace.
7. Add clear authentication loading, empty, validation and error states.

**Exit criteria:** a new user can authenticate, enter their workspace and access only authorised workspace data; RLS tests pass.

## Phase 2a --- YouTube OAuth, central API gateway and quota ledger

Keep this phase deliberately narrow: implement secure YouTube OAuth,
the central API gateway and the append-only quota request ledger, with
basic project/bucket hard stops and server-side pause controls. Do not
implement comment scanning, quota reservations or the Quota Guard
dashboard in this sub-phase.

1. Implement Google OAuth and verify the current required scopes and
   consent configuration against official documentation.
2. Store encrypted refresh tokens server-side and implement safe token
   refresh/revocation handling.
3. Display connected channel identity.
4. Configure the one Google Cloud project used by the initial
   deployment and create its applicable quota bucket records. Keep
   multi-project support in the schema, but do not build project
   administration or switching UI.
5. Implement the central `YouTubeApiGateway`/`QuotaGuard` request path.
6. Implement the versioned method-cost catalogue and append-only API
   request ledger, including attempts, method, bucket, estimated cost,
   dispatch outcome, response/error, timestamps and correlation IDs.
7. Implement project/bucket usage calculations, quota-window handling,
   external reconciliation records and immutable manual adjustments.
8. Enforce basic project/bucket hard stops and server-side pause
   controls before dispatch. A blocked-before-dispatch request must be
   distinguished from a request that reached Google.
9. Verify actual Google Cloud project quotas and current official method
   costs; record the source and verification date.
10. Add automated tests proving that all YouTube requests must use the
    gateway and that ledger events cannot be silently omitted.

**Exit criteria:** YouTube OAuth is secure; a minimal authorised API
request can pass through the gateway; every dispatched attempt is
recorded; basic project/bucket hard stops and pause controls are
enforced server-side; reconciliation can record external observations
without rewriting the ledger; and no feature service can bypass the
gateway. Scanning, reservations and the operational page are explicitly
left to Phase 2b.

## Phase 2b --- Comment scanning, reservations and Quota Guard page

Build on the completed Phase 2a OAuth, gateway and ledger. This phase
introduces comment scanning, atomic reservations and the first
operational Quota Guard page.

1. Implement the video URL parser and validate supported URL formats.
2. Fetch video metadata through the central gateway.
3. Implement atomic, idempotent quota reservations for scan jobs and
   individual paginated requests. Reservations must prevent concurrent
   jobs from oversubscribing the same estimated project/bucket budget.
4. Implement `commentThreads.list` pagination through Quota Guard.
5. Implement full reply retrieval with `comments.list` where needed,
   also through Quota Guard.
6. Add quota-aware error classification, durable page checkpoints and
   safe pause/resume behaviour.
7. Enforce per-job caps and project/bucket hard stops. Release or
   reconcile reservations after each request and when jobs finish,
   fail, expire or are cancelled.
8. Build the first operational Quota Guard page showing project/bucket
   usage estimates, ledger activity, active reservations, reconciliation
   timestamp/variance, warnings and pause/resume controls.
9. Include independent server-side controls to pause scanning,
   conversation monitoring and publishing, plus emergency pause-all.
   Publishing controls can be wired to the publishing service when that
   phase is implemented.
10. Verify pagination, reservation concurrency, hard-stop, checkpoint
    recovery and reconciliation behaviour with automated tests.

**Exit criteria:** user can scan a test video with comments stored
without duplicates; every request is accounted for; reservations prevent
overspending; quota limits pause work safely; scanning resumes from its
checkpoint; the Quota Guard page accurately labels remaining usage as
an estimate; and tests prove no service can bypass the gateway.

## Phase 3 --- People, comments and campaigns

1.  Create campaign tables and screens.
2.  Create central People table.
3.  Create Comments table.
4.  Add channel-ID-based upsert.
5.  Add campaign-person and campaign-comment relationships.
6.  Add duplicate detection.
7.  Add People profile and campaign history views.

**Exit criteria:** the same channel discovered in multiple
videos/campaigns resolves to one Person record and multiple campaign
memberships.

## Phase 4 --- Keyword management and Manual Mode

1.  Build keyword profiles.
2.  Add language-specific keywords and phrase matching.
3.  Add exclusions and variants.
4.  Add matching explanations.
5.  Build configurable scoring engine.
6.  Build threshold setting.
7.  Populate Potential Engagements in Manual Mode.

**Exit criteria:** no AI key is required for scanning, matching, scoring
and manual review.

## Phase 5 --- YouTube reply publishing

1.  Implement secure `comments.insert`.
2.  Add manual reply composer.
3.  Add reply approval mode.
4.  Add automatic publishing only after explicit configuration.
5.  Add idempotency and reconciliation.
6.  Save published comment IDs.
7.  Add global pause and rate limits.

**Exit criteria:** operator can manually publish one reply, and retrying
the same job does not create duplicates.

## Phase 6 --- AI Mode and provider controls

1.  Implement AI provider abstraction.
2.  Add Gemini provider.
3.  Add Groq provider.
4.  Add structured relevance evaluation.
5.  Add first-reply generation.
6.  Add usage tracking.
7.  Add quota/error classification.
8.  Add optional automatic Manual Mode fallback.
9.  Add hard \$0 controls and global AI pause.

**Exit criteria:** AI Mode and Manual Mode use the same ingestion
pipeline; exhausting AI quota does not stop scanning or manual
engagement.

## Phase 7 --- Independent translation

1.  Add translation settings.
2.  Add language detection.
3.  Add translation provider abstraction.
4.  Add incoming comment translation.
5.  Add outgoing reply preview translation.
6.  Add translation usage tracking.
7.  Add independent disable/failure states.

**Exit criteria:** all combinations of AI Mode ON/OFF and Translation
ON/OFF work independently.

## Phase 8 --- Conversation monitoring and inbox

1.  Save every operator reply and its parent/thread relationship.
2.  Build scheduled polling jobs.
3.  Fetch all replies for tracked threads as needed.
4.  Detect new replies by unique comment ID.
5.  Ignore the operator's own messages for activation.
6.  Activate conversation on first response from the other person.
7.  Create in-app notification.
8.  Build WhatsApp-style timeline.
9.  Build conversation composer.
10. Add translation preview and manual publishing.
11. Add unread state and conversation filters.

**Exit criteria:** a new reply by the commenter activates exactly one
conversation and creates exactly one notification.

## Phase 9 --- Analytics, notifications and retention compliance

1.  Build campaign analytics.
2.  Build dashboard metrics.
3.  Add browser push notifications as optional.
4.  Implement daily YouTube data refresh/retention job.
5.  Implement deletion workflow.
6.  Add audit log.
7.  Add monitoring and alerting.

**Exit criteria:** metrics match database records; retention jobs and
deletion workflows are tested.

## Phase 10 --- Production hardening

1.  Test RLS.
2.  Test OAuth expiry/revocation.
3.  Test API quota exhaustion.
4.  Test provider outages.
5.  Test duplicate scans.
6.  Test publishing timeout reconciliation.
7.  Test deleted/disabled comments.
8.  Test multilingual comments.
9.  Test mobile and desktop layouts.
10. Review current YouTube API policies, OAuth verification requirements
    and provider free-tier terms.
11. Run security review and backup/restore test.

------------------------------------------------------------------------

# 22. Acceptance test scenarios

Do not mark the application complete until these scenarios pass.

### A. Duplicate person

-   Scan Video A; Person with channel ID X is discovered.
-   Scan Video B; same channel ID X comments again.
-   Expected: one Person record, two comments, two campaign associations
    where applicable.

### B. Channel name changes

-   Existing Person's channel title changes.
-   Next successful profile refresh returns new title.
-   Expected: update title, preserve same Person ID and all history.

### C. Missing channel ID

-   A comment has no usable author channel ID.
-   Expected: do not merge using display name; mark identity unresolved.

### D. English and Spanish keywords

-   Profile contains English and Spanish phrases.
-   Spanish comment matches Spanish phrase.
-   English comment matches English phrase.
-   Expected: both are processed, independent of campaign interface
    language.

### E. One keyword is enough

-   Comment matches one active positive keyword.
-   Expected: it proceeds to Manual scoring or AI evaluation; do not
    require multiple keyword matches.

### F. Negative keyword context

-   Comment says "How do I avoid investment scams?"
-   Expected: negative term does not automatically reject it;
    context/rules determine score or AI relevance.

### G. Manual Mode

-   AI Mode OFF.
-   Comment matches a keyword and passes threshold.
-   Expected: appears in Potential Engagements with numeric score and
    explanation; no AI call and no automatic reply.

### H. AI Mode

-   AI Mode ON.
-   Relevant comment is classified Relevant.
-   Expected: reply draft generated; publishing follows selected
    approval/automatic/manual setting.
-   Irrelevant comment receives no reply.

### I. AI quota exhaustion

-   Gemini and Groq are unavailable/exhausted.
-   Automatic fallback enabled.
-   Expected: warning appears, Manual Mode takes over for new comments,
    scans continue, no paid API is called.

### J. Translation independence

Test all four combinations: - AI ON / Translation ON. - AI ON /
Translation OFF. - AI OFF / Translation ON. - AI OFF / Translation OFF.
Expected: each combination behaves according to its own setting.

### K. First reply does not activate conversation

-   Operator publishes first reply.
-   Expected: person remains in Potential Engagements / awaiting
    response; no active conversation inbox item yet.

### L. Person responds

-   Commenter posts a reply to operator's published reply.
-   Monitor detects it.
-   Expected: one conversation activates, one message is added, one
    notification is created.

### M. Duplicate polling

-   Same reply is returned by two polling runs.
-   Expected: one message and one notification only.

### N. Chat-like timeline

-   Person reply and operator reply are retrieved.
-   Expected: chronological bubble UI with author attribution and
    AI/manual labels.

### O. Reply publishing timeout

-   YouTube accepts a reply but the client times out before receiving
    confirmation.
-   Expected: reconcile against YouTube before retry; do not blindly
    publish a duplicate.

### P. Data retention

-   YouTube-derived data approaches its applicable retention deadline.
-   Expected: scheduled refresh or policy-compliant deletion occurs and
    is logged.

### Q. Continuous campaign monitoring

- Create a continuous campaign with five videos and a one-hour interval.
- Start it.
- Expected: initial scan jobs are created for all five videos, queued
  and staggered; each video has independent status/checkpoint fields.
  After the initial scan cycle, recurring jobs are scheduled for all
  active videos using the campaign interval.

### R. One-time scan mode

- Create a campaign in `ONE_TIME` mode and scan its videos.
- Expected: initial jobs run and complete/partially complete; no future
  recurring jobs or next-scan timestamps are scheduled.

### S. Different campaign schedules

- Campaign A has five videos and a one-hour interval. Campaign B has
  three videos and a three-hour interval.
- Expected: each campaign follows its own interval; no global schedule
  accidentally overwrites either configuration.

### T. Pause, resume and stop

- Pause a campaign while jobs are queued and one video is in progress.
- Expected: no new scheduled jobs start; safe checkpoint is retained;
  all discovered data remains intact. Resume continues safely without
  duplicate ingestion. Stop disables future recurring jobs and retains
  history.

### U. Scan Now and overlapping jobs

- Trigger `Scan Now` while a scheduled scan is due or already running.
- Expected: the system coalesces or safely queues the request; no two
  workers scan the same campaign-video pair concurrently.

### V. Partial video failure

- One video in a five-video campaign returns a permanent error while
  the other four are available.
- Expected: the four available videos continue; the failed video shows
  its own error; campaign status reports partial failure/attention
  without hiding successful work.

### W. Recurring scan deduplication

- Run an initial scan and then multiple recurring scans that return
  overlapping pages and known comments.
- Expected: no duplicate comments, people, campaign associations,
  Potential Engagements, first-reply jobs or notifications. Only newly
  observed comments enter the new-comment processing path.

### X. Scheduler outage and checkpoint recovery

- Stop workers during a paginated scan, then restart them after the job
  lease expires.
- Expected: the job is recovered from its durable checkpoint, with no
  lost pages or duplicate records. Catch-up work is paced rather than
  dispatched as a burst.

### Y. Workspace isolation

-   User A attempts to query User B's records.
-   Expected: database RLS denies access even if the frontend is
    bypassed.

------------------------------------------------------------------------

## Quota Guard acceptance tests

1. All YouTube API methods are called through the central gateway; a
   direct/bypass call from a feature service is prevented by architecture
   and test enforcement.
2. Initial release records all YouTube API usage against the single
   configured Google Cloud project and the correct quota bucket.
3. Later-stage multi-workspace tests must prove that workspaces sharing
   one Cloud project cannot independently spend the same project-level
   remaining budget; this is not a first-release UI or rollout
   requirement.
4. `search.list` is configured as 1 unit per request with its separate
   call-count bucket where that limit applies; it is not configured as
   100 units per request.
5. Every pagination page is independently checked and accounted for.
6. A scan pauses before a page request when the configured job/project
   budget would be exceeded, preserves its page token and resumes safely.
7. Concurrent jobs cannot oversubscribe the same estimated remaining
   quota because reservations are atomic and idempotent.
8. An API request that reaches Google and returns an error is not
   automatically recorded as zero quota usage.
9. A request blocked before dispatch is distinguished from a request
   dispatched to Google.
10. Quota reset windows use `America/Los_Angeles` and handle daylight
    saving transitions correctly.
11. Initial release enforces project/bucket limits, reservations and
    hard stops without requiring internal workload allocations. Any
    later allocation or borrowing feature must remain distinct from
    Google-provided quota limits and cannot bypass project hard limits.
12. Manual reconciliation records an immutable adjustment and does not
    overwrite the request ledger.
13. The UI labels remaining quota as an estimate and displays the last
    reconciliation timestamp and unexplained variance.
14. AI and translation quota exhaustion does not alter YouTube quota
    accounting, and vice versa.
15. Pause scanning, pause monitoring, pause publishing and emergency
    pause-all controls are enforced server-side.

------------------------------------------------------------------------

# 23. Implementation rules for the coding IDE

1.  Treat this as a greenfield project with no existing codebase. Create the repository and all application infrastructure from scratch; do not perform a fictitious repository audit.
2.  Before each phase, list the files, folders, services, migrations and database changes to be created or modified.
3.  Implement one phase at a time.
4.  Write database migrations, constraints and RLS policies before
    building UI that depends on them.
5.  Use real database-backed functionality. Do not leave mock arrays or
    fake counters in production screens.
6.  Use typed API contracts and runtime validation for external API
    responses.
7.  Keep YouTube, AI and translation integrations behind backend service
    modules.
8.  Keep secrets out of frontend bundles and logs.
9.  Use idempotent jobs and unique constraints for all ingestion,
    notifications and publishing workflows.
10. Add loading, empty, success, partial-success and error states to
    every screen.
11. Add tests alongside each service, not only at the end.
12. Do not invent API capabilities. If a requested field or event is not
    available from the official API, document the limitation and
    implement a safe alternative.
13. Do not use display names as unique identifiers.
14. Do not merge separate YouTube threads into one conversation simply
    because the author is the same Person.
15. Do not activate Conversations before the person replies.
16. Do not couple Translation to AI Mode.
17. Do not let AI quota failure stop non-AI processing.
18. Do not introduce Hot/Warm/Cold or A/B/C lead tiers.
19. Do not silently publish AI-generated replies until the operator
    explicitly enables automatic publishing.
20. Do not call paid APIs under any circumstance.
21. Do not claim permanent storage of YouTube API data without
    implementing current policy-compliant refresh/deletion.
22. When uncertain about API behaviour, consult the current official
    documentation and report the uncertainty rather than guessing.
23. Keep the README and architecture documentation updated as the project evolves.
24. After each phase, report:
    -   What was implemented.
    -   Files changed.
    -   Database migrations applied.
    -   Environment variables required (names only, never values).
    -   Tests run and results.
    -   Known limitations.
    -   Next phase.

------------------------------------------------------------------------

# 24. Definition of done

The first usable release is complete when the operator can:

1.  Sign in and connect a YouTube account.
2.  Create a campaign and submit YouTube video links.
3.  Scan public video comments through the official API.
4.  Store and deduplicate people using YouTube channel IDs.
5.  Maintain reusable multilingual keyword profiles.
6.  Run AI Mode or Manual Mode.
7.  See relevant comments in campaign-specific Potential Engagements.
8.  Publish a first reply manually, with approval, or automatically when
    explicitly enabled.
9.  Keep People, Potential Engagements and Conversations separate.
10. Detect a person's response through scheduled polling.
11. Receive an in-app notification.
12. Open a WhatsApp-style conversation timeline.
13. Reply manually from the conversation interface.
14. Translate independently when enabled and available.
15. Track AI and translation usage without paid fallback.
16. View campaign analytics.
17. Refresh/delete YouTube-derived data according to applicable policy.
18. Support one-time and continuous campaign scan modes with independent
    campaign intervals, per-video checkpoints, durable scheduling,
    pause/resume/stop and Scan Now controls.
19. Pass the acceptance tests and workspace-isolation tests.
20. Route every YouTube API request through Quota Guard, with
    project-level/bucket-aware accounting, reservations, safe checkpoint
    pauses, reconciliation and an explicit estimated-usage display.

**Final product principle:** Build one reliable shared discovery
pipeline, then keep keyword matching, AI evaluation, Manual scoring,
translation, publishing, People records and conversation monitoring as
independent but connected services. This is what will let the
application grow without making one feature dependent on another.

## Phase 6 implementation amendment

The [Phase 6 rollout](PHASE6.md) governs workspace AI behavior. Only enabled positive matches with no hard exclusion reach AI. A low deterministic score never vetoes AI. Operators supply multilingual keywords and the original public text is evaluated in its language. Valid classifications are RELEVANT and NOT_RELEVANT with a concise observable explanation. Errors are separate operational states. AI makes no sales predictions. Initial replies alone support AI suggestions. Automatic dispatch remains disabled pending safety acceptance.


## Phase 9 operations (2026-12-25)

The authoritative operational stop uses the existing workspace publishing pause. Consent withdrawal and source loss override dispatch. Refresh success alone can advance expiry. Private acquisition controls remain in force pending policy clarification. See the [operating guide and compliance evidence register](PHASE9.md).


## Phase 10 engineering (2026-12-28)

Protected routes load on demand. Retention rotates workspace service order. Global translation caps supplement workspace allowances. The policy review leaves qualification restricted. No product substitution is approved. See the [Phase 10 report](PHASE10.md).
