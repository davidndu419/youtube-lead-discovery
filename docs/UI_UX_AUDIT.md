# Phase 11 input from the Phase 10 audit

This inventory describes the application before redesign. It records inspection and synthetic testing. No operator usability study has occurred.

## Workflow inventory

| Operator goal and current path                                                          | Friction                                                                  | Proposed Phase 11 direction                                               |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1. Sign up, confirm email and enter the initial workspace                               | Provisioning, role and next steps are implicit                            | Show readiness and immediate next step after confirmation                 |
| 2. Open YouTube Connection, grant read access, verify and optionally grant reply access | Permission, quota and policy restrictions look interchangeable            | Explain what each permission enables and what remains blocked             |
| 3. Open Campaigns and create a draft                                                    | Lead Discovery is a separate unfinished destination                       | Provide one starting point and explain draft versus active                |
| 4. Add a video in campaign detail                                                       | Quota and validation failures interrupt setup                             | Preview requirements and show a recoverable validation result             |
| 5. Create, publish and assign a keyword version                                         | Versioning spans pages and sounds like public publishing                  | Explain active rule version and link back to the campaign                 |
| 6. Start or schedule scanning                                                           | Pause, hold, quota and cadence can conflict                               | Show the controlling reason before starting. Keep the policy hold visible |
| 7. Review linked comments and reasons                                                   | Scrolling separates original text, provenance and decisions               | Keep source, age and allowed actions together                             |
| 8. Open Potential Engagements and review                                                | Candidate state and qualification provenance are difficult to distinguish | Explain next permitted action and preserve filters on return              |
| 9. Check a Person and their history                                                     | Duplicate navigation between history and engagement details               | Consolidate context only to the extent approved by policy                 |
| 10. Draft a first reply                                                                 | The transition from review to a public action is unclear                  | Separate draft, confirmation and public outcome                           |
| 11. Request AI help                                                                     | Configured, enabled and permitted mean different things                   | Explain the lock before offering unavailable actions                      |
| 12. Preview and confirm translation                                                     | Source, target, selected provider and approved text compete for attention | Put original and final text together with explicit language labels        |
| 13. Submit a public reply                                                               | Unknown outcome could prompt duplicate submission                         | Highlight target, exact text and pending reconciliation                   |
| 14. Wait for a prospect response                                                        | A sent reply does not immediately create a conversation                   | Show monitoring state and the activation condition                        |
| 15. Manage Conversations                                                                | Thread context, history, pagination and composer are spread out           | Preserve position and clarify public visibility throughout                |
| 16. Read Notifications                                                                  | Operational alerts and message notices share space                        | Group by action and urgency, preserve read state                          |
| 17. Use Settings and provider pages                                                     | Controls and technical diagnostics compete with frequent tasks            | Separate everyday choices from administration and incidents               |
| 18. Inspect Quota Guard                                                                 | Units, reservations and resets are unfamiliar                             | Explain available capacity, uncertainty and recovery in plain language    |

## First use and component inventory

A new operator needs a confirmed account, membership and the right capability, a configured project quota, verified channel and consent, campaign mode and cadence, validated video and assigned active rules. Write access is separate. Language and optional providers need their own eligibility decisions. A verified connection currently prevents qualification. Never present configuration as a way to remove that hold.

Start with the path from setup to review, then drafting through response activation, then operational recovery. Keep protected deep links. Evaluate whether the placeholder and overlapping navigation can be consolidated. Test narrow layouts with long channel names, multilingual content, large text and keyboard-only use.

Reuse Button, Card, AuthFormField, AuthNotice, the Radix navigation dialog, Recovery and status announcements. Inventory native buttons and confirm prompts, inconsistent inputs and status colors, dense history and quota tables, duplicated paging, loading and empty states. Agree common field descriptions, dialog focus return, error recovery and notification semantics before choosing a visual identity. Keep destructive actions separate. Chrome automation and basic axe checks do not establish full keyboard, assistive technology, color contrast, Safari or Firefox support.
