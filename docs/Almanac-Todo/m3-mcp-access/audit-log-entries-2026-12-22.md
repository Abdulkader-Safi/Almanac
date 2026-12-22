---
id: "audit-log-entries-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T12:43:10.000Z"
labels: ["m3", "audit", "FR-AUDIT-01", "FR-AUDIT-03"]
order: 23
---

# Audit log entries

`audit-log` collection, written on every MCP call, sign-in and admin action.

- [x] Collection read-only for everyone
- [x] MCP calls with all fields from stage 5
- [x] Admin actions and sign-ins
- [x] Entries keep the email after a user is deleted
- [x] "Last question" in the user list and on the user page, and "See their calls"

> [!check] Done when
> Tests show one entry per call, no secrets in `args`, and no way to edit or delete an entry.

> [!note] Built here too
> The audit log page with its list, pages and the user filter, because "See their calls" opens it. The rest is on [[Audit log filters and CSV export]].
