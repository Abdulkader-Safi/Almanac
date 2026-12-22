---
id: "ga4-rows-and-planner-support-2026-12-22"
status: "in-progress"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T14:25:50.000Z"
labels: ["m5", "planner", "ga4"]
order: 33
---

# GA4 rows and planner support

`ga4-rows` and GA4 datasets in the Data Planner.

- [ ] Collection and migration
- [ ] `ga4-rows` has a generated `row_key` column, `md5(value)`, and its unique index is (property, dataset, date, row_key)
- [ ] Additive metrics from daily rows, users and sessions from a saved range report
- [ ] Token accounting from the response quota fields

> [!check] Done when
> A test shows monthly active users coming from a range report.

> [!success] Decided by Safi, 2026-12-22
> Sessions and engaged sessions over a range come from a saved report for that exact range, like active users. The spec said to sum them, and Google's real answers don't match the sum.

Measured on 2026-12-22, one 28-day range, daily rows summed against Google's own total:

| Property | Sessions, summed | Sessions, Google | Engaged, summed | Engaged, Google |
| --- | --- | --- | --- | --- |
| A | 5,648 | 5,510 | 3,499 | 3,446 |
| B | 1,737 | 1,735 | 565 | 563 |
| C | 421 | 421 | 65 | 65 |

New users, views, key events and engagement time matched exactly on all three.

Also found:

- One report costs 1 or 2 of the 200,000 tokens a day.
- Annotations, data streams and property details can be read with the access Almanac already has.
- Google refuses API reports for its two demo properties with a 429, the code it also uses for a used-up quota. The error has to say which of the two it is.
