---
id: "page-speed-from-google-2026-12-23"
status: "backlog"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T07:57:58.000Z"
modified: "2026-12-23T07:57:58.000Z"
labels: ["mcp", "decision"]
order: 53
---

# Page speed from Google

Both audits ask for page speed: the lab score, and what real visitors got. Google gives both for free through PageSpeed Insights and the Chrome UX Report, with an API key. The spec does not have this source.

> [!faq]- Decision for Safi
> Add it to Almanac? It needs one API key from Google Cloud in `.env`, and one new tool. The AI apps can already run PageSpeed Insights themselves for a single page.

## Done when

- [ ] Safi decided
- [ ] If yes: a tool gives lab and real-visitor numbers for a page or a whole site, and keeps them
