---
id: "m6-check-on-a-real-property-2026-12-22"
status: "review"
priority: "high"
assignee: "claude"
dueDate: null
created: "2026-12-22T08:45:00.000Z"
modified: "2026-12-22T17:40:37.000Z"
labels: ["m6", "manual-check"]
order: 39
---

# M6 check on a real property

Milestone exit check.

- [x] 16-month backfill with visible progress
- [x] Kill and restart the worker mid-run
- [x] A live question during backfill stays within NFR-01
- [ ] The nightly run shows the next morning

> [!check] Done when
> All M6 exit criteria pass and the boxes in section 9 are ticked.

> [!warning] Needed from Safi
> Choose where the first real night runs. Either start the worker on this Mac and keep it awake past 03:00, or wait for the VPS in M7. The worker first queues a 16-month backfill for every property that is on (20 today). The morning after, each property should show a nightly run.

Measured on a copy of the dev database, with one real GSC and one real GA4 property:

- GSC: 16 months, 669,289 rows and 500 calls in about 3 minutes. GA4: 102 calls in under a minute.
- The worker was killed at 47%. The new one went on from there about a minute later, and the total stayed at 500 calls.
- Live questions during the backfill took up to 3.1 seconds with Google and under 0.1 second from history.
- An open property page moved by itself after 5 seconds.
- With the schedule set a few minutes ahead, the nightly run fetched the last 10 days of both properties in 9 seconds.
- GA4 numbers from the report with all seven metrics equal those asked one by one: 4,095 values on three properties, none different.
