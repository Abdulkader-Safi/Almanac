---
id: "mcp-endpoint-resolvescope-and-list-my-properties-2026-12-22"
status: "done"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T12:37:26.000Z"
labels: ["m3", "mcp", "FR-MCP-01", "FR-MCP-03", "FR-MCP-04", "FR-MCP-07", "FR-USER-04", "FR-USER-06"]
order: 22
---

# MCP endpoint, resolveScope and list_my_properties

`/mcp` with bearer auth and the first tool.

- [x] `401` with `WWW-Authenticate` when there is no valid token
- [x] `resolveScope` re-reads the user on every call
- [x] `list_my_properties` with history range
- [x] Plain errors, no stack traces
- [x] Test that runs every registered tool as an unassigned user

> [!check] Done when
> The access test passes with zero Google calls, and disabling a user breaks their next call.

> [!note] Left for M4
> `history` in `list_my_properties` is null until [[History collections]] saves the first dates. It is on that card.
