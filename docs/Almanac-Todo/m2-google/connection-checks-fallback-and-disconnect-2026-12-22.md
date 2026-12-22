---
id: "connection-checks-fallback-and-disconnect-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:33:35.000Z"
labels: ["m2", "google", "jobs", "FR-GOOG-06", "FR-GOOG-07", "FR-PROP-02"]
order: 15
---

# Connection checks, fallback and disconnect

Notice broken connections and move properties to another one.

- [x] Hourly job refreshing each access token
- [x] Failure sets `needs_attention` with a plain error
- [x] Properties fall back to the next connection in `access`
- [x] Disconnect deletes the secret and keeps history

> [!check] Done when
> Tests cover a revoked token, a fallback, and a disconnect with history still readable.

- The check runs at 10 minutes past every hour. A network problem changes nothing, only a login Google ended does.
- A property with no working connection left keeps its row and has no active connection.
- History tables arrive in M4. Until then the disconnect test checks that the property and its settings stay.
