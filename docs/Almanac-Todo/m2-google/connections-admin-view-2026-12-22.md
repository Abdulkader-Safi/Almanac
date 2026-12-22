---
id: "connections-admin-view-2026-12-22"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:41:45.000Z"
labels: ["m2", "admin-ui", "NFR-07"]
order: 16
---

# Connections admin view

The Google connections screen from section 7.

- [x] List with status badge, property counts and last checked
- [x] Connect, add service account, refresh, disconnect with confirm
- [x] Empty and needs-attention states

> [!check] Done when
> Every state in section 7 is reachable and checked in a browser.

> [!info] Design
> Figma nodes: 24:5339 (14 frames). Built as our own page with shadcn.

- Every state was opened in a browser on a production build, with example accounts. The end-to-end tests cover them too.
- A disconnected account keeps its page and its list of properties, as the design shows. The saved Google key is deleted.
- An account that allows only Search Console or only Analytics still connects. Its page says what is missing.
- A real service account key is still untested.
