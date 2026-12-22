# Progress

Milestone status, decisions, and deviations from [the build spec](docs/spec/06-build-spec.md). Task detail is on the board in `docs/Almanac-Todo/`.

| Milestone | Status |
| --- | --- |
| M0 de-risk | in progress |
| M1 to M7 | not started |

## M0 results

Spike code is on the `spikes/m0` branch and never merges.

### M0-C bulk writes: pass (2026-12-22)

Measured on a MacBook with Postgres 17 in Docker, 2,000 rows per batch through `payload.db.drizzle`.

- 1 million new rows: 55 seconds. Updating all 1 million again: 62 seconds. The limit was 10 minutes.
- 28-day query grouped by page: 35 to 45 ms. The limit was 1 second.
- Size: 354 MB of rows, 326 MB of indexes.

Findings for M4:

- Payload creates `date` fields as `timestamptz` and `number` fields as `numeric`. The `afterSchemaInit` hook with `extendTable` turns them into plain `date`, `integer` and `double precision`, as stage 5 asks.
- The unique index in the spec fails on long URLs. Postgres refuses index entries over 2,704 bytes, and a 3 KB page URL stopped the insert. Hashing the four text columns inside the index (`md5(query, page, country, device)`) fixes it: same columns, same uniqueness, long URLs work.

## Decisions

- pnpm 12 is allowed in `engines`. The template stopped at 11 and the spec names no version.

## Open questions

- Unique key on `gsc-rows` (and `ga4-rows`, whose `value` can be a long landing page): use the hashed index above in place of the plain one in section 5? Needed before M4.
