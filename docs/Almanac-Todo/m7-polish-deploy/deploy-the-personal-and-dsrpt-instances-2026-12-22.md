---
id: "deploy-the-personal-and-dsrpt-instances-2026-12-22"
status: "in-progress"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-23T06:40:37.000Z"
labels: ["m7", "deploy", "manual-check", "NFR-01", "NFR-03", "NFR-05"]
order: 44
---

# Deploy the personal and dsrpt instances

Same image, two `.env` files.

- [x] Personal instance on the VPS
- [ ] Client checks: Claude web, desktop, iOS, Android, Claude Code, ChatGPT. Each connects with only the URL (moved from M3)
- [ ] In those apps, a user sees only assigned properties, and disabling the user breaks an open chat (moved from M3)
- [ ] dsrpt instance
- [ ] Dashboard checked in Chrome, Safari and Firefox
- [ ] History still answers with Google unreachable

> [!check] Done when
> Every box in section 9 is ticked and both instances run.

> [!warning] Needs Safi
> This card needs VPS access, domains, and a go-ahead before each deploy.

> [!note] 2026-12-23
> The personal instance runs on the VPS behind Caddy, over HTTPS, and a Google account is connected. Google needs the "Web application" client here: a "Desktop" client only works for localhost.
