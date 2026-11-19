# SignalDesk — YouTube Lead Discovery and Engagement CRM

SignalDesk is a greenfield CRM for discovering potentially relevant people from public YouTube comments and managing policy-aware engagement through YouTube threads. The repository is currently at **Phase 0: foundation only**. Product workflows, authentication, YouTube integrations and business data are intentionally not implemented.

The authoritative requirements are in [`docs/technical-specification.md`](docs/technical-specification.md), with delivery sequencing in [`docs/IMPLEMENTATION_ROADMAP.md`](docs/IMPLEMENTATION_ROADMAP.md).

## Current capabilities

- React, strict TypeScript and Vite application foundation.
- Tailwind CSS and accessible Radix-based primitives.
- Responsive desktop sidebar and mobile dialog navigation.
- All planned destinations represented as honest not-yet-implemented routes.
- TanStack Query, React Hook Form and Zod foundations.
- Supabase Cloud configuration, remote migration convention and Edge Function structure.
- Structured errors, correlation-ready JSON logging and secret-shaped field redaction.
- ESLint, Prettier, Vitest, Testing Library and Playwright foundations.
- CI checks for formatting, linting, type checking, tests and production build.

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

The Phase 0 shell does not require a live Supabase client connection. Supabase Cloud DEV is the authoritative development and integration backend; Docker, Podman, local PostgreSQL and a local Supabase runtime are not required. Replace only the public placeholder values in `.env.local`; never commit that file.

## Environment variables

| Name                     | Exposure     | Purpose                                                   |
| ------------------------ | ------------ | --------------------------------------------------------- |
| `VITE_SUPABASE_URL`      | Browser-safe | Supabase project API URL.                                 |
| `VITE_SUPABASE_ANON_KEY` | Browser-safe | Public anonymous key; authorization still depends on RLS. |
| `VITE_APP_ENV`           | Browser-safe | `development`, `test`, `staging` or `production`.         |
| `VITE_APP_VERSION`       | Browser-safe | Build/release identifier.                                 |

Privileged values such as service-role keys, OAuth client secrets, refresh tokens and provider API keys must never use the `VITE_` prefix. Later phases store them only in Supabase or hosting server-side secret stores.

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

Migration names follow `YYYYMMDDHHMMSS_short_snake_case_description.sql`. Phase 0 deliberately has no product tables. Phase 1 owns the approved baseline schema, Auth/workspace behavior and RLS.

Migrations are versioned in `supabase/migrations`. Identify the intended DEV project and set the target explicitly before any database command:

```powershell
npm run supabase:projects
$env:SUPABASE_DEV_PROJECT_REF = '<verified-dev-project-ref>'
npm run supabase:migrations:list
npm run supabase:migrations:dry-run
```

The wrapper passes `--remote=<verified-dev-project-ref>` on every database command; it never falls back to a local database. `supabase:migrations:deploy` is a hosted mutation and deliberately does not add `--yes`: review the exact target, pending SQL and recovery plan before confirming. Never modify or squash a migration already applied to a shared environment. Use a forward repair migration and update `docs/DATABASE_SCHEMA.md` in the same change.

## Testing and evidence

Run the local quality gate:

```powershell
npm run check
npm run test:e2e
```

Record exact outcomes, failures and environment limitations in [`docs/TESTING_LOG.md`](docs/TESTING_LOG.md). A successful build is not evidence that a later product phase exists.

Cloud integration tests use isolated, non-destructive data in Supabase Cloud DEV. They must not target production and remain separate from ordinary PR validation.

## Deployment outline

1. Use Supabase Cloud DEV as the authoritative integration backend; Vercel Preview points to DEV using browser-safe variables.
2. Set browser-safe variables in the frontend environment and privileged values only in server secret stores.
3. Apply reviewed migrations before deploying functions or frontend code that depends on them.
4. Run CI, staging smoke tests and the phase-specific acceptance suite.
5. Later, point Vercel Production to a separate Supabase Cloud PROD project and deploy the immutable frontend bundle and versioned Edge Functions.

Vercel is frontend hosting only; privileged backend behavior remains in Supabase Edge Functions. Production deployment is not authorized in Phase 0. OAuth, YouTube, quota, retention and provider verification gates are defined in the roadmap.

## Security baseline

- Real environment files and generated local state are ignored.
- Browser bundles receive no privileged secrets.
- Structured loggers redact token-, password-, secret- and API-key-shaped fields.
- Comment/user text will be rendered as plain text in later phases.
- All future workspace data must be protected by database RLS and server membership checks.
- Dependabot/security findings and secret-scan failures must be resolved before release.
#   y o u t u b e - l e a d - d i s c o v e r y  
 