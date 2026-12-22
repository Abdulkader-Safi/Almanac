---
id: "vitest-on-postgres-and-ci-2026-12-22"
status: "review"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T10:05:32.000Z"
labels: ["m1", "testing", "ci"]
order: 8
---

# Vitest on Postgres and CI

Tests run against a real Postgres, locally and in GitHub Actions.

- [x] Unit and integration folders, test database setup
- [x] `pnpm test` runs both; `pnpm test:e2e` runs Playwright
- [x] Workflow: lint, typecheck, Vitest with a Postgres service

> [!check] Done when
> CI is green on GitHub.

> [!warning] Needs Safi
> The workflow only runs once `main` is pushed to GitHub. Say yes to the push, then this card is done when the run is green.

The same steps pass locally: lint, types, 11 tests and the build. `pnpm test:e2e` still targets the stock admin and gets rewritten with the sign-in card.
