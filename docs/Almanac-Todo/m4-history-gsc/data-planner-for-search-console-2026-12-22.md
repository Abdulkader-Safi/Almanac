---
id: "data-planner-for-search-console-2026-12-22"
status: "done"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T13:28:23.000Z"
labels: ["m4", "planner", "FR-HIST-01", "FR-HIST-02", "FR-HIST-03", "FR-HIST-04", "FR-HIST-05"]
order: 28
---

# Data Planner for Search Console

The one path to Google for metrics.

- [x] Coverage lookup and fetch plan for missing and stale dates
- [x] Batched upserts, coverage rows, `truncated` flag
- [x] Aggregation rules from principle 4
- [x] `report-cache` for requests the rows cannot answer
- [x] 15-second cut-off that says which dates are missing

> [!check] Done when
> Integration tests with recorded responses cover coverage gaps, stale recent days, truncated days and Google being down.
