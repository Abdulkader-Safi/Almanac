---
id: "token-and-revoke-endpoints-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T12:34:31.000Z"
labels: ["m3", "oauth"]
order: 21
---

# Token and revoke endpoints

`POST /oauth/token` and `/oauth/revoke`.

- [x] Code exchange: single use, 60 seconds, PKCE
- [x] Refresh with rotation; reuse revokes the family
- [x] RFC 6749 errors
- [x] "Sign out their AI apps too" in the "Set a new password" dialog, ticked by default (node 27:7215)
- [x] "Signed in with" on the user page

> [!check] Done when
> Integration tests cover a reused code, a reused refresh token and an expired token.
