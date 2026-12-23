---
id: "push-notifications-2026-12-23"
status: "done"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T07:11:20.000Z"
modified: "2026-12-23T07:29:26.000Z"
labels: ["dashboard", "phone"]
order: 49
---

# Notifications on the phone and the computer

The same three alerts as the emails: a lost Google connection, failed syncs, failed requests. Comes after [[Almanac as an app on the phone]], because an iPhone only allows notifications for an installed app.

## Done when

- [x] A "Turn on notifications" button asks for permission and sends one right away, to show that it works
- [x] The three alerts arrive on every device where an admin turned them on, with or without email set up
- [x] Signing out, a new password, a disabled account or a lost admin role stops them
- [x] The keys make themselves and are stored encrypted. Nothing to add to `.env`
- [x] The page says what to do when the phone blocks notifications or the app isn't installed
- [x] A notification arrives on a real phone

A real notification went through Google's push service to Chrome on the Mac on 2026-12-23, and turning them off worked too.

Safi turned notifications on from the live server on 2026-12-23 and says they arrive.
