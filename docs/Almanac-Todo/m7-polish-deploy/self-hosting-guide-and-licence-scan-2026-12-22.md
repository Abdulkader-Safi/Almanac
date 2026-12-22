---
id: "self-hosting-guide-and-licence-scan-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T18:12:03.000Z"
labels: ["m7", "docs", "NFR-09", "NFR-10"]
order: 43
---

# Self-hosting guide and licence scan

README that takes someone from nothing to a working install.

- [x] Google Cloud setup: APIs, OAuth client, Production status, the 100-user cap
- [x] Caddyfile example: no buffering on `/mcp`, 240-second read timeout, forwarded headers
- [x] Licence scan of every dependency

> [!check] Done when
> A fresh install works from the README alone.

> [!success] Checked on 2026-12-22
> A fresh clone was installed by following the README, with its own name and port. Through Caddy with the README's config (a local certificate and address): the dashboard asks for a sign-in, the first admin gets in, the OAuth addresses are right, `/mcp` answers 401 with the metadata address, and "Connect" goes to Google with the right redirect. After the app was killed, Docker restarted it. The Google Cloud steps were done for real in M2.

The licence scan of the Docker image covers 669 packages. Nearly all are MIT, ISC, BSD or Apache-2.0. The ones with more conditions are used unchanged: `lightningcss` and `axe-core` (MPL-2.0), the `libvips` library behind `sharp` (LGPL-3.0) and the browser data in `caniuse-lite` (CC-BY-4.0). None is GPL or AGPL.
