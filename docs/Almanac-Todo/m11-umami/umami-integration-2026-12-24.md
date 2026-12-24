---
id: "umami-integration-2026-12-24"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-24T10:57:17.000Z"
modified: "2026-12-24T11:05:47.000Z"
labels: ["umami"]
order: 66
---

# Read self-hosted Umami, from several instances

Safi asked for this on 2026-12-24. The spec only had Search Console and GA4.

- [x] An "Umami" page where an admin connects one or more instances with a link and an API key
- [x] The key is tried before it is saved, kept encrypted, and never returned or logged
- [x] A page with the numbers of each property: figures, chart, pages, sources, events, devices, countries
- [x] Properties can be assigned to users, who see only theirs
- [x] MCP tools that read from them, with the same access rules and an audit log entry

Done when: a test with two instances passes for an admin, a user and an AI app, and every page passes the accessibility scan.

Done on 2026-12-24. Tested against a stand-in built from Umami's API documentation. The first real server gets connected in [[Compare Umami numbers with a real server]].
