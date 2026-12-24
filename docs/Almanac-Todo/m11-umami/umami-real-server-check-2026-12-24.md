---
id: "umami-real-server-check-2026-12-24"
status: "review"
priority: "high"
assignee: "safi"
dueDate: null
created: "2026-12-24T11:05:47.000Z"
modified: "2026-12-24T11:27:14.000Z"
labels: ["umami", "needs-safi"]
order: 67
---

# Compare Umami numbers with a real server

The tests use a stand-in for Umami, so a real one has to be tried once.

- [x] Deploy, then connect the server (done by Safi on 2026-12-24, 17 properties found). The key comes from Umami itself: Settings, API keys
- [x] Fix: property pages failed on Umami 3.5.1, because its documentation is ahead of the release
- [ ] Deploy again, then open a property and compare visitors, visits, views and bounce rate with Umami for the same 28 days
- [ ] Ask an AI app: "Who is on my site right now, and what were the top pages this week?"

If a number differs, note the property, the dates and both numbers here. A different time zone in Umami is the first thing to check: Almanac counts days in the time zone of `ALMANAC_SYNC_TZ`.
