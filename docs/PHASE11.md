# Phase 11 — operator experience

Scope is limited to UI implementation, synthetic checks and technical deployment. Production release and manual usability acceptance are outstanding.

## Decisions and traceability

The [Phase 10 audit](UI_UX_AUDIT.md) is the baseline. The plan was to preserve routes and server decisions, simplify navigation and setup first, group work around campaign and conversation tasks, then compare the same synthetic screens at phone and desktop sizes. See the [design system](DESIGN_SYSTEM.md) and [operator guide](USER_GUIDE.md).

| Operator goal               | Entry point                                                 | Guard or limitation                                                                           |
| --------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Understand what to do next  | Overview, persistent setup checklist, Help & Setup          | Example runs independently of external services                                               |
| Organize videos             | Campaigns, draft wizard, detail links                       | Save each change explicitly. Starting is separate                                             |
| Understand a match          | Keyword Management, Lead Discovery                          | Worked examples use the Phase 4 rollback fixture. No second engine or live scoring permission |
| Review prior activity       | Engagements and People                                      | Existing channel IDs and permitted history only                                               |
| Prepare a public response   | Engagement detail, optional translation, final confirmation | Channel, destination, exact wording and dispatch eligibility                                  |
| Follow up                   | Conversation list, public thread, Notifications             | Same person and thread after first published reply                                            |
| Review limits and stop work | Quota Guard, Settings, connection and provider pages        | Backend controls, roles and verification remain authoritative                                 |

Existing Supabase project kpiiaivxihdnmalrevxn is shared by the authorized Cloud DEV tests and the hosted app. No migrations, function deployments, credentials, schedules or Google Cloud changes required. No new dependency for the interface. Updated minimatch dependency resolutions following the development audit.

## Visual review

Baseline commit c4c2f1ed14ce12477a37f429175b2df68a5b4628. [Before](phase11/before/) and [after](phase11/after/) use synthetic workspace snapshots. A capture shows the viewport, not the full scrollable page. The previous 390px Overview needed 451px.

| View                  | Desktop                                                                                                         | Phone                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| auth                  | [before](phase11/before/1366-auth.jpg) / [after](phase11/after/1366-auth.jpg)                                   | [before](phase11/before/390-auth.jpg) / [after](phase11/after/390-auth.jpg)                                   |
| overview              | [before](phase11/before/1366-overview.jpg) / [after](phase11/after/1366-overview.jpg)                           | [before](phase11/before/390-overview.jpg) / [after](phase11/after/390-overview.jpg)                           |
| campaigns             | [before](phase11/before/1366-campaigns.jpg) / [after](phase11/after/1366-campaigns.jpg)                         | [before](phase11/before/390-campaigns.jpg) / [after](phase11/after/390-campaigns.jpg)                         |
| campaigns new         | [before](phase11/before/1366-campaigns-new.jpg) / [after](phase11/after/1366-campaigns-new.jpg)                 | [before](phase11/before/390-campaigns-new.jpg) / [after](phase11/after/390-campaigns-new.jpg)                 |
| detail                | [before](phase11/before/1366-detail.jpg) / [after](phase11/after/1366-detail.jpg)                               | [before](phase11/before/390-detail.jpg) / [after](phase11/after/390-detail.jpg)                               |
| keyword management    | [before](phase11/before/1366-keyword-management.jpg) / [after](phase11/after/1366-keyword-management.jpg)       | [before](phase11/before/390-keyword-management.jpg) / [after](phase11/after/390-keyword-management.jpg)       |
| lead discovery        | [before](phase11/before/1366-lead-discovery.jpg) / [after](phase11/after/1366-lead-discovery.jpg)               | [before](phase11/before/390-lead-discovery.jpg) / [after](phase11/after/390-lead-discovery.jpg)               |
| potential engagements | [before](phase11/before/1366-potential-engagements.jpg) / [after](phase11/after/1366-potential-engagements.jpg) | [before](phase11/before/390-potential-engagements.jpg) / [after](phase11/after/390-potential-engagements.jpg) |
| people                | [before](phase11/before/1366-people.jpg) / [after](phase11/after/1366-people.jpg)                               | [before](phase11/before/390-people.jpg) / [after](phase11/after/390-people.jpg)                               |
| conversations         | [before](phase11/before/1366-conversations.jpg) / [after](phase11/after/1366-conversations.jpg)                 | [before](phase11/before/390-conversations.jpg) / [after](phase11/after/390-conversations.jpg)                 |
| thread                | [before](phase11/before/1366-thread.jpg) / [after](phase11/after/1366-thread.jpg)                               | [before](phase11/before/390-thread.jpg) / [after](phase11/after/390-thread.jpg)                               |
| notifications         | [before](phase11/before/1366-notifications.jpg) / [after](phase11/after/1366-notifications.jpg)                 | [before](phase11/before/390-notifications.jpg) / [after](phase11/after/390-notifications.jpg)                 |
| ai control centre     | [before](phase11/before/1366-ai-control-centre.jpg) / [after](phase11/after/1366-ai-control-centre.jpg)         | [before](phase11/before/390-ai-control-centre.jpg) / [after](phase11/after/390-ai-control-centre.jpg)         |
| translation settings  | [before](phase11/before/1366-translation-settings.jpg) / [after](phase11/after/1366-translation-settings.jpg)   | [before](phase11/before/390-translation-settings.jpg) / [after](phase11/after/390-translation-settings.jpg)   |
| youtube connection    | [before](phase11/before/1366-youtube-connection.jpg) / [after](phase11/after/1366-youtube-connection.jpg)       | [before](phase11/before/390-youtube-connection.jpg) / [after](phase11/after/390-youtube-connection.jpg)       |
| quota guard           | [before](phase11/before/1366-quota-guard.jpg) / [after](phase11/after/1366-quota-guard.jpg)                     | [before](phase11/before/390-quota-guard.jpg) / [after](phase11/after/390-quota-guard.jpg)                     |
| settings              | [before](phase11/before/1366-settings.jpg) / [after](phase11/after/1366-settings.jpg)                           | [before](phase11/before/390-settings.jpg) / [after](phase11/after/390-settings.jpg)                           |

## Automated validation and deployment evidence

- The implementation reached main as [4df13cc](https://github.com/davidndu419/youtube-lead-discovery/commit/4df13ccfd3efbd1bb642d6aa5f99354167b1fffc). The [hosted application](https://youtube-lead-discovery.vercel.app) served that revision. A local Vite build with the same public build metadata matched all 27 JavaScript and CSS assets byte for byte. [fac3a86](https://github.com/davidndu419/youtube-lead-discovery/commit/fac3a863904d2a16d7e201f1321a5a2492ab7465) groups diagnostic details, adds test coverage and improves mobile quota legibility. Use the deployed build SHA to verify the final revision.
- [GitHub Actions](https://github.com/davidndu419/youtube-lead-discovery/actions/runs/52741755443) did not start its validation job. GitHub reported an account billing lock. Local checks are separate from CI.
- Prettier, ESLint, strict TypeScript, 68 Vitest tests across 13 files, eight Playwright cases, production build, credential scan and YouTube, AI and translation transport boundaries. The full and runtime npm audits returned zero vulnerabilities after the development dependency update. Deno checked four entry points and ran ten offline cases.
- Performance baseline was 699,610 initial bytes and 205,334 compressed. The final local build measured 701,410 initial bytes and 205,972 compressed, 264,468 for the largest chunk and 900,785 total. Limits are 740,000 initial, 220,000 compressed and 500,000 per chunk. The total includes lazy routes.
- Supabase migration history matched 28 local migrations. Dry run had no pending change and schema lint passed. All ten SQL integration files passed, including role isolation, retention, response activation, publication and recovery. All four concurrent reservation or sweep tests passed. The 120-item database fixture took 2.588 seconds. YouTube v18, AI v1 and translation v1 remained ACTIVE. At 11:35 UTC the scan recovery, engagement, translation and retention schedules showed successful runs and no recorded failures. A successful schedule entry alone cannot prove external provider health.
- Signed-in synthetic checks used the Phase 1 Cloud DEV harness. The redesign run covered direct routes, public thread text, disabled publication, keyboard wizard steps, refresh, and the example. The desktop run was followed by a separate phone run after a transient sign-in network timeout. Seven viewport widths were measured from 320 to 1440 CSS pixels including 390, 768, 1024, 1280 and 1366. Width checks resize loaded pages. The desktop and phone flows also use separate browser contexts.
- The keywords and prospects run exercised activation, assignment, two stored synthetic comments, one positive and one hard exclusion, zero duplicate evaluations, candidate review and person history. The inbox and translation run exercised notification links, language display, blocked external preview, synthetic translation, confirmation invalidation on edit and disabled publication. Operations and release checks covered role denial, emergency stop, audit filtering, alert settings, deletion safeguards, navigation, provider notices and debounced search at 1280 and 390.
- This is a composite walkthrough across isolated fixtures. Rollback tests simulate dispatch and qualifying responses. Hosted conversation history is seeded and the Help example is a simulation. No real YouTube publication, live translation or live AI inference was performed.
- Hosted sign-in axe checks at 320, 768 and 1440 reported no violations and Tab reached the password field. The component axe test excludes color contrast. Coverage includes keyboard navigation and Spanish, Arabic and Japanese content in Chrome. It does not certify WCAG conformance, screen reader behavior, a physical phone keyboard, Firefox or Safari.

The follow-up diagnostics run passed on desktop and phone. It reopened and closed the quota ledger with the keyboard and checked the campaign list and provider views. The mobile quota image shows the lower controls after keyboard navigation. The initial and follow-up tests use independent synthetic workspaces. A separate memberless workspace dated November 26 predates this work and is distinct from the retired December 24 audit shell. Neither was altered.

### Remaining usability limits

Keyword examples are fixed results from synthetic rules, without a free-text scoring sandbox. Some review filters work on the current page. The wizard saves the draft first and requires explicit saves for later edits. Technical identifiers remain in diagnostics and thread references. Provider restrictions prevent full live state coverage. The screenshots include synthetic data and masked account information. Operator usability acceptance is pending.

## Phase 12 checklist — pending, no instructions to start live work

### Prerequisites

- [ ] Record written resolution for YouTube qualification, derived scores, persistent profiling and cross-campaign history. Obtain product approval for any changed operating model.
- [ ] Resolve disclosures, consent, privacy, deletion scope and legal retention obligations. Verify the administrative deletion process, immutable audit and usage exceptions, provider copies and backup expiry.
- [ ] Authorize each external AI and translation data flow separately. Verify free-only accounts, quotas, fallback configuration and no paid spillover. Keys alone never clear these gates.
- [ ] Confirm approved test channel, OAuth scopes, permitted data, recipients, rollback plan and explicit authorization for each live action.
- [ ] Verify backup coverage, physical restoration in isolation, recovery objectives and reapplication of outstanding deletion requests. Resolve GitHub Actions account billing restrictions without activating paid services.

### Acceptance tests only after applicable permissions and explicit Phase 12 authorization

- [ ] Verify sign-in, workspace role, onboarding and navigation on desktop and mobile, including Firefox and Safari, keyboard, assistive technology and multilingual content.
- [ ] Check channel identity, connection, revocation and provider configuration. Verify emergency stop, workload pauses, quota exhaustion and recovery.
- [ ] Set up a controlled campaign and rules. Check permitted retrieval separately from any permitted qualification, score explanation, engagement and person history.
- [ ] Validate authorized inference and translation separately, including failure, allowance, fallback, editing and exact-text confirmation.
- [ ] With explicit publishing approval, verify a controlled public reply, destination, final text, publication evidence and uncertain-outcome recovery. Verify that only a qualifying response activates the correct conversation and triggers the intended notification.
- [ ] Verify retention sweeps, administrative deletion outcomes, audit protection, scheduled job health, concurrent processing, incident recovery and restore evidence.
- [ ] Document findings and unresolved limitations. Obtain separate manual operator acceptance and production release authorization.
