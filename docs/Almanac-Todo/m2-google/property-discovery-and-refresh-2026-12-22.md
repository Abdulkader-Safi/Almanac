---
id: "property-discovery-and-refresh-2026-12-22"
status: "done"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T11:27:49.000Z"
labels: ["m2", "google", "FR-GOOG-04", "FR-GOOG-08", "FR-PROP-01", "FR-PROP-02"]
order: 13
---

# Property discovery and refresh

List every GSC and GA4 property a connection can read.

- [x] GSC through `sites.list`, GA4 through account summaries
- [x] Merge into `access` when two connections reach one property
- [x] `refresh-properties` endpoint
- [x] Enabled toggle, off by default

> [!check] Done when
> Tests with recorded responses cover one property reached by two connections, and a newly shared property.

- Unverified GSC sites are left out, because Google never gives their data.
- GA4 properties have no permission level: Google doesn't tell read-only apps the role.
- A property nobody can reach any more stays, with no active connection, so its history still answers.
- If one of the two APIs fails, the other's properties are still saved and the reason shows on the connection.
- The switch works over REST (`PATCH enabled`). Its button comes with the property pages in [[Re-sync and the property sync panel]].
