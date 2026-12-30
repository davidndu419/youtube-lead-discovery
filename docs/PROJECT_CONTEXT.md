# Project Context

## Purpose

This project is a greenfield, desktop-first and mobile-usable YouTube Lead Discovery and Engagement CRM. It discovers potentially relevant people from public YouTube video comments, deduplicates them by YouTube channel ID within a workspace, qualifies comments through either deterministic Manual Mode or AI Mode, supports controlled public YouTube replies, and activates a conversation only after the other person responds.

The first deployment has one operator, one workspace, one connected YouTube channel and one Google Cloud project. The data model and authorization boundary remain multi-user and multi-workspace ready. Multi-project quota administration, workload allocation management and quota borrowing are deliberately outside the initial release.

The authoritative product source is `docs/technical-specification.md`. If implementation and this planning set differ, the technical specification wins until the documents are deliberately reconciled.

## Current delivery status

Phase 3 campaign management is deployed to the Vercel DEV alias and Supabase project `kpiiaivxihdnmalrevxn`. Hosted acceptance passed on December 17, 2026.

The December 16 Phase 3 brief authorizes campaign and video management. Campaign list, draft creation, video validation, lifecycle controls and operational scan reporting use the Phase 2b queue and worker. Global Quota Guard controls apply independently of campaign lifecycle. Comments remain infrastructure data. The acceptance and deployment record is in `TESTING_LOG.md`.

Phase 1 provides application authentication, tenant bootstrap, protected routes, settings, audit, and workspace isolation. Phase 2a adds the read-only YouTube connection, central gateway, quota ledger and reconciliation. The controlled Google connection requires an authorized test account and the configured Cloud DEV Google project.

The approved cloud-first adjustment makes Supabase Cloud DEV project `youtube lead discovery` the authoritative development/integration backend. Docker, Podman, local PostgreSQL and a local Supabase runtime are not prerequisites. All Phase 1 migrations are applied through the explicit-target wrapper, generated types are current, and isolated two-workspace adversarial tests pass. See `TESTING_LOG.md` for the target evidence and known hosted Auth-email limitation.

## Approved architecture baseline

The architecture approval of 2026-11-19 resolves the initial review gates:

- Use a React/Vite modular monolith backed by Supabase PostgreSQL, Supabase Auth, Edge Functions and PostgreSQL-backed durable jobs.
- Use the additional persistence entities in `DATABASE_SCHEMA.md`, including Potential Engagements, monitored threads/jobs, translation records/cache and notification-delivery records.
- Keep keyword-profile and Manual Mode rule-set versions immutable so historical decisions remain reproducible.
- Use progressive Google OAuth consent and require explicit scope elevation before reply publishing.
- Activate a conversation only for a newly observed, unprocessed reply from the tracked Person in the same top-level thread, published after the confirmed first reply and not authored by the connected operator. Do not require its `parentId` to equal the application's reply ID.
- Classify every YouTube-derived field for refresh, deletion, redaction or permitted derived retention before production.
- Initial deployment remains one primary operator, one workspace, one connected YouTube account and one Google Cloud project. Multi-project administration, quota borrowing and workload-allocation management are not initial-release features.

## Primary operator workflow

1. Sign in and enter the operator's workspace.
2. Connect and verify the YouTube channel through server-side Google OAuth.
3. Configure reusable multilingual keyword profiles and Manual Mode rules.
4. Create a campaign, add valid YouTube video URLs, choose one-time or continuous scanning, processing mode, publishing mode, budgets and schedule.
5. Explicitly start the campaign. Durable workers scan every campaign video through Quota Guard.
6. Store comments idempotently, resolve authors to central Person records by `(workspace_id, youtube_channel_id)`, match keywords, then qualify with Manual Mode or AI Mode.
7. Review qualified campaign comments in Potential Engagements and publish a first reply manually, by approval, or automatically only when AI and explicit automatic-publishing controls permit it.
8. Poll the tracked top-level YouTube thread through Quota Guard. The first newly observed response from the tracked Person after the confirmed first reply activates one conversation and one notification; arbitrary nested reply linkage is not required.
9. Continue the exchange through the chat-like YouTube-thread timeline, retaining accurate publication states and original-language text.
10. Monitor campaign results, quota estimates, integration health, notifications and retention/compliance work.

## Product modules and pages

| Navigation item       | Responsibility                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| Dashboard             | Database-derived operational and engagement metrics with explicit periods and rate denominators.       |
| Lead Discovery        | Campaign setup, URL validation, processing/publishing selection, scan budgets and explicit start.      |
| Campaigns             | Campaign/video state, independent schedules, scan history, partial failures, checkpoints and controls. |
| Potential Engagements | Campaign-scoped qualified comments awaiting or recording first-reply action; not an inbox.             |
| People                | Workspace-wide canonical YouTube identities and cross-campaign engagement history.                     |
| Conversations         | Thread-scoped timelines activated only by a response from the other person.                            |
| Notifications         | In-app events, unread state, deep links, preferences and optional browser-push delivery.               |
| Keyword Management    | Versioned multilingual profiles, variants, exclusions, weights and match explanations.                 |
| AI Control Centre     | Free-only provider health, selection, usage, fallback state and hard pause.                            |
| Translation Settings  | Independent provider, display language, usage, automatic/on-demand behavior and pause state.           |
| YouTube Connection    | OAuth connect, channel verification, reauthorization and policy-aware disconnect.                      |
| Quota Guard           | Project/bucket estimates, ledger, reservations, reconciliation, warnings and server-enforced controls. |
| Settings              | Workspace defaults, publishing safeguards, notification preferences and user/workspace settings.       |

## Core domain distinctions

- A Person is canonical only by YouTube channel ID within a workspace. Display names and handles are mutable and never identity keys.
- A campaign membership is separate from a Person. One Person may belong to many campaigns.
- A comment is globally unique in a workspace by YouTube comment ID; campaign processing belongs in a campaign-comment association.
- A Potential Engagement is a campaign qualification/review workflow. A Conversation is a YouTube thread timeline activated by a later response.
- Separate YouTube threads must never be merged merely because they involve the same Person.
- AI qualification, Manual Mode, translation, YouTube quota and publishing controls are independent subsystems.
- Original source text is preserved. Translation is an additional representation.
- Every YouTube request, including retries and reconciliation reads, passes through the central gateway.

## Roles and isolation

The roles are `owner`, `admin` and `member`. The initial account bootstraps one workspace and one owner. Public self-enrollment into an existing workspace is not allowed. Future invitations may be added without changing the ownership model.

PostgreSQL Row Level Security is the primary data boundary. Every exposed business row carries `workspace_id` directly or has an unambiguous parent chain to it. Edge Functions re-check membership and role for privileged actions. Project-level quota configuration, encrypted credentials and service-only tables are not browser-queryable.

Suggested initial capabilities:

| Capability                                 | Owner |    Admin     |    Member    |
| ------------------------------------------ | :---: | :----------: | :----------: |
| Read workspace data                        |  Yes  |     Yes      |     Yes      |
| Manage campaigns/keywords                  |  Yes  |     Yes      | Configurable |
| Publish replies                            |  Yes  |     Yes      | Configurable |
| Reconcile quota/change hard stops          |  Yes  |     Yes      |      No      |
| Connect/disconnect YouTube                 |  Yes  | Configurable |      No      |
| Manage members/roles/delete workspace data |  Yes  |      No      |      No      |

## Non-negotiable operating rules

- Quota Guard exists before scanning and cannot be bypassed.
- No paid AI, translation fallback, automatic credit purchase or provider upgrade is permitted.
- Automatic publication is opt-in, requires AI Mode, valid OAuth and all safety controls, and begins disabled.
- A timeout after publication is reconciled before any retry.
- One-time campaigns never receive recurring work. Continuous campaigns own independent intervals and per-video state.
- A failed video does not block other campaign videos; partial success remains visible.
- Pausing or stopping preserves records, history and checkpoints.
- Polling is scheduled and quota-aware; the product never promises instant YouTube reply detection.
- YouTube-derived data is refreshed or deleted according to current policy; internal facts must not be used to evade retention rules.
- No browser scraping substitutes for the official YouTube Data API.

## Success definition

The first usable release completes the entire loop: authenticate, connect YouTube, create and scan a campaign, deduplicate People, qualify with Manual or AI Mode, review Potential Engagements, safely publish a first reply, detect a response, notify the operator, open the correct conversation, reply again, optionally translate, view truthful analytics, and comply with quota and retention requirements.

## Documentation governance

- `PROJECT_CONTEXT.md`: stable product boundaries, workflows and invariants. Update only when product scope or core rules change.
- `IMPLEMENTATION_ROADMAP.md`: ordered delivery plan, gates and phase acceptance. Update before a phase starts and after scope-approved changes.
- `DATABASE_SCHEMA.md`: canonical logical schema, constraints, RLS and migration ownership. Update in the same change as every migration.
- `API_ARCHITECTURE.md`: component boundaries, contracts, external integrations and background processing. Update with every contract or service-boundary change.
- `CHANGELOG.md`: dated, user-visible and architecture-significant changes. Update in every completed feature change.
- `TESTING_LOG.md`: commands, environment, results, failures, evidence and unresolved gaps. Append after every validation run; do not rewrite failed history.
- `ARCHITECTURE_REVIEW.md`: decisions, risks, ambiguities and recommended resolutions. Close concerns by recording the accepted resolution, not deleting the original concern.

## 2026-12-18 Phase 5 scope

The approved Phase 5 brief delivers People and Potential Engagement review. It supersedes the older phase numbering for this delivery. Publishing, AI, translation, monitoring and notifications require separate authorization. The Phase 5 release uses the existing Cloud DEV project and frontend alias.

## Phase 8 public conversations

Manual outreach starts with a reviewed, currently relevant candidate and a resolved channel identity. The workspace owner manages Google consent. Owners and admins can submit replies, and workspace members can read conversations and their own notifications. First publication records engagement and starts monitoring. Activation requires a later public reply by the tracked channel, distinct from the operator, under the same top-level comment. Each provider reply ID contributes at most one inbound message per conversation.

## Revised sequence ? December 24, 2026

Phase 6 AI Mode precedes Phase 7 translation, Phase 9 remaining controls, retention and compliance, Phase 10 hardening and release preparation, Phase 11 comprehensive usability redesign and Phase 12 end-to-end acceptance. Finish development and redesign before manual acceptance. Phase 8 implementation stands with controlled publishing and activation still pending. Maintain cloud, GitHub and Vercel parity each phase. See [Phase 6 controls and the deferred acceptance register](PHASE6.md).

## Phase 7 ? Independent translation

Translation settings and reviewed drafts are independent of AI Mode. The Phase 12 register retains live provider, privacy, cost and publication acceptance. Phase 9 awaits approval. See [Phase 7](PHASE7.md).

## Phase 9 operations (2026-12-25)

Development uses a shared cloud backend. The scheduler is active. Preserve the private acquisition hold, cost controls and immutable evidence. Live acceptance remains in Phase 12. See the [operating guide and compliance evidence register](PHASE9.md).

## Phase 10 engineering (2026-12-28)

Shared project kpiiaivxihdnmalrevxn has 28 migrations. CI account restriction, recovery evidence, data policy and external authorization remain open. See the [Phase 10 report](PHASE10.md).

## Phase 11 operator experience (2026-12-30)

The operator interface now uses Overview, campaign setup, stored comment review and public conversation threads. Existing URLs and backend controls are preserved.

See the [redesign report and pending acceptance checklist](PHASE11.md) and [design system](DESIGN_SYSTEM.md). Technical deployment does not authorize production release.
