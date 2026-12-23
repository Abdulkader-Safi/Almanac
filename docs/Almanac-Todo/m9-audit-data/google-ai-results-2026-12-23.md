---
id: "google-ai-results-2026-12-23"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-23T07:54:52.000Z"
modified: "2026-12-23T07:56:16.000Z"
labels: ["mcp", "gsc"]
order: 50
---

# Results from Google's AI answers

Asked for by Safi: the AI apps preparing an audit could not tell clicks from AI Overviews and AI Mode apart from the rest. Google added this to its API in December 2026.

## Done when

- [x] `gsc_search_analytics` takes `scope: "generativeAi"` and breaks the numbers down by page, country, device and date
- [x] It says plainly what Google leaves out: queries, position, and anything before 2026-05-18
- [x] It also takes the search type `webMultimodal` (Google Lens, Circle to Search)
- [x] Checked against a real property

Checked on two real properties on 2026-12-23. Over four weeks one got 264 of its 1,631 clicks from AI answers, the other 276 of 2,066. Google refuses queries and search appearance for these results, and sends nothing before 2026-05-18.
