---
id: "backfill-workflow-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T14:49:33.000Z"
labels: ["m6", "jobs", "FR-SYNC-01", "FR-SYNC-03", "FR-SYNC-04", "FR-SYNC-06"]
order: 36
---

# Backfill workflow

16 months per property, newest month first.

- [x] `sync-runs` collection
- [x] Month-sized task per dataset, 3 retries with backoff
- [x] `paused_quota` until the next hour
- [x] Resume from the last saved month
- [x] Skip type and dimension pairs Google does not support

> [!check] Done when
> A test kills the worker mid-backfill and the restart repeats no saved month.
