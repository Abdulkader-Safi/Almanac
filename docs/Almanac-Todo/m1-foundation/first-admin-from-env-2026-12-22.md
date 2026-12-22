---
id: "first-admin-from-env-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T10:58:31.000Z"
modified: "2026-12-22T10:59:12.000Z"
labels: ["m1", "FR-AUTH-02"]
order: 50
---

# First admin from .env

On a public server a stranger could open `/admin` before the owner and claim the install. Safi asked for the first admin to be seeded from `.env`.

- [x] `ALMANAC_ADMIN_EMAIL`, `ALMANAC_ADMIN_PASSWORD` and an optional `ALMANAC_ADMIN_NAME` create the admin on an empty database
- [x] Nothing happens once a user exists
- [x] With only one of the two set, Almanac stops with a clear message

> [!check] Done when
> A fresh Docker install with the lines set shows sign-in, never the first-admin page, and that admin can sign in.

Checked in Docker with a password that contains `$`, `#` and a space.
