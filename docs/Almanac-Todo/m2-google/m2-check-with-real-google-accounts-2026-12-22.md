---
id: "m2-check-with-real-google-accounts-2026-12-22"
status: "review"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:57:05.000Z"
labels: ["m2", "manual-check"]
order: 17
---

# M2 check with real Google accounts

Milestone exit check.

- [x] Google Cloud OAuth client, app in Production status
- [x] Connect two real accounts
- [x] Properties match the GSC and GA4 consoles
- [ ] Revoking access flips status to `needs_attention`

> [!check] Done when
> All M2 exit criteria pass and the boxes in section 9 are ticked.

> [!warning] Needs Safi
> Remove Almanac's access to the second account at myaccount.google.com/connections, then press "Refresh properties" on its page. It should turn to "Needs attention". Or say yes to Claude cancelling that login.

- Two real accounts are connected: 11 GSC and 6 GA4 properties on the first, 1 and 2 on the second. All 20 match Search Console and Analytics, checked in the browser. Two unverified GSC sites are left out on purpose.
- Disconnecting and reconnecting both accounts worked, and every property kept its on/off setting.
