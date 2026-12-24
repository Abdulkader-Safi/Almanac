# Progress

Milestone status, decisions, and deviations from [the build spec](docs/spec/06-build-spec.md). Task detail is on the board in `docs/Almanac-Todo/`.

| Milestone                                | Status                                                          |
| ---------------------------------------- | --------------------------------------------------------------- |
| M0 de-risk                               | done (2026-12-22)                                               |
| M1 foundation                            | done (2026-12-22)                                               |
| M2 Google connections                    | done (2026-12-22), with one check skipped                       |
| M3 user accounts and MCP access          | done (2026-12-22), real AI apps to be tried after the deploy    |
| M4 history core and Search Console tools | built, waiting for the check against the Search Console screens |
| M5 Google Analytics tools                | built, waiting for the check against the GA4 screens            |
| M6 sync                                  | built, waiting for the first real night at 03:00                |
| M7 audit and deploy                      | done                                                            |

## M0 results

Spike code is on the `spikes/m0` branch and never merges.

### M0-C bulk writes: pass (2026-12-22)

Measured on a MacBook with Postgres 17 in Docker, 2,000 rows per batch through `payload.db.drizzle`.

- 1 million new rows: 55 seconds. Updating all 1 million again: 62 seconds. The limit was 10 minutes.
- 28-day query grouped by page: 35 to 45 ms. The limit was 1 second.
- Size: 354 MB of rows, 326 MB of indexes.

Findings for M4:

- Payload's dev-mode schema push rewrites indexes on start. The app should run with `push: false` and migrations only.
- Payload creates `date` fields as `timestamptz` and `number` fields as `numeric`. The `afterSchemaInit` hook with `extendTable` turns them into plain `date`, `integer` and `double precision`, as stage 5 asks.
- The unique index in the spec fails on long URLs. Postgres refuses index entries over 2,704 bytes, and a 3 KB page URL stopped the insert. A generated column fixes it: `row_key` is the md5 of query, page, country and device, and the unique index becomes (property, searchType, dataset, date, row_key). Same uniqueness, long URLs work, and Drizzle can upsert on it. Indexes shrink from 326 MB to 168 MB and the 28-day query drops to about 15 ms.

### M0-B Search Console backfill: pass (2026-12-22)

One real domain property, 16 calendar months, all six search types and datasets, four requests at a time, saved to Postgres as it went.

- 83 seconds, 501 calls, no quota errors, no retries. No need for the `query_page` fallback.
- A month-sized request returns exactly the rows that 31 one-day requests return (11,977 on the busiest month tested). Paging at 5,000 gives the same set, with no duplicates. No request reached 25,000 rows, so a much bigger site is still untested.
- Longest query plus page: 1,629 bytes. That fits the plain index, though not by much.

Google refuses these pairs, so sync skips them: `discover` with query, device or query_page, and `googleNews` with query or query_page.

Findings for M4 and M6:

- The `total` dataset returns a row for every day, zeros included. Other datasets leave empty days out, which is what `coverage` is for.
- Page rows add up to slightly more impressions than the total, and query rows to far fewer. Totals must come from `total`, as principle 4 says.

### M0-A MCP OAuth: pass (2026-12-22)

A production build of the spike (Next 16.4.6, Node 26.13.1, `mcp-handler` 2.6.0) passes with the MCP SDK client: discovery from the `401`, DCR, PKCE sign-in, `whoami`, and a refresh after the access token expires. A reused code, a reused refresh token, a wrong redirect URI, plain PKCE and a wrong `resource` are all refused. CIMD works with Claude's published client document.

The same checks pass over a public HTTPS address (Tailscale Funnel). Claude Code 2.1.355 signs in through CIMD, calls `whoami`, and refreshes its token after the five-minute expiry without a new sign-in.

The claude.ai connector passes the same test, run from the Claude desktop app: sign-in through CIMD with the `https://claude.ai/api/mcp/auth_callback` redirect, `whoami`, then a refresh and a second `whoami` seven minutes later.

Claude on the phone uses the same account connector. Its token had expired, was refreshed, and `whoami` answered. ChatGPT signs in through CIMD, refreshes and calls `whoami`. No client used DCR, so only the scripted check covers it.

Findings for M3:

- Next can't serve a page and a `POST` route handler from the same path, and the spec puts both on `/oauth/authorize`. The sign-in form will post through a server action, which keeps the one URL.
- Claude Code redirects to a loopback address on a changing port, so loopback redirect URIs match on everything except the port. All others match exactly.
- ChatGPT refreshed four times in 26 seconds with a five-minute token, before nearly every call. Two refreshes could overlap, and the second would look like reuse and sign the user out. Test that case in M3.
- ChatGPT's client document names `private_key_jwt` as its method and also lists `none`. It accepted `none`, which is all the spec offers.

## Decisions

- The dashboard follows Safi's Figma design (2026-12-22): our own pages at `/admin` built with shadcn/ui and Tailwind, in place of Payload's stock admin screens. Payload still provides auth, data, jobs and REST. This adds Tailwind and shadcn to the stack in section 2, and an Overview page to section 7.
- pnpm 12 is allowed in `engines`. The template stopped at 11 and the spec names no version.
- `gsc-rows` and `ga4-rows` use a hashed unique key (2026-12-22, agreed with Safi). A generated `row_key` column holds the md5 of the text dimensions, joined with `chr(31)`, and takes their place in the unique index. This changes the plain keys in section 5 of the spec, which fail on URLs near 3 KB. The full text stays in its own columns.
- Safi's server runs many Next.js and Postgres apps, so no host port is fixed (2026-12-22). `ALMANAC_PORT` and `COMPOSE_PROJECT_NAME` come from `.env`, and Postgres publishes no port. Tested with two installs side by side.
- Only the app container runs migrations. The spec says app and worker both do, but two at once can race, so the worker waits until the app is healthy.
- The daily cleanup job is in from M1, because Payload's worker crashes when no job is defined. It deletes expired sign-in sessions for now.
- Payload's password reset by email is off. The spec has no email, and without a mailer Payload prints the reset link to the log.
- Payload's stock admin pages are gone; its REST API stays, for admins only. A dashboard session lasts 7 days. Every request re-reads the user row, so disabling an admin still takes effect at once.
- Ten wrong passwords lock an account for 15 minutes. The spec sets that limit for MCP sign-in, and the dashboard shares the same accounts, so both use it.
- Creating a user takes a database lock, and after the first user only an admin can create more. Payload's own check let two first-admin forms sent at the same moment both make an admin.
- The first admin can come from `.env` (2026-12-22, asked for by Safi). Almanac creates it on first start, so a stranger can't claim a fresh install. With the lines empty, the first-admin page still shows.
- GA4 properties show no permission level (2026-12-22). FR-GOOG-04 asks for one, but Google's API only gives roles to apps that can manage users, and Almanac stays read-only. GSC levels are saved. Unverified GSC sites are left out, since Google never returns their data.
- A Google account that allows only one of the two permissions still connects (2026-12-22), as the design shows. Almanac reads what it was given and asks for a reconnect to get the rest. Allowing neither is refused.
- Disconnecting deletes the Google key but keeps the record of which properties the account could read (2026-12-22), because the design's disconnected page lists them. Only connected accounts are ever used to call Google.
- M2 closed without testing lost access on a real account (2026-12-22, Safi's choice). Automated tests cover it with a stand-in for Google, so FR-GOOG-06 stays unticked until a real login ends. Also open: FR-GOOG-05 can be checked from 2026-12-30, FR-GOOG-07 needs the history from M4, and FR-PROP-01 needs assignment (M3) and sync (M6).
- A property that is turned off stays on the lists it was assigned to (2026-12-22), so turning it on again gives it back. Only a property that is on can be added to a list.
- The last admin who can sign in can't be disabled, deleted or made a user (2026-12-22). The design shows it on "Your account", and the server refuses it too.
- Failed sign-ins are counted per email (10) and per address (50) in 15 minutes, for the dashboard, the REST login and the AI app page together (2026-12-22). An email nobody has locks like a real one. The counts live in memory, which fits one `app` container, and a restart clears them. Payload's own lock is off: it covers only real accounts, which gave them away. The address is the last one in `X-Forwarded-For`, so the reverse proxy has to set that header.
- A refresh token that was just used still works for 30 seconds (2026-12-22). ChatGPT sends the same one twice at almost the same moment, and the spec's rule on its own would sign that user out. After 30 seconds, using it again ends every token in its chain.
- Every MCP call gets an audit entry, including one with wrong arguments (2026-12-22). The MCP SDK would turn those away before Almanac sees them, so the tools check their own input. If the entry can't be saved, the answer isn't given.
- An admin action and its audit entry save together or not at all (2026-12-22). Server code can't change or delete an entry either. Failed sign-ins are not logged, because anyone could fill a log that is kept forever.
- Test files run on four workers, each with its own copy of the test database (2026-12-22). The suite went from 29 to 11 seconds.
- M3 closed without trying the new sign-in in Claude and ChatGPT (2026-12-22, Safi's choice). That happens once Almanac is online and the team gets access. The official MCP client passes the whole flow in the tests, and the M0 spike worked in all four apps. FR-MCP-01 and FR-MCP-02 stay unticked until then.
- A saved date is final only if it was fetched after it became final (2026-12-22). A date first fetched at two days old gets one more fetch after day seven, because Google was still counting when it was saved.
- `quota-usage` has two extra columns, `minute` and `minuteUnits` (2026-12-22). Google limits Search Console calls per minute and the spec's table only counts per hour. Sync may use half of each minute, so a live question never waits for it. GA4 token counting comes in M5.
- Search Console requests use `dataState: all` (2026-12-22), so the newest unfinished days are in, as on Google's own screens.
- A refetched day replaces its saved rows, so a query Google dropped goes too. An empty answer never deletes rows. Dates older than Google's 16 months are never asked for, only answered from history, and a missing one is named in the answer.
- M4 numbers agree with Google's API (2026-12-22). For 12 real properties over 28 final days, the totals and the page, query, country and device rows were compared with direct API answers: no row differed. Lists over 1,000 rows were compared on their first 1,000. On three of those properties, the same held for regex and text filters, search appearance, image, Discover and Google News totals, and period comparison. FR-GSC-01, 02, 04, 05 and 06 stay unticked until someone compares them with the Search Console screens.
- Measured on real properties (2026-12-22): 16 months of queries take 14 calls and 4 to 11 seconds the first time, then under 0.1 second from history. Twenty URL inspections take 30 seconds, so that tool may run for 45 seconds where the others stop at 14.
- Google no longer gives a mobile usability verdict (2026-12-22), so `mobile_usability` is null in URL inspections. The spec asks for the field, so it stays.
- M5 started before the M4 console check was done (2026-12-22, Safi said to start). The five M4 boxes stay unticked until then.
- GA4 sessions and engaged sessions are not summed from daily rows (2026-12-22, agreed with Safi). The spec said they add up. On a real property the days added up to 5,648 sessions and Google's total was 5,510. They now come from a saved report for the exact range, like active users. New users, views, key events and engagement time do add up.
- GA4 numbers agree with Google's API (2026-12-22). On the four real properties with data, over a week and a month, no row differed: totals, five breakdowns, days, page and event, and rates.
- GA4 `keyEvents` is stored as a decimal, where the spec says integer (2026-12-22). Google can split one key event between channels.
- GA4 server errors are not retried in a live question (2026-12-22), because Google blocks a project for an hour after 10 of them on one property.
- Annotations come from the Analytics Admin API v1alpha, the only version that has them (2026-12-22). Google may change it without notice.
- `ga4_run_report` takes `row_limit`, like the Search Console tools, where the spec says `limit` (2026-12-22). A filter always asks Google, also on a saved breakdown.
- `ga4_metadata` has two extra arguments, `search` and `custom_only` (2026-12-22). The full list is over 460 names and 40,000 characters.
- M6 started with the M4 and M5 screen checks still open (2026-12-22, Safi said to start).
- A backfill is a row in `sync-runs`, worked on by one job that runs every minute, where the spec says one Payload workflow per property (2026-12-22). Payload's worker starts nothing new while a job runs, so a long workflow would hold up the nightly sync and the connection checks, and a workflow can't wait until the next hour. The job works for up to four minutes, then lets other jobs in. Steps are still one month of one dataset, on Payload's job queue. A restart skips every month that `coverage` has.
- `sync-runs` has two extra columns, `attempts` and `waitUntil`, for retries and pauses (2026-12-22). Connection checks don't write a run: they are about an account, not a property, and each account already shows when it was last checked.
- The worker first runs `src/worker.ts` (2026-12-22). Payload never frees a job whose worker was killed, so that script does. It also queues a backfill for properties that were on before M6.
- `croner` is a direct dependency now (2026-12-22). Payload already brings it, but reads schedules in the server's own time zone, so `ALMANAC_SYNC_TZ` is worked out in `src/jobs/nightly.ts`.
- GA4 questions about a standard breakdown over several days come from one saved report with all seven metrics (2026-12-22). Sync saves last month's, so "sessions by channel last month" needs no Google call whatever metrics are asked.
- Almanac stops asking GA4 about a property after 6 server errors in an hour, and sync after 3 (2026-12-22). Google blocks the project after 10. The count is in a new `errors` column of `quota-usage`.
- A re-sync also reopens saved reports that touch its dates, so the next question about them asks Google again (2026-12-22).
- `sync-runs` has a column `askedBy` for the admin behind a re-sync or a retry (2026-12-22), because the design says "Asked for by" in the list of runs.
- "Try again" on a failed property repeats what failed: the backfill, the re-sync, or the days since the last good sync (2026-12-22). Each one gets a `resync` entry in the audit log.
- When a property's Google quota for the whole day is gone, its sync waits until midnight Pacific Time (2026-12-22). Before, it woke up every hour to find the same answer.
- GA4 property pages show the kind of Google account under "Read through", where the design shows a role such as Viewer (2026-12-22). Google's list of properties doesn't include the role.
- M6 checked on real properties (2026-12-22): backfill, kill and restart, live questions, and a nightly run with its time set a few minutes ahead. FR-SYNC-02 stays unticked until a real night at 03:00. The numbers are in the card.
- A sync that can't reach Google gives up after three tries (2026-12-22). The Mac went to sleep during the check and both backfills failed that way. "Try again" on the property restarted them.
- A denied call shows the property it asked for, read from its arguments (2026-12-22). The log's own list of properties stays empty for it, because the call reached none.
- An audit entry says "History" without the time the numbers were fetched, which the design shows (2026-12-22). The log doesn't store that time.
- The audit log shows the last 30 days until someone picks other dates, as in the design, and the export follows the same filter (2026-12-22).
- The overview shows the setup steps until a property is on, then the figures (2026-12-22). An admin who works alone never creates a user, so waiting for all four steps would hide the figures forever.
- The overview marks a property "Late" when it missed the last two nights (2026-12-22). The design has no such state, but without it a stopped worker would look fine.
- "Answered from history" counts successful Search Console and Analytics questions of the last 7 days (2026-12-22). `whoami` and the list of properties never need Google, so they would only push the figure up.
- Every Postgres connection asks for 64 MB per sort and no JIT (2026-12-22). With 5 years of a big property, the defaults sorted on disk and took over a second.
- The load check ran on a Mac (2026-12-22): 50 properties, 50 users and 5 years, slowest answer 786 ms. NFR-01 stays unticked until the VPS is measured.
- Each install builds its own Docker image, named after `COMPOSE_PROJECT_NAME` (2026-12-22). With one shared name, updating one install could change the other at its next restart.
- NFR-02 and NFR-03 are ticked (2026-12-22). The tests cover encryption, access for every tool and answers without Google. The fresh install came back after a kill, and M6 showed that sync goes on where it stopped.
- The Docker image leaves out `seed/`, like `tests/` (2026-12-23). The load check imports a test file, so the first build on the VPS failed. The fresh install of 2026-12-22 was made from a copy without the seed and missed it. Repeated from a clean copy with it: the image builds, and app, worker and Postgres start.
- Email is in scope for password resets and failure alerts (2026-12-23, asked for by Safi). The spec had it out of v1. It is sent over SMTP with settings from `.env`, and an install without them works as before. The designs come from Safi, from `docs/email-brief.md`.
- An admin session lasts 30 days with "Keep me signed in", renewed once a day by Payload's own refresh endpoint, and one day without it (2026-12-23). It was 7 days, never renewed.
- Reset links are saved as a hash, and Payload's public forgot and reset endpoints stay closed: only our own pages can start them (2026-12-23).
- Alerts go out at the end of the `sync` job, so there is no new job type and no migration (2026-12-23). What was already told is kept in Payload's `payload_kv` table.
- The dashboard works on a phone and installs as an app, and admins can turn on notifications (2026-12-23, asked for by Safi). The spec had both out of v1. Figma has no phone screens, so the layout reuses the desktop parts, with a bar at the bottom and the sidebar as a panel from the left.
- Notifications use `web-push`, a new dependency (2026-12-23). The keys make themselves and sit in `payload_kv`, the private one encrypted with `ALMANAC_ENCRYPTION_KEY`. Devices are in a new collection, `push-subscriptions`. Almanac sends only to the push services of Google, Apple, Mozilla and Microsoft, whatever address a browser gives.
- Email and notifications each remember what they already told, so a mail server that is down doesn't repeat the notifications (2026-12-23).
- The service worker saves only a "No connection" page (2026-12-23). Saved copies of the dashboard would leave private numbers on the phone and show old ones.
- Zoom is locked only in the installed app (2026-12-23). In a browser tab it stays, for people who need larger text. Android's own back gesture can't be stopped by a web page; on an iPhone the app takes the touch at the edge.
- `gsc_search_analytics` can give only the results from Google's AI answers, with `scope: "generativeAi"` (2026-12-23, asked for by Safi). Google added this to its API in December 2026: clicks and impressions by page, country, device and date since 2026-05-18, without queries or position. These answers are saved as reports, not as daily rows, so they need no migration and no nightly sync. The search type `webMultimodal` works the same way.
- `gsc_index_status` gives the index status of a whole sitemap (2026-12-23, asked for by Safi). It is the only tool that reads something outside Google: the sitemap, from the site itself, with the same guard against private addresses as the sign-in documents of AI apps. There is no background job. Each call goes on where the last one stopped, about 125 pages at a time, and the inspections are kept like all others.
- A GA4 property's page opens on its saved Analytics data in the same way (2026-12-23, asked for by Safi). Users, sessions and engaged sessions show as the average of one day, because adding up days counts people twice. True totals for a whole period come from the reports Google already gave, in a card of their own. Channels, sources, landing pages, countries and devices are ranked by views, which do add up.
- A Search Console property's page opens on its saved search data, with the sync on a second tab (2026-12-23, asked for by Safi). The spec had charts out of scope for clients; this page is for admins only. It reads Postgres and never asks Google, leaves out the newest two days because Google is still counting them, and compares only with a period that is fully saved. AI answers, index status and sitemaps show the last copy an AI app asked for, because the sync doesn't fetch them. The charts are shadcn's chart component on Recharts 3.8.0, the version shadcn pins (Safi's choice). The figures are switches, so up to four lines share the chart (asked for by Safi). Each line has its own scale, because impressions would flatten clicks to nothing. Chart colours 3 and 4 are not in Figma; they were checked for contrast and colour blindness.
- Every table is shadcn's table on TanStack Table 9.3.5, through one component, `ui/data-table.tsx` (2026-12-23, asked for by Safi). The audit log sorts and pages in the database, with both in its address. The other tables sort in the browser, so the ranked lists load up to 1,000 rows and say so when they stop there. 9.3.5 was the newest version old enough for pnpm's release age rule.
- The deploy card is deleted (2026-12-23, Safi's choice): Almanac works on the live server and needs no more testing there. There is one instance, not two. The dsrpt Google account gets connected to it. Dropped with the card, never run: the check in every AI app and browser, and the speed on the VPS. FR-MCP-01, FR-MCP-02, NFR-01 and NFR-05 stay unticked in the spec for that reason.
- The account menu switches between the light and dark theme (2026-12-23, asked for by Safi). The choice is a cookie set by the server, because Safari forgets a page's own cookies after a week, and it means no page flashes in the other theme. It counts for one browser. Without a choice the theme is light, whatever the device uses.
- `/` goes to `/admin` (2026-12-23, asked for by Safi). The redirect is temporary, so browsers don't keep it.
- While the app restarts, the server in front of it answers 502 with an empty page, which left the installed app on a white screen (2026-12-23). The service worker now shows its own page for 502, 503 and 504, and that page goes on by itself once Almanac answers.
- Links load their page when the mouse, a finger or the keyboard reaches them, through `ui/link.tsx` (2026-12-23). Next's own prefetch asked twice about every link in view and got nothing useful, because no page here has a static part. A page loaded ahead is used for 30 seconds at most, set with Next's experimental `staleTimes`. Before and after are in `docs/performance.md`.
- Users can sign in to the dashboard (2026-12-24, asked for by Safi). The spec kept them out. They see the saved numbers of the properties assigned to them and change their own password, which needs the current one. The rule for what they see, `canSee`, is the one the MCP tools use. The whole API is closed to them except the renewal of their session, because Payload's own collections let in anyone who is signed in. Sync state, connections, other people and notifications stay with admins. An admin who becomes a user stays signed in, as a user. "Forgot password?" now signs a user in too.
- Almanac reads self-hosted Umami, from as many servers as an admin connects (2026-12-24, asked for by Safi). The spec had it under "later". Numbers come live from Umami with every page and question: Umami keeps its own history and has no quota, so a sync and a copy would only add stale numbers. If a server is down, its numbers are missing until it answers again.
- An Umami property is on as soon as its server is connected (2026-12-24), unlike Google's, because turning it on starts no sync. Users still see nothing until it is assigned to them.
- Days for Umami are in the time zone of the nightly sync, `ALMANAC_SYNC_TZ` (2026-12-24). Umami has no time zone per website.
- Umami servers are checked every hour with the Google connections (2026-12-24). A key that stops working shows on the overview, under "Connect accounts" and on the Umami page. It sends no email or notification yet.
- An Umami link needs https, except for private addresses and names without a dot, such as a container on the same server (2026-12-24). The key would travel readable otherwise. Redirects are not followed, so the key never goes to another address.
- Umami is read the way version 3.5.1 works, the newest release (2026-12-24). The first build followed Umami's documentation, which describes an address (`stats/series`) that no release has, so every property page failed on the first real server. Everything Almanac asks for is now checked against the source of 3.5.1, and the stand-in for the tests copies its behaviour: only visitors and views exist per day, bounces are always 0 for pages and sources on Postgres, direct visits are only in the channels, and long ranges in days come back as months.
- "Google connections" is now "Connect accounts" (2026-12-24, asked for by Safi). Google accounts, service accounts and Umami servers are connected and looked after there, behind one button, and later kinds get their line in `connections/connect.tsx`. The property pages only list properties. The address is still `/admin/connections`.
