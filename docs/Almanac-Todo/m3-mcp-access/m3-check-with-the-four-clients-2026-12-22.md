---
id: "m3-check-with-the-four-clients-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-23T10:31:00.000Z"
labels: ["m3", "manual-check"]
order: 24
---

# M3 check with the four clients

Milestone exit check.

- [ ] Claude web, Claude iOS, Claude Code and ChatGPT connect with only the URL
- [ ] A user sees only assigned properties
- [ ] Disabling a user breaks a live session

> [!check] Done when
> All M3 exit criteria pass and the boxes in section 9 are ticked.

> [!warning] Needs Safi
> 1. A yes to putting Almanac on its public Tailscale address for the check.
> 2. A test user, made in the dashboard with one or two properties.
> 3. Signing in as that user from Claude on the web, Claude on the phone, Claude Code and ChatGPT, and asking "which properties can I ask about?"
> 4. Turning off "Can sign in" for the user, then asking again. The question should fail.

> [!note] Checked by tests already
> The official MCP client registers, signs in, asks, refreshes, and loses access when the user is disabled, all against the production build. It sees only assigned properties.

> [!note] Boxes that wait for later milestones
> FR-USER-06 and FR-MCP-03 need a tool that takes a property (M4). FR-MCP-04 needs history dates (M4). FR-AUDIT-03 needs re-syncs (M6). FR-MCP-01 and FR-MCP-02 are this card.

> [!note] Moved to the deploy
> Safi chose on 2026-12-22 to test the real AI apps once Almanac is online and the team gets access. On 2026-12-23 Safi dropped the rest of these checks: Almanac works on the live server.
