# Testing Log and Acceptance Plan

## Current status

Initial planning completed on 2026-11-18 and the Phase 0 cloud-first foundation followed on 2026-11-19. Phase 1 was implemented and validated on 2026-11-26: the intended Cloud DEV target is verified, all seven migrations are in remote parity, generated types are current, ordinary/browser/security checks pass, and isolated adversarial workspace tests pass. Hosted email receipt remains deployment-configuration dependent as documented below.

| Date       | Scope                                          | Environment                               | Result                                         | Evidence / notes                                                                                                                                                                                                                 |
| ---------- | ---------------------------------------------- | ----------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-18 | Initial specification-to-planning traceability | Documentation only                        | Pass with documented concerns                  | All specification sections were reviewed. Phase requirements, architecture, schema, risks and consistency findings are captured in the planning set. Application behavior remains untested because implementation has not begun. |
| 2026-11-26 | Phase 1 workspace/auth/schema/RLS              | Supabase Cloud DEV + browser/local checks | Pass with documented email-delivery limitation | Seven migrations in parity; 13 unit/component and 6 E2E tests pass; isolated bootstrap/RLS/RPC/audit suite passes and cleans fixtures.                                                                                           |

## Test layers

- Unit: state transitions, parsers, matching/scoring, quota calculations, error classification, provider validation and formatting.
- Database integration: constraints, transactions, idempotency, leases, reservations, append-only behavior, RLS and aggregate reconciliation.
- Contract: YouTube/Google OAuth, Gemini, Groq, translation and push adapters against runtime-validated fixtures; controlled live smoke where necessary.
- Service integration: gateway-to-ledger, scan-to-ingestion, qualification-to-engagement, publish-to-monitor and monitor-to-conversation/notification.
- Component/UI: loading, empty, success, partial and error states; forms, accessibility and responsive behavior.
- End-to-end: operator workflows against Supabase Cloud DEV/staging and controlled provider accounts using isolated, non-destructive test data.
- Operational: scheduler recovery, backlog pacing, quota/provider outage, retention, alerting, migration, backup restore and incident runbooks.

## Acceptance traceability

| Specification scenario          | Primary phase      | Required evidence                                                                       |
| ------------------------------- | ------------------ | --------------------------------------------------------------------------------------- |
| A Duplicate person              | 3                  | DB concurrency/integration and E2E                                                      |
| B Channel name changes          | 3                  | Profile refresh integration                                                             |
| C Missing channel ID            | 3                  | Ingestion fixture and UI state                                                          |
| D English/Spanish keywords      | 4                  | Matcher fixtures and E2E                                                                |
| E One keyword is enough         | 4                  | Matcher/qualification test                                                              |
| F Negative keyword context      | 4                  | Rule-score explanation test                                                             |
| G Manual Mode                   | 4                  | No-provider integration and E2E                                                         |
| H AI Mode                       | 6                  | Provider contract and publishing-mode integration                                       |
| I AI quota exhaustion           | 6                  | Fault injection and Manual fallback continuity                                          |
| J Translation independence      | 7                  | Four-combination matrix E2E                                                             |
| K First reply does not activate | 5                  | Publishing/conversation integration                                                     |
| L Person responds               | 8                  | Monitor activation E2E                                                                  |
| M Duplicate polling             | 8                  | Concurrent transaction/idempotency test                                                 |
| N Chat-like timeline            | 8                  | Component and E2E attribution/order test                                                |
| O Publishing timeout            | 5                  | Timeout-after-acceptance reconciliation fault test                                      |
| P Data retention                | 9 (baseline in 2b) | Time-travel refresh/delete integration                                                  |
| Q Continuous monitoring         | 3                  | Scheduler multi-video integration                                                       |
| R One-time scan                 | 3                  | No-recurring-job assertion                                                              |
| S Different schedules           | 3                  | Independent campaign scheduler test                                                     |
| T Pause/resume/stop             | 3                  | Lifecycle/checkpoint integration                                                        |
| U Scan Now overlap              | 3                  | Concurrent coalescing test                                                              |
| V Partial video failure         | 3                  | Multi-video fault injection                                                             |
| W Recurring deduplication       | 3/4/5              | Overlap ingestion and downstream side-effect test                                       |
| X Scheduler outage/recovery     | 2b/3/8             | Lease-expiry/checkpoint/backlog pacing test                                             |
| Y Workspace isolation           | 1 and every phase  | Adversarial RLS CRUD/RPC matrix                                                         |
| Quota Guard 1–15                | 2a/2b/5/8/10       | Gateway boundary, accounting, DST, concurrency, reconciliation and server-control suite |

## Per-run entry template

Append one entry for every meaningful validation run; preserve failures and link their resolution rather than erasing history.

```markdown
## YYYY-MM-DD HH:MM TZ — <scope>

- Commit/build:
- Environment and safe fixture identifiers:
- Commands run:
- Migrations/configuration version:
- Tests passed/failed/skipped:
- Acceptance scenarios covered:
- Failure details and correlation IDs (no secrets):
- Artifacts/screenshots/reports:
- Known gaps/flakiness:
- Owner and required follow-up:
```

## Phase exit evidence

Before a phase is marked complete, the testing entry must include:

- Exact commands and result counts.
- Database migration identifiers and successful clean-apply result.
- RLS regression for new tables/views/RPCs.
- Loading, empty, success, partial-success and error UI coverage.
- Idempotency/concurrency evidence for every new worker or consequential write.
- External-provider fixture version and any controlled live smoke result.
- Quota, retention, audit and security impact where applicable.
- Known limitations and accepted residual risk.

## Production-hardening matrix

Phase 10 must additionally record current official-source verification dates, OAuth expiry/revocation, API quota exhaustion, provider outages, duplicate scans/polls, publication timeout reconciliation, unavailable/deleted comments, multilingual behavior, mobile/desktop/accessibility results, backup restore measurements and security-review disposition.

## 2026-11-19 — Phase 0 foundation validation

- Commit/build: initial uncommitted Phase 0 worktree; application version `0.0.0`.
- Environment: Windows, Node `v22.20.0`, npm `10.9.3`; local stable Chrome used by Playwright.
- Migrations: none by design; Supabase project structure initialized.
- Environment names: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_ENV`, `VITE_APP_VERSION`.

| Command/check                                     | Exact result                                                                                                                                                                                             |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime dependency install                        | Pass — 61 packages initially added; final locked tree audits 455 packages.                                                                                                                               |
| Development dependency install                    | Pass after pinning ESLint 9 for the accessibility plugin peer range; no forced or legacy peer resolution used.                                                                                           |
| `npm run dev` HTTP smoke                          | Pass — Vite responded on `127.0.0.1:5173` with HTTP 200 and the expected root element.                                                                                                                   |
| `npm run format:check`                            | Pass — all checked files use Prettier formatting.                                                                                                                                                        |
| `npm run lint`                                    | Pass — ESLint completed with zero warnings/errors.                                                                                                                                                       |
| `npm run typecheck`                               | Pass — strict `tsc -b --pretty false` completed with zero errors.                                                                                                                                        |
| `npm run test`                                    | Pass — 3 test files, 7 tests passed. Includes logger redaction, public-environment validation, shell/routes, mobile dialog and axe-core checks.                                                          |
| Basic accessibility                               | Pass within Phase 0 scope — axe-core reported zero automatically detectable violations (jsdom color-contrast rule excluded), semantic navigation/dialog tests passed, and JSX accessibility lint passed. |
| `npm run build`                                   | Pass — Vite transformed 2,240 modules; output: HTML 0.52 kB, CSS 23.17 kB, JS 371.40 kB (117.47 kB gzip).                                                                                                |
| `npm run test:e2e -- --reporter=list --workers=2` | Pass — final run completed 4/4 Playwright tests in 10.7 seconds across desktop and Pixel 7 mobile viewport projects using installed stable Chrome.                                                       |
| Responsive navigation                             | Pass — real-browser desktop navigation visibility and mobile dialog/open/navigate behavior passed.                                                                                                       |
| `npx supabase init`                               | Pass — official local project structure created.                                                                                                                                                         |
| `npx supabase start`                              | **Blocked** — `DockerLifecycleInspectError`: Docker command not found and Podman also not found. Local stack and migration reset could not run.                                                          |
| Source/bundle secret-pattern scan                 | Pass — 0 credential-shaped matches in source and 0 in `dist`; `.env.example` is the only `.env*` file.                                                                                                   |
| `npm audit --audit-level=high`                    | Pass — 0 vulnerabilities.                                                                                                                                                                                |

Notable resolved validation failures:

- The first development dependency attempt selected ESLint 10, which conflicted with `eslint-plugin-jsx-a11y`; the install was rerun with compatible ESLint 9 and strict peer checks.
- Vitest initially discovered the Playwright spec; its configuration now explicitly excludes `tests/e2e/**`.
- Playwright's managed web-server process did not exit cleanly on Windows; `scripts/run-playwright.mjs` now owns preview startup/shutdown and the suite exits with code 0.
- Playwright downloaded full Chromium but its optional headless-shell download failed on CDN/DNS timeouts. The final passing configuration uses installed stable Chrome.

Phase 0 exit assessment: criteria 1–6 and 8–10 pass. Criterion 7 (local Supabase/migration smoke) does not pass because the required container runtime is unavailable. Phase 0 must remain pending this single environmental gate; Phase 1 has not started.

The local-runtime limitation above is retained as historical evidence. The approved cloud-first adjustment supersedes that local smoke criterion with the Cloud DEV checks below.

## 2026-11-19 — Cloud-first Phase 0 adjustment validation

- Scope: infrastructure/configuration/documentation only; no schema, Edge Function or frontend deployment and no Phase 1 implementation.
- Supabase target: no intended Cloud DEV project could be identified. The authenticated profile returned one unrelated inactive project; its ref is intentionally not adopted or recorded as this repository's target.
- Browser environment names: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_ENV`, `VITE_APP_VERSION`.
- Developer/CI target name: `SUPABASE_DEV_PROJECT_REF`.
- Documented server-only secret names: `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_OAUTH_CLIENT_SECRET`, `YOUTUBE_REFRESH_TOKEN_ENCRYPTION_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `TRANSLATION_PROVIDER_API_KEY`; no values are present.

| Command/check                               | Exact result                                                                                                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run format:check`                      | Pass — all matched files use Prettier formatting.                                                                                                                                     |
| `npm run lint`                              | Pass — ESLint completed with zero warnings/errors.                                                                                                                                    |
| `npm run typecheck`                         | Pass — strict `tsc -b --pretty false` completed with zero errors.                                                                                                                     |
| `npm run test`                              | Pass — 3 test files and 7 tests passed in 6.68s, including logger redaction, public-environment validation, shell/routes, mobile dialog and axe-core accessibility coverage.          |
| `npm run build`                             | Pass — Vite transformed 2,240 modules; output HTML 0.52 kB, CSS 23.20 kB and JS 371.40 kB (117.47 kB gzip).                                                                           |
| `npm audit --audit-level=high`              | Pass — 0 vulnerabilities.                                                                                                                                                             |
| `npm run check:secrets`                     | Pass — no credential-shaped values found in repository source or built output.                                                                                                        |
| `npx supabase --version`                    | Pass — Supabase CLI `3.2.0`.                                                                                                                                                          |
| `npx supabase config validate`              | Pass — `supabase/config.toml` is valid and complete with zero warnings/errors.                                                                                                        |
| `npx supabase projects list --output json`  | Partial — authenticated profile access works, but only one unrelated inactive project is visible; the intended DEV project cannot be identified. No link or remote state was changed. |
| `npm run supabase:migrations:list`          | Safely blocked before CLI execution — `SUPABASE_DEV_PROJECT_REF` is unset, so the wrapper refused to guess a target.                                                                  |
| `npm run supabase:migrations:dry-run`       | Safely blocked before CLI execution for the same missing explicit DEV target.                                                                                                         |
| Required CI Docker/local-runtime inspection | Pass — ordinary PR validation installs, formats, lints, type-checks, runs unit/accessibility tests, builds and scans secrets only; it starts no Docker or local Supabase service.     |
| npm local-runtime script inspection         | Pass — `supabase:start`, `supabase:stop` and `supabase:reset` were removed; database scripts pass `--remote=<SUPABASE_DEV_PROJECT_REF>` through the target-enforcing wrapper.         |

Phase 0 exit assessment: the repository patch and ordinary validation gates pass, but Phase 0 is not formally complete until an authorized Cloud DEV project is made visible, its ref is verified as `SUPABASE_DEV_PROJECT_REF`, and the read-only migration list plus migration dry-run succeed. No hosted mutation was attempted. Phase 1 remains unauthorized and has not started.

## 2026-11-26 18:20 WAT — Phase 1 workspace, authentication, schema and RLS

- Commit/build: uncommitted Phase 1 worktree; application version `0.0.0`.
- Environment: Windows, Node 22; explicit Supabase Cloud DEV project `youtube lead discovery`; CLI reports its primary branch with the platform label `production`, but the verified project ref matches `.env.example` and the repository's designated DEV target.
- Safe fixture identifiers: unique `phase1_<timestamp>_<random>` email/workspace prefixes; final passing fixture cleaned successfully.
- Migrations/configuration: `20261126120000` through `20261126120600`; all seven local versions equal their remote versions; final dry-run reports `upToDate: true` and no pending migrations.
- Acceptance coverage: application auth UI/session restoration, bootstrap cardinality/idempotency, roles/capabilities, settings audit, last-owner protection, anonymous denial, cross-workspace CRUD/RPC denial, service-only denial, audit immutability and responsive auth routes.

| Command/check                                       | Exact result                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run supabase:migrations:list`                  | Pass — verified all seven local migrations match Cloud DEV remote history.                                                                                                                                                                                                                                               |
| `npm run supabase:migrations:dry-run`               | Pass — each hosted mutation was preceded by an explicit dry-run; final run reports remote database up to date with zero pending migrations.                                                                                                                                                                              |
| `npm run supabase:migrations:deploy`                | Pass — seven Phase 1 migrations applied to the explicit verified project. The first attempt safely stopped with `HostedMutationConsentRequiredError`; the wrapper was updated to provide `--yes` only after target/dry-run review.                                                                                       |
| `npm run supabase:types:generate`                   | Pass — `src/types/database.generated.ts` regenerated from the final Cloud DEV schema.                                                                                                                                                                                                                                    |
| `npx supabase db lint --remote=... --level warning` | Pass — linted `extensions`, `private` and `public`; zero schema errors.                                                                                                                                                                                                                                                  |
| `npm run test:phase1:integration`                   | Pass — isolated final run covered exactly-one bootstrap, owner/admin/member/anonymous behavior, owner settings update/audit, member update denial, last-owner denial, cross-workspace SELECT/INSERT/UPDATE/DELETE, direct role RPC abuse, audit update/delete denial and quota-project denial; fixture cleanup exited 0. |
| `npm run check`                                     | Pass — formatting and lint clean; strict typecheck clean; 5 Vitest files/13 tests passed; production build transformed 2,399 modules; credential scan found zero credential-shaped values.                                                                                                                               |
| `npm run test:e2e -- --reporter=list --workers=2`   | Pass — 6/6 Playwright tests across desktop Chrome and Pixel 7: logged-out protected redirect, sign-up validation/recovery navigation and invalid reset-session recovery.                                                                                                                                                 |
| `npm audit --audit-level=high`                      | Pass — 0 vulnerabilities.                                                                                                                                                                                                                                                                                                |

Preserved failure/resolution evidence:

- The initial Cloud integration run found missing `service_role` table privileges. Forward migration `20261126120300` granted server-only access and default privileges; browser grants remained unchanged.
- Fixture cleanup initially collided with last-owner protection and Supabase Auth deletion. Forward migrations `20261126120400` and `20261126120500` made the guard aware of trusted Auth/service contexts, while the test cleanup now follows the future deletion workflow's dependency order.
- Auth deletion then exposed an invalid interaction between `ON DELETE SET NULL` audit foreign keys and the append-only trigger. Forward migration `20261126120600` removed those two cascading foreign keys so immutable actor/workspace UUID facts remain unchanged.
- Two read-only CLI migration-list attempts stalled during remote login-role initialization and were interrupted before any mutation; immediate retries passed.

Known limitations and follow-up:

- Supabase Auth confirmation/recovery email receipt was not tested with a controlled external inbox. Forms, redirect/session states, password-update behavior and hosted sign-in are covered as far as the available environment permits; deployment must configure allowed redirect URLs and SMTP/templates.
- The production JS bundle is approximately 733 kB minified/216 kB gzip and emits Vite's chunk-size warning. Route-level code splitting is recommended before later UI phases materially increase it.
- Direct Auth-admin deletion of a sole owner is not the product deletion workflow. Safe test cleanup removes service-authorized memberships/profile context before deleting the identity/workspace; the user-facing deletion orchestration remains Phase 9.
- No Phase 2a provider, YouTube OAuth, quota behavior, scanning, campaign behavior, AI, translation, publishing, monitoring or push functionality was introduced.
