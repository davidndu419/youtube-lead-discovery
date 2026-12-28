# Architecture Review

## Conclusion

The specification is implementable with a modular Supabase architecture. The initial review concerns are preserved below for traceability; the six pre-code approval gates were resolved by the architecture approval on 2026-11-19. Remaining phase-specific clarifications are governed by the selected resolutions in this document and the roadmap.

The recommended architecture is intentionally optimized for one operator, one workspace and one Cloud project: one React client, one Supabase deployment, PostgreSQL-backed durable work and one enforced YouTube gateway. It avoids premature microservices and allocation administration while keeping workspace/project keys, provider adapters and service contracts extensible.

## Key decisions

| Decision                                                          | Rationale                                                                                                                      |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Modular monolith on Supabase                                      | Lowest operational burden for the initial deployment while retaining domain boundaries.                                        |
| PostgreSQL durable queues with short leased workers               | Browser requests and long serverless invocations are unreliable for paginated scans/polling.                                   |
| Complete schema baseline in Phase 1, feature activation later     | Allows Phase 2b ingestion and satisfies the foundational-schema rule without pretending Phase 3 is already delivered.          |
| Explicit `potential_engagements` and `monitored_threads` entities | Required workflow state is not safely representable by the listed base tables alone.                                           |
| Immutable keyword/rule versions                                   | Historical qualification must remain explainable after edits.                                                                  |
| Progressive Google consent                                        | Meets least-privilege intent while allowing write scope when publication is enabled.                                           |
| Database uniqueness plus idempotency keys                         | Network, scheduler and polling delivery are at-least-once; side effects must remain exactly-once from the product perspective. |
| Separate meters and hard stops                                    | YouTube, AI and translation quotas are independent and must never be conflated.                                                |

**Status:** approved on 2026-11-19. The additional persistence entities, field-level retention approach and initial one-operator/one-workspace/one-connection/one-project assumptions are also approved. Multi-project administration, allocation management and quota borrowing remain out of scope for the initial release.

## Risk register

| Risk                                                   | Impact                                              | Mitigation and release evidence                                                                                                                                                                                     |
| ------------------------------------------------------ | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| YouTube quota exhausted or mis-accounted               | Scans/monitoring stop; replies may be starved       | Single gateway, versioned costs/buckets, per-page atomic reservations, Pacific windows, hard stops, reconciliation variance alerts and safe checkpoints. Prove gateway non-bypass and concurrent reservation tests. |
| Published method costs or actual project limits change | Incorrect estimates/hard stops                      | Treat values as effective-dated configuration; verify official docs and Cloud project before staging/production and record source/date. Never present estimate as Google balance.                                   |
| OAuth verification or write scope delays               | Production publication unavailable                  | Begin consent-screen/scopes/privacy-domain work early; progressive consent; test-mode account plan; make read/manual review useful while write approval is pending.                                                 |
| Refresh-token theft or revocation                      | Account compromise or retry storm                   | Envelope encryption/key versioning, server-only access, least privilege, rotation, revocation handling and `REAUTHORIZATION_REQUIRED` circuit breaker.                                                              |
| Scheduler/worker crash or backlog                      | Lost/late scans and bursty recovery                 | Durable queue, atomic claims, expiring leases, page checkpoints, pacing, backlog alerts and restart recovery tests.                                                                                                 |
| Duplicate comments/People/qualifications               | Corrupt CRM history and duplicate engagement        | External-ID unique constraints, transactionally created associations and only-new-comment processing. Test overlapping pages and concurrent jobs.                                                                   |
| Duplicate reply after timeout                          | Public spam and reputational harm                   | Durable reply key, `PUBLICATION_UNKNOWN`, thread reconciliation through gateway and no blind insert retry.                                                                                                          |
| Duplicate response/notification from pollers           | Noisy inbox and inaccurate unread counts            | Unique YouTube message ID plus event key; atomically activate conversation/message/notification.                                                                                                                    |
| Cross-workspace data leak/RLS bypass                   | Severe privacy/security incident                    | RLS on every exposed table, server membership re-check, no browser service key, two-workspace adversarial CRUD/RPC tests and policy review.                                                                         |
| AI free tier/model changes                             | AI work stops or accidental spend                   | Free-approved allowlist, cost-zero gate, Gemini/Groq adapters, independent usage, bounded fallback to Manual Mode, no billing credentials/paid endpoints.                                                           |
| Translation provider limits/quality                    | Missing or unsafe outgoing translation              | Independent adapter/meter/pause, source preservation, cache, clear failure state and mandatory manual preview confirmation.                                                                                         |
| Incorrect YouTube response semantics                   | Conversation activates on unrelated thread activity | Define and test the precise thread/author/time correlation rule; never claim nested reply linkage the API does not expose.                                                                                          |
| Retention policy misapplied                            | Policy breach or excessive deletion                 | Field-level data classification, effective-dated policy, daily refresh/delete jobs, legal/policy review, deletion evidence without content and dry-run reports.                                                     |
| Serverless execution limits                            | Partial scans/timeouts                              | One page/bounded batch per lease, continuation jobs and checkpoints rather than long functions.                                                                                                                     |
| Production observability gaps                          | Silent job or compliance failure                    | Metrics/alerts for scheduler lag, stuck leases, quota variance, unknown publication, retention backlog and OAuth health.                                                                                            |
| Backup or migration failure                            | Data loss/downtime                                  | Staging migrations, pre-change backups, forward repair scripts, restore drills and documented recovery objectives.                                                                                                  |

## Specification consistency findings

### 1. Filename mismatch

Original concern: the requested authoritative hyphenated filename did not match the repository's underscore-named variant.

**Resolved 2026-11-19:** the authoritative file is renamed to and referenced as `docs/technical-specification.md`.

### 2. Phase 0 exit criteria overlaps Phase 1

Phase 0 says authentication and isolation are implemented/tested before feature development, while Phase 1 explicitly implements them. Resolution: Phase 0 delivers configured Auth infrastructure, shell and test harness; Phase 1 completes user flows, workspace creation, RLS and isolation tests. Phase 1 is the gate to feature work.

### 3. Phase 2b needs data assigned to Phase 3

Phase 2b must scan a video and store comments without duplicates, but Phase 3 says to create campaign, Person and comment tables. The specification also requires the complete schema from the beginning. Resolution: apply the dependency-complete baseline schema in Phase 1; Phase 2b uses the minimal campaign/video/comment ingestion paths; Phase 3 activates full campaign/People/qualification behavior and UI. Document this as ownership, not a phase merge.

Early Phase 2b test-scan comments must carry explicit pending identity/qualification states. Phase 3 and Phase 4 drain those states idempotently using the same production pipeline before normal campaign scheduling is enabled; otherwise the phased delivery would violate the rule that every new comment enters the shared pipeline.

### 4. Foundational audit/retention work is repeated in Phase 9

The required-order section says basic daily retention and consequential audit logging cannot wait for analytics, while Phase 9 says implement them. Resolution: create audit logging in Phase 1 and add OAuth/quota/campaign coverage alongside those phases. Introduce the basic daily refresh/delete worker before real YouTube data is retained (Phase 2b gate). Phase 9 completes deletion UI, expanded audit coverage, policy reporting, monitoring and acceptance tests.

### 5. Phase 8 references translation before Phase 7

Phase 8 precedes Phase 7 but asks for translation preview. Resolution: Phase 8 creates translation-neutral composer hooks and shows an explicit unavailable/disabled state. Phase 7 supplies the provider, preview and confirmation workflow. Phase 8 is complete without provider-backed translation because its acceptance criterion concerns response activation and notification; final product completion still requires Phase 7 integration tests.

### 6. Phase 5 references AI-dependent publishing before Phase 6

Approval and automatic modes are described in Phase 5, but AI drafts arrive in Phase 6. Resolution: Phase 5 implements the generic draft/approval state machine and manual publication. Automatic publication remains hard-disabled. Phase 6 connects AI-created drafts and permits automatic mode only after explicit global and campaign authorization.

### 7. Conversation activation wording exceeds likely API structure

Original concern: the specification says the person replies “to the operator's published reply/comment,” while YouTube exposes replies in a top-level comment thread rather than arbitrary nested reply linkage.

**Resolved 2026-11-19:** activate only for a newly observed, unprocessed reply authored by the tracked Person, in the same tracked top-level thread, published after the application's confirmed first reply, and not authored by the connected operator channel. Do not require the reply's `parentId` to equal the application's reply ID. Stronger linkage may be adopted later only if the API supports it.

### 8. Historical keyword snapshots are under-modeled

An integer version on a mutable profile/keyword table cannot reproduce prior matches. Resolution: immutable profile-version and version-entry tables, referenced by each campaign scan/qualification.

**Resolved 2026-11-19:** immutable keyword-profile versions and immutable Manual Mode rule-set versions are approved and required.

### 9. Required records missing from the base table list

The workflow needs persistent Potential Engagement review state, tracked threads before conversation activation, durable monitor jobs, translation cache/records, push subscriptions/delivery attempts and workload pause states. Add these entities as documented in `DATABASE_SCHEMA.md`; this is clarification of specified behavior, not new product functionality.

**Resolved 2026-11-19:** the additional persistence entities in `DATABASE_SCHEMA.md` are approved.

### 10. Notification implementation is split

Phase 8 requires one in-app notification on first response; Phase 9 owns broader notifications/browser push. Resolution: implement idempotent in-app response notifications and bell/deep link in Phase 8. Add preferences, other event types, optional push and delivery operations in Phase 9.

### 11. OAuth scope timing is ambiguous

Original concern: the product requires read and write capabilities but also least privilege.

**Resolved 2026-11-19:** use progressive Google OAuth consent, store granted scopes and require explicit scope elevation before YouTube reply publishing. Do not assume an API key can write.

### 12. Retention rules need a verified field-level interpretation

Original concern: the general 30-day statement is not enough to decide the fate of every raw and derived field.

**Resolved 2026-11-19:** use the field-level retention classification approach. Production remains blocked until current official policy is reviewed and every relevant field is assigned refresh, deletion, redaction or permitted derived-retention behavior.

### 13. Status models are not fully enumerated

Campaign, connection, qualification, publication and retention statuses appear in prose with partially different lists. Resolution: create one state-transition catalogue before migrations, including allowed transitions, terminal states, actor and recovery behavior. UI labels derive from this catalogue.

### 14. Role permissions and workspace lifecycle are underspecified

Roles exist but exact capabilities, invitations, ownership transfer and deletion authority do not. Resolution for initial release: one owner, no invitation UI, documented owner/admin/member matrix, no last-owner removal, and owner-only destructive/integration controls. Future membership UX requires a separate approved scope.

### 15. Global versus campaign AI fallback needs history semantics

The spec says fallback may set campaign processing to Manual Mode for new comments, but does not say whether this mutates the chosen campaign mode permanently. Resolution: store configured mode separately from effective processing mode/fallback state. Fallback affects new tasks until controlled recovery; historical outcomes retain their actual mode and provider/rule version.

## Features requiring internal slicing

These remain single mandated phases but should be delivered as ordered work packages:

- Phase 2b: URL/metadata; durable scan worker; reservations/checkpoints; ingestion; operational Quota Guard UI.
- Phase 5: draft state machine; manual publish; timeout reconciliation; approval plumbing; rate/kill controls.
- Phase 8: monitored-thread scheduler; response transaction; inbox read model; composer/publication reuse; unread/filter UI.
- Phase 9: foundational-work completion audit; analytics; notification expansion/push; retention/deletion; monitoring/alerting.
- Phase 10: security/reliability suites; policy/provider verification; performance/accessibility; backup/restore and operational runbooks.

## External dependencies and gates

- Supabase projects for local/staging/production and access to Auth, database, Edge Functions and Cron.
- Google Cloud project, YouTube Data API enablement, OAuth consent configuration, verified redirect domains, credentials and actual quota/bucket settings.
- A YouTube test channel and controlled videos/comments for write and monitor testing.
- Free-approved Gemini and Groq keys/models with current terms verified; no billing-based fallback.
- An independently configured free translation provider or approved free model.
- Browser push VAPID/application keys only when Phase 9 optional push is enabled.
- A selected hosting/observability provider, production domains, secret store and incident contacts.
- Policy/privacy documentation and review needed for OAuth verification, retention and user deletion.

## Architecture approval gates

Phase 2a records an immutable ledger admission before the external HTTP request and inserts the outcome separately. This preserves evidence if a worker stops during dispatch and guards concurrent capacity using a project transaction lock. Pending and network-uncertain admissions remain conservatively counted until observed reconciliation. Review actual Google Cloud quota and controlled consent before completing the phase.

All pre-code gates were approved on 2026-11-19:

1. Phase-boundary resolutions are accepted.
2. Added schema entities and immutable version strategy are accepted.
3. Progressive OAuth consent is accepted.
4. Exact top-level-thread response activation semantics are accepted.
5. Field-level retention review is accepted and remains a production gate.
6. The modular monolith and PostgreSQL durable-job approach are accepted.

## Phase 5 scope decision, 2026-12-18

The approved implementation brief moves identity, cross-campaign discovery history and candidate review into Phase 5. The earlier Phase 5 publishing proposal is deferred. Per-campaign-comment candidates preserve multiple relevant comments from a single author and retain their original evaluation after reprocessing. The product permits unresolved candidates and restricts People creation to channels observed on qualifying sources.

## Phase 7 ? Independent translation

The translation worker shares the existing publication pipeline and uses independent workspace quota holds. Provider-wide free capacity and permission for external data transfer remain release gates. See [Phase 7](PHASE7.md).

## Phase 9 operations (2026-12-25)

YouTube derived-data restrictions conflict with scoring and profiles. Keep acquisition restricted. A successful scheduler run cannot prove remote revocation or complete erasure. Validate residual identifiers, backups, downstream caches and manual review throughput before release. See the [operating guide and compliance evidence register](PHASE9.md).

## Phase 10 engineering (2026-12-28)

III.L analytics exceptions do not establish permission to score commenters. Keep acquisition and evaluation restricted. Obtain written clarification and product approval before any change. See the [Phase 10 report](PHASE10.md).
