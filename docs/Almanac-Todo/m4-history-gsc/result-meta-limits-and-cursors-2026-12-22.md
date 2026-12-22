---
id: "result-meta-limits-and-cursors-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T13:33:09.000Z"
labels: ["m4", "mcp", "FR-MCP-05", "FR-MCP-06"]
order: 29
---

# Result meta, limits and cursors

Shared result shape for every tool.

- [x] `meta` with source, fetchedAt, dataThrough, truncated, nextCursor
- [x] 100 rows by default, 1,000 at most
- [x] Trim under 150,000 characters without breaking the cursor

> [!check] Done when
> Paging through a trimmed result returns every row once.
