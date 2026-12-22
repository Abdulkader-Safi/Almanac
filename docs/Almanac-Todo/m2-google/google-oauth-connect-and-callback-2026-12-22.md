---
id: "google-oauth-connect-and-callback-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:24:54.000Z"
labels: ["m2", "google", "FR-GOOG-01", "FR-GOOG-02", "FR-GOOG-05"]
order: 12
---

# Google OAuth connect and callback

`GET /api/google/connect` and `/callback` with read-only scopes and offline access.

- [x] Admin-only, with a checked `state` value
- [x] Store the encrypted refresh token
- [x] Reconnecting the same account updates its row

> [!check] Done when
> Two Google accounts can be connected at once, and only read-only scopes are requested.

Tests cover two accounts, reconnecting one, a wrong state, refused consent, and a permission left unticked. Besides the two read-only scopes, Almanac asks for `openid` and `email`, which give the connection its name.

Safi connected a real account on 2026-12-22 and its saved token reads Search Console.
