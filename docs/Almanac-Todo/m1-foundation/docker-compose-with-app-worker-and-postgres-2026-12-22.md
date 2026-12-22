---
id: "docker-compose-with-app-worker-and-postgres-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T10:05:32.000Z"
labels: ["m1", "docker", "NFR-03"]
order: 7
---

# Docker Compose with app, worker and postgres

One `node:26-alpine` image for `app` and `worker`, plus Postgres 17.

- [x] Dockerfile
- [x] Compose file with restart policies, Postgres not exposed outside the network
- [x] Migrations run on start without the two containers racing
- [x] `.env.example` with names only

> [!check] Done when
> `docker compose up` on an empty volume gives a working `/admin` with first-admin creation.

Only `app` runs migrations; `worker` waits until it is healthy. Ports come from `.env`: `ALMANAC_PORT` for the app, and Postgres has no host port. Checked with an empty volume, with two installs side by side on 3111 and 3112, and with a killed app that restarted.
