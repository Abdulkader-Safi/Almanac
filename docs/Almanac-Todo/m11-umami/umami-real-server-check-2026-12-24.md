---
id: "umami-real-server-check-2026-12-24"
status: "review"
priority: "high"
assignee: "safi"
dueDate: null
created: "2026-12-24T11:05:47.000Z"
modified: "2026-12-24T11:05:47.000Z"
labels: ["umami", "needs-safi"]
order: 67
---

# Compare Umami numbers with a real server

The tests use a stand-in for Umami, so a real one has to be tried once.

- [ ] Deploy, then open "Umami" in the menu and press "Connect Umami". The key comes from Umami itself: Settings, API keys
- [ ] Open a property and compare visitors, visits, views and bounce rate with Umami for the same 28 days
- [ ] Ask an AI app: "Who is on my site right now, and what were the top pages this week?"

If a number differs, note the property, the dates and both numbers here. A different time zone in Umami is the first thing to check: Almanac counts days in the time zone of `ALMANAC_SYNC_TZ`.
