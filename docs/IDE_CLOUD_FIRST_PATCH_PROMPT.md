# APPLY APPROVED CLOUD-FIRST PHASE 0 ADJUSTMENT

The cloud-first architecture is approved. Apply only the minimum infrastructure/configuration/documentation changes required to adapt the completed Phase 0 repository. Do NOT begin Phase 1.

## First: audit the actual repository

Inspect:

- package.json
- package-lock.json
- supabase/config.toml
- .github/workflows/ci.yml
- .env.example
- .gitignore
- README.md
- docs/*.md

Report exact existing scripts/configuration that reference Docker, local Supabase, local PostgreSQL, supabase start/stop, or db reset.

Do not delete packages unless they are genuinely unused after the adaptation.

## Architecture rules

- No Docker Desktop, Podman, local PostgreSQL, or local Supabase runtime.
- Keep Supabase CLI for hosted project operations.
- Supabase Cloud DEV is the development/integration backend.
- Vercel Preview is the preferred deployed frontend integration environment.
- Vercel Production will later target Supabase Cloud PROD.
- Do not add a Vercel privileged backend; privileged backend code remains Supabase Edge Functions.
- Preserve Quota Guard, YouTubeApiGateway, reservations, audit, retention, AI Mode, Manual Mode, Translation, scheduling and conversation monitoring.

## Required changes

1. Remove or replace npm scripts whose only purpose is:
   - supabase start
   - supabase stop
   - local db reset
     Keep migration-generation/deployment scripts that work against hosted targets.

2. Add safe cloud-first scripts where appropriate. Any Supabase database command capable of choosing local/remote MUST explicitly use `--remote` or an explicit project ref.

3. Do NOT add `--yes` to hosted mutations in developer-facing scripts by default.
   For CI, use non-interactive confirmation only after target/branch/environment protections are configured.

4. Update GitHub Actions so ordinary PR checks do not require Docker.
   Keep format, lint, typecheck, tests, build, accessibility/secret checks.
   Separate cloud integration/deployment jobs from ordinary unit validation.

5. Keep `supabase/config.toml` only where useful for source-controlled hosted configuration and Edge Function settings. Remove assumptions that starting local services is required.

6. Update `.env.example`:
   - browser-safe VITE_* names only for frontend;
   - document server-only secret names separately without values;
   - do not put service-role/provider secrets in VITE_* variables.

7. Update documentation:
   - Supabase Cloud DEV is authoritative development infrastructure;
   - Docker/local Supabase is not required;
   - remote migrations are versioned in `supabase/migrations`;
   - explicit remote targeting is mandatory;
   - cloud integration tests are isolated/non-destructive;
   - Vercel Preview + Supabase DEV is the frontend integration workflow.

8. Do not deploy schema or Edge Functions yet unless needed solely to verify Phase 0 cloud connectivity and I explicitly approve the target mutation.
   Prefer read-only commands and dry-runs first.

## Verification

After changes:

- npm run format:check
- npm run lint
- npm run typecheck
- npm run test
- npm run build
- npm audit --audit-level=high
- secret scan
- verify no required CI step starts Docker
- verify no required npm script starts local Supabase

Then perform only safe/read-only Supabase Cloud checks first:

- CLI version/authentication
- project list / intended DEV project identification
- link status or explicit remote-target resolution
- migration list/dry-run against DEV

Before any hosted mutation, show me:

- exact command;
- exact target project/environment;
- what will change;
- rollback/recovery implications.

Do not begin Phase 1.

Update TESTING_LOG.md and CHANGELOG.md, then report:

- files changed;
- scripts removed/added;
- CI changes;
- environment variable names;
- cloud checks performed;
- tests and exact results;
- remaining warnings;
- Git status;
- whether Phase 0 is now formally complete.
