---
id: "m0-a-connect-the-four-real-clients-2026-12-22"
status: "done"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T09:53:06.000Z"
labels: ["m0", "spike", "oauth", "mcp"]
order: 3
---

# M0-A connect the four real clients

Connect Claude web, Claude iOS, Claude Code and ChatGPT to the spike over HTTPS. Follows [[M0-A build the OAuth and whoami spike]].

- [x] HTTPS URL for the spike (Tailscale Funnel, a fixed address)
- [x] Claude web, refresh included (claude.ai connector, tested from the desktop app)
- [x] Claude iOS, refresh included
- [x] Claude Code, refresh included
- [x] ChatGPT, refresh included
- [x] Each client still works after a token refresh
- [x] Record results in `PROGRESS.md`

> [!check] Done when
> All four clients connect, call `whoami` and survive a refresh. If one fails, test with `oidc-provider` before going further.

Passed on 2026-12-22. Details are in `PROGRESS.md`.
