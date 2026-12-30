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
