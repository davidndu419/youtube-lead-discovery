# SignalDesk — YouTube Lead Discovery and Engagement CRM

SignalDesk is a CRM for discovering potentially relevant people from public YouTube comments and managing policy-aware engagement through YouTube threads. The current implementation covers application authentication, workspace isolation, the Phase 2a YouTube OAuth connection and quota ledger, and Phase 2b quota-aware YouTube scanning and the Quota Guard control center. Live scanning and channel verification require Google Cloud and Supabase configuration.

The authoritative requirements are in [`docs/technical-specification.md`](docs/technical-specification.md), with delivery sequencing in [`docs/IMPLEMENTATION_ROADMAP.md`](docs/IMPLEMENTATION_ROADMAP.md).

## Current capabilities

- Open **Campaigns → New campaign**, save a draft, then attach YouTube video URLs. Start the campaign when the videos are ready. Owners and admins can manage campaigns. Members can inspect their workspace’s campaign status and history.
- One-time campaigns finish after each eligible video reaches a terminal outcome. Continuous campaigns use a server-side interval, with presets from 15 minutes through 24 hours and custom whole minutes through seven days. The detail page shows independent video results, observed and newly stored comment counts, and recent jobs.
- Pause preserves checkpoints. Resume restores eligible work. Stop permanently disables the campaign. Scan now queues eligible videos and follows the same quota and overlap checks as scheduled scans.

- YouTube Connection lets a workspace owner authorize read-only access and verify the intended channel. The header shows app-measured usage, estimated quota, and pause or hard-stop status.
- Quota Guard (`/quota-guard`) displays the active quota project, daily General/Search/Video upload buckets (app-measured usage, active reservations, estimated remaining capacity, Pacific reset), reconciliation status, workload pause controls, recent scan jobs, reservations, API usage, blocked/deferred requests, and a bounded DEV scan trigger.
- Durable PostgreSQL scan engine (`scan_jobs`, `quota_reservations`, per-page checkpoints, `pg_cron` lease recovery, and idempotent `comments` deduplication) routed exclusively through `YouTubeApiGateway`.

- React, strict TypeScript and Vite application foundation.
- Tailwind CSS and accessible Radix-based primitives.
- Responsive desktop sidebar and mobile dialog navigation.
- All planned destinations represented as honest not-yet-implemented routes.
- TanStack Query, React Hook Form and Zod foundations.
- Supabase Cloud configuration, remote migration convention and Edge Function structure.
- Structured errors, correlation-ready JSON logging and secret-shaped field redaction.
- ESLint, Prettier, Vitest, Testing Library and Playwright foundations.
- CI checks for formatting, linting, type checking, tests and production build.
- Supabase email/password authentication, recovery and session restoration.
- Idempotent workspace, owner membership and safe settings bootstrap.
- Protected routes, centralized role capabilities and a database-backed Settings view.
- Complete dormant baseline schema with RLS everywhere and service-only defaults.
- Generated Cloud DEV database types and shared Edge Function authorization context.

## Prerequisites

- Node.js 22 or newer.
- npm 10 or newer.
- Access to the intended Supabase Cloud DEV project for database integration work.
- Git.

## Setup

```powershell
git clone <repository-url>
Set-Location youtube-lead-discovery
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open `http://127.0.0.1:5173`.

Phase 1 requires the browser-safe Cloud DEV URL and publishable key. Supabase Cloud DEV is the authoritative development and integration backend; Docker, Podman, local PostgreSQL and a local Supabase runtime are not required. Replace only browser-safe values in `.env.local`; never commit that file. Configure the deployed application origin plus `/reset-password` and `/sign-in` callbacks in Supabase Auth redirect settings.

## Environment variables

| Name                     | Exposure     | Purpose                                                   |
| ------------------------ | ------------ | --------------------------------------------------------- |
| `VITE_SUPABASE_URL`      | Browser-safe | Supabase project API URL.                                 |
| `VITE_SUPABASE_ANON_KEY` | Browser-safe | Public anonymous key; authorization still depends on RLS. |
| `VITE_APP_ENV`           | Browser-safe | `development`, `test`, `staging` or `production`.         |
| `VITE_APP_VERSION`       | Browser-safe | Build/release identifier.                                 |

Privileged values such as service-role keys, OAuth client secrets, refresh tokens and provider API keys must never use the `VITE_` prefix. Later phases store them only in Supabase or hosting server-side secret stores.

Hosted Phase 1 tests can accept optional server-only `SUPABASE_SERVICE_ROLE_KEY` and `PHASE1_TEST_USER_PASSWORD` values. The runner otherwise obtains a transient test key from the authenticated CLI and generates an isolated password; neither value is written to the repository or browser bundle.

For Supabase CLI work, set `SUPABASE_DEV_PROJECT_REF` in the current shell to the verified Cloud DEV project ref. This non-browser variable selects the target; it is not read by Vite. CLI authentication uses the Supabase CLI's authenticated profile or a securely supplied `SUPABASE_ACCESS_TOKEN`.

## Commands

| Command                               | Purpose                                                                            |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `npm run dev`                         | Start the Vite development server.                                                 |
| `npm run build`                       | Type-check and create the production bundle.                                       |
| `npm run preview`                     | Serve the production bundle locally.                                               |
| `npm run format:check`                | Verify Prettier formatting.                                                        |
| `npm run lint`                        | Run strict ESLint and accessibility rules.                                         |
| `npm run typecheck`                   | Run strict TypeScript project checks.                                              |
| `npm run test`                        | Run Vitest unit/component/accessibility tests.                                     |
| `npm run test:e2e`                    | Run Playwright desktop/mobile foundation tests.                                    |
| `npm run check:secrets`               | Scan source and built output for credential-shaped values.                         |
| `npm run check`                       | Run the complete ordinary validation gate.                                         |
| `npm run supabase:projects`           | List accessible hosted projects to identify Cloud DEV.                             |
| `npm run supabase:migrations:list`    | Compare versioned migrations with the explicitly targeted DEV project.             |
| `npm run supabase:migrations:dry-run` | Preview pending migrations against the explicit DEV project without applying them. |
| `npm run supabase:migrations:deploy`  | Apply reviewed migrations to the explicit DEV project after approval.              |
| `npm run supabase:types:generate`     | Generate TypeScript database types from the explicit DEV project.                  |
| `npm run test:phase1:integration`     | Run isolated bootstrap/RLS/RPC/audit tests against explicit Cloud DEV.             |

Install Playwright's Chromium browser once before the first E2E run:

```powershell
npx playwright install chromium
```

## Architecture

```text
React/Vite browser client
  -> typed application API / Supabase Edge Functions
       -> modular domain services
       -> Supabase PostgreSQL + Auth + durable job tables
       -> central YouTube gateway (later phase)
       -> AI and translation adapters (later phases)
```

The initial deployment is one primary operator, one workspace, one YouTube connection and one Google Cloud project. The approved model remains workspace/project aware, but multi-project administration, allocation management and quota borrowing are not initial-release features.

See [`docs/API_ARCHITECTURE.md`](docs/API_ARCHITECTURE.md) and [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md) for the full approved boundaries.

## Repository structure

```text
.github/workflows/       CI validation
docs/                    requirements, architecture, roadmap and test evidence
src/app/                 providers, routing and navigation configuration
src/components/          shared layout and accessible UI primitives
src/features/            feature-oriented route content
src/hooks/               reusable typed hooks
src/lib/                 errors, environment parsing, logging and utilities
src/test/                unit/component test setup
supabase/functions/      Edge Functions and server-only shared foundations
supabase/migrations/     timestamped forward migrations
tests/e2e/               Playwright browser tests
```

## Database and migration workflow

Migration names follow `YYYYMMDDHHMMSS_short_snake_case_description.sql`. Phase 1 owns the active workspace/auth/settings/audit domain, dormant later-phase storage, RLS/privileges and forward repair history.

Migrations are versioned in `supabase/migrations`. Identify the intended DEV project and set the target explicitly before any database command:

```powershell
npm run supabase:projects
$env:SUPABASE_DEV_PROJECT_REF = '<verified-dev-project-ref>'
npm run supabase:migrations:list
npm run supabase:migrations:dry-run
npm run supabase:migrations:deploy
npm run supabase:types:generate
```

The wrapper passes an explicit verified project ref on every database command; it never falls back to a local database. Deployment supplies non-interactive CLI confirmation only after the target and dry-run are reviewed. Never modify or squash a migration already applied to a shared environment. Use a forward repair migration and update `docs/DATABASE_SCHEMA.md` in the same change.

## Testing and evidence

### Cloud DEV YouTube setup

1. In the intended Google Cloud project, enable the YouTube Data API v3, configure the OAuth consent screen, and add the controlled operator account as a test user if required.
2. Create a Web application OAuth client. Register the exact redirect URI `https://<dev-ref>.supabase.co/functions/v1/youtube/callback`.
3. Set the Edge Function secrets in Supabase Cloud DEV. Use `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`, `GOOGLE_CLOUD_PROJECT_ID`, `YOUTUBE_DATA_API_KEY` (restricted to YouTube Data API v3 for public scan reads), `YOUTUBE_APP_ORIGIN` and `YOUTUBE_REFRESH_TOKEN_ENCRYPTION_KEY`. Use `https://youtube-lead-discovery.vercel.app` as the canonical `YOUTUBE_APP_ORIGIN`. The Edge Function separately allows browser calls from that origin and `http://127.0.0.1:5173`. Both use the same registered Google callback. The encryption secret is a JSON object with `active` naming a version and `keys` mapping versions to independently generated Base64-encoded 32-byte keys. Keep older versions available until credentials are re-encrypted through channel verification or reconnection.
4. Verify the three actual daily limits in Google Cloud Console. In the verified DEV SQL editor, use the pre-existing versioned function `public.phase2a_activate_project(project_id, general_units, search_calls, upload_calls)` once with those values. The Google project ID must match `GOOGLE_CLOUD_PROJECT_ID`. The migration seeds an inactive reference catalogue. It does not authorize requests until this activation.
5. Open **YouTube Connection** as the workspace owner, select **Connect YouTube**, complete consent, and compare the displayed ID with the intended channel. Use **Verify channel** for a separate request using the stored refresh token. Each verification should produce one admission in `api_quota_usage` and one linked row in `youtube_quota_outcomes`. Check only safe status and ledger fields during the smoke.

The `youtube` function exposes authenticated actions for connection status, connect, verify, and disconnect. An owner or admin can also submit `controls` with four booleans (`all`, `scanning`, `monitoring`, `publishing`) and `reconcile` with `bucket`, `day` (Pacific `YYYY-MM-DD`) and a nonnegative whole-number `observed` amount from Google Cloud Console. The Connection page exposes the pause-all toggle. The full Quota Guard interface belongs to Phase 2b.

Run `npm run check:youtube-boundary` to verify that the application sources have a single YouTube Data API transport. Cloud database fixture assertions are in `tests/integration/phase2a.sql` and roll back in the same transaction.

Run `deno test --allow-env supabase/functions/youtube/local-flow.fixture.ts` to exercise the real handler with simulated Google and Supabase responses before deployment. For live verification, open the app from each allowlisted origin, sign in as the workspace owner, and connect the intended channel. The Google callback returns to the origin stored in the encrypted authorization state. Check the matching `CONNECTION_VERIFY` admission and linked successful outcome in Cloud DEV for each live round trip.

Run the local quality gate:

```powershell
npm run check
npm run test:e2e
$env:SUPABASE_DEV_PROJECT_REF = '<verified-dev-project-ref>'
npm run test:phase1:integration
```

Record exact outcomes, failures and environment limitations in [`docs/TESTING_LOG.md`](docs/TESTING_LOG.md). A successful build is not evidence that a later product phase exists.

Cloud integration tests verify the URL/ref match, use uniquely prefixed identities, and clean memberships, profile context, Auth users and workspaces. They remain separate from ordinary PR validation.

## Deployment outline

1. Use Supabase Cloud DEV as the authoritative integration backend; Vercel Preview points to DEV using browser-safe variables.
2. Set browser-safe variables in the frontend environment and privileged values only in server secret stores.
3. Apply reviewed migrations before deploying functions or frontend code that depends on them.
4. Run CI, staging smoke tests and the phase-specific acceptance suite.
5. Later, point Vercel Production to a separate Supabase Cloud PROD project and deploy the immutable frontend bundle and versioned Edge Functions.

Vercel hosts the frontend, and Supabase Edge Functions handle privileged operations. The roadmap tracks approval for each phase and the separate production deployment gates.

## Security baseline

- Real environment files and generated local state are ignored.
- Browser bundles receive no privileged secrets.
- Structured loggers redact token-, password-, secret- and API-key-shaped fields.
- Comment/user text will be rendered as plain text in later phases.
- RLS is enabled on every baseline table; only the active Phase 1 domain has browser grants and policies.
- Credential, quota-project and worker-coordination tables are service-only by default.
- Audit history and future ledgers are append-only; last-owner removal is database-protected.
- Dependabot/security findings and secret-scan failures must be resolved before release.

## Manual public engagement

Review a qualified Potential Engagement, mark it reviewed, then write and save a draft. The workspace owner can enable reply consent in YouTube Connection. A publisher can then submit a manual public reply when Quota Guard permits it. Accepted submissions enter a durable queue. The Conversations page opens a timeline after the tracked prospect responds in the same public thread. Notifications link to the corresponding timeline. Controlled live acceptance is open.

## AI Control Centre

See [Phase 6 setup, provider policy and live acceptance](docs/PHASE6.md). Run `npm run check:ai-boundary` and `deno test supabase/functions/_shared/ai_test.ts` alongside `npm run check`. The Phase 6 rollback fixture needs no provider credentials. Live AI and automatic publishing are locked.

## Phase 7 ? Independent translation

Open Translation Settings to manage incoming translation and review outgoing drafts. Live dispatch stays locked pending Phase 12. See [Phase 7](docs/PHASE7.md).

## Phase 9 operations (2026-12-25)

Open Settings for publishing stop, notifications, maintenance, audit and confirmed deletion requests. Verified YouTube connections are under a policy hold for qualification scans. Live AI, translation and automatic publishing remain locked. See the [operating guide and compliance evidence register](docs/PHASE9.md).

## Phase 10 engineering (2026-12-28)

Run node scripts/check-bundle.mjs after building and node scripts/phase1-cloud-integration.mjs --operations --release for authorized synthetic hosted coverage. See the [Phase 10 report](docs/PHASE10.md).

## Phase 11 operator experience (2026-12-30)

Start with the [operator guide](docs/USER_GUIDE.md). Use Help & Setup for the offline example. Provider and publishing restrictions remain in effect.

See the [redesign report and pending acceptance checklist](docs/PHASE11.md) and [design system](docs/DESIGN_SYSTEM.md). Technical deployment does not authorize production release.
