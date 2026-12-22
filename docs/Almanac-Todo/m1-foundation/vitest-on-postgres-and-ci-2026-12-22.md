---
id: "vitest-on-postgres-and-ci-2026-12-22"
status: "review"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T10:19:33.000Z"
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

The same steps pass locally: lint, types, 12 tests, the build and 7 browser tests. CI runs the browser tests too.
