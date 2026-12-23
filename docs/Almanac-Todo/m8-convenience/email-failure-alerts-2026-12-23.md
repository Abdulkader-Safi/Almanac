---
id: "email-failure-alerts-2026-12-23"
status: "review"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T06:52:15.000Z"
modified: "2026-12-23T07:06:32.000Z"
labels: ["m8", "email", "sync"]
order: 47
---

# Email failure alerts

Designs 3, 4 and 5 in `docs/email-brief.md`, sent by the worker to every admin who isn't disabled. Needs [[Send email and reset passwords]].

> [!warning]
> The code and the designs are done, and tested against a stand-in mail server. Needs Safi: the SMTP lines in `.env` on the VPS. Then a real failure shows whether the alerts arrive.

## Done when

- [x] A lost Google connection sends one email, and no more until it has worked again
- [x] Failed syncs send one email that covers all the properties, after the last retry
- [x] Failed requests send one email an hour at most, with the reason for each
- [x] A paused quota or a question about a property the user can't see sends nothing
- [x] No email holds a token, a key or a password
- [x] When the mail server is down, sync and answers go on
