---
id: "index-status-of-a-sitemap-2026-12-23"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-23T07:54:52.000Z"
modified: "2026-12-23T07:59:22.000Z"
labels: ["mcp", "gsc"]
order: 51
---

# Index status of a whole sitemap

Asked for by Safi: checking 20 URLs at a time gives no picture of a site with 300 pages. Comes after [[Results from Google's AI answers]].

## Done when

- [x] `gsc_index_status` reads the sitemap, inspects its pages and gives totals for each reason, with the pages behind them
- [x] A long sitemap goes on where the last call stopped, and stays inside the 2,000 inspections a day
- [x] It only reads public addresses, so a sitemap can't point Almanac at a private network
- [x] Checked against a real property

Checked on a real sitemap of 319 pages on 2026-12-23. One call inspects about 125 pages in 40 seconds, and the next one went on where it stopped, so three calls cover it.
