---
id: "quota-limiter-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m4", "google", "NFR-08", "FR-SYNC-05"]
order: 27
---

# Quota limiter

Per-property limiter in Postgres, shared by app and worker.

- [ ] Counts per Pacific day and hour
- [ ] Live fetches go ahead of sync
- [ ] Backoff on quota errors
- [ ] Daily inspection cap of 2,000

> [!check] Done when
> Tests show a live request passing queued sync work.
