---
id: "stay-signed-in-2026-12-23"
status: "todo"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T06:52:15.000Z"
modified: "2026-12-23T06:52:15.000Z"
labels: ["m8", "auth"]
order: 45
---

# Stay signed in

Today an admin is signed out 7 days after signing in, even when they use the dashboard every day. AI apps already renew their own sign-in for 30 days each time they use it.

## Done when

- [ ] The sign-in page has a "Keep me signed in" box
- [ ] Ticked: 30 days, starting again with each visit
- [ ] Not ticked: signed out when the browser closes
- [ ] Disabling an admin still ends their session on the next request
