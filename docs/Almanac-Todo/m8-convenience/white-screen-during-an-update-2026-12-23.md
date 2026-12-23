---
id: "white-screen-during-an-update-2026-12-23"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-23T12:07:34.000Z"
modified: "2026-12-23T12:13:57.000Z"
labels: ["pwa", "bug"]
order: 63
---

# No white screen while Almanac restarts

Safi tapped the back arrow in the installed app during an update and got stuck on a white screen. While the app container restarts, the web server in front answers 502 with an empty page, and an installed app has no reload button.

- [x] A 502, 503 or 504 shows Almanac's own page, not a white one
- [x] That page goes back to where the person was once Almanac answers, without a tap
- [x] The same page still shows without a connection

Done: reproduced in Safari's engine with a front server that answers 502 with nothing. The service worker now shows its own page for that, which checks every 3 seconds and reloads when Almanac answers.
