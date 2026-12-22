---
id: "history-collections-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:38:56.000Z"
labels: ["m4", "data"]
order: 26
---

# History collections

`gsc-rows`, `coverage`, `report-cache`, `url-inspections`, `quota-usage`. Shape follows the result of [[M0-C bulk writes spike]].

- [ ] Collections with their unique and read indexes
- [ ] Hidden from admin navigation
- [ ] Migration

> [!check] Done when
> Upserting the same rows twice changes no counts.

> [!warning] Long URLs
> The plain unique index fails on URLs near 3 KB. See the open question in `PROGRESS.md`.
