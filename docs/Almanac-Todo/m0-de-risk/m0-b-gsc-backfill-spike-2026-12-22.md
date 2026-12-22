---
id: "m0-b-gsc-backfill-spike-2026-12-22"
status: "todo"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m0", "spike", "gsc"]
order: 4
---

# M0-B GSC backfill spike

Time a real 16-month backfill of abdulkadersafi.com with the existing Google login from `~/Documents/Safi/MCP/mcp-gsc`.

- [ ] All six search types and six datasets, month-sized requests with the `date` dimension
- [ ] Page at 25,000 rows
- [ ] Record time, call count and quota errors
- [ ] Check whether `googleNews` accepts the `query` dimension
- [ ] Record results in `PROGRESS.md`

> [!check] Done when
> The backfill finishes with time and call count recorded. If too slow or quota-bound: `query_page` for web only, recorded in stage 3.
