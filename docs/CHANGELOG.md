# Changelog

This file records user-visible behavior, architecture decisions, schema changes, security/policy changes and operational changes. Add entries under `Unreleased` while work is in progress, then move them to a dated release section. Use `Added`, `Changed`, `Fixed`, `Security`, `Deprecated` and `Removed` headings where applicable. Link migrations and architecture decisions; never include secret values.

## 2026-12-17 — Campaign keyword profiles and Manual Mode

- Workspace owners and admins can create multilingual keyword profiles, edit drafts, activate immutable versions, and archive profiles. Members can inspect their workspace's configuration.
- Campaign detail supports version assignment, stored-comment reprocessing, counts and filtered review with explanations. The scan worker evaluates newly associated comments through its existing database transaction.
- Migration `20261217120000_phase4_relevance.sql` adds version-linked evaluation history, audit events and source-linked retention. The migration recovers older campaign associations where page-save evidence survives.

## Unreleased

### Added

- Campaign list, draft creation, detail, editing, validated video attachment and deactivation. Owners and admins can start, pause, resume, stop and request an immediate scan. Members can read their workspace’s results.
- Durable campaign scheduling, independent per-video results and campaign audit events in `20261216120000_phase3_campaigns.sql`. The existing minute dispatcher, quota accounting and scan worker process campaign jobs.

- Phase 2b quota-aware YouTube scanning engine (`20261213120000_phase2b_scan_engine.sql`, `20261213121000_phase2b_scan_diagnostics.sql`): atomic quota reservations, 90-second durable job leases with expiry/reclaim, per-page checkpoints, `pg_cron`/`pg_net` single-use ticket recovery, idempotent comment deduplication, and `phase2b-v1` field-level `retention_policies`.
- Operational `/quota-guard` control center (`QuotaGuardPage.tsx`) displaying active project, `General`/`Search`/`Video upload` buckets with app-measured usage, active reservations, estimated remaining capacity, Pacific reset, reconciliation status, all four server-enforced pause controls, DEV scan trigger/cancellation, recent scan jobs, reservations, API usage, and blocked/deferred requests.
- `YouTubeApiGateway.video` and `YouTubeApiGateway.page` supporting `videos.list`, `commentThreads.list`, and `comments.list` public reads via server-only `YOUTUBE_DATA_API_KEY` while preserving `YouTubeApiGateway` as the sole YouTube transport and keeping OAuth consent strictly `youtube.readonly`.
- Cloud DEV Phase 2b integration suite (`tests/integration/phase2b.sql`), concurrent reservation race test (`scripts/phase2b-reservation-race.mjs`), hosted Vercel Quota Guard suite (`scripts/phase2b-hosted-guard.mjs`), and bounded live DEV verification (`scripts/phase2b-live-dev.mjs`).
- Phase 2a read-only Google OAuth flow, channel verification, reconnect and disconnect, with a workspace-scoped connection page.
- Versioned YouTube quota catalogue, Pacific reset, append-only gateway ledger and reconciliation, workload controls, and an estimated quota banner.
- Gateway architecture guard in CI, OAuth and gateway unit tests, and a rollback-only Cloud DEV database suite.

- Initial project context and documentation governance.
- Target API/system architecture and logical database schema plan.
- Mandatory phase-by-phase implementation roadmap.
- Architecture risk, dependency and specification-consistency review.
- Testing strategy, acceptance traceability and result-log template.
- Approved Phase 0 React/Vite/Supabase foundation work.
- React 19, strict TypeScript and Vite application shell with every planned navigation destination represented as an honest placeholder route.
- Tailwind design tokens, accessible Radix-based primitives, responsive desktop/mobile navigation and skip-link support.
- TanStack Query, React Hook Form/Zod, structured error and redacting JSON logger foundations.
- Supabase local configuration, migration convention, Edge Function shared utilities and a Phase 0 health function.
- ESLint/Prettier, Vitest/Testing Library/axe, Playwright desktop/mobile checks and GitHub Actions CI.
- Safe `.env.example`, environment parsing, source/bundle secret scans and complete setup/command documentation.
- Phase 1 email/password sign-up, sign-in, sign-out, session restoration, recovery and password-update routes with safe error mapping.
- Idempotent one-owner workspace bootstrap, workspace context, protected routing, account menu and database-backed Settings view.
- Dependency-complete 44-table baseline schema, generated TypeScript database types and shared Edge Function authorization context.
- Cloud DEV integration coverage for bootstrap, roles, cross-workspace CRUD/RPC denial, audit immutability and service-only tables.
- Docker-free cloud-first Supabase scripts for hosted project discovery, remote migration listing, dry-run and reviewed deployment.
- A portable credential-pattern scan enforced by the ordinary CI validation job.

### Changed

- Renamed the authoritative specification to `docs/technical-specification.md` and updated documentation references.
- Marked the modular monolith, additional workflow entities, immutable keyword/rule versions, progressive Google consent, top-level-thread response semantics and field-level retention approach as approved architecture decisions.
- Confirmed the initial one-operator, one-workspace, one-connection and one-Cloud-project deployment boundary; multi-project administration, workload-allocation management and quota borrowing remain deferred.
- Made Supabase Cloud DEV the authoritative development/integration backend and Vercel Preview the preferred frontend integration environment; Vercel Production will later use a separate Supabase Cloud PROD project.
- Reduced `supabase/config.toml` to hosted API/migration/Edge Runtime settings and removed the local start, stop and database-reset scripts. Every database script now requires an explicit DEV project ref and remote target.
- Kept privileged backend behavior in Supabase Edge Functions; no Vercel privileged backend, product schema or Phase 1 behavior was added.
- Applied the Phase 1 schema to the explicitly verified Cloud DEV project; later-phase tables remain dormant and unexposed.
- Replaced Phase 0 public application routes with an authenticated workspace boundary while retaining honest future placeholders.

### Security

- Documented workspace RLS, server-side credential boundaries, OAuth token encryption, append-only quota/audit records and free-only provider controls as implementation gates.
- Disabled Supabase automatic table exposure, ignored real environment files, redacted secret-shaped log fields and verified zero detected secret patterns in source and the production bundle.
- `npm audit` reports zero known vulnerabilities.
- Documented browser-safe variables separately from server-only secret names and prevented remote migration scripts from running without a verified Cloud DEV project ref.
- Enabled RLS on every baseline table, limited browser privileges to the active domain, and left credential/quota/worker tables default-deny.
- Added fixed-search-path membership/capability/bootstrap functions, last-owner protection, restricted role-change RPC and append-only audit/ledger triggers.
- Preserved audit actor/workspace identifiers without cascading foreign keys so account deletion cannot rewrite immutable history.

### Known limitations

- Supabase Auth email delivery, confirmation and recovery-link receipt depend on hosted SMTP/template/redirect configuration; Phase 1 validates browser states and recovery-session behavior but does not claim a controlled external inbox receipt test.
- The production bundle emits a Vite chunk-size warning (approximately 733 kB minified, 216 kB gzip); route-level code splitting is a future performance improvement, not a Phase 1 correctness blocker.
- ESLint 9 is pinned because the current `eslint-plugin-jsx-a11y` peer range does not yet accept ESLint 10; npm warns that this compatibility line is no longer supported. Re-evaluate when the accessibility plugin supports ESLint 10.
- Playwright's optional downloaded headless shell encountered CDN/DNS failures. The passing E2E suite uses the installed stable Chrome channel.

## Update protocol

For each completed change, record:

- What an operator or developer can now observe.
- Schema migrations and public contract versions affected.
- Security, quota, retention or external-provider implications.
- Breaking behavior and migration/recovery instructions.
- Known limitations when they materially affect use.

Do not use the changelog as a substitute for `TESTING_LOG.md`, migration files or incident records.

## 2026-12-18 — People and Potential Engagements

Relevant campaign comments now produce reviewable candidates. People have workspace-wide channel identities, campaign memberships, discovery timelines and a prior-engagement indicator. Campaign detail links to filtered directories. Authorized reviewers can mark, dismiss or restore a candidate, backfill stored qualifications and refresh a public channel profile.

## 2026-12-23 — Manual public YouTube engagement

Added progressive reply consent, manual drafts, quota-reserved publishing, uncertain-publication reconciliation, durable public-thread polling, prospect-response activation, conversation timelines and in-app response notifications. Controlled real-provider acceptance remains open.

## 2026-12-24 ? Phase 6

Added workspace AI controls, campaign instructions, a leased evaluation queue, Gemini and Groq adapters, request accounting, deterministic fallback and human-reviewed first drafts. Preserved Phase 8 manual replies and conversation activation. See [operational limits](PHASE6.md).

## Phase 7 ? Independent translation

Added translation settings, incoming views, language controls, exact-text draft confirmation, the free-only gateway, durable jobs, cache and independent usage. Corrected cross-provider locking, stale jobs and expired cache retries. Updated vulnerable development dependencies. See [Phase 7](PHASE7.md).

## Phase 9 operations (2026-12-25)

Added workspace activity, emergency publication stop, operational notices, worker diagnostics, retention and deletion workflows. Retired the isolated Phase 7 fixture while preserving its audit and usage history. See the [operating guide and compliance evidence register](PHASE9.md).

## Phase 10 engineering (2026-12-28)

Split protected screens, isolated caches, added CSP and asset budgets, fixed mobile overflow, hardened policy checks, private permissions, retention and translation limits. See the [Phase 10 report](PHASE10.md).

## Phase 11 operator experience (2026-12-30)

Reworked the shell, setup checklist, campaign wizard, Lead Discovery, engagement and directory filters, public reply review, conversation layout, provider explanations and Settings. Updated two transitive development package resolutions.

See the [redesign report and pending acceptance checklist](PHASE11.md) and [design system](DESIGN_SYSTEM.md). Technical deployment does not authorize production release.
