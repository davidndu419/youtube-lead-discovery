# Testing Log and Acceptance Plan

## Current status

Initial planning completed on 2026-11-18 and the Phase 0 cloud-first foundation followed on 2026-11-19. Phase 1 was implemented and validated on 2026-11-26, Phase 2a live consent and Vercel origin checks completed on 2026-11-26 / 2026-12-13, and Phase 2b quota-aware scanning infrastructure and Quota Guard completed on 2026-12-13 against Cloud DEV (`kpiiaivxihdnmalrevxn`) and `https://youtube-lead-discovery.vercel.app`.

| Date       | Scope                                          | Environment                               | Result                                         | Evidence / notes                                                                                                                                                                                                                 |
| ---------- | ---------------------------------------------- | ----------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-18 | Initial specification-to-planning traceability | Documentation only                        | Pass with documented concerns                  | All specification sections were reviewed. Phase requirements, architecture, schema, risks and consistency findings are captured in the planning set. Application behavior remains untested because implementation has not begun. |
| 2026-11-26 | Phase 1 workspace/auth/schema/RLS              | Supabase Cloud DEV + browser/local checks | Pass with documented email-delivery limitation | Seven migrations in parity; 13 unit/component and 6 E2E tests pass; isolated bootstrap/RLS/RPC/audit suite passes and cleans fixtures.                                                                                           |
| 2026-11-26 | Phase 2a YouTube OAuth and quota gateway       | Supabase Cloud DEV + Vercel + local       | Pass (Vercel reconnect verified 2026-12-13)    | Two migrations in parity; local & Vercel OAuth consent verified for `davidndu` (`UCCLNsTuyMFTPT3nz0QhLDJA`); `YouTubeApiGateway` sole transport; append-only quota/outcome ledger verified.                                      |
| 2026-12-13 | Phase 2b quota-aware scanning & Quota Guard    | Supabase Cloud DEV + Vercel + local       | Pass                                           | Eleven migrations in parity; `phase2b.sql` + concurrency race + hosted Quota Guard pass; two bounded 1-page live scans of `M7lc1UVf-VE` stored 10 comments with 0 duplicates on rerun and 4/4 linked Google outcomes.            |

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

## 2026-11-26 — Phase 2a YouTube OAuth and quota gateway

Both migrations and the `youtube` function are deployed to the verified Supabase Cloud DEV ref `kpiiaivxihdnmalrevxn`. The Supabase CLI labels the project’s primary branch `production`. The project ref matches the repository’s designated Cloud DEV target.

| Command                                                                                               | Result                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                                                                                       | Passed formatting, lint, strict TypeScript, 26 Vitest tests, production build, credential scan, and YouTube transport-boundary guard. Vite reported a 754.9 kB minified chunk warning.                                                                                                                                                                         |
| `npm run test:e2e -- --reporter=list --workers=2`                                                     | Passed 6/6 desktop and mobile Phase 1 browser regression cases. YouTube channel status and the quota banner were covered in the component suite with fixtures.                                                                                                                                                                                                 |
| `npm audit --audit-level=high`                                                                        | Passed with zero vulnerabilities.                                                                                                                                                                                                                                                                                                                              |
| `deno check supabase/functions/youtube/index.ts`                                                      | Passed after narrowing the selected row in the refresh closure.                                                                                                                                                                                                                                                                                                |
| `npm run supabase:migrations:list` with `SUPABASE_DEV_PROJECT_REF`                                    | Passed. All nine versions are in local/remote parity.                                                                                                                                                                                                                                                                                                          |
| `npm run supabase:migrations:dry-run` with `SUPABASE_DEV_PROJECT_REF`                                 | Passed before each reviewed deploy. The initial attempt hit a transient pooler disconnect and passed on retry. Final dry-run reported `upToDate: true`.                                                                                                                                                                                                        |
| `npm run supabase:migrations:deploy` with `SUPABASE_DEV_PROJECT_REF`                                  | Applied `20261126130000_phase2a_youtube_oauth_quota.sql` and `20261126130100_phase2a_link_quota_outcomes.sql`.                                                                                                                                                                                                                                                 |
| `npm run supabase:types:generate` with `SUPABASE_DEV_PROJECT_REF`                                     | Regenerated public schema types. The linkage repair changed function bodies only.                                                                                                                                                                                                                                                                              |
| `npx supabase db lint --remote=kpiiaivxihdnmalrevxn --level warning`                                  | Passed with zero schema errors.                                                                                                                                                                                                                                                                                                                                |
| `npx supabase db query --remote=kpiiaivxihdnmalrevxn --file tests/integration/phase2a.sql --yes`      | Passed after the forward repair. Rollback-only fixtures verified role boundaries, browser privilege denial, connection uniqueness, state mismatch/expiry/replay, catalogue resolution, four workload stops, daily/bucket stops, linked and immutable outcomes, unknown charge, reconciliation, reauthorization/disconnect, and 23-/25-hour Pacific quota days. |
| `npx supabase functions deploy youtube --remote=kpiiaivxihdnmalrevxn --use-api --no-verify-jwt --yes` | Deployed the single reviewed function. The Edge function validates POST authorization and uses single-use state for the Google GET callback.                                                                                                                                                                                                                   |
| Hosted POST `/functions/v1/youtube`, action `status`, publishable API key and no session              | Passed. HTTP 401 with `AUTHENTICATION_REQUIRED`.                                                                                                                                                                                                                                                                                                               |
| Controlled live operator connection and Google quota evidence                                         | Pending. DEV has the inactive reference catalogue and zero active Google projects. OAuth credentials, registered redirect, exact frontend origin, verified project limits and interactive operator consent are needed.                                                                                                                                         |

The first hosted fixture exposed an attempt-ID mismatch. The admission returned its idempotency UUID while the database generated a different primary key. The forward migration assigns the returned UUID to the admission primary key, and an unknown outcome reference now fails explicitly. The fixture confirms that outcome retries preserve the original result. Real Google channel identity, live refresh/revocation, and corresponding Google dispatch evidence remain unverified.

## 2026-11-26 — Phase 2a loopback and Vercel origin verification

- The previous Cloud DEV function returned HTTP 204 without `Access-Control-Allow-Origin` for `http://127.0.0.1:5173`. Chrome blocked the authenticated status request at preflight. The fix uses an exact allowlist for that origin and `https://youtube-lead-discovery.vercel.app`. The latter remains the canonical fallback in `YOUTUBE_APP_ORIGIN`.
- `deno test --allow-env supabase/functions/youtube/local-flow.fixture.ts` passed before the Cloud DEV redeploy. The actual handler ran with simulated provider and database responses and exercised disconnected status, OAuth initiation, PKCE exchange, an encrypted return origin, callback success and cancellation, replay rejection, and a linked quota admission/outcome for each origin.
- `npm run check` passed with 27 unit/component tests. The owner-disconnected test found an enabled **Connect YouTube** button with configured quota. `npm run test:e2e -- --reporter=list --workers=2` passed 6/6 browser regressions. The build retains its chunk-size warning.
- `npm run supabase:migrations:dry-run` with the explicit DEV ref reported `upToDate: true`. The origin fix changes the existing encrypted state payload and needs no migration. The migration-list command verified all nine versions on retry after a pooler DNS error.
- `npx supabase functions deploy youtube --remote=kpiiaivxihdnmalrevxn --use-api --no-verify-jwt --yes` deployed the updated DEV function. Hosted preflights returned HTTP 204 and the exact origin for both approved sites, and a look-alike origin returned 403 without a CORS allow header. Invalid OAuth state returned HTTP 303 to the canonical Vercel origin.
- Headless Chrome evaluated a Fetch API status request from each exact origin and could read the expected HTTP 401 `AUTHENTICATION_REQUIRED` response. This confirms browser-enforced CORS and leaves authenticated live OAuth acceptance open.
- Vercel CLI login recovered and `vercel link --project youtube-lead-discovery --scope davidndu419s-projects --yes` linked the existing project. Its production alias serves the existing root and returns 404 for the Phase 2a deep link. `vercel env ls production` showed the four browser environment variable names. The frontend deployment is gated on the live local OAuth round trip.
- A read-only Cloud DEV query returned zero active quota projects, zero connected channels, and zero successful gateway outcomes. Live local consent, Vercel frontend deployment, and a live round trip from Vercel are pending. Phase 2a acceptance remains open.

## 2026-11-26 — Phase 2a DEV quota activation and local owner check

- The operator confirmed the effective Google Cloud Console limits for `youtube-lead-discovery-dev` as 10,000 general units, 100 search calls, and 100 upload calls per day. The existing Phase 2a catalogue uses these daily limits.
- On Supabase Cloud DEV `kpiiaivxihdnmalrevxn`, `select public.phase2a_activate_project('youtube-lead-discovery-dev',10000,100,100);` succeeded. A read-only follow-up verified the active project and all three daily buckets. `channels.list` resolves to cost version 1 at one general unit. Search and upload each resolve to one call in their respective buckets.
- The configured project ID matched the activated project. The callback setting did not match the exact Supabase callback URI. The scoped `supabase secrets set GOOGLE_OAUTH_REDIRECT_URI=<exact Cloud DEV callback> --remote=kpiiaivxihdnmalrevxn --yes` succeeded on retry after a transport error. A digest comparison confirmed the corrected value without exposing secret data.
- In the actual Chrome window on `http://127.0.0.1:5173/youtube-connection`, the signed-in owner page showed **Disconnected** and an enabled **Connect YouTube** button.
- The first live start failed before Google because Cloud DEV's token-encryption setting was invalid. The Edge Function now reports that failure without exposing the setting. The local Deno OAuth fixture and all 12 YouTube unit tests passed before redeploying the single DEV function.
- Cloud DEV had zero encrypted credentials and zero pending OAuth states before provisioning the corrected versioned encryption key. Secret metadata verified the new version without exposing the value. The next local request opened Google's account or consent screen and created one `youtube.connection_initiated` audit event.
- Operator consent, channel verification, and live ledger evidence are pending. Phase 2a acceptance remains open.

## 2026-11-26 — Phase 2a live acceptance evidence

- The operator completed real Google OAuth consent locally and verified the channel. A direct Supabase Cloud DEV query for project `kpiiaivxihdnmalrevxn` confirmed `davidndu` (`UCCLNsTuyMFTPT3nz0QhLDJA`), `CONNECTED`, and exactly `https://www.googleapis.com/auth/youtube.readonly` in the granted scopes. The **Verify channel** action refreshed the Google access token on the server and updated the connection's verification timestamp.
- The refresh token is stored in a versioned encrypted envelope under key version `phase2a-v1`. RLS was enabled and direct database privilege probes denied ciphertext reads to `anon` and `authenticated`, denied browser access to the private schema and quota admission RPC, and denied service-role rewrites of both append-only ledger tables. The check returned only metadata and permission results.
- A reload of the signed-in page at `http://127.0.0.1:5173/youtube-connection` restored **Connected**, `davidndu`, the same channel ID, **Channel read consent · Granted**, and **Reply consent · Upgrade required** without a status error. The existing read-only consent was sufficient.

### Live quota ledger

Both rows were admitted by `YouTubeApiGateway` on the active quota project `youtube-lead-discovery-dev`. Each is `channels.list`, with active method-cost version `1`, configured and charged cost `1`, and general bucket `UNITS` (10,000 units/day). Each outcome references the exact admission primary key, records `reached_google = true`, HTTP `200`, and `SUCCESS`. Both use the `America/Los_Angeles` Nov 26 quota window, from `2026-11-26 08:00 UTC` through `2026-11-27 08:00 UTC` (exclusive).

| Action                                              | Admitted at (UTC) | Outcome at (UTC)  | Admission ID and linked outcome foreign key | Correlation ID                         |
| --------------------------------------------------- | ----------------- | ----------------- | ------------------------------------------- | -------------------------------------- |
| Google OAuth callback (`CONNECTION_VERIFY`)         | `19:35:03.247353` | `19:35:03.569345` | `7bb2e75b-e257-43da-8612-8d67db36c996`      | `e73e454b-a1c5-4875-a214-ae24e736b2c8` |
| Owner clicked **Verify channel** (`IDENTITY_CHECK`) | `19:35:26.921278` | `19:35:27.040407` | `e965af77-8546-4bf6-84d6-94bb48e7eced`      | `0ab00d56-f376-438b-ad80-4f905015258c` |

The callback used one unit to establish the authorized channel. **Verify channel** used one unit to confirm the same identity again. This accounts for all **2 / 10,000** app-measured units, with **9,998** estimated remaining. The callback correlation ID also matches the `youtube.connection_established` audit event. Inspection of both handler call sites and the transport boundary check confirmed that the production application sends YouTube Data API requests only from the gateway.

### Final regression and security checks

| Command/check                                                                                    | Result                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                                                                                  | Passed. Formatting, ESLint, type checking, 27 unit/component tests across six files, build, credential-pattern scan, and YouTube transport boundary check. The build emitted its existing bundle-size warning. |
| `npm run test:e2e -- --reporter=list --workers=2`                                                | Passed 6/6 browser regressions in desktop and mobile Chromium.                                                                                                                                                 |
| `deno check supabase/functions/youtube/index.ts`                                                 | Passed Edge Function type checking.                                                                                                                                                                            |
| `deno test --allow-env supabase/functions/youtube/local-flow.fixture.ts`                         | Passed the Edge handler fixture for both origins, including CORS, state/PKCE, cancellation, replay defense, encryption configuration and linked quota outcomes.                                                |
| `npm audit --audit-level=high`                                                                   | Passed with zero vulnerabilities.                                                                                                                                                                              |
| `npx supabase db lint --remote=kpiiaivxihdnmalrevxn --level warning`                             | Passed with zero schema errors.                                                                                                                                                                                |
| `npx supabase db query --remote=kpiiaivxihdnmalrevxn --file tests/integration/phase2a.sql --yes` | Passed. The Cloud DEV fixture ran inside a rollback-only transaction and covered OAuth boundaries, RLS, quota limits and stops, append-only linkage, reconciliation, and Pacific daylight-saving windows.      |
| `npm run supabase:migrations:dry-run` with `SUPABASE_DEV_PROJECT_REF=kpiiaivxihdnmalrevxn`       | Passed. Cloud DEV is up to date.                                                                                                                                                                               |

After the refresh and rollback-only fixture, a second read-only Cloud DEV query returned the same two admission IDs, two linked Google successes, two distinct correlation IDs, and two measured units.

### Vercel deployment and phase status

- Deployed the Phase 2a frontend to the approved project `davidndu419s-projects/youtube-lead-discovery`. Deployment `dpl_5GzUjecbHR4WZCsfQLbAeiQWvPZz` is ready at `https://youtube-lead-discovery.vercel.app`.
- A production Chrome smoke check returned HTTP `200` for `/youtube-connection`, rendered sign-in in a fresh session, and confirmed the bundle points to Cloud DEV. A well-formed status request from the deployed origin produced a browser-readable HTTP `401` with `AUTHENTICATION_REQUIRED`.
- Phase 2a remains **OPEN** pending the signed-in owner's confirmation that the existing channel loads from the Vercel origin. The local live consent, refresh, Cloud DEV quota/security verification, and regression checks passed.

## 2026-12-13 23:00 CET — Phase 2b quota-aware YouTube scanning infrastructure

- Commit/build: uncommitted Phase 2b worktree on `main` (building on `5fba671`); Vercel production deployment `dpl_HRf4fNkNen7vztfUVoeFqDDZj8kK` (`https://youtube-lead-discovery.vercel.app`); Supabase Cloud DEV `kpiiaivxihdnmalrevxn`, Edge Function `youtube` redeployed after final edit.
- Environment and safe fixture identifiers: Windows, Node `v22.20.0`, Deno, Playwright installed Chrome; isolated Phase 1/Quota Guard fixtures (`phase1_<timestamp>_<random>@example.invalid`, cleaned up); rollback-only SQL fixtures (`tests/integration/phase2a.sql`, `tests/integration/phase2b.sql`, `scripts/phase2b-reservation-race.mjs`); live target video `M7lc1UVf-VE` ("YouTube Developers Live: Embedded Web Player Customization", channel `UC_x5XG1OV2P6uZZ5FSM9Ttw`).
- Migrations/configuration version: all 11 migrations (`20261126120000` through `20261213121000`) in local/remote parity (`20261213120000_phase2b_scan_engine.sql` and `20261213121000_phase2b_scan_diagnostics.sql` added); `phase2b-v1` retention classification populated (22 `retention_policies` rows: 18 `REFRESH` at 29/30 days, 4 `DELETE` at 30 days); Edge secret `YOUTUBE_DATA_API_KEY` added alongside existing OAuth/encryption/project secrets.

### Preserved failure and resolution evidence

1. **Initial live-scan OAuth expiry (`REAUTHORIZATION_REQUIRED`):** Job `df43d354-e555-4fb4-b57b-b8ad0fcc2463` (`correlation_id: 2e11f202-7649-4f0c-b3cb-af395eb80d32`) failed refresh before dispatch; reserved 2 units, consumed 0, released 2 (`REAUTHORIZATION_REQUIRED`), recorded `BLOCK_REQUEST` (`charged_estimate = 0`), transitioned `youtube_connections.connection_status` to `REAUTHORIZATION_REQUIRED` via `phase2b_scan_credential`, audited `youtube.reauthorization_required`, and restored `pause_scanning = true`. Operator clicked **Reconnect** at `https://youtube-lead-discovery.vercel.app/youtube-connection` (`youtube.readonly`, verified `2026-12-13 21:36:10.597086+00`).
2. **`commentThreads.list` scope denial (`YOUTUBE_UNAUTHORIZED`):** Job `aa7d741a-f4ee-4fe5-a811-de6ccf7a6cc8` (`correlation_id: 79651ee0-25bd-4ebf-baed-52a171536ffd`) completed `videos.list` (HTTP `200`, `SUCCESS`, 1 unit, attempt `529287aa-1cfc-42b1-b5b6-0b0d04431a29`) and failed `commentThreads.list` (HTTP `403` `insufficientPermissions` -> `YOUTUBE_UNAUTHORIZED`, 1 unit, attempt `bdebb370-9d2a-46bf-8cf4-6e6d5914ad71`) because YouTube Data API v3 rejects `youtube.readonly` OAuth Bearer tokens on `commentThreads.list` and `comments.list`. Resolved without expanding OAuth scopes by configuring `YOUTUBE_DATA_API_KEY` in `YouTubeApiGateway` for public `videos.list`, `commentThreads.list`, and `comments.list` reads while still requiring a `CONNECTED` workspace connection.

### Bounded live Phase 2b acceptance (`M7lc1UVf-VE`, 1-page cap per scan)

| Metric / field                | Scan 1                                                    | Scan 2                                                   |
| ----------------------------- | --------------------------------------------------------- | -------------------------------------------------------- |
| Job ID                        | `d97315a4-aab8-4526-a3dc-a259c9cd1b4c`                    | `540c2007-4f5a-4357-8f9c-f4d8a5b7349e`                   |
| Correlation ID                | `69f0b39a-9dd4-4aae-8e85-c329b25dbf09`                    | `c5402cdc-896e-4e93-88dd-bcf7beb003c9`                   |
| Status / reason               | `PARTIAL` / `PAGE_LIMIT`                                  | `PARTIAL` / `PAGE_LIMIT`                                 |
| Reservation ID / state        | `afc4c03b-b146-43c4-8793-d6dce9080b89` / `CONSUMED`       | `0b4475e6-390a-4776-a9bc-372043d5c9be` / `CONSUMED`      |
| Reserved / consumed / rel.    | `2` / `2` / `0`                                           | `2` / `2` / `0`                                          |
| Pages fetched                 | `1`                                                       | `1`                                                      |
| Comments observed / stored    | `10` observed / `10` newly inserted                       | `10` observed / `0` newly inserted (`10` deduped)        |
| `videos.list` attempt         | `f79c47fb-9e9a-47d3-ab7b-92d1a94638d5` (HTTP 200, 65 ms)  | `f0b24d99-bdf0-422e-83c8-108cb87dc702` (HTTP 200, 43 ms) |
| `commentThreads.list` attempt | `a3deae92-0a46-439e-ac98-f4479b84f58f` (HTTP 200, 100 ms) | `1abdd177-d78f-4432-b2e7-1a18ef5e6723` (HTTP 200, 61 ms) |

- Database verification: `comments` for `M7lc1UVf-VE` went from `before: { total: 0, distinct_ids: 0 }` to `after: { total: 10, distinct_ids: 10 }`; `campaign_videos` recorded `last_observed_comment_id = UgwHl66UfZ9nnEtx8194AaABAg`, `newest_comment_at = 2026-12-08 06:24:33+00`, `pages_fetched = 2`, `comments_fetched = 20`, `new_comments_inserted = 10`, and preserved `scan_cursor` (`parents: [{ id: "Ugyxov6cZcjINCHs2fZ4AaABAg", thread: "Ugyxov6cZcjINCHs2fZ4AaABAg" }]`, `threadsDone: false`, `threads` page token).
- Both scans ran in the `2026-12-13 08:00:00+00`–`2026-12-14 08:00:00+00` Pacific quota window (`units_today = 8` across `10` ledgered attempts, `pause_scanning = true` restored).

### Validation and security matrix

| Command / check                                                                                      | Exact result                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                                                                                      | Passed — Prettier, ESLint (`--max-warnings 0`), strict `tsc -b`, 53/53 Vitest tests across 8 files (including 22 `scan.test.ts` and 4 `QuotaGuardPage.test.tsx`), `vite build` (existing 761.79 kB chunk warning), `check:secrets`, `check:youtube-boundary`.                                                    |
| `npm run test:e2e -- --reporter=list --workers=2`                                                    | Passed — 6/6 Playwright desktop and mobile tests.                                                                                                                                                                                                                                                                |
| `deno check supabase/functions/youtube/index.ts` & `deno test --allow-env ...local-flow.fixture.ts`  | Passed — Edge typecheck and OAuth/CORS/PKCE/ledger fixture.                                                                                                                                                                                                                                                      |
| `supabase migration list` / `db push --dry-run` / `db lint --level warning` (`kpiiaivxihdnmalrevxn`) | Passed — 11/11 migrations in remote parity, `upToDate: true`, zero schema lint errors.                                                                                                                                                                                                                           |
| `supabase db query --file tests/integration/phase2a.sql` & `phase2b.sql` (`--yes`)                   | Passed — rollback-only Cloud DEV suites verified RLS/privileges, reservation holds/expiry/release, lease expiry/reclaim, checkpoint commit, failure classification, deduplication, `phase2b_guard`, and `phase2b_scan_credential`.                                                                               |
| `node scripts/phase2b-reservation-race.mjs`                                                          | Passed — two independent Cloud DEV transactions contended on `phase2b_reserve`; one acquired, one blocked, both rolled back.                                                                                                                                                                                     |
| `node scripts/phase1-cloud-integration.mjs --quota-guard` (`scripts/phase2b-hosted-guard.mjs`)       | Passed — verified Vercel `/quota-guard` (`youtube-lead-discovery-dev`, `General` 10000, `Search` 100, `Video upload` 100, `App measured / estimated`, `Estimated remaining`, `Pacific reset`, `Latest reconciliation`, jobs, reservations, usage, blocked/deferred, 4 controls, 5 audits, member/outsider 403s). |
| `node scripts/phase2b-live-dev.mjs`                                                                  | Passed — two bounded 1-page scans via `pg_cron`/`youtube/tick`, 10 comments stored, 0 duplicates on scan 2, 4/4 linked `SUCCESS` outcomes.                                                                                                                                                                       |
| `npm audit --audit-level=high`                                                                       | Exited 1 — 1 critical dev-dependency advisory (`cross-spawn@7.0.6` under `eslint@9.39.5`) and 1 low advisory (`minimatch`); 0 runtime bundle advisories reported.                                                                                                                                                |

- Known gaps/limitations: daily retention execution worker belongs to Phase 9 (`phase2b-v1` policies and `source_data_*` timestamps are in place); `npm audit` reports dev-only `cross-spawn@7.0.6` under pinned `eslint@9.39.5`; existing Vite chunk-size warning remains.
- Owner and next phase: Phase 2b complete; ready for Phase 3 (campaigns, people, comments, scheduling) upon explicit authorization.

## 2026-12-16 — Phase 3 campaigns

Supabase Cloud DEV project `kpiiaivxihdnmalrevxn` has the campaign migration and updated `youtube` function. The CLI labels this designated project's primary branch production. Remote list and dry-run identified only `20261216120000_phase3_campaigns.sql` before application. All 12 migrations matched afterward. Cloud DB lint passed on retry and database TypeScript types were regenerated.

| Check                           | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local regression                | Format, ESLint, strict TypeScript, 56 Vitest tests covering campaign controls and global pause, production build, credential scan and transport boundary passed. Vite emitted its existing bundle-size warning (772 kB minified). All six desktop/mobile Playwright regression cases passed.                                                                                                                                                                                                                                                                                                                                                                          |
| Edge and prior cloud regression | Deno checked the Edge entry point. The dedicated Deno OAuth/browser fixture passed. Gateway and scan Vitest fixtures passed under Vitest. The Phase 1 security integration, hosted Quota Guard browser suite, rollback-only Phase 2a and Phase 2b SQL suites and concurrent reservation race passed.                                                                                                                                                                                                                                                                                                                                                                  |
| Campaign domain                 | Rollback-only `tests/integration/phase3.sql` passed. It exercises draft idempotency, interval validation/editing, duplicate attachment, two-video independent success and failure, one-time completion, immediate rescanning, continuous due work, global pause, pause/resume/stop, deactivation, audit and privileges.                                                                                                                                                                                                                                                                                                                                               |
| Authenticated browser           | Mobile Chrome ran the current loopback frontend against deployed Supabase Auth and Edge Functions. The owner created a draft and validated two distinct public videos. Playlist and duplicate input produced readable errors. Member detail, admin edit, member mutation denial, anonymous denial, cross-workspace denial and deactivation passed. The isolated draft workspace used fixture connection state and the real public-read API key. Its two `videos.list` validations consumed two units. Draft, connection and account fixtures were cleaned up.                                                                                                         |
| Live worker and schedule        | The real connected DEV workspace reused its previously gateway-validated operator video `M7lc1UVf-VE`. One-time and Scan Now each observed ten comments, storing two and zero respectively. The continuous initial and forced-due recurring jobs each observed ten and stored zero. The final workspace count for that video was 12 rows and 12 distinct YouTube comment IDs. All four jobs ended partial at the configured one-page limit and consumed two units apiece. The continuous fixture was paused, resumed, made due in PostgreSQL and stopped. Both campaigns retained their history with null next runs. The original global scanning pause was restored. |
| Dependency audit                | Full audit exited 1 with one critical development-only `cross-spawn` finding and one low `minimatch` finding. The runtime-only audit reported zero vulnerabilities.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

One Cloud CLI read timed out after the repeated one-time job finished. A subsequent read verified both results and cleanup, and the continuous-only acceptance runner finished successfully. The four live scan jobs plus two video validations consumed ten units. The isolated two-video fixture covered attachment, the SQL fixture covered mixed outcomes, and the real connected workspace covered provider dispatch, reservations, deduplication and recurrence.

Two December 16 deployment attempts timed out at the Vercel OAuth refresh endpoint. On December 17, Vercel deployment `dpl_DENSxAngdkD7k6RjdRUrSzACUKch` reached READY and the existing DEV alias switched to the Phase 3 build.

The post-deploy signed-in Chrome run on `youtube-lead-discovery.vercel.app` passed the Quota Guard and mobile campaign suites against Cloud DEV. It covered draft creation, invalid and duplicate URLs, two real video validations, deactivation and owner/admin/member/outsider/anonymous access. This repeat used two additional validation units, bringing total measured Phase 3 acceptance usage to **12 units**. Quota Guard now includes campaign names in its recent jobs table. The final local run passed 56 Vitest cases, six Playwright cases, the production build, lint, typecheck, formatting, credential scan and transport check. Phase 3 acceptance passed.

## 2026-12-17 — Phase 4 deterministic relevance

Cloud DEV `kpiiaivxihdnmalrevxn` applied migration `20261217120000_phase4_relevance.sql` after explicit confirmation of the production-labeled DEV target. The remote dry-run listed only that migration. After application all 13 migrations matched, the dry-run was up to date, DB lint found zero errors and TypeScript database types were regenerated. Twelve legacy associations were recovered from unambiguous saved-page evidence.

| Check                         | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database integration          | The rollback-only Phase 2a, 2b, 3 and 4 SQL suites passed against Cloud DEV. In Phase 4 a lease-checked page commit evaluated eight comments under v1, three relevant and five filtered. Assignment to v2 preserved the existing review until explicit reprocessing. Eight additional v2 records remained alongside all eight v1 records. Repeating the request processed zero.                                                                                                                                                       |
| Configuration and permissions | Checked case, whitespace, punctuation, decomposed Portuguese accents, whole-phrase boundaries, positive and exclusion weights, hard exclusions, threshold equality and disabled signals. Duplicate normalized phrases and editing a published version were rejected. Owner and admin configuration, member reads and mutation denial, anonymous permissions, cross-workspace denial, threshold and archive audits passed.                                                                                                             |
| Hosted operator acceptance    | Deployment `dpl_ujNrw88aX2agrp2N8eT4QyZmsoLY` reached READY on the DEV alias. Mobile Chrome signed into a temporary workspace, created and activated a bilingual profile, assigned it to a campaign with two stored comments, reprocessed them and reviewed both filtered explanations. Exactly one comment qualified, one matched a hard exclusion, and a second run processed zero. Phase 4 used zero YouTube units.                                                                                                                |
| Phase 0–3 regression          | Six desktop/mobile Playwright checks, Phase 1 cloud integration, authenticated Quota Guard, two-video campaign acceptance, concurrent reservation contention, Deno Edge typecheck and OAuth fixture passed. Two bounded standalone scans used four units. Four campaign scans exercised one-time, Scan Now and continuous scheduling and used eight units. Each observed ten comments and inserted zero. Two video validations used two further units. The workspace still held 12 distinct stored comments for the regression video. |
| Dependencies                  | Full npm audit exited 1 with the known critical development dependency `cross-spawn` and low `minimatch` advisories. The production-dependency audit found zero vulnerabilities.                                                                                                                                                                                                                                                                                                                                                      |

The first local SQL run caught a standalone scan with a null campaign ID. The signed-in browser fixture caught the new-profile route passing the literal string “new” as a UUID. Both regressions were fixed before deployment. Transient DNS and approval-review failures delayed hosted checks. The final hosted run passed. Only the static build output was uploaded to Vercel. The build retains its existing bundle-size warning.

Historical membership recovery requires matching page evidence. Older intermediate refreshes with overwritten timestamps can be missing. Reprocessing is synchronous and atomic per campaign. Historical evaluations retain derived evidence; current review text comes from the available source comment.

Final `npm run check` passed formatting, ESLint, strict TypeScript, all 57 Vitest cases in 10 files, production build, credential scan and transport-boundary check. All 24 Phase 4 acceptance criteria passed. An earlier interrupted browser run left one empty fixture workspace. Its exact test identity, zero members, zero user profiles and zero campaigns were verified before cleanup.
