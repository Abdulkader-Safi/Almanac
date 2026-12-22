---
id: "user-admin-with-property-pickers-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T12:24:05.000Z"
labels: ["m3", "admin-ui", "FR-USER-01", "FR-USER-02", "FR-USER-03", "FR-USER-05"]
order: 18
---

# User admin with property pickers

Admins create users and assign GSC and GA4 properties separately.

- [x] Pickers show only enabled properties, and the server enforces it
- [x] Disabled toggle, password reset, delete with confirm
- [x] Empty state
- [x] "Your account" in the account menu opens the admin's own user page (node 27:7207)

> [!check] Done when
> Tests cover assigning a disabled property (refused) and a password reset.

> [!info] Design
> Figma nodes: 27:10515 (13 frames).

> [!note] Left for later cards
> "Last question" and "See their calls" need the audit log. "Signed in with" and "Sign out their AI apps too" need the tokens. History dates need M4. Each is on its card.
