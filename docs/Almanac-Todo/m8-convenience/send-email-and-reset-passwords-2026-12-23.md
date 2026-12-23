---
id: "send-email-and-reset-passwords-2026-12-23"
status: "todo"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T06:52:15.000Z"
modified: "2026-12-23T06:52:15.000Z"
labels: ["m8", "email", "auth"]
order: 46
---

# Send email and reset passwords

SMTP settings in `.env`, sent through Payload's own email adapter. Designs 1, 2 and 6 in `docs/email-brief.md`.

> [!warning]
> Waits for the designs from Safi.

## Done when

- [ ] The SMTP settings are in `.env.example` and the README, and the password never shows in a log
- [ ] Without SMTP settings the app works as it does today, and "Forgot password?" says to ask an admin
- [ ] An admin can send a test email, and sees the reason when it fails
- [ ] "Forgot password?" is on both sign-in pages, and answers the same for an unknown email
- [ ] The link works once, for one hour, and requests are limited per email and per address
- [ ] A disabled user gets no link
- [ ] A new password ends the account's other sessions and sends "Password changed"
