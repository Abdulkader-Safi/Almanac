---
id: "connection-and-property-collections-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:17:31.000Z"
labels: ["m2", "data"]
order: 11
---

# Connection and property collections

`google-connections`, `gsc-properties` and `ga4-properties` as in stage 5.

- [x] Three collections, admin-only access
- [x] `secret` hidden from every API response
- [x] Migration

> [!check] Done when
> A test reads a connection as admin through REST and gets no secret.

REST can only read these collections, even for an admin. Server code does the writing. `historyFrom` and `historyTo` move to [[History collections]], which first fills them.
