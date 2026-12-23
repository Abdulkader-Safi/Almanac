---
id: "day-table-headers-on-a-phone-2026-12-23"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T11:48:21.000Z"
modified: "2026-12-23T11:56:08.000Z"
labels: ["dashboard", "bug"]
order: 60
---

# Make the day table's headers fit on a phone

With four figures picked and "Show as a table" open, the headers run over each other on a phone. At 440px wide each column is 74px, and "Average position" needs 103px.

- [x] No header overlaps or is cut at 440px and 320px
- [x] The same table for a GA4 property, with all its figures picked, is checked too

Done: every column has a width, so the table scrolls sideways on a phone. Weeks get wider columns for heads such as "Engaged sessions a day". The browser tests check both properties at 440px and 320px.
