---
id: "quota-limiter-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T13:23:15.000Z"
labels: ["m4", "google", "NFR-08", "FR-SYNC-05"]
order: 27
---

# Quota limiter

Per-property limiter in Postgres, shared by app and worker.

- [x] Counts per Pacific day and hour
- [x] Live fetches go ahead of sync
- [x] Backoff on quota errors
- [x] Daily inspection cap of 2,000

> [!check] Done when
> Tests show a live request passing queued sync work.
