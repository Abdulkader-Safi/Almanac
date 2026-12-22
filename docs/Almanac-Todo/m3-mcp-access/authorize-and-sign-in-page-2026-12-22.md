---
id: "authorize-and-sign-in-page-2026-12-22"
status: "in-progress"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T12:26:34.000Z"
labels: ["m3", "oauth", "FR-MCP-02", "NFR-06"]
order: 20
---

# Authorize and sign-in page

`/oauth/authorize`: validation, sign-in page, code issue.

- [ ] Check client, exact redirect URI, S256 PKCE and `resource`
- [ ] Password and disabled checks
- [ ] Rate limit: 10 failures per email per 15 minutes, and a per-IP limit
- [ ] All states from section 7, phone width
- [ ] The per-IP limit covers `/oauth/register` too, since anyone can call it

> [!check] Done when
> Playwright covers every state.

> [!info] Design
> Figma nodes: 23:2592 (7 desktop and 4 phone frames).
