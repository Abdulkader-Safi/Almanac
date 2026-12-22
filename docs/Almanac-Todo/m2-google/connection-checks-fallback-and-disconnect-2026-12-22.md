---
id: "connection-checks-fallback-and-disconnect-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m2", "google", "jobs", "FR-GOOG-06", "FR-GOOG-07", "FR-PROP-02"]
order: 15
---

# Connection checks, fallback and disconnect

Notice broken connections and move properties to another one.

- [ ] Hourly job refreshing each access token
- [ ] Failure sets `needs_attention` with a plain error
- [ ] Properties fall back to the next connection in `access`
- [ ] Disconnect deletes the secret and keeps history

> [!check] Done when
> Tests cover a revoked token, a fallback, and a disconnect with history still readable.
