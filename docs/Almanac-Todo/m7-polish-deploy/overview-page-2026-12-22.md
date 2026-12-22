---
id: "overview-page-2026-12-22"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:43:58.000Z"
modified: "2026-12-22T17:54:47.000Z"
labels: ["m7", "design", "admin-ui"]
order: 49
---

# Overview page

The landing page (node 26:7305). It reads from sync runs and the audit log, so it comes after both.

- [x] Needs-attention alert with reconnect
- [x] Four figures: synced last night, properties on, users, answered from history
- [x] Properties not up to date, connections, latest calls
- [x] First-run state

> [!check] Done when
> All three overview frames match with seeded data.

> [!success] Checked on 2026-12-22
> The first run, the full page and the step in between were compared with Figma by picture, on the example data of the browser tests. The account menu of the third frame was built in M2. An integration test covers the figures and the list of what is behind.
