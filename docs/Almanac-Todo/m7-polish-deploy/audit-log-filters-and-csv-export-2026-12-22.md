---
id: "audit-log-filters-and-csv-export-2026-12-22"
status: "todo"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T08:43:58.000Z"
labels: ["m7", "audit", "FR-AUDIT-02", "FR-AUDIT-04"]
order: 40
---

# Audit log filters and CSV export

Find entries and export them.

- [ ] Filters: user, property, tool, date range, errors only
- [ ] `GET /api/audit-log/export.csv` with the current filters
- [ ] Guard cells against spreadsheet formulas

> [!check] Done when
> The CSV holds the same rows as the filtered list.

> [!info] Design
> Figma nodes: 28:11695 (8 frames). Includes the detail page for a call, a denied call and an admin action.
