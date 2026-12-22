---
id: "switch-the-scaffold-to-postgres-pnpm-and-pinned-versions-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m1", "setup"]
order: 5
---

# Switch the scaffold to Postgres, pnpm and pinned versions

Turn the Payload blank template into the stack in section 2 of the build spec.

- [ ] Replace the MongoDB adapter with `@payloadcms/db-postgres` 3.97.0
- [ ] Delete `bun.lock`, commit `pnpm-lock.yaml`, pin exact versions
- [ ] Delete `Media`, the sample frontend and `my-route`
- [ ] Turn GraphQL off and remove its routes
- [ ] First migration, committed

> [!check] Done when
> The app starts against Postgres 17, `/admin` loads, `/api/graphql` is a 404.
