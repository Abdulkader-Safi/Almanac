---
id: "m4-check-against-the-gsc-console-2026-12-22"
status: "review"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T13:40:20.000Z"
labels: ["m4", "manual-check"]
order: 32
---

# M4 check against the GSC console

Milestone exit check, and the end of the POC.

- [ ] Every GSC tool matches the console for one real property
- [x] The same question twice in an hour makes one set of Google calls
- [x] A final date is never fetched twice

> [!check] Done when
> All M4 exit criteria pass and the POC boxes in section 9 are ticked.

> [!warning] Needs Safi
> Open one real property in Search Console and compare it with the numbers Claude gave in chat. The numbers stay out of this card because the repo is public.
>
> - Performance, Web, 8 November to 5 December 2026: the four totals, the top queries, and the queries of the top page
> - Sitemaps: the status and when Google last read it
> - URL inspection of the top page

Claude compared the tools with Google's API directly and no row differed. Details are in `PROGRESS.md`.
