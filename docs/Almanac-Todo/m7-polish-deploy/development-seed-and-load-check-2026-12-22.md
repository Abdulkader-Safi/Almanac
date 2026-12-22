---
id: "development-seed-and-load-check-2026-12-22"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T18:12:03.000Z"
labels: ["m7", "testing", "NFR-04"]
order: 42
---

# Development seed and load check

Seed data, and proof the speed holds at size.

- [x] One admin, one user, two fake properties with 60 days of rows
- [x] Generated load: 50 properties, 50 users, 5 years

> [!check] Done when
> History answers stay under 1 second at the generated size.

> [!success] Checked on 2026-12-22
> `pnpm seed` fills an empty database and refuses one that has properties. The load check held 24.6 million Search Console rows, 5.8 million GA4 rows and 1.8 million audit entries (8.9 GB) on a MacBook. The biggest property had 500 queries a day. Over three runs the slowest answer took 786 ms (queries with pages, 5 years), and most took under 300 ms.

At first, three 5-year questions took 1 to 1.6 seconds. Two changes fixed that: Postgres gets 64 MB for each sort with JIT off, and rows that are already one per day are no longer grouped again. While a Docker build ran on the same machine, some first answers took over 4 seconds, so the VPS needs its own measurement (NFR-01).
