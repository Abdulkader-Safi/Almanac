---
id: "history-collections-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T13:21:22.000Z"
labels: ["m4", "data"]
order: 26
---

# History collections

`gsc-rows`, `coverage`, `report-cache`, `url-inspections`, `quota-usage`. Shape follows the result of [[M0-C bulk writes spike]].

- [x] Collections with their unique and read indexes
- [x] `gsc-rows` has a generated `row_key` column, `md5(query, page, country, device)` joined with `chr(31)`, and its unique index is (property, searchType, dataset, date, row_key)
- [x] Test: a 3 KB page URL saves, and saving it again updates the same row
- [x] Hidden from admin navigation
- [x] Migration
- [x] `history: { from, to }` in the `list_my_properties` tool
- [x] `historyFrom` and `historyTo` on both property collections, as plain dates
- [x] Users pages show the real history instead of "None yet" (`history` in `users/data.ts`)

> [!check] Done when
> Upserting the same rows twice changes no counts.

> [!warning] Long URLs
> The plain unique index in the spec fails on URLs near 3 KB, so `row_key` replaces it. See Decisions in `PROGRESS.md`.
