---
id: "dashboard-shell-and-admin-sign-in-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:43:58.000Z"
modified: "2026-12-22T10:19:33.000Z"
labels: ["m1", "design", "FR-AUTH-01", "FR-AUTH-02"]
order: 48
---

# Dashboard shell and admin sign-in

Our own pages at `/admin` on top of Payload auth: sidebar, header, account menu, sign-in and first admin (nodes 15:244 and 23:889).

- [x] Sidebar with counts, MCP address with copy, account menu
- [x] Create first admin, only on an empty database
- [x] Sign in, wrong password, not an admin
- [x] Every page checks for an enabled admin on the server

> [!check] Done when
> All four sign-in frames match, and a user-role account is refused on every admin page.

Checked against the four frames and the shell at 1512x944. Seven browser tests cover first admin, sign-in, lockout, sign-out, and a user, demoted or disabled account on all six pages.

- Only Users shows a count. The others get theirs when their collections exist.
- Pages from later milestones show "Not built yet" and share one placeholder file.
- "Your account" in the menu opens the admin's own user page, so it moved to [[User admin with property pickers]].

> [!faq]- Open question for Safi
> A note on the first-admin frame suggests a setup token from `.env`, so a stranger can't claim a fresh install. The build spec doesn't have it and the frame has no field for it, so it isn't built.
