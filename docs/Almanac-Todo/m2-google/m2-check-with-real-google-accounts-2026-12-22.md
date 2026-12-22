---
id: "m2-check-with-real-google-accounts-2026-12-22"
status: "review"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:41:55.000Z"
labels: ["m2", "manual-check"]
order: 17
---

# M2 check with real Google accounts

Milestone exit check.

- [ ] Google Cloud OAuth client, app in Production status
- [ ] Connect two real accounts
- [ ] Properties match the GSC and GA4 consoles
- [ ] Revoking access flips status to `needs_attention`

> [!check] Done when
> All M2 exit criteria pass and the boxes in section 9 are ticked.

> [!warning] Needs Safi
> 1. In Google Cloud, check that the OAuth app's publishing status is "In production". In "Testing", Google ends every login after 7 days.
> 2. Connect a second Google account from the Google connections page.
> 3. Compare the property lists on both accounts' pages with Search Console and Analytics.
> 4. Remove Almanac's access to the second account at myaccount.google.com/connections, then press "Refresh properties" on its page. It should turn to "Needs attention".

- One real account is connected so far: 11 GSC and 6 GA4 properties found.
