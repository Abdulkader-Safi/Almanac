---
id: "dark-theme-switch-2026-12-23"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T12:02:17.000Z"
modified: "2026-12-23T12:13:57.000Z"
labels: ["dashboard", "design"]
order: 61
---

# Switch between the light and dark theme

The dark colours are in the styles, but nothing turns them on. Asked for by Safi.

- [x] The account menu has "Use dark theme", or "Use light theme" when dark is on
- [x] The choice stays after a reload and a sign-out, with no flash of the other theme
- [x] The phone's own bar above the app takes the colour of the theme
- [x] Every page passes the accessibility scan in the dark theme

Done: the choice is a cookie the server sets, one per browser. Without a choice the theme is light. The accessibility scan now runs in both themes, with the two chart pages.
