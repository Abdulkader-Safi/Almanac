# Build spec: Almanac

> **This is the hand-off document for Claude Code.** It is self-contained: build from this file alone. It pulls together stages 1 to 5. Where it says "see Stage N", that is optional background.

Status: signed off 2026-12-22. Sources: 01 to 05 as of that date.

## 1. What we're building

Almanac is a self-hosted MCP server that gives AI assistants (Claude, ChatGPT, Claude Code) read-only access to Google Search Console and Google Analytics 4 data. An admin connects one or more Google accounts in a Payload dashboard, creates users, and assigns each user GSC and GA4 properties. Users add Almanac's URL as a custom connector, sign in with the email and password the admin gave them, and can only query their assigned properties. Every answer is saved: Almanac keeps a growing history in Postgres and asks Google only for dates it doesn't have or that are still changing. It is free and MIT-licensed, built by Safi, and run by dsrpt for its SEO clients. Each agency runs its own install; Safi plans a personal one and a dsrpt one.

## 2. Stack (decided, see Stage 4)

| Layer             | Choice                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| Runtime           | Node.js 26 LTS (26.15.1), Docker image `node:26-alpine`                                                        |
| App framework     | Next.js 16.4.6 (App Router), React 19.2.9, TypeScript 5.7                                                      |
| Backend and admin | Payload 3.97.0, exact versions pinned                                                                          |
| Database          | PostgreSQL 17 through `@payloadcms/db-postgres` 3.97.0; bulk metric upserts through `payload.db.drizzle`       |
| MCP               | `mcp-handler` 2.6.0 with `@modelcontextprotocol/server` 2.6.0 and zod 4, Streamable HTTP at `/mcp`             |
| MCP auth          | Own OAuth 2.1 server in Next route handlers; DCR and CIMD; S256 PKCE; opaque tokens stored as SHA-256 hashes   |
| Google APIs       | `googleapis` 191.0.0 (Search Console v1, Analytics Data v1beta, Analytics Admin) with `google-auth-library`    |
| Background jobs   | Payload jobs queue: workflows, `schedule` cron, worker container running `pnpm payload jobs:run --cron`        |
| Quota control     | Per-property limiter stored in Postgres (`quota-usage`)                                                        |
| Secrets           | AES-256-GCM with Node `crypto`, key in `ALMANAC_ENCRYPTION_KEY`                                                |
| Hosting           | Docker Compose per install (`app`, `worker`, `postgres`) behind Caddy                                          |
| Logging           | Payload's pino logger, JSON to stdout                                                                          |
| Testing           | Vitest 4 with real Postgres, Playwright 1.63, MCP SDK client for OAuth and tool tests                          |
| CI                | GitHub Actions: lint, typecheck, Vitest with a Postgres service                                                |
| Package manager   | pnpm (delete `bun.lock`)                                                                                       |
| Not used          | Email, payments, file storage (delete the scaffold's `Media` collection), search service, GraphQL (turned off) |

## 3. Architecture and principles

```mermaid
flowchart TB
    clients["Claude, ChatGPT, Claude Code"]
    admin["Admin browser"]
    caddy["Caddy (per install domain)"]
    google["Google APIs<br/>Search Console, Analytics Data, Analytics Admin"]

    clients -- "HTTPS, Bearer token" --> caddy
    admin -- "HTTPS, Payload session cookie" --> caddy

    subgraph app["app container (Next.js + Payload)"]
        mcp["/mcp<br/>mcp-handler + withMcpAuth"]
        oauth["/oauth/*<br/>register, authorize, token, revoke"]
        wellknown["/.well-known/*<br/>resource + auth server metadata"]
        adminui["/admin<br/>Payload admin + custom views"]
        gconnect["/api/google/*<br/>connect Google account"]
        scope["resolveScope<br/>access check"]
        planner["Data Planner"]
        limiter["Google clients<br/>quota limiter"]
    end

    subgraph worker["worker container (same image, payload jobs:run)"]
        jobs["backfill, nightly sync,<br/>connection checks, cleanup"]
    end

    db[("Postgres<br/>history, coverage, users, tokens, audit log")]

    caddy --> mcp
    caddy --> oauth
    caddy --> wellknown
    caddy --> adminui
    caddy --> gconnect

    mcp --> scope --> planner
    planner -- "read and upsert" --> db
    planner -- "missing or stale dates" --> limiter
    limiter --> google
    oauth --> db
    adminui --> db
    gconnect --> google
    gconnect --> db

    jobs -- "same planner, lower priority" --> planner
    jobs --> db
```

**Non-negotiable principles:**

1. **Access first.** Every MCP tool calls `resolveScope(token)` before anything else. It re-reads the user row on every call, with no cache. Unknown and unassigned properties return the same message, "This property isn't available to you", and make zero Google calls.
2. **One path to Google for metrics.** Only the Data Planner fetches GSC and GA4 metrics. Tools and sync jobs both go through it. No other module calls those APIs for metric data.
3. **History rules.** A date more than 7 days old (in the source's reporting time zone) is final and is fetched once, ever, unless an admin re-syncs. Newer dates refetch when the saved copy is over 1 hour old. Realtime is never saved. Nothing is deleted when Google stops returning it.
4. **Numbers stay correct.** Additive metrics (GSC clicks and impressions; GA4 views, key events, new users, engagement duration) may be summed from daily rows. CTR is clicks over impressions; position is impression-weighted. GA4 active users, total users, sessions and engaged sessions over a range are never summed (a visit past midnight counts on both days): they come from a saved report for that exact range. Totals come from the `total` dataset, never from summing breakdown rows.
5. **Read-only.** No tool or endpoint writes to Google.
6. **Secrets stay secret.** Google refresh tokens and keys are encrypted at rest and hidden from every API response. MCP tokens are stored hashed. Nothing secret is logged or written to the audit log.
7. **Nothing install-specific in code.** Domains, Google clients and schedules come from env vars, so the personal and dsrpt instances run the same image.
8. **Sync never starves live questions.** Sync stops at 50% of a property's daily GA4 token budget, and live fetches go ahead of sync in the limiter.

## 4. Repository structure

```
Almanac-MCP/
  README.md               what it is, self-hosting guide, Google Cloud setup, Caddyfile example
  LICENSE                 MIT
  PROGRESS.md             milestone status, decisions, deviations (kept by Claude Code)
  .github/workflows/      CI
  docs/spec/              stages 01 to 06 (this file)
  dashboard/              the app (Next.js + Payload); stays in this folder
    Dockerfile            node:26-alpine, one image for app and worker
    docker-compose.yml    app, worker, postgres
    .env.example          names only
    src/
      payload.config.ts
      collections/        one file per collection (section 5)
      app/
        (payload)/        Payload admin and REST routes
        (frontend)/oauth/authorize/   sign-in page
        [transport]/route.ts          mcp-handler, serves /mcp only
        oauth/            register, token, revoke route handlers
        .well-known/      protected resource and authorization server metadata
      admin/              custom admin views and components
      endpoints/          Payload custom endpoints (Google connect, resync, CSV)
      jobs/               tasks, workflows, schedules
      lib/
        auth/             OAuth server logic, token hashing, resolveScope
        google/           API clients, credential loading, quota limiter
        planner/          Data Planner: coverage, fetch plans, upserts, aggregation
        crypto/           AES-256-GCM helpers
        dates/            time zone and final/recent logic
      tools/
        gsc/              one file per GSC tool
        ga4/              one file per GA4 tool
        shared/           list_my_properties, result meta, row limits, errors
    tests/
      unit/
      int/                Vitest against real Postgres, recorded Google responses
      e2e/                Playwright
      fixtures/google/    recorded API responses
    seed/                 development seed data
```

## 5. Data model

All Payload collections on Postgres, integer IDs, timestamps in UTC, data dates as plain `date` in the source's reporting time zone (GSC: Pacific Time; GA4: the property's time zone). Absent text dimensions are `''`, never NULL. Full field tables are in Stage 5.

| Collection         | Key fields and rules                                                                                                                                                                                                                                                        |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| users (auth)       | email, name, role (`admin`, `user`), disabled, gscProperties and ga4Properties (hasMany relationships). Only admins open `/admin`.                                                                                                                                          |
| google-connections | kind (`oauth`, `service_account`), email, secret (encrypted, read access false), scopes, status (`connected`, `needs_attention`, `disconnected`), lastError, lastCheckedAt, addedBy.                                                                                        |
| gsc-properties     | siteUrl (unique), propertyType, enabled, access (array of connection and permission level), activeConnection, historyFrom, historyTo, backfillStatus, backfillProgress, lastSyncAt, lastError.                                                                              |
| ga4-properties     | same, with propertyId (unique), displayName, accountName, timeZone, currencyCode.                                                                                                                                                                                           |
| gsc-rows           | property, searchType (six values), dataset (`total`, `query`, `page`, `country`, `device`, `query_page`), date, query, page, country, device, clicks, impressions, ctr, position. Unique (property, searchType, dataset, date, query, page, country, device).               |
| ga4-rows           | property, dataset (`total`, `channel`, `source_medium`, `landing_page`, `country`, `device`), date, value, activeUsers, newUsers, sessions, engagedSessions, screenPageViews, keyEvents, userEngagementDuration. Unique (property, dataset, date, value).                   |
| coverage           | source, propertyRef, dataset (e.g. `web:query_page`), date, fetchedAt, rowCount, truncated. Unique (source, propertyRef, dataset, date). Records fetched days even when Google returned nothing.                                                                            |
| report-cache       | source, propertyRef, kind (`report`, `metadata`, `sitemaps`, `sitemap`, `property_details`, `annotations`), requestHash, request, dateStart, dateEnd, result, fetchedAt, final. Unique (source, propertyRef, requestHash).                                                  |
| url-inspections    | property, url, verdict, coverageState, lastCrawlTime, result, fetchedAt. Fresh for 24 hours, kept forever.                                                                                                                                                                  |
| sync-runs          | source, propertyRef, kind (`backfill`, `nightly`, `resync`, `connection_check`), dateStart, dateEnd, status (`queued`, `running`, `done`, `failed`, `paused_quota`), progress, googleCalls, error, startedAt, finishedAt. Pruned after 90 days.                             |
| quota-usage        | source (`gsc`, `ga4`, `gsc_inspect`), propertyRef, day (Pacific), hour, units, syncUnits. Unique (source, propertyRef, day, hour).                                                                                                                                          |
| oauth-clients      | clientId, registration (`dcr`, `cimd`), clientName, redirectUris, metadata, lastUsedAt.                                                                                                                                                                                     |
| oauth-codes        | codeHash, client, user, redirectUri, codeChallenge, resource, expiresAt (60 s), usedAt.                                                                                                                                                                                     |
| oauth-tokens       | tokenHash, type (`access` 1 h, `refresh` 30 days), client, user, familyId, expiresAt, revokedAt, lastUsedAt.                                                                                                                                                                |
| audit-log          | at, kind (`mcp_call`, `admin_action`, `sign_in`), user, userEmail, clientName, tool, properties, args, source (`history`, `google`, `mixed`, `none`), googleCalls, resultChars, durationMs, outcome (`ok`, `denied`, `error`), error. Read-only for everyone, kept forever. |

## 6. API and command surface

**MCP tools** (Streamable HTTP at `/mcp`, any signed-in user; results are JSON with a `meta` block of `source`, `fetchedAt`, `dataThrough`, `truncated`, `nextCursor`; default 100 rows, max 1,000, under 150,000 characters):

- `list_my_properties()` : the user's GSC and GA4 properties with history range.
- `gsc_search_analytics(site_url, start_date, end_date, dimensions[], search_type, scope, filters[], row_limit, cursor)` (`scope` added 2026-12-23, asked for by Safi)
- `gsc_performance_overview(site_url, start_date, end_date, search_type)`
- `gsc_compare_periods(site_url, period_a, period_b, dimension, search_type, row_limit)`
- `gsc_page_queries(site_url, start_date, end_date, page | query, row_limit)`
- `gsc_traffic_drop(site_url, start_date, end_date, row_limit)`
- `gsc_property_details(site_url)`
- `gsc_list_sitemaps(site_url)` and `gsc_sitemap_details(site_url, sitemap_url)`
- `gsc_inspect_url(site_url, url)` and `gsc_inspect_urls(site_url, urls[])` (max 20)
- `gsc_index_status(site_url, sitemap_url, max_age_days, row_limit, cursor)` (added 2026-12-23, asked for by Safi)
- `ga4_property_details(property_id)`
- `ga4_metadata(property_id)`
- `ga4_run_report(property_id, dimensions[], metrics[], date_ranges[], dimension_filter, metric_filter, order_bys[], limit, cursor)`
- `ga4_realtime(property_id, dimensions[], metrics[], limit)` (never saved)
- `ga4_annotations(property_id, start_date, end_date)`

Dates accept `YYYY-MM-DD`, `today`, `yesterday` and `NdaysAgo`, resolved in the source's reporting time zone. Errors: `isError: true` with a plain message, no stack traces.

**OAuth** (public):

- `GET /.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp`
- `GET /.well-known/oauth-authorization-server` (S256 only, `client_id_metadata_document_supported: true`, token auth method `none`)
- `POST /oauth/register` (DCR, public clients, HTTPS or loopback redirect URIs)
- `GET /oauth/authorize` (validates client, CIMD fetch, redirect URI, PKCE, `resource`; shows sign-in page) and `POST /oauth/authorize` (password check, disabled check, code)
- `POST /oauth/token` (`authorization_code` with PKCE; `refresh_token` with rotation and family revocation on reuse)
- `POST /oauth/revoke`
- `/mcp` without a valid token: `401` with `WWW-Authenticate: Bearer resource_metadata="..."`.

**Admin endpoints** (admin session only):

- `GET /api/google/connect`, `GET /api/google/callback`
- `POST /api/google-connections/:id/refresh-properties`, `POST /api/google-connections/:id/disconnect`, `POST /api/google-connections/service-account`
- `POST /api/properties/:source/:id/resync` with `{ start, end }`
- `GET /api/audit-log/export.csv`
- Payload REST for the admin UI, every collection limited to admins. GraphQL off.

## 7. Screens

#### MCP sign-in page (`/oauth/authorize`)

Almanac name, "<client name> wants to read your analytics through Almanac", email, password, sign-in button. States: wrong password; disabled account; rate limited (10 failures per email per 15 minutes); broken request. Phone width, WCAG 2.2 AA.

#### Admin, Google connections

list (email, kind, status badge, property counts, last checked), "Connect Google account", "Add service account", refresh properties, disconnect with confirm. Empty: "No Google accounts connected. Connect one to see your properties." Needs attention: red badge, error, "Reconnect".

#### Admin, GSC properties and GA4 properties

list (name, enabled toggle, history range, backfill progress bar, last sync, error); edit view with sync panel (recent sync-runs, re-sync a date range with confirm) and the connections that reach it. Empty: connect an account first. Backfill progress polls every 5 seconds.

#### Admin, Users

Payload list and edit, property pickers showing only enabled properties, disabled toggle, password field, delete with confirm. Empty: "No users yet. Create one and assign properties."

#### Admin, Audit log

read-only list (time, user, client, tool, properties, source, outcome), filters (user, property, tool, date range, errors only), "Export CSV". Empty: "No calls yet."

#### First run

Payload's "create first user", forced to role `admin`.

## 8. Build plan (milestones)

### M0: de-risk (do this first)

Three throwaway spikes in a `spikes/` branch, one per top risk. Record results in `PROGRESS.md`.

#### M0-A: MCP OAuth with real clients

Minimal OAuth server (DCR and CIMD, PKCE, password sign-in against a hard-coded test user) and one `whoami` tool on `mcp-handler` 2.6 under Next 16 and Node 26, deployed behind HTTPS (a tunnel is fine). Connect from Claude web, Claude iOS, Claude Code and ChatGPT.

#### M0-B: GSC backfill volume

Using Safi's existing Google login, backfill 16 months of abdulkadersafi.com: all six search types, all six datasets, month-sized requests with the `date` dimension, paging at 25,000 rows. Time it, count calls, note quota errors. Check whether `googleNews` accepts the `query` dimension.

#### M0-C: bulk writes

Define `gsc-rows` as a Payload collection with its unique index, upsert 1 million generated rows through `payload.db.drizzle` in batches, then query a 28-day range grouped by page.

Exit criteria. A: all four clients connect, call `whoami`, and survive a token refresh. B: backfill finishes, with time and call count recorded. C: 1 million rows upsert in under 10 minutes and the 28-day query returns in under 1 second. **Fallbacks:** A fails for one client, test with `oidc-provider` before going further. B too slow or quota-bound, cut `query_page` to web search only and record it in Stage 3. C too slow, move metric tables to raw SQL tables created in a Payload migration and record it in Stage 4.

### M1: foundation

Builds: FR-AUTH-01, FR-AUTH-02

Tasks: switch `dashboard/` to `@payloadcms/db-postgres`, Node 26 image, pnpm (delete `bun.lock`), pin versions; delete `Media`; `users` with role and disabled, admin-only access; first-run forces admin; turn GraphQL off; Docker Compose with the three services (app, worker, postgres); migrations on start; Vitest against Postgres; CI workflow; `.env.example`; `PROGRESS.md`.

Exit criteria: `docker compose up` gives a working `/admin` with first-admin creation; a `user`-role account is refused at `/admin`; CI green.

### M2: Google connections and properties

Builds: FR-GOOG-01, FR-GOOG-02, FR-GOOG-03, FR-GOOG-04, FR-GOOG-05, FR-GOOG-06, FR-GOOG-07, FR-GOOG-08, FR-PROP-01, FR-PROP-02

Tasks: AES-256-GCM helpers; `google-connections`, `gsc-properties`, `ga4-properties`; Google OAuth connect and callback with offline access; service account upload; property discovery for GSC (`sites.list`) and GA4 (account summaries); enable toggle; connection check job (hourly) with fallback to another connection; refresh-properties and disconnect endpoints; connections admin view with states.

Exit criteria: two real Google accounts connected; their properties match the GSC and GA4 consoles; revoking access in Google flips status to `needs_attention`; the Google OAuth app is in Production status.

### M3: user accounts and MCP access

Builds: FR-USER-01, FR-USER-02, FR-USER-03, FR-USER-04, FR-USER-05, FR-USER-06, FR-MCP-01, FR-MCP-02, FR-MCP-03, FR-MCP-04, FR-MCP-07, FR-AUDIT-01, FR-AUDIT-03

Tasks: user admin with property pickers limited to enabled properties; `oauth-clients`, `oauth-codes`, `oauth-tokens`; metadata endpoints, register (DCR), CIMD fetch and cache, authorize with sign-in page and rate limit, token with rotation and family revocation, revoke; `/mcp` with `withMcpAuth`; `resolveScope`; `list_my_properties`; error formatting; `audit-log` with MCP call and admin action entries; an access test that runs every registered tool as an unassigned user.

Exit criteria: Claude web, Claude iOS, Claude Code and ChatGPT connect with only the URL; a user sees only assigned properties; disabling a user breaks a live session on its next call; audit entries appear for calls and admin actions.

### M4: history core and Search Console tools

Builds: FR-HIST-01, FR-HIST-02, FR-HIST-03, FR-HIST-04, FR-HIST-05, FR-MCP-05, FR-MCP-06, FR-GSC-01, FR-GSC-02, FR-GSC-03, FR-GSC-04, FR-GSC-05, FR-GSC-06, FR-GSC-07, FR-GSC-08, FR-GSC-09

Tasks: date and time zone module (final vs recent); `gsc-rows`, `coverage`, `report-cache`, `url-inspections`, `quota-usage`; Data Planner (coverage lookup, fetch plan for missing and stale dates, batched upserts, aggregation rules from principle 4, report-cache path for requests rows can't answer); quota limiter with live priority; all GSC tools; result `meta`, row limits, cursors, 150,000-character trim; recorded-response fixtures; integration tests for coverage gaps, stale recent days and truncated days.

Exit criteria: every GSC tool returns numbers matching the GSC console for one real property; asking the same question twice within an hour makes one set of Google calls; a final date is never fetched twice.

### M5: Google Analytics tools

Builds: FR-GA4-01, FR-GA4-02, FR-GA4-03, FR-GA4-04, FR-GA4-05

Tasks: `ga4-rows`; planner support for GA4 datasets with additive and non-additive routing; token accounting from GA4 response quota fields; all GA4 tools; realtime bypasses history.

Exit criteria: `ga4_run_report` matches GA4 for a week of data on one real property; active users for a month come from a saved range report, not summed days; realtime reaches Google on every call.

### M6: sync

Builds: FR-SYNC-01, FR-SYNC-02, FR-SYNC-03, FR-SYNC-04, FR-SYNC-05, FR-SYNC-06, FR-PROP-03, FR-HIST-06

Tasks: `sync-runs`; backfill workflow (month-sized tasks per dataset, newest first, retries, `paused_quota`); nightly schedule from `ALMANAC_SYNC_CRON` in `ALMANAC_SYNC_TZ` (default 03:00 Asia/Kuwait) refetching the last 10 days; 50% GA4 sync budget; resync endpoint; cleanup job; property sync panel with progress polling.

Exit criteria: enabling a real property backfills 16 months with visible progress; killing the worker mid-backfill and restarting resumes from the last saved month; a live question during backfill answers within NFR-01; the nightly run shows on each property the next morning.

### M7: audit UI, polish and deploy

Builds: FR-AUDIT-02, FR-AUDIT-04

Tasks: audit log filters and CSV export; empty states and confirms on every list; sign-in page accessibility pass; development seed; README with self-hosting guide, Google Cloud setup (APIs, OAuth client, Production status) and a Caddyfile example (no buffering on `/mcp`, 240-second read timeout, forwarded headers); licence scan; deploy the personal instance on the VPS; run the manual client checks; then the dsrpt instance.

Exit criteria: every acceptance box below ticked; both instances running from the same image with different `.env` files.

## 9. Acceptance criteria

### POC (M0 to M4): GSC answers from history in Claude, scoped per user

- [x] **FR-AUTH-01** `/admin` requires sign-in; a user-role account gets no admin page.
- [x] **FR-AUTH-02** An empty database offers "create first admin", and only then.
- [x] **FR-GOOG-01** An admin connects a Google account from the dashboard with read-only GSC and Analytics access.
- [x] **FR-GOOG-02** Two Google accounts can be connected at once.
- [x] **FR-GOOG-04** After connecting, every GSC and GA4 property the account can read is listed with its permission level.
- [ ] **FR-GOOG-05** A connection made today still works 8 days later with no admin action.
- [ ] **FR-GOOG-06** Revoking Almanac in Google marks the connection "needs attention" and stops syncing through it.
- [x] **FR-GOOG-07** Disconnecting stops Google calls through it; its history still answers.
- [x] **FR-PROP-01** Disabled properties aren't synced and can't be assigned.
- [x] **FR-PROP-02** A property reachable through two connections keeps working when one is disconnected.
- [x] **FR-USER-01** An admin creates a user with a password; that user signs in on the MCP sign-in page.
- [x] **FR-USER-02** GSC and GA4 properties are assigned separately; a GSC-only user sees no GA4 data.
- [x] **FR-USER-03** Resetting a password makes the old one fail and the new one work.
- [x] **FR-USER-04** Disabling a user blocks sign-in and fails a live AI session on its next call.
- [x] **FR-USER-05** Deleting a user asks for confirmation; their audit entries remain with their email.
- [x] **FR-USER-06** Unassigning a property makes the next question about it return "not available to you".
- [x] **FR-USER-07** A user signs in to the dashboard, sees only their own properties and changes their own password.
- [ ] **FR-MCP-01** The `/mcp` URL adds as a custom connector in Claude (web and phone) and ChatGPT and lists the tools.
- [ ] **FR-MCP-02** Connecting opens Almanac's sign-in page; after sign-in, tools work; no client ID is typed.
- [x] **FR-MCP-03** Every tool, called by a user for an unassigned property, returns "not available to you" with no data and no Google call; admins see all enabled properties.
- [x] **FR-MCP-04** `list_my_properties` lists exactly the user's assigned properties with history range.
- [x] **FR-MCP-05** Every result says whether it came from history, Google or both, and when it was fetched.
- [x] **FR-MCP-06** Results default to 100 rows, page with a cursor up to 1,000 per call, and stay under 150,000 characters.
- [x] **FR-MCP-07** Errors are plain messages with no stack traces or secrets.
- [ ] **FR-GSC-01** Search analytics, with any dimension and filter mix for any search type, matches the GSC Performance report.
- [ ] **FR-GSC-02** Performance overview totals match GSC.
- [x] **FR-GSC-03** Compare periods returns both values and the change per row.
- [ ] **FR-GSC-04** Page and query results match GSC filtered by that page.
- [ ] **FR-GSC-05** Sitemap list and details match the GSC Sitemaps report.
- [ ] **FR-GSC-06** URL inspection matches GSC; a second call within 24 hours makes no Google call.
- [x] **FR-GSC-09** Property details show the property type and permission level, plus the history range.
- [x] **FR-HIST-01** A 28-day question fetches only stale recent days; repeating it within the hour makes no Google call.
- [x] **FR-HIST-02** A final date is fetched once, ever, unless re-synced.
- [x] **FR-HIST-03** Recent days refetch only when the saved copy is over 1 hour old.
- [x] **FR-HIST-04** An unusual report run twice calls Google once for final dates.
- [x] **FR-HIST-05** Dates Google no longer returns are still answered from history.

### MVP (M5 to M7): GA4, sync, audit, deployed

- [ ] **FR-GOOG-03** A service account JSON key can be uploaded and its granted properties appear.
- [ ] **FR-GOOG-08** "Refresh properties" picks up properties shared after connecting.
- [x] **FR-PROP-03** Each property shows backfill progress, last sync and last error.
- [x] **FR-GSC-07** Batch inspection of 20 URLs returns 20 results and a problem summary, using saved results within 24 hours.
- [x] **FR-GSC-08** Traffic drop lists the biggest losing pages and queries against the previous period.
- [ ] **FR-GA4-01** Property details match GA4 Admin.
- [x] **FR-GA4-02** Metadata lists dimensions and metrics, custom ones included.
- [ ] **FR-GA4-03** `ga4_run_report` matches the same report in GA4.
- [ ] **FR-GA4-04** Realtime shows a visit within a minute and is never served from history.
- [x] **FR-GA4-05** Annotations added in GA4 are listed.
- [x] **FR-HIST-06** An admin re-syncs a date range and the property shows the new sync time.
- [x] **FR-SYNC-01** Enabling a property backfills 16 months with visible progress.
- [ ] **FR-SYNC-02** The nightly sync runs at 03:00 Kuwait time and shows on every enabled property.
- [x] **FR-SYNC-03** After sync, GSC page-by-query questions for synced dates make no Google call; unsupported type and dimension pairs are skipped.
- [x] **FR-SYNC-04** After sync, "sessions by channel last month" makes no Google call.
- [x] **FR-SYNC-05** Sync backs off on quota errors and never blocks a live question.
- [x] **FR-SYNC-06** A restarted backfill resumes from the last saved month.
- [x] **FR-AUDIT-01** Every MCP call creates one audit entry with all fields, kept forever.
- [x] **FR-AUDIT-02** The audit log filters by user, property, tool, date range and errors.
- [x] **FR-AUDIT-03** Admin actions (connections, users, assignments, re-syncs) are logged.
- [x] **FR-AUDIT-04** The filtered audit log exports as CSV.
- [ ] **NFR-01** From history: under 1 second at the server. With Google: under 15 seconds for 28 days.
- [x] **NFR-02** Secrets encrypted at rest and never returned; MCP tokens hashed; HTTPS only; the every-tool access test passes.
- [x] **NFR-03** The app restarts on failure, history answers when Google is down, restarts lose no sync progress.
- [x] **NFR-04** 50 properties, 50 users and 5 years of history keep NFR-01.
- [ ] **NFR-05** Claude web, desktop, iOS, Android, Claude Code and ChatGPT work; the dashboard works in current desktop browsers (Chrome, Safari, Firefox).
- [x] **NFR-06** The sign-in page meets WCAG 2.2 AA and works at phone width.
- [x] **NFR-07** Every list has an empty state; disconnect, delete and re-sync ask for confirmation.
- [x] **NFR-08** Sync stops at 50% of a property's daily GA4 tokens and never triggers Google's server-error lockout.
- [x] **NFR-09** A fresh install works from the README alone, with no dsrpt-specific values in code.
- [x] **NFR-10** MIT licence; a licence scan shows every dependency compatible.

## 10. Standard states

| Item                               | Covered by                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Undo and redo                      | Out of scope: nothing to edit beyond admin settings, which are reversible by hand.                                                         |
| Empty states                       | NFR-07, FR-MCP-04                                                                                                                          |
| Loading and progress               | FR-PROP-03; Payload defaults elsewhere                                                                                                     |
| Error states and messages          | FR-MCP-07, FR-GOOG-06, FR-PROP-03                                                                                                          |
| Confirm before destructive actions | FR-USER-05, NFR-07                                                                                                                         |
| Autosave                           | Out of scope: forms save on submit.                                                                                                        |
| Search and filter                  | FR-AUDIT-02; Payload list search                                                                                                           |
| Keyboard shortcuts                 | Out of scope: Payload defaults.                                                                                                            |
| Settings that persist              | Env vars and database (Stage 5 env list)                                                                                                   |
| First run and onboarding           | FR-AUTH-02, NFR-09                                                                                                                         |
| Offline or bad connection          | Out of scope for the server; history answers when Google is down (NFR-03).                                                                 |
| Permissions per role               | FR-AUTH-01, FR-MCP-03                                                                                                                      |
| Notifications                      | Out of scope in v1: "needs attention" shows in the dashboard. Added on 2026-12-23, asked for by Safi: email and push notifications.        |
| Import and export                  | FR-AUDIT-04; history export is v2.                                                                                                         |
| Delete and restore                 | FR-USER-05; no restore, disable instead.                                                                                                   |
| Audit log                          | FR-AUDIT-01 to FR-AUDIT-04                                                                                                                 |
| Multi-language and RTL             | Out of scope: English only.                                                                                                                |
| Accessibility                      | NFR-06                                                                                                                                     |
| Mobile layout                      | Sign-in page only (NFR-06); dashboard is desktop. Added on 2026-12-23, asked for by Safi: the dashboard on a phone, installable as an app. |
| Rate limits and quotas             | FR-SYNC-05, NFR-08, sign-in rate limit                                                                                                     |

## 11. Out of scope for MVP

Don't build these even if they look easy:

- Microsoft Clarity (v2).
- A client portal with branding or reports. (A property's own page has charts since 2026-12-23, and users see it for their own properties since 2026-12-24. Safi asked for both.)
- Any write to Google: sitemap submit or delete, adding or removing sites.
- Email invites. (Password reset and failure alerts by email were on this list too. Safi asked for them on 2026-12-23, see `docs/email-brief.md`.)
- History export as CSV or JSON.
- Other sources: Google Ads, Bing Webmaster Tools. (Umami was on this list too. Safi asked for it on 2026-12-24.)
- Several agencies on one install.
- An Arabic dashboard.

## 12. Top risks and mitigations

1. **MCP OAuth with Claude and ChatGPT.** Mitigation: M0-A proves all four clients before any feature work; fallback is `oidc-provider`.
2. **GSC backfill volume.** Mitigation: M0-B times a real 16-month backfill; month-sized requests with the `date` dimension; fallback is `query_page` for web only.
3. **Bulk writes through Payload.** Mitigation: M0-C proves 1 million upserts and a sub-second query; fallback is raw tables in a Payload migration.
4. **`mcp-handler` 2.x with Next 16 and Node 26.** Mitigation: covered by M0-A; keep `mcp-handler` 2.x paired with SDK v2 packages only.
5. **Payload 4 upgrade.** Mitigation: exact version pins; upgrade later as its own task once 4.0 is stable.
6. **Google OAuth app limits.** Mitigation: publish the app to Production (no 7-day expiry); the 100-user lifetime cap counts only admins connecting Google, documented in the README.

## 13. Instructions for Claude Code

- Build milestone by milestone, in order. Finish M0 before any feature work.
- Keep a `PROGRESS.md` at the repo root: milestone status, decisions made, deviations from this spec and why.
- At the end of each milestone, run the tests and tick the acceptance boxes it covers. Don't move on with a failing box.
- Don't add features outside this spec. If something seems missing, note it in `PROGRESS.md` and ask.
- If a spec decision turns out to be wrong in practice, stop. Explain the problem before changing anything. Don't silently swap a stack choice.
- Commit after each milestone with a message naming the milestone.
- Keep secrets out of the repo. Use the env vars below.
- Read `dashboard/.claude/skills/payload/SKILL.md` before writing Payload code.
- Port Search Console request logic from `~/Documents/Safi/MCP/mcp-gsc/gsc_server.py` where useful, but follow this spec's tool names and history rules.

Environment variables (`.env.example` lists names only):

- `DATABASE_URL`, `PAYLOAD_SECRET`
- `ALMANAC_PUBLIC_URL` : base URL of the install
- `ALMANAC_ENCRYPTION_KEY` : 32 bytes, base64
- `ALMANAC_ADMIN_EMAIL`, `ALMANAC_ADMIN_PASSWORD`, `ALMANAC_ADMIN_NAME` : optional, creates the first admin on an empty database
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` : optional, turn on email (added 2026-12-23)
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` : redirect URI `{ALMANAC_PUBLIC_URL}/api/google/callback`
- `ALMANAC_SYNC_CRON` (default `0 3 * * *`), `ALMANAC_SYNC_TZ` (default `Asia/Kuwait`)
- `ALMANAC_FINAL_AFTER_DAYS` (7), `ALMANAC_RECENT_TTL_MINUTES` (60), `ALMANAC_BACKFILL_MONTHS` (16), `ALMANAC_GA4_SYNC_BUDGET_PERCENT` (50)
- `LOG_LEVEL` (`info`)

---

_Companion files in `docs/spec/`: 01-product, 02-users, 03-requirements, 04-tech-decisions, 05-tech-requirements. This build spec is the entry point._
