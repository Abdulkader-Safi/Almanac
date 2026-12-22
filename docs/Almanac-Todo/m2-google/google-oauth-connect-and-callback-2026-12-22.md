---
id: "google-oauth-connect-and-callback-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m2", "google", "FR-GOOG-01", "FR-GOOG-02", "FR-GOOG-05"]
order: 12
---

# Google OAuth connect and callback

`GET /api/google/connect` and `/callback` with read-only scopes and offline access.

- [ ] Admin-only, with a checked `state` value
- [ ] Store the encrypted refresh token
- [ ] Reconnecting the same account updates its row

> [!check] Done when
> Two Google accounts can be connected at once, and only read-only scopes are requested.
