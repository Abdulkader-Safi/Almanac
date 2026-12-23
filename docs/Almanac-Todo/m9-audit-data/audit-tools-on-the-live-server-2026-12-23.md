---
id: "audit-tools-on-the-live-server-2026-12-23"
status: "review"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-23T07:57:58.000Z"
modified: "2026-12-23T08:00:27.000Z"
labels: ["mcp", "deploy"]
order: 52
---

# Get the audit tools to the live server

The AI apps only see the new tools once the live server has them. Comes after [[Results from Google's AI answers]] and [[Index status of a whole sitemap]].

## Done when

- [x] All tests, the typecheck and the browser tests pass with both tools in
- [x] README and spec name the new tool and the new options
- [ ] Safi: the commits are pushed, and the tests on GitHub pass
- [ ] Safi: `make rsync`, then `docker compose up -d --build` on the server
- [ ] Safi: the AI apps connect again, so they load the new list of tools
- [ ] An AI app gets the AI results and the index status of a real sitemap from the live server
