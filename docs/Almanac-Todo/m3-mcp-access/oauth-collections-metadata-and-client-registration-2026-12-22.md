---
id: "oauth-collections-metadata-and-client-registration-2026-12-22"
status: "in-progress"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T12:24:05.000Z"
labels: ["m3", "oauth", "FR-MCP-02"]
order: 19
---

# OAuth collections, metadata and client registration

`oauth-clients`, `oauth-codes`, `oauth-tokens`, the `/.well-known/*` documents, DCR and CIMD.

- [ ] Three collections, tokens and codes stored as SHA-256
- [ ] Metadata endpoints as in section 6
- [ ] `POST /oauth/register`, HTTPS or loopback redirect URIs only
- [ ] CIMD fetch and cache, guarded against requests to private addresses

> [!check] Done when
> Unit tests cover valid and invalid DCR and CIMD input.
