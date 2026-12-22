---
id: "audit-log-entries-2026-12-22"
status: "in-progress"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T12:37:26.000Z"
labels: ["m3", "audit", "FR-AUDIT-01", "FR-AUDIT-03"]
order: 23
---

# Audit log entries

`audit-log` collection, written on every MCP call, sign-in and admin action.

- [ ] Collection read-only for everyone
- [ ] MCP calls with all fields from stage 5
- [ ] Admin actions and sign-ins
- [ ] Entries keep the email after a user is deleted
- [ ] "Last question" in the user list and on the user page, and "See their calls"

> [!check] Done when
> Tests show one entry per call, no secrets in `args`, and no way to edit or delete an entry.
