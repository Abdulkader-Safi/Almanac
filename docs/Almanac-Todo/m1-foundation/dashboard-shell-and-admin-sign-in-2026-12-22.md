---
id: "dashboard-shell-and-admin-sign-in-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:43:58.000Z"
modified: "2026-12-22T08:43:58.000Z"
labels: ["m1", "design", "FR-AUTH-01", "FR-AUTH-02"]
order: 48
---

# Dashboard shell and admin sign-in

Our own pages at `/admin` on top of Payload auth: sidebar, header, account menu, sign-in and first admin (nodes 15:244 and 23:889).

- [ ] Sidebar with counts, MCP address with copy, account menu
- [ ] Create first admin, only on an empty database
- [ ] Sign in, wrong password, not an admin
- [ ] Every page checks for an enabled admin on the server

> [!check] Done when
> All four sign-in frames match, and a user-role account is refused on every admin page.
