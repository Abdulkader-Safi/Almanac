---
id: "docker-compose-with-app-worker-and-postgres-2026-12-22"
status: "todo"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m1", "docker", "NFR-03"]
order: 7
---

# Docker Compose with app, worker and postgres

One `node:26-alpine` image for `app` and `worker`, plus Postgres 17.

- [ ] Dockerfile
- [ ] Compose file with restart policies, Postgres not exposed outside the network
- [ ] Migrations run on start without the two containers racing
- [ ] `.env.example` with names only

> [!check] Done when
> `docker compose up` on an empty volume gives a working `/admin` with first-admin creation.
