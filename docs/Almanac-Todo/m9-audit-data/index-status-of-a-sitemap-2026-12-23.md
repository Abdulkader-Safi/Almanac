---
id: "index-status-of-a-sitemap-2026-12-23"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-23T07:54:52.000Z"
modified: "2026-12-23T07:54:52.000Z"
labels: ["mcp", "gsc"]
order: 51
---

# Index status of a whole sitemap

Asked for by Safi: checking 20 URLs at a time gives no picture of a site with 300 pages. Comes after [[Results from Google's AI answers]].

## Done when

- [ ] `gsc_index_status` reads the sitemap, inspects its pages and gives totals for each reason, with the pages behind them
- [ ] A long sitemap goes on where the last call stopped, and stays inside the 2,000 inspections a day
- [ ] It only reads public addresses, so a sitemap can't point Almanac at a private network
- [ ] Checked against a real property
