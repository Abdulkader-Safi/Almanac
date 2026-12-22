---
id: "token-and-revoke-endpoints-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m3", "oauth"]
order: 21
---

# Token and revoke endpoints

`POST /oauth/token` and `/oauth/revoke`.

- [ ] Code exchange: single use, 60 seconds, PKCE
- [ ] Refresh with rotation; reuse revokes the family
- [ ] RFC 6749 errors

> [!check] Done when
> Integration tests cover a reused code, a reused refresh token and an expired token.
