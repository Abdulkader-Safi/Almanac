---
id: "vitest-on-postgres-and-ci-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m1", "testing", "ci"]
order: 8
---

# Vitest on Postgres and CI

Tests run against a real Postgres, locally and in GitHub Actions.

- [ ] Unit and integration folders, test database setup
- [ ] `pnpm test` runs both; `pnpm test:e2e` runs Playwright
- [ ] Workflow: lint, typecheck, Vitest with a Postgres service

> [!check] Done when
> CI is green on GitHub.
