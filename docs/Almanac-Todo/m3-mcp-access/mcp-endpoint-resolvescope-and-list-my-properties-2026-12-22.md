---
id: "mcp-endpoint-resolvescope-and-list-my-properties-2026-12-22"
status: "in-progress"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m3", "mcp", "FR-MCP-01", "FR-MCP-03", "FR-MCP-04", "FR-MCP-07", "FR-USER-04", "FR-USER-06"]
order: 22
---

# MCP endpoint, resolveScope and list_my_properties

`/mcp` with bearer auth and the first tool.

- [ ] `401` with `WWW-Authenticate` when there is no valid token
- [ ] `resolveScope` re-reads the user on every call
- [ ] `list_my_properties` with history range
- [ ] Plain errors, no stack traces
- [ ] Test that runs every registered tool as an unassigned user

> [!check] Done when
> The access test passes with zero Google calls, and disabling a user breaks their next call.
