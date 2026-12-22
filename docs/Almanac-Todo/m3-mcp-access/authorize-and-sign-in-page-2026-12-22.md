---
id: "authorize-and-sign-in-page-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T12:30:49.000Z"
labels: ["m3", "oauth", "FR-MCP-02", "NFR-06"]
order: 20
---

# Authorize and sign-in page

`/oauth/authorize`: validation, sign-in page, code issue.

- [x] Check client, exact redirect URI, S256 PKCE and `resource`
- [x] Password and disabled checks
- [x] Rate limit: 10 failures per email per 15 minutes, and a per-IP limit
- [x] All states from section 7, phone width
- [x] The per-IP limit covers `/oauth/register` too, since anyone can call it

> [!check] Done when
> Playwright covers every state.

> [!info] Design
> Figma nodes: 23:2592 (7 desktop and 4 phone frames).

> [!note] Differences from the design
> The tile always shows the first letter of the app's name, so ChatGPT gets a C. An app's own logo is not loaded: anyone can register an app, and a borrowed logo would help it pass as Claude.
