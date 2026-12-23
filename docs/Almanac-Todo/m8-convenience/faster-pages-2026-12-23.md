---
id: "faster-pages-2026-12-23"
status: "review"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T13:06:31.000Z"
modified: "2026-12-23T13:06:31.000Z"
labels: ["speed"]
order: 64
---

# Measure the live site and make it faster

Asked for by Safi: write down the response times of the live dashboard, make it faster, deploy, then run the same test again. The numbers and the test are in `docs/performance.md`.

- [x] The times of the live site are written down, with a test that can run again
- [x] A Search Console property reads its rows once for all three lists
- [x] Links load their page when pointed at, and lists no longer ask about every row
- [x] Database connections stay open between clicks
- [ ] The same test on the new version, with both results side by side

> [!warning] Needs Safi
> Deploy the new version. Then the test runs again and fills in the "After" columns.
