---
id: "send-email-and-reset-passwords-2026-12-23"
status: "review"
priority: "medium"
assignee: "claude"
dueDate: null
created: "2026-12-23T06:52:15.000Z"
modified: "2026-12-23T07:02:31.000Z"
labels: ["m8", "email", "auth"]
order: 46
---

# Send email and reset passwords

SMTP settings in `.env`, sent through Payload's own email adapter. Designs 1, 2 and 6 in `docs/email-brief.md`.

> [!warning]
> The code is done and tested against a stand-in mail server. Needs Safi: the design for the test email, the SMTP lines in `.env` on the VPS, then "Send test email" and one real password reset.

## Done when

- [x] The SMTP settings are in `.env.example` and the README, and the password never shows in a log
- [x] Without SMTP settings the app works as it does today, and "Forgot password?" says to ask an admin
- [x] An admin can send a test email, and sees the reason when it fails
- [x] "Forgot password?" is on both sign-in pages, and answers the same for an unknown email
- [x] The link works once, for one hour, and requests are limited per email and per address
- [x] A disabled user gets no link
- [x] A new password ends the account's other sessions and sends "Password changed"
