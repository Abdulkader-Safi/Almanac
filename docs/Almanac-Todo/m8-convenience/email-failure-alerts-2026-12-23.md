---
id: "email-failure-alerts-2026-12-23"
status: "todo"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T06:52:15.000Z"
modified: "2026-12-23T06:52:15.000Z"
labels: ["m8", "email", "sync"]
order: 47
---

# Email failure alerts

Designs 3, 4 and 5 in `docs/email-brief.md`, sent by the worker to every admin who isn't disabled. Needs [[Send email and reset passwords]].

> [!warning]
> Waits for the designs from Safi.

## Done when

- [ ] A lost Google connection sends one email, and no more until it has worked again
- [ ] Failed syncs send one email that covers all the properties, after the last retry
- [ ] Failed requests send one email an hour at most, with the reason for each
- [ ] A paused quota or a question about a property the user can't see sends nothing
- [ ] No email holds a token, a key or a password
- [ ] When the mail server is down, sync and answers go on
