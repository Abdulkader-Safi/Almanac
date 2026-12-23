---
id: "faster-pages-2026-12-23"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T13:06:31.000Z"
modified: "2026-12-23T13:25:12.000Z"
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
- [x] The property page measured on the live site after the second round

Done: with the mouse on a link first, a click shows the new page in about 20 ms, from about 160. The GSC list makes 21 requests, from 46. Opening a Search Console property takes half the server time it did: 58 ms from 124 for 28 days, 155 from 313 for 12 months. A full reload of a property is at best a little faster.
