---
id: "design-tokens-fonts-and-shadcn-setup-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:43:58.000Z"
modified: "2026-12-22T10:05:32.000Z"
labels: ["m1", "design"]
order: 45
---

# Design tokens, fonts and shadcn setup

Tailwind and shadcn/ui with the Foundations page (node 15:1053) as theme variables.

- [x] Light and dark colour variables, named as in Figma
- [x] Libre Franklin and Geist Mono through `next/font`
- [x] Type styles, radius and spacing scale
- [x] Page content at most 1600px wide, not counting the sidebar

> [!check] Done when
> Every Foundations value exists as a variable, and no component uses a raw colour.

The variables are in `dashboard/src/app/(dashboard)/globals.css`. Tailwind's own colours, sizes and radii are switched off, so a class outside the design does nothing. Spacing uses Tailwind's 4px scale, which already has every step on the page. Measured in a browser: all type styles match Figma.
