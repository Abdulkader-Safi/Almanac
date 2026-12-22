---
id: "m0-c-bulk-writes-spike-2026-12-22"
status: "done"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:38:56.000Z"
labels: ["m0", "spike"]
order: 1
---

# M0-C bulk writes spike

Prove Payload tables can take the metric volume. Throwaway code on the `spikes/` branch.

- [x] Payload collection `gsc-rows` with its unique index, on Postgres 17
- [x] Upsert 1 million generated rows through `payload.db.drizzle` in batches
- [x] Time a 28-day query grouped by page
- [x] Record results in `PROGRESS.md`

> [!check] Done when
> 1 million rows upsert in under 10 minutes and the 28-day query returns in under 1 second. If too slow: raw SQL tables created in a Payload migration, recorded in stage 4.

Passed: 55 seconds for the upserts, under 50 ms for the query. Details and one index finding are in `PROGRESS.md`.
