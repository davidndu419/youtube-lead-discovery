# Phase 7 ? Multilingual communication

## Operator workflow

Open Translation Settings to enable or pause translation, choose an operator display language, configure incoming automation and outgoing previews, and review capacity, provider readiness, cache and recent jobs. Translation defaults are independent of AI Mode and YouTube quota. Changing the display language does not rewrite original content.

Campaign language preferences include expected and preferred reply languages, incoming automation and detection. Shared comments receive a local heuristic at ingestion, before campaign association. Disabling detection suppresses automatic translation based on that heuristic for the campaign. Conversation ingestion can instead use the expected language. Uncertain text can remain undetermined. Check or override the language before relying on a suggestion.

Supported interface choices are English, Spanish, French, Portuguese, Brazilian Portuguese, German, Arabic, Hindi, Japanese and simplified and traditional Chinese. Provider capabilities differ. Live pair quality and coverage remain unverified.

Campaign comments, Potential Engagements, People history and Conversations retain originals with optional translated views. Use the original when processing is paused, unavailable or over budget. A cached preview or a manually entered translation can be reviewed without a live provider. Check the target and confirm the exact final public text. Editing the source, target or translation requires fresh confirmation. Use the original-text control to abandon translation. Confirmation alone never publishes.

## Provider policy and privacy

Reviewed 24 December 2026. [DeepL's quickstart](https://developers.deepl.com/docs/getting-started/quickstart) documents a separate Free endpoint, the reason for selecting DeepL API Free as the default. The adapter requires a Free-format key ending in `:fx`. [Azure Translator pricing](https://azure.microsoft.com/en-us/pricing/details/translator/) lists F0 with two million characters per month. Its endpoint also serves paid accounts. A key alone cannot establish F0 eligibility.

Only server secrets DEEPL_API_KEY (legacy alias TRANSLATION_API_KEY) or AZURE_TRANSLATOR_KEY and optional AZURE_TRANSLATOR_REGION are recognized. Never put them in Vite variables. No key is required for local detection, manual translations or synthetic tests. The Edge Function fixes freeVerified and transferAllowed to false for both adapters. The authenticated health response exposes readiness flags only. No paid tier, AI fallback or automatic purchase path exists. Provider mocks do not demonstrate live account status.

Before any external text transfer, Phase 12 requires explicit authorization and evidence of free-only enforcement, provider account limits across all consumers, allowed processing of YouTube data, privacy and retention terms, supported language pairs and appropriate redaction. Keep both AI and translation locks in place pending that review.

## Request and storage lifecycle

The authenticated phase7 RPC checks workspace capabilities. It owns configuration, overrides, cache invalidation, request admission and draft review. A minute cron job leases private.translation_jobs with opaque short-lived tickets. The translation function calls service-only phase7_worker to claim, reserve, record and finalize. Provider traffic belongs in the shared translation adapter. The browser cannot write usage or cache rows directly.

The cache identity includes workspace, source hash, languages, provider, model, normalization and configuration versions. Source changes, language overrides, explicit invalidation, provider changes and expiry prevent stale reuse. Original messages remain separate. Translation records follow source deletion and a 30-day classification. Draft previews follow draft retention. Hashes, metadata, usage and audit events have separate derived-data classifications. Classification does not prove a purge ran. Do not disable immutable ledger triggers for test cleanup.

Workspace-wide advisory locking protects 24-hour request and rolling 30-day character holds across both adapters. Per-provider throttling and cooldowns apply separately. Cache hits consume no provider allowance. Local usage estimates are not provider account balances. Retry after correcting a failure or after limits recover. Pausing cancels pending work. A stale worker must not replace a changed or confirmed draft.

The Phase 8 submit path checks ownership, target, confirming actor, exact text and hash before queueing a translated reply. Original composition, language and translation metadata travel with the existing reply job. AI approvals retain AI job provenance. Existing write-scope, workload, reconciliation, monitoring and conversation controls still apply.

## Verification

Run `npm run check`, `npm run test:e2e`, Deno checks on the four Edge entry points and Deno tests for the shared AI and translation fixtures and YouTube local flow. Run tests/integration/phase7.sql in its rollback transaction and scripts/phase7-reservation-race.mjs against the explicitly verified project. The authenticated browser harness uses `npm run test:phase1:integration -- --inbox --translation`. It uses synthetic history, cached incoming text, mocked policy and quota responses and unconnected workspaces. Database tests exercise actual quota denial. No real public replies are part of this acceptance.

See [testing evidence](TESTING_LOG.md). Live translation, real account billing isolation, external data approval, provider quality and real publication remain on the Phase 12 register. Phase 10 hardening includes bundle splitting, provider-wide budget reconciliation and dependency re-audits.
