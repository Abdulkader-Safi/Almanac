---
id: "m0-c-bulk-writes-spike-2026-12-22"
status: "todo"
priority: "critical"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:45:00.000Z"
labels: ["m0", "spike"]
order: 1
---

# M0-C bulk writes spike

Prove Payload tables can take the metric volume. Throwaway code on the `spikes/` branch.

- [ ] Payload collection `gsc-rows` with its unique index, on Postgres 17
- [ ] Upsert 1 million generated rows through `payload.db.drizzle` in batches
- [ ] Time a 28-day query grouped by page
- [ ] Record results in `PROGRESS.md`

> [!check] Done when
> 1 million rows upsert in under 10 minutes and the 28-day query returns in under 1 second. If too slow: raw SQL tables created in a Payload migration, recorded in stage 4.
