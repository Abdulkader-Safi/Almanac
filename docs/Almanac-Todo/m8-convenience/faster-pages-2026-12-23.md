---
id: "faster-pages-2026-12-23"
status: "review"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T13:06:31.000Z"
modified: "2026-12-23T13:16:45.000Z"
labels: ["speed"]
order: 64
---

# Measure the live site and make it faster

Asked for by Safi: write down the response times of the live dashboard, make it faster, deploy, then run the same test again. The numbers and the test are in `docs/performance.md`.

- [x] The times of the live site are written down, with a test that can run again
- [x] A Search Console property reads its rows once for all three lists
- [x] Links load their page when pointed at, and lists no longer ask about every row
- [x] Database connections stay open between clicks
- [x] The same test on the new version, with both results side by side
- [x] A property page no longer reads 17,000 saved days before anything else
- [ ] The property page measured on the live site after the second round

The first round made clicks fast (about 160 to 20 ms when the mouse is on the link first) and cut the requests of the GSC list from 46 to 21. It did not make the property page faster on the live site, so there is a second round for that page.

> [!warning] Needs Safi
> Deploy the second round. Then the test of the property page runs again and fills in the last columns.
