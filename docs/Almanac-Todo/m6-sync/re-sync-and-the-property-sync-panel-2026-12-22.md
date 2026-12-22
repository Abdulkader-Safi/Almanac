---
id: "re-sync-and-the-property-sync-panel-2026-12-22"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T15:02:03.000Z"
labels: ["m6", "admin-ui", "FR-PROP-03", "FR-HIST-06"]
order: 38
---

# Re-sync and the property sync panel

Progress and re-sync on each property.

- [x] Progress bar, polling every 5 seconds during a backfill
- [x] Recent runs, last sync and last error
- [x] Re-sync a date range, with confirm

> [!check] Done when
> Re-syncing refetches final dates and shows a new sync time.

> [!info] Design
> Figma nodes: 25:6170 (GSC, 8 frames) and 26:6511 (GA4, 4 frames). List pages, detail pages and the re-sync dialog.

Done: the GSC and GA4 lists and property pages, with the switch, runs, Google tokens, re-sync and try again. Tests cover the refetch of final dates, the sync time after a run, and every state on the page. The run on a real property is in [[M6 check on a real property]].
