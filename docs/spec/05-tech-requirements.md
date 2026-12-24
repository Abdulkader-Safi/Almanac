# Technical requirements

Status: signed off 2026-12-22

The engineering blueprint. Tech context: Next.js 16.4.6 and Payload 3.97.0 on Node 26 LTS, Postgres 17, `mcp-handler` 2.6 for MCP, our own OAuth server, Payload jobs for sync, Docker Compose behind Caddy. The app lives in `dashboard/`.

## Architecture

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

The keystone is the **Data Planner**. Every tool turns its arguments into a dataset request (source, property, dataset, date range). The planner reads the coverage table to see which dates are saved and still fresh, fetches only the missing or stale dates from Google, upserts them, updates coverage, then answers from Postgres. Sync jobs call the same planner with a lower priority. Nothing else in the app calls Google for metrics, so the history rules from Stage 3 live in one module.

Two rules keep the numbers right:

- **Additive metrics come from daily rows. Non-additive ones don't.** GSC clicks and impressions add up across days; CTR is recomputed as clicks over impressions, and position as the impression-weighted average. GA4 views, key events, new users and engagement time add up. GA4 active users, total users, sessions and engaged sessions don't: the users of a month aren't the sum of daily users, and a visit past midnight counts on both days. A range question about those metrics goes to the report cache (a saved GA4 report for that exact range), following the same final and recent rules.
- **Totals come from the totals dataset, never from summing breakdown rows.** GSC hides anonymised queries, so the sum of query rows is lower than the real total.

## Data models

Conventions:

- IDs are Payload's default for Postgres: integer, auto-increment. Metric rows use the same, with a unique composite key for upserts.
- Timestamps are `timestamptz` in UTC. Data dates are plain `date` values in the source's reporting time zone: GSC reports in Pacific Time (America/Los_Angeles), GA4 in each property's own time zone. "Final" (more than 7 days old) is judged in that same zone.
- No soft delete. Users have a `disabled` flag; delete is permanent, and audit entries keep a copy of the email.
- One install serves one agency, so there's no tenant column.
- Text dimension values never store NULL: an absent dimension is `''`, so the unique keys work.

### users (Payload auth collection)

| Field                | Type                                     | Notes                                                 |
| -------------------- | ---------------------------------------- | ----------------------------------------------------- |
| id                   | integer                                  | primary key                                           |
| email                | text                                     | unique, Payload auth                                  |
| name                 | text                                     | required                                              |
| role                 | enum `admin`, `user`                     | default `user`                                        |
| disabled             | boolean                                  | default false. Blocks sign-in and every token.        |
| gscProperties        | relationship hasMany to gsc-properties   | only enabled properties selectable                    |
| ga4Properties        | relationship hasMany to ga4-properties   | only enabled properties selectable                    |
| umamiProperties      | relationship hasMany to umami-properties | only enabled properties selectable (added 2026-12-24) |
| createdAt, updatedAt | timestamptz                              | Payload                                               |

Only `admin` can open `/admin` (`access.admin`). Passwords hashed by Payload.

### google-connections

| Field         | Type                                                | Notes                                                                                           |
| ------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| id            | integer                                             | primary key                                                                                     |
| kind          | enum `oauth`, `service_account`                     |                                                                                                 |
| email         | text                                                | Google account or service account email, unique                                                 |
| secret        | text                                                | AES-256-GCM ciphertext of the refresh token or JSON key. Field access `read: false` everywhere. |
| scopes        | text                                                | granted scopes                                                                                  |
| status        | enum `connected`, `needs_attention`, `disconnected` |                                                                                                 |
| lastError     | text                                                | plain message                                                                                   |
| lastCheckedAt | timestamptz                                         |                                                                                                 |
| addedBy       | relationship to users                               |                                                                                                 |

### gsc-properties

| Field                  | Type                                                                               | Notes                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| id                     | integer                                                                            | primary key                                                                |
| siteUrl                | text                                                                               | unique, e.g. `sc-domain:binafold.com`                                      |
| propertyType           | enum `domain`, `url_prefix`, `platform`                                            |                                                                            |
| enabled                | boolean                                                                            | default false                                                              |
| access                 | array of { connection: relationship to google-connections, permissionLevel: text } | every connection that can read it                                          |
| activeConnection       | relationship to google-connections                                                 | the one in use; falls back to the next in `access` on failure (FR-PROP-02) |
| historyFrom, historyTo | date                                                                               | covered range, for tools and FR-GSC-09                                     |
| backfillStatus         | enum `none`, `queued`, `running`, `done`, `failed`                                 |                                                                            |
| backfillProgress       | number                                                                             | 0 to 100                                                                   |
| lastSyncAt             | timestamptz                                                                        |                                                                            |
| lastError              | text                                                                               |                                                                            |

### ga4-properties

Same fields as gsc-properties, with `propertyId` (text, unique, e.g. `properties/123456789`) instead of `siteUrl`, plus `displayName`, `accountName`, `timeZone`, `currencyCode`.

### umami-connections and umami-properties (added 2026-12-24)

A connection is one Umami server: `name`, `url` (unique), `secret` (the API key, AES-256-GCM ciphertext, never readable), `lastError`, `lastCheckedAt`, `addedBy`. A property is one website on it: `connection`, `websiteId` (unique with `connection`), `name`, `domain`, `enabled` (default true, because nothing is synced). Umami's numbers are never saved.

### gsc-rows (metric data, hidden from admin navigation)

| Field                        | Type                                                             | Notes                                       |
| ---------------------------- | ---------------------------------------------------------------- | ------------------------------------------- |
| id                           | integer                                                          | primary key                                 |
| property                     | relationship to gsc-properties                                   | `property_id` column, FK                    |
| searchType                   | enum `web`, `image`, `video`, `news`, `discover`, `googleNews`   |                                             |
| dataset                      | enum `total`, `query`, `page`, `country`, `device`, `query_page` |                                             |
| date                         | date                                                             | Pacific Time                                |
| query, page, country, device | text                                                             | `''` when not part of the dataset           |
| clicks, impressions          | integer                                                          |                                             |
| ctr, position                | double                                                           | as Google returns them for that row and day |

Unique index: (property, searchType, dataset, date, query, page, country, device). Read index: (property, searchType, dataset, date).

### ga4-rows (metric data, hidden from admin navigation)

| Field                                                                        | Type                                                                          | Notes                                                    |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| id                                                                           | integer                                                                       | primary key                                              |
| property                                                                     | relationship to ga4-properties                                                | FK                                                       |
| dataset                                                                      | enum `total`, `channel`, `source_medium`, `landing_page`, `country`, `device` |                                                          |
| date                                                                         | date                                                                          | property time zone                                       |
| value                                                                        | text                                                                          | the dimension value, `''` for `total`                    |
| activeUsers, newUsers, sessions, engagedSessions, screenPageViews, keyEvents | integer                                                                       |                                                          |
| userEngagementDuration                                                       | double                                                                        | seconds; average engagement time = this over activeUsers |

Unique index: (property, dataset, date, value). Read index: (property, dataset, date).

### coverage

One row for each date fetched, per property and dataset, even when Google returned no rows. This is how the planner tells "no data" from "not fetched".

| Field       | Type              | Notes                                                                                      |
| ----------- | ----------------- | ------------------------------------------------------------------------------------------ |
| id          | integer           | primary key                                                                                |
| source      | enum `gsc`, `ga4` |                                                                                            |
| propertyRef | integer           | gsc-properties or ga4-properties id (plain integer, not a polymorphic relation, for speed) |
| dataset     | text              | e.g. `web:query_page` for GSC, `channel` for GA4                                           |
| date        | date              |                                                                                            |
| fetchedAt   | timestamptz       |                                                                                            |
| rowCount    | integer           |                                                                                            |
| truncated   | boolean           | true when Google's row cap was hit for that day                                            |

Unique index: (source, propertyRef, dataset, date).

### report-cache

Saved results for requests the daily rows can't answer (FR-HIST-04): unusual GA4 reports, GSC queries with filters the rows can't reproduce, non-additive metrics over a range, GA4 metadata, sitemaps.

| Field              | Type                                                                                | Notes                                                            |
| ------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| id                 | integer                                                                             | primary key                                                      |
| source             | enum `gsc`, `ga4`                                                                   |                                                                  |
| propertyRef        | integer                                                                             |                                                                  |
| kind               | enum `report`, `metadata`, `sitemaps`, `sitemap`, `property_details`, `annotations` |                                                                  |
| requestHash        | text                                                                                | SHA-256 of the normalised request (sorted keys, resolved dates)  |
| request            | json                                                                                |                                                                  |
| dateStart, dateEnd | date                                                                                | null for kinds without dates                                     |
| result             | json                                                                                | Google's response, as returned                                   |
| fetchedAt          | timestamptz                                                                         |                                                                  |
| final              | boolean                                                                             | true when `dateEnd` is a final day. Final entries never refetch. |

Unique index: (source, propertyRef, requestHash). Non-final entries refresh after 1 hour; `metadata`, `sitemaps`, `sitemap`, `property_details` and `annotations` after 24 hours.

### url-inspections

| Field                  | Type                           | Notes                          |
| ---------------------- | ------------------------------ | ------------------------------ |
| id                     | integer                        | primary key                    |
| property               | relationship to gsc-properties |                                |
| url                    | text                           |                                |
| verdict, coverageState | text                           | copied out for filtering       |
| lastCrawlTime          | timestamptz                    |                                |
| result                 | json                           | full inspection result         |
| fetchedAt              | timestamptz                    | fresh for 24 hours (FR-GSC-06) |

Index: (property, url, fetchedAt desc). Every inspection is kept as history.

### sync-runs

| Field                 | Type                                                       | Notes       |
| --------------------- | ---------------------------------------------------------- | ----------- |
| id                    | integer                                                    | primary key |
| source                | enum `gsc`, `ga4`                                          |             |
| propertyRef           | integer                                                    |             |
| kind                  | enum `backfill`, `nightly`, `resync`, `connection_check`   |             |
| dateStart, dateEnd    | date                                                       |             |
| status                | enum `queued`, `running`, `done`, `failed`, `paused_quota` |             |
| progress              | number                                                     | 0 to 100    |
| googleCalls           | integer                                                    |             |
| error                 | text                                                       |             |
| startedAt, finishedAt | timestamptz                                                |             |

Deleted after 90 days by the cleanup job.

### quota-usage

| Field       | Type                             | Notes                                                                              |
| ----------- | -------------------------------- | ---------------------------------------------------------------------------------- |
| id          | integer                          | primary key                                                                        |
| source      | enum `gsc`, `ga4`, `gsc_inspect` |                                                                                    |
| propertyRef | integer                          |                                                                                    |
| day         | date                             | Pacific Time, when Google resets daily quotas                                      |
| hour        | integer                          | 0 to 23                                                                            |
| units       | integer                          | GA4 tokens consumed (from each response's quota fields), GSC calls, or inspections |
| syncUnits   | integer                          | the part used by sync, for the 50% rule (NFR-08)                                   |

Unique index: (source, propertyRef, day, hour).

### oauth-clients

| Field        | Type               | Notes                                              |
| ------------ | ------------------ | -------------------------------------------------- |
| id           | integer            | primary key                                        |
| clientId     | text               | unique. Random for DCR; the metadata URL for CIMD. |
| registration | enum `dcr`, `cimd` |                                                    |
| clientName   | text               | shown on the sign-in page and in the audit log     |
| redirectUris | json               | exact-match list                                   |
| metadata     | json               | the registration or metadata document              |
| lastUsedAt   | timestamptz        |                                                    |

### oauth-codes

| Field         | Type                          | Notes                            |
| ------------- | ----------------------------- | -------------------------------- |
| id            | integer                       | primary key                      |
| codeHash      | text                          | unique, SHA-256                  |
| client        | relationship to oauth-clients |                                  |
| user          | relationship to users         |                                  |
| redirectUri   | text                          |                                  |
| codeChallenge | text                          | S256 only                        |
| resource      | text                          | must equal the install's MCP URL |
| expiresAt     | timestamptz                   | 60 seconds                       |
| usedAt        | timestamptz                   | single use                       |

### oauth-tokens

| Field      | Type                          | Notes                                                                            |
| ---------- | ----------------------------- | -------------------------------------------------------------------------------- |
| id         | integer                       | primary key                                                                      |
| tokenHash  | text                          | unique, SHA-256                                                                  |
| type       | enum `access`, `refresh`      |                                                                                  |
| client     | relationship to oauth-clients |                                                                                  |
| user       | relationship to users         |                                                                                  |
| familyId   | text                          | ties a refresh chain together; reuse of a spent refresh token revokes the family |
| expiresAt  | timestamptz                   | access 1 hour, refresh 30 days                                                   |
| revokedAt  | timestamptz                   |                                                                                  |
| lastUsedAt | timestamptz                   |                                                                                  |

Expired and revoked tokens are deleted by the cleanup job after 7 days.

### audit-log

| Field       | Type                                       | Notes                          |
| ----------- | ------------------------------------------ | ------------------------------ |
| id          | integer                                    | primary key                    |
| at          | timestamptz                                | indexed                        |
| kind        | enum `mcp_call`, `admin_action`, `sign_in` |                                |
| user        | relationship to users                      | null after the user is deleted |
| userEmail   | text                                       | copied at write time           |
| clientName  | text                                       | MCP client, for `mcp_call`     |
| tool        | text                                       | tool name or admin action name |
| properties  | json                                       | property identifiers touched   |
| args        | json                                       | tool arguments; never secrets  |
| source      | enum `history`, `google`, `mixed`, `none`  |                                |
| googleCalls | integer                                    |                                |
| resultChars | integer                                    |                                |
| durationMs  | integer                                    |                                |
| outcome     | enum `ok`, `denied`, `error`               |                                |
| error       | text                                       | plain message                  |

Indexes: (at), (user, at), (tool, at). Kept forever (FR-AUDIT-01). Admin read-only; no one can edit or delete entries.

Payload's own `payload-jobs`, `payload-preferences` and `payload-migrations` collections are used as they come. The scaffold's `Media` collection is removed.

## API and command surface

### MCP tools

Style: MCP tools over Streamable HTTP at `/mcp`. Every tool takes a property identifier (`site_url` for GSC, `property_id` for GA4), checks it against the signed-in user's assignments before anything else, and returns JSON text with a `meta` block: `source` (`history`, `google`, `mixed`), `fetchedAt` (oldest fetch time in the answer), `dataThrough` (last date included), `truncated`, `nextCursor`. Errors return `isError: true` with a plain message. Unknown and unassigned properties get the same message: "This property isn't available to you", so a user can't probe what exists. Auth: any signed-in user; admins see every enabled property.

Shared:

- **`list_my_properties() -> properties[]`** : assigned GSC and GA4 properties, each with its type and name plus the range of history saved (FR-MCP-04).

Search Console:

- **`gsc_search_analytics(site_url, start_date, end_date, dimensions[], search_type, scope, filters[], row_limit, cursor) -> rows`** : any mix of the six GSC dimensions with filters and regex (FR-GSC-01). Served from gsc-rows when the dimensions and filters map onto a synced dataset, else from report-cache. `scope: "generativeAi"` gives only what Google's AI answers brought, and `search_type` also takes `webMultimodal`; both always come from report-cache (added 2026-12-23).
- **`gsc_performance_overview(site_url, start_date, end_date, search_type) -> totals, daily[]`** : from the `total` dataset (FR-GSC-02).
- **`gsc_compare_periods(site_url, period_a, period_b, dimension, search_type, row_limit) -> rows`** : both periods with absolute and percent change (FR-GSC-03).
- **`gsc_page_queries(site_url, start_date, end_date, page | query, row_limit) -> rows`** : queries for a page or pages for a query, from `query_page` (FR-GSC-04).
- **`gsc_traffic_drop(site_url, start_date, end_date, row_limit) -> pages[], queries[]`** : biggest click losers against the previous period of the same length (FR-GSC-08).
- **`gsc_property_details(site_url) -> details`** : type, permission, history range (FR-GSC-09).
- **`gsc_list_sitemaps(site_url) -> sitemaps[]`** and **`gsc_sitemap_details(site_url, sitemap_url) -> sitemap`** : report-cache, 24 hours (FR-GSC-05).
- **`gsc_inspect_url(site_url, url) -> inspection`** : url-inspections, 24 hours (FR-GSC-06). Refuses when the property's daily inspection count would pass 2,000.
- **`gsc_inspect_urls(site_url, urls[]) -> inspections[], summary`** : up to 20 URLs, problems summarised (FR-GSC-07). Long-running: reports progress per URL.
- **`gsc_index_status(site_url, sitemap_url, max_age_days, row_limit, cursor) -> summary, rows`** : the index status of every page in a sitemap, with totals for each reason (added 2026-12-23). Reads the sitemap from the site itself, public HTTPS addresses only. One call inspects for 35 seconds, 25 pages at once, and the next one goes on from there. Inspections up to 7 days old count.

Google Analytics:

- **`ga4_property_details(property_id) -> details`** : name, time zone, currency, streams (FR-GA4-01).
- **`ga4_metadata(property_id) -> dimensions[], metrics[]`** : custom ones included, report-cache 24 hours (FR-GA4-02).
- **`ga4_run_report(property_id, dimensions[], metrics[], date_ranges[], dimension_filter, metric_filter, order_bys[], limit, cursor) -> rows`** : from ga4-rows when it maps onto a synced dataset with additive metrics, else report-cache (FR-GA4-03).
- **`ga4_realtime(property_id, dimensions[], metrics[], limit) -> rows`** : always Google, never saved (FR-GA4-04).
- **`ga4_annotations(property_id, start_date, end_date) -> annotations[]`** : report-cache 24 hours (FR-GA4-05).

Row limits: default 100, maximum 1,000 per call, `cursor` for more, and results are trimmed to stay under 150,000 characters (FR-MCP-06). Dates accept `YYYY-MM-DD` or relative forms (`today`, `yesterday`, `NdaysAgo`) resolved in the source's reporting time zone.

Umami (added 2026-12-24, always live from the Umami server, `source: "umami"`):

- **`umami_overview(website_id, start_date, end_date, filters) -> period, before`** : visitors, visits, views, bounce rate and visit time, next to the same number of days before.
- **`umami_traffic(website_id, start_date, end_date, unit, filters, row_limit, cursor) -> rows`** : visitors and views per hour, day or month. Umami has no other figure over time.
- **`umami_breakdown(website_id, dimension, start_date, end_date, filters, row_limit, cursor) -> rows`** : pages, sources, places, devices, campaigns or events, ranked.
- **`umami_realtime(website_id) -> online_now, last_30_minutes`** : no single visitor is shown.

### OAuth endpoints

- **`GET /.well-known/oauth-protected-resource/mcp`** and **`GET /.well-known/oauth-protected-resource`** : resource = `{ALMANAC_PUBLIC_URL}/mcp`, authorization server = the install (FR-MCP-02).
- **`GET /.well-known/oauth-authorization-server`** : issuer, endpoints, `code_challenge_methods_supported: ["S256"]`, `client_id_metadata_document_supported: true`, `token_endpoint_auth_methods_supported: ["none"]`.
- **`POST /oauth/register`** : dynamic client registration for public clients. Validates redirect URIs (HTTPS, or loopback on any port).
- **`GET /oauth/authorize`** : validates client (fetching and caching the metadata document for CIMD client IDs), redirect URI, PKCE and `resource`; shows the sign-in page.
- **`POST /oauth/authorize`** : checks email and password against Payload users (rejecting disabled users), issues a code, redirects. Rate limited: 10 failed attempts per email per 15 minutes.
- **`POST /oauth/token`** : `authorization_code` with PKCE, and `refresh_token` with rotation. Answers within 10 seconds.
- **`POST /oauth/revoke`** : revoke a token.

Errors follow RFC 6749 (`invalid_request`, `invalid_grant` and so on). Unauthenticated calls to `/mcp` get `401` with `WWW-Authenticate: Bearer resource_metadata="..."`.

### Admin endpoints (Payload custom endpoints, admin only)

- **`GET /api/google/connect`** : starts Google OAuth with `webmasters.readonly`, `analytics.readonly`, offline access and consent prompt (FR-GOOG-01).
- **`GET /api/google/callback`** : stores the encrypted refresh token, discovers properties (FR-GOOG-04).
- **`POST /api/google-connections/:id/refresh-properties`** : re-runs discovery (FR-GOOG-08).
- **`POST /api/google-connections/:id/disconnect`** : deletes the secret, keeps history (FR-GOOG-07).
- **`POST /api/google-connections/service-account`** : upload a JSON key (FR-GOOG-03).
- **`POST /api/properties/:source/:id/resync`** : body `{ start, end }`, queues a resync (FR-HIST-06).
- **`POST /api/umami-connections/connect`** : body `{ name, url, key }`. Tries the key, saves it encrypted and lists the websites. A known link gets the new key and name.
- **`POST /api/umami-connections/:id/refresh`** and **`POST /api/umami-connections/:id/remove`** : look for new websites, or delete the key and the websites.
- **`GET /api/audit-log/export.csv`** : current filters as CSV (FR-AUDIT-04).

Payload's REST API stays on for the admin UI, with every collection's access limited to admins. GraphQL is turned off.

## Permissions

| Action                                      | Admin                  | User                     | Unauthenticated        |
| ------------------------------------------- | ---------------------- | ------------------------ | ---------------------- |
| Open `/admin`                               | yes                    | no                       | no                     |
| Read or edit any collection through Payload | yes                    | no                       | no                     |
| Read secrets of google-connections          | no (field hidden)      | no                       | no                     |
| Edit or delete audit-log entries            | no                     | no                       | no                     |
| Call MCP tools                              | all enabled properties | assigned properties only | no (401)               |
| OAuth register, authorize, token            | yes                    | yes                      | yes (public endpoints) |

Enforced in one function, `resolveScope(token) -> { user, gscIds, ga4Ids, umamiIds }`, run at the start of every tool call. It reads the user row on each call (no caching), so disabling and unassigning bite on the next call (FR-USER-04, FR-USER-06).

## Screens and key components

### MCP sign-in page (`/oauth/authorize`)

- **Purpose:** users and admins sign in for an MCP client (FR-MCP-02).
- **Components:** Almanac name, "<client name> wants to read your analytics through Almanac", email and password fields, sign-in button.
- **States:** default; error ("Email or password is wrong"; "This account is disabled, ask your admin"); rate limited ("Too many attempts, try again in 15 minutes"); invalid request ("This sign-in link is broken. Start again from your AI app."). Works on a phone width, WCAG 2.2 AA (NFR-06).

### Admin: Connect accounts (called "Google connections" until 2026-12-24)

- **Purpose:** FR-GOOG-01 to FR-GOOG-08.
- **Components:** one "Connect account" button for a Google account, a service account key or an Umami server; a list per kind with name, status badge, property counts, last checked; per-row actions to refresh properties and disconnect (with confirm).
- **States:** empty ("No Google accounts connected. Connect one to see your properties."); needs attention (red badge with the error and a "Reconnect" button).

### Admin: GSC properties and GA4 properties (lists and edit views)

- **Purpose:** FR-PROP-01 to FR-PROP-03, FR-HIST-06.
- **Components:** list with name, enabled toggle, history range, backfill progress bar, last sync, error; edit view with a sync panel (recent sync-runs, re-sync date range with confirm) and the connections that reach it.
- **States:** empty (connect an account first); backfilling (progress); failed (error text and retry).

### Admin: Umami (added 2026-12-24)

- **Components:** the properties with an on switch, and a page per property with figures, chart and rankings. Users see their own properties only.
- **States:** no server yet; a server that needs attention; a property without a full day of visits; Umami not answering.

### Admin: Users

- **Purpose:** FR-USER-01 to FR-USER-06.
- **Components:** Payload list and edit; property pickers limited to enabled properties; disabled toggle; password field; delete with confirm.
- **States:** empty ("No users yet. Create one and assign properties.").

### Admin: Audit log

- **Purpose:** FR-AUDIT-01 to FR-AUDIT-04.
- **Components:** read-only Payload list with columns time, user, client, tool, properties, source, outcome; filters for user, property, tool, date range, errors only; "Export CSV".
- **States:** empty ("No calls yet.").

### Admin: first run

Payload's built-in "create first user", forced to role `admin` (FR-AUTH-02).

## State management

- Postgres is the only source of truth. No in-memory caches that matter for correctness; the planner's coverage check is a query.
- The admin UI reads through Payload; sync progress refreshes by polling the property every 5 seconds while a backfill runs.
- Undo and redo: none (Stage 3).

## Background and long-running tasks

| Task             | Trigger                                                                                                                                  | Behaviour                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backfill         | A property is enabled. One workflow per property.                                                                                        | Month-long tasks per dataset, newest month first, so recent history is usable soonest. Each GSC task asks for a whole month with the `date` dimension added and pages through results, 25,000 rows a page. Progress goes to the property and its sync-run after each task. 3 retries with backoff. A quota error pauses the run until the next hour (`paused_quota`). |
| Nightly sync     | Cron from `ALMANAC_SYNC_CRON` in `ALMANAC_SYNC_TZ`, default 03:00 Kuwait time (00:00 UTC), when no one is using the dashboard or the MCP | For each enabled property, refetches the last 10 days of every dataset: the 7-day recent window plus Google's 2 to 3 day lag.                                                                                                                                                                                                                                         |
| Live fetch       | Inside a tool call                                                                                                                       | The planner fetches missing or stale dates, ahead of sync in the quota limiter. Past 15 seconds it answers with what's saved and says which dates it couldn't fetch.                                                                                                                                                                                                  |
| Connection check | Hourly                                                                                                                                   | Refreshes each Google access token. On failure, marks `needs_attention` and moves properties to another connection if one exists (FR-GOOG-06, FR-PROP-02).                                                                                                                                                                                                            |
| Cleanup          | Daily                                                                                                                                    | Deletes sync-runs older than 90 days, plus dead OAuth codes and tokens.                                                                                                                                                                                                                                                                                               |

## Security

- Every tool calls `resolveScope` first. An automated test calls every tool as an unassigned user and expects the "not available" message and zero Google calls (NFR-02).
- Google secrets encrypted with AES-256-GCM; the key lives only in env. A hidden field keeps them out of every API response.
- OAuth: S256 PKCE required, exact redirect URI match, `resource` must equal this install's MCP URL, codes single-use and 60 seconds, refresh token reuse revokes the family.
- Password attempts rate limited per email and per IP.
- Tool arguments validated with zod; URLs and dates checked before reaching Google.
- Audit log stores arguments but never tokens, passwords or Google secrets.
- HTTPS only (Caddy). Postgres not exposed outside the Compose network.

## Logging and observability

- Pino JSON logs: each tool call (tool, user id, duration, source, Google calls), each Google error, each job start and end.
- Never logged: tokens, passwords, Google secrets, full tool results.
- The admin dashboard shows connection health, sync status and errors per property; that is the alerting in v1.

## Testing strategy

- **Unit (Vitest):** date resolution per time zone, final versus recent logic, request normalisation and hashing, CTR and position weighting, additive versus non-additive routing, CIMD and DCR validation, PKCE.
- **Integration (Vitest + Postgres in Docker):** planner against recorded Google responses (coverage gaps, stale recent days, truncated days), upsert idempotency, access scope for every tool, OAuth flow end to end with the SDK client, token revocation on disable.
- **End to end (Playwright):** first admin, connect Google (Google mocked), assign properties, sign-in page states.
- **Manual at milestone ends:** Claude web, Claude iOS, Claude Code and ChatGPT against a staging install, plus numbers checked against the GSC and GA4 consoles.
- Run: `pnpm test` (unit and integration), `pnpm test:e2e`.

## Environment and configuration

- `DATABASE_URL` : Postgres connection string.
- `PAYLOAD_SECRET` : Payload's signing secret.
- `ALMANAC_PUBLIC_URL` : the install's base URL, e.g. `https://almanac.example.com`. Used for OAuth metadata and redirects.
- `ALMANAC_ENCRYPTION_KEY` : 32 bytes, base64, for Google secrets. Losing it means reconnecting every Google account.
- `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` : the install's Google OAuth client. Redirect URI `{ALMANAC_PUBLIC_URL}/api/google/callback`.
- `ALMANAC_SYNC_CRON` : default `0 3 * * *`.
- `ALMANAC_SYNC_TZ` : time zone the cron is read in, default `Asia/Kuwait`.
- `ALMANAC_FINAL_AFTER_DAYS` : default 7.
- `ALMANAC_RECENT_TTL_MINUTES` : default 60.
- `ALMANAC_BACKFILL_MONTHS` : default 16.
- `ALMANAC_GA4_SYNC_BUDGET_PERCENT` : default 50.
- `LOG_LEVEL` : default `info`.

No secrets in the repo; `.env.example` lists names only.

## Migrations and seed data

- Payload migrations (`pnpm payload migrate:create`, `migrate`) for every schema change, committed. The worker and app run `migrate` on start.
- Seed for development: one admin, one user, two fake properties with 60 days of generated rows, so the tools work without Google.
- No import of old data. The local `mcp-gsc` server stores nothing.

---

### Open questions

None.

### Assumptions confirmed

1. **Repo layout : RESOLVED.** App in `dashboard/`, specs in `docs/spec/` (Stage 4).
2. **Hard delete : RESOLVED.** Users are deleted outright; audit entries keep a copy of the email (Stage 3, FR-USER-05).
3. **No tenants : RESOLVED.** One install per agency (Stage 3).
4. **IDs : RESOLVED.** Payload's default integer IDs. Tool output never shows row IDs.
5. **Tool names : RESOLVED.** `gsc_` and `ga4_` prefixes.
6. **Nightly sync time : RESOLVED.** 03:00 Kuwait time, set by `ALMANAC_SYNC_CRON` and `ALMANAC_SYNC_TZ`. That is 16:00 Pacific, mid-way through Google's quota day, so the 50% sync budget still leaves room for live questions.
7. **Row cap : RESOLVED.** 1,000 rows per call, 100 by default.
