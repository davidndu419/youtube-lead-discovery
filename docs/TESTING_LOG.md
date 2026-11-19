# Testing Log and Acceptance Plan

## Current status

Initial planning completed on 2026-11-18. Phase 0 application/tooling implementation and cloud-first adjustment validation followed on 2026-11-19. All code, browser, build, accessibility, dependency and secret checks pass. The remaining exit gate is identification of the intended Supabase Cloud DEV project followed by explicit-remote migration list/dry-run checks. No product database migration or Phase 1 behavior has been created.

| Date       | Scope                                          | Environment        | Result                        | Evidence / notes                                                                                                                                                                                                                 |
| ---------- | ---------------------------------------------- | ------------------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-18 | Initial specification-to-planning traceability | Documentation only | Pass with documented concerns | All specification sections were reviewed. Phase requirements, architecture, schema, risks and consistency findings are captured in the planning set. Application behavior remains untested because implementation has not begun. |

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
