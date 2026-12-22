---
id: "users-with-roles-and-first-run-admin-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T09:56:53.000Z"
labels: ["m1", "auth", "FR-AUTH-01", "FR-AUTH-02"]
order: 6
---

# Users with roles and first-run admin

Role and disabled flag on `users`, with only admins let into `/admin`.

- [x] `name`, `role`, `disabled` fields
- [x] `access.admin` and collection access limited to enabled admins
- [x] First user is forced to role `admin`
- [x] Disabled users cannot sign in

> [!check] Done when
> Tests show a user-role account refused at `/admin`, and first-admin creation offered only on an empty database.
