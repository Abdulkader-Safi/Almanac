---
id: "ga4-rows-and-planner-support-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T09:35:52.000Z"
labels: ["m5", "planner", "ga4"]
order: 33
---

# GA4 rows and planner support

`ga4-rows` and GA4 datasets in the Data Planner.

- [ ] Collection and migration
- [ ] `ga4-rows` has a generated `row_key` column, `md5(value)`, and its unique index is (property, dataset, date, row_key)
- [ ] Additive metrics from daily rows, active and total users from a saved range report
- [ ] Token accounting from the response quota fields

> [!check] Done when
> A test shows monthly active users coming from a range report.
