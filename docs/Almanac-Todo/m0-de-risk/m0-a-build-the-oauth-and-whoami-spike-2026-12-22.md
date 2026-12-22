---
id: "m0-a-build-the-oauth-and-whoami-spike-2026-12-22"
status: "done"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:46:57.000Z"
labels: ["m0", "spike", "oauth", "mcp"]
order: 2
---

# M0-A build the OAuth and whoami spike

Minimal OAuth server plus one `whoami` tool on `mcp-handler` 2.6 under Next 16 and Node 26. Throwaway code on the `spikes/` branch.

- [x] Metadata endpoints, DCR, CIMD, S256 PKCE, refresh rotation
- [x] Password sign-in against a hard-coded test user
- [x] `whoami` tool at `/mcp` behind `withMcpAuth`
- [x] Scripted check with the MCP SDK client, including a token refresh

> [!check] Done when
> The SDK client registers, signs in, calls `whoami` and survives a token refresh on localhost.

Passed with the SDK client on a production build. Details in `PROGRESS.md`.
