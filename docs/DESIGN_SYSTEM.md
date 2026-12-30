# SignalDesk design system

The [workflow audit](UI_UX_AUDIT.md) informs the sequence from setup through a public conversation. Use one primary task per view, named actions and short explanations next to decisions. Keep policy and publishing warnings visible even when diagnostic detail is collapsed.

## Layout and components

- The dark navy rail (#131f39) separates navigation from the pale work surface (#f5f7fb). Indigo (#414ad4) marks actions. Main text uses #18233c and secondary text #53637a. Use written states alongside green, amber and red.
- Use the shared shell, Button, Card and CSS variables in src/styles/index.css. Body text starts at 15px. Use one page heading, short section headings, 20px grid gaps, 12px panel corners and restrained shadows. Keep labels visible above inputs.
- Use a setup checklist for first visits, task links for next steps, filters above lists, progress segments for setup and paired list and detail panes for conversations. Preserve the selected record in the URL. Use native details for optional explanations.
- Collapse columns on narrow screens. Conversation views switch at 800px. Keep wide diagnostic tables in their own scrollers, wrap long content and keep the page within the viewport. Mobile main actions target 44px. Use logical reading order and direction detection for user text.
- Preserve keyboard focus outlines, named controls, dialog titles, status text and error announcements. Loading, no results, unavailable data and permission holds need distinct messages. Always explain the consequence of a public action. Confirm the exact reply and destination and recheck eligibility before dispatch.

## Evidence

Compare [desktop before](phase11/before/1366-overview.jpg) and [after](phase11/after/1366-overview.jpg), then [phone before](phase11/before/390-thread.jpg) and [after](phase11/after/390-thread.jpg). See [Phase 11](PHASE11.md) for measured coverage and limitations.
