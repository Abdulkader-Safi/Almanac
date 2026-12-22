---
id: "audit-log-filters-and-csv-export-2026-12-22"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T17:50:24.000Z"
labels: ["m7", "audit", "FR-AUDIT-02", "FR-AUDIT-04"]
order: 40
---

# Audit log filters and CSV export

Find entries and export them.

- [x] The list, its pages and the user filter (built in M3)
- [x] Filters: property, tool, date range, errors only
- [x] A drawer for each entry. An admin action says who did what to whom, such as "Safi assigned sc-domain:rifai.example to hessa@rifai.example"
- [x] `GET /api/audit-log/export.csv` with the current filters
- [x] Guard cells against spreadsheet formulas

> [!check] Done when
> The CSV holds the same rows as the filtered list.

> [!info] Design
> Figma nodes: 28:11695 (8 frames). Includes the detail page for a call, a denied call and an admin action.

> [!success] Checked on 2026-12-22
> An integration test compares the file with the filtered list, row by row. A browser test filters, opens an entry, exports and clears the filters. The list, three entries and "Nothing matches" were compared with Figma by picture.
