---
id: "shared-components-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:43:58.000Z"
modified: "2026-12-22T10:11:53.000Z"
labels: ["m1", "design"]
order: 47
---

# Shared components

shadcn components styled to nodes 15:193, 15:206, 15:217, 15:253 and 15:287. Skip 21:175, which Figma labels as the first version.

- [x] Button, icon button, filter, tabs, menu
- [x] Input, checkbox, switch, code field, upload
- [x] Badge, stat, alert, toast, empty state, progress, sync status, avatar
- [x] Table heads and rows, card rows, loading row

> [!check] Done when
> Each component matches its Figma states in a browser, keyboard focus included.

Checked in light and dark: every tab stop shows a focus ring, menus work from the keyboard, copy resets after 1.5 seconds, the toast leaves after 5, and nothing overflows at 390px wide.

Two choices to know about:

- Figma's "Assigned" row strikes the property name out before it is removed. The app strikes it out only once it is marked for removal.
- Table rows are built from shared cells. Each page puts together its own columns when it is built.
