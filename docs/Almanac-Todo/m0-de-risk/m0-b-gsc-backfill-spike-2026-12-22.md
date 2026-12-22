---
id: "m0-b-gsc-backfill-spike-2026-12-22"
status: "done"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:44:52.000Z"
labels: ["m0", "spike", "gsc"]
order: 4
---

# M0-B GSC backfill spike

Time a real 16-month backfill of abdulkadersafi.com with the existing Google login from `~/Documents/Safi/MCP/mcp-gsc`.

- [x] All six search types and six datasets, month-sized requests with the `date` dimension
- [x] Page at 25,000 rows
- [x] Record time, call count and quota errors
- [x] Check whether `googleNews` accepts the `query` dimension
- [x] Record results in `PROGRESS.md`

> [!check] Done when
> The backfill finishes with time and call count recorded. If too slow or quota-bound: `query_page` for web only, recorded in stage 3.

Passed: 83 seconds, 501 calls, no quota errors. `googleNews` does not accept `query`. Details in `PROGRESS.md`.
