---
id: "nightly-sync-budget-and-cleanup-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m6", "jobs", "FR-SYNC-02", "FR-SYNC-05", "NFR-08"]
order: 37
---

# Nightly sync, budget and cleanup

Scheduled work in the worker.

- [ ] Refetch the last 10 days on `ALMANAC_SYNC_CRON` in `ALMANAC_SYNC_TZ`
- [ ] Stop sync at 50% of the daily GA4 tokens
- [ ] Daily cleanup of old sync-runs, codes and tokens

> [!check] Done when
> Tests cover the budget stop and the time zone of the schedule.
