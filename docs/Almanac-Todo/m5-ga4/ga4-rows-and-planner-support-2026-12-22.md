---
id: "ga4-rows-and-planner-support-2026-12-22"
status: "review"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T14:19:49.000Z"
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

> [!warning] Needs Safi
> The spec says GA4 sessions and engaged sessions may be summed from daily rows. Google's real answers say otherwise. Should they come from a saved report for the exact range, like active users?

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
