# Functional requirements

Status: signed off 2026-12-22

Requirements say what the product must do, not how. Tech waits for Stage 4. Each traces to the product (Stage 1) and the journeys and core loop (Stage 2).

Words used below:

| Term       | Meaning                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Property   | One GSC property (`sc-domain:example.com` or `https://example.com/`) or one GA4 property (numeric ID). GSC and GA4 properties are assigned separately. |
| Final day  | A date more than 7 days before today, in the property's time zone. Never fetched from Google again once saved.                                         |
| Recent day | A date 7 days old or newer. Refetched when the saved copy is over 1 hour old.                                                                          |
| History    | Everything Almanac has saved from Google.                                                                                                              |

## Core features (MVP)

### Admin sign-in (AUTH)

- **FR-AUTH-01 [Must]** The dashboard must require sign-in with email and password. Only an admin gets the admin pages.
  _Acceptance:_ Opening `/admin` signed out shows the sign-in page; a user-role account gets only its own properties and its account page.
- **FR-AUTH-02 [Must]** The first run must let the operator create the first admin account, and only when no admin exists.
  _Acceptance:_ On an empty database, `/admin` offers "create first admin". Once one exists, the offer is gone.

### Google connections (GOOG)

- **FR-GOOG-01 [Must]** An admin must be able to connect a Google account by signing in with Google from the dashboard, granting read-only Search Console and Analytics access.
  _Acceptance:_ After "Connect Google account" and Google consent, the connection shows the Google email and status "connected".
- **FR-GOOG-02 [Must]** An admin must be able to connect more than one Google account.
  _Acceptance:_ Two connected accounts show as two rows, each with its own properties.
- **FR-GOOG-03 [Should]** An admin must be able to add a service account by uploading its JSON key.
  _Acceptance:_ After upload, the connection shows the service account email and lists the properties it has been granted.
- **FR-GOOG-04 [Must]** After connecting, Almanac must list every GSC property and GA4 property the connection can read, with its permission level.
  _Acceptance:_ The list matches what the Google account sees in the GSC and GA4 consoles.
- **FR-GOOG-05 [Must]** Almanac must keep connections working without the admin signing in again, refreshing access in the background.
  _Acceptance:_ A connection made today still works 8 days later without any admin action (proves the app isn't stuck in Google's 7-day Testing expiry).
- **FR-GOOG-06 [Must]** When a connection stops working (revoked, password changed, key deleted), Almanac must mark it "needs attention" in the dashboard and stop syncing through it.
  _Acceptance:_ Revoking Almanac's access in the Google account turns the connection's status to "needs attention" within one sync cycle.
- **FR-GOOG-07 [Must]** An admin must be able to disconnect a connection. Its saved history stays.
  _Acceptance:_ After disconnect, no Google calls are made with it, and history for its properties is still answered.
- **FR-GOOG-08 [Should]** An admin must be able to refresh a connection's property list on demand, picking up properties added in Google since connecting.
  _Acceptance:_ A property shared with the Google account after connecting appears after "Refresh properties".

### Properties (PROP)

- **FR-PROP-01 [Must]** An admin must be able to enable or disable each property. Only enabled properties are synced and can be assigned.
  _Acceptance:_ A disabled property isn't synced and doesn't appear in the assignment picker.
- **FR-PROP-02 [Must]** When the same property is reachable through more than one connection, Almanac must use one and fall back to another if the first fails.
  _Acceptance:_ With two connections reaching `sc-domain:binafold.com`, disconnecting one leaves the property working.
- **FR-PROP-03 [Must]** Each property must show its sync status: backfill progress, last successful sync, last error.
  _Acceptance:_ The property page shows "backfill 62%", then "synced 2026-12-22 03:10" when done.

### Users and assignment (USER)

- **FR-USER-01 [Must]** An admin must be able to create a user with name, email and a password the admin sets.
  _Acceptance:_ The new user can sign in on the MCP sign-in page with that email and password.
- **FR-USER-02 [Must]** An admin must be able to assign any enabled GSC properties and GA4 properties to a user, separately.
  _Acceptance:_ A user assigned only `sc-domain:rifai.com` (GSC) sees that property and no GA4 data.
- **FR-USER-03 [Must]** An admin must be able to reset a user's password.
  _Acceptance:_ The old password stops working, the new one works.
- **FR-USER-04 [Must]** An admin must be able to disable a user. A disabled user can't sign in, and AI sessions already signed in fail on their next call.
  _Acceptance:_ A Claude chat that worked a minute ago returns "access disabled" after the user is disabled.
- **FR-USER-05 [Must]** An admin must be able to delete a user, after confirming.
  _Acceptance:_ Delete asks for confirmation; after it, the user can't sign in and their audit log entries remain with the user's email.
- **FR-USER-06 [Must]** Removing an assignment must take effect on the user's next call.
  _Acceptance:_ Unassigning a property mid-chat makes the next question about it return "not available to you".
- **FR-USER-07 [Must]** A user must be able to sign in to the dashboard, see the saved numbers of the properties assigned to them, and change their own password. (Added on 2026-12-24, asked for by Safi.)
  _Acceptance:_ An unassigned property looks like one that doesn't exist, admin pages and the API refuse them, and a new password needs the current one.

### MCP access (MCP)

- **FR-MCP-01 [Must]** Almanac must serve an MCP endpoint over Streamable HTTP at one URL that Claude and ChatGPT can add as a custom connector.
  _Acceptance:_ Adding the URL in Claude (web and phone) and in ChatGPT succeeds and lists the tools.
- **FR-MCP-02 [Must]** MCP clients must sign in with OAuth: the client registers itself, the user signs in on Almanac's sign-in page with email and password, and the client receives a token.
  _Acceptance:_ Claude's "connect" opens Almanac's sign-in page; after signing in, tools work. No client ID needs to be typed in.
- **FR-MCP-03 [Must]** Every tool must only return data for properties assigned to the signed-in user. Admins see all enabled properties.
  _Acceptance:_ A user asking about an unassigned property, by exact URL or ID, gets "not available to you" and no data. Tested for every tool.
- **FR-MCP-04 [Must]** A tool must list the properties the signed-in user can see, with type (GSC or GA4), name and how much history exists.
  _Acceptance:_ "Which sites can I see?" lists exactly the user's assigned properties.
- **FR-MCP-05 [Must]** Every tool result must say where its data came from (history, Google, or both) and when it was fetched.
  _Acceptance:_ A repeated question shows "from history, fetched 2026-12-22 09:14".
- **FR-MCP-06 [Must]** Tool results must default to 100 rows, let the caller ask for more up to a cap, and stay under 150,000 characters.
  _Acceptance:_ A request for 5,000 query rows returns a page and a way to get the next one, never one oversized result.
- **FR-MCP-07 [Must]** Errors must come back as plain messages an AI can relay, with no stack traces or secrets.
  _Acceptance:_ A quota error reads "Google's Search Console quota for this property is used up, try again in 15 minutes".

### Search Console tools (GSC)

All read-only. Nothing writes to Google. Coverage ported from `mcp-gsc`, write tools dropped (`add_site`, `delete_site`, `submit_sitemap`, `delete_sitemap`, `manage_sitemaps`).

- **FR-GSC-01 [Must]** Search analytics: the four GSC metrics (clicks, impressions, CTR, position) for a date range, by any mix of the six GSC dimensions (date, query, page, country, device, search appearance), with filters (including regex), for any search type (web, image, video, news, Discover, Google News).
  _Acceptance:_ Results match the GSC Performance report for the same range and filters, within Google's own rounding.
- **FR-GSC-02 [Must]** Performance overview: totals and a daily trend for a date range.
  _Acceptance:_ Totals match the GSC Performance report.
- **FR-GSC-03 [Must]** Compare periods: two date ranges side by side, with the change in each metric, by total or by a dimension.
  _Acceptance:_ "This month vs last month by page" returns both values and the difference per page.
- **FR-GSC-04 [Must]** Page and query together: queries for one page, or pages for one query.
  _Acceptance:_ Matches the GSC report filtered by that page.
- **FR-GSC-05 [Must]** Sitemaps: list a property's sitemaps with their status and URL counts, errors included, and show one sitemap's details.
  _Acceptance:_ Matches the GSC Sitemaps report.
- **FR-GSC-06 [Must]** URL inspection: index status, last crawl, canonical, mobile usability and rich results for one URL, saved for 24 hours.
  _Acceptance:_ Matches the GSC URL Inspection tool; a second call within 24 hours makes no Google call.
- **FR-GSC-07 [Should]** Batch URL inspection and indexing check: up to 20 URLs per call, each saved for 24 hours, with a summary of problems found.
  _Acceptance:_ 20 URLs return 20 results and a summary; URLs inspected within 24 hours come from history.
- **FR-GSC-08 [Should]** Traffic drop diagnosis: given a period, list the pages and queries that lost the most clicks against the period before.
  _Acceptance:_ On a property with a known drop, the top losers match a manual comparison in GSC.
- **FR-GSC-09 [Must]** Property details: property type, permission level, and the date range history covers.
  _Acceptance:_ Shows "history from 2025-08-22 to 2026-12-21".

### Google Analytics tools (GA4)

Read-only. Tool shapes follow Google's own `analytics-mcp` server, minus its write tools, so an AI that knows that server already knows these.

- **FR-GA4-01 [Must]** Property details: name, time zone, currency, data streams.
  _Acceptance:_ Matches GA4 Admin.
- **FR-GA4-02 [Must]** Metadata: the dimensions and metrics a property supports, custom ones included, so the AI can build valid reports.
  _Acceptance:_ A custom dimension created in GA4 appears in the list.
- **FR-GA4-03 [Must]** Run report: any valid mix of dimensions and metrics over one or more date ranges, with filters and ordering.
  _Acceptance:_ Results match the same report built in GA4 Explore, within GA4's own sampling and thresholds.
- **FR-GA4-04 [Must]** Realtime report: active users and events in the last 30 minutes. Never saved to history.
  _Acceptance:_ Visiting the site shows up within a minute; two calls a minute apart both reach Google.
- **FR-GA4-05 [Should]** Annotations: list a property's annotations in a date range.
  _Acceptance:_ An annotation added in GA4 is listed.

### History (HIST)

- **FR-HIST-01 [Must]** Every tool call must check history first, fetch from Google only the dates missing or out of date, save what it fetched, and answer from the combined result.
  _Acceptance:_ Asking for the last 28 days of a synced property fetches only recent days over 1 hour old; asking again within the hour makes no Google call.
- **FR-HIST-02 [Must]** Final days must never be fetched again once saved, except when an admin asks for a re-sync.
  _Acceptance:_ A 30-day-old date is fetched once, ever, under normal use.
- **FR-HIST-03 [Must]** Recent days must be refetched when the saved copy is over 1 hour old, and the saved copy replaced.
  _Acceptance:_ Asking about yesterday at 09:00 and 10:30 calls Google twice; at 09:00 and 09:30, once.
- **FR-HIST-04 [Must]** Reports that the saved daily data can't answer (an unusual GA4 dimension mix, a filter the stored rows can't reproduce) must be fetched and the exact result saved, so the same request with the same dates is answered from history next time, following the same final and recent rules.
  _Acceptance:_ Running the same unusual GA4 report twice calls Google once (for final dates).
- **FR-HIST-05 [Must]** History must keep data past Google's retention: nothing is deleted when Google stops returning it.
  _Acceptance:_ After 17 months, a date Google no longer returns is still answered from history.
- **FR-HIST-06 [Must]** An admin must be able to force a re-sync of a property for a date range, replacing the saved data.
  _Acceptance:_ Re-syncing a range refetches it, and the property page shows the new sync time.

### Sync (SYNC)

- **FR-SYNC-01 [Must]** Enabling a property must start a backfill of the last 16 months of the standard data set, running in the background.
  _Acceptance:_ Enabling a property shows backfill progress; when done, history covers 16 months.
- **FR-SYNC-02 [Must]** A nightly sync must add the newest days and refresh recent days for every enabled property.
  _Acceptance:_ Each morning the property page shows a successful sync from the night before.
- **FR-SYNC-03 [Must]** The GSC standard set, per day, per search type (all six), must be: totals, and five breakdowns (query, page, country, device, query with page). Breakdowns Google doesn't support for a type (query for Discover, and for Google News if confirmed) are skipped.
  _Acceptance:_ After sync, a page-by-query question for any synced date makes no Google call.
- **FR-SYNC-04 [Must]** The GA4 standard set, per day, must be: totals (active users, new users, sessions, engaged sessions, views, average engagement time, key events), and five breakdowns (session default channel group, session source / medium, landing page, country, device category).
  _Acceptance:_ After sync, "sessions by channel last month" makes no Google call.
- **FR-SYNC-05 [Must]** Sync must stay inside Google's quotas, back off and retry on quota and server errors, and never use up quota that a user's live question needs.
  _Acceptance:_ During a backfill, a user's question still answers within the time in NFR-01.
- **FR-SYNC-06 [Must]** A sync that fails partway must resume where it stopped, not start over.
  _Acceptance:_ Restarting the server mid-backfill continues from the last saved date.

### Audit log (AUDIT)

- **FR-AUDIT-01 [Must]** Every MCP call must be logged: time, user, MCP client name, tool, properties, arguments, whether it came from history or Google, Google calls made, result size, success or error. Kept forever.
  _Acceptance:_ Each question asked in Claude produces one log entry with these fields.
- **FR-AUDIT-02 [Must]** Admins must be able to browse and filter the audit log. Filters: user, property, tool, date range, errors only.
  _Acceptance:_ Filtering by one client user shows only their calls.
- **FR-AUDIT-03 [Must]** Admin actions must be logged too: connections added or removed, users created, disabled or deleted, assignments changed, re-syncs.
  _Acceptance:_ Assigning a property shows "Safi assigned sc-domain:rifai.com to hessa@rifai.com" with a time.
- **FR-AUDIT-04 [Should]** Admins must be able to export the filtered audit log as CSV.
  _Acceptance:_ The CSV opens in a spreadsheet with one row per call.

## Standard states

| Item                               | Covered by                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Undo and redo                      | Out of scope: no editing of content. Admin changes are reversible by hand (reassign, re-enable).                                                 |
| Empty states                       | NFR-07: dashboard lists say what to do next ("No Google accounts connected. Connect one."). MCP: FR-MCP-04 says when a user has no properties.   |
| Loading and progress               | FR-PROP-03 (backfill progress), Payload's loading states elsewhere.                                                                              |
| Error states and messages          | FR-MCP-07, FR-GOOG-06, FR-PROP-03.                                                                                                               |
| Confirm before destructive actions | FR-USER-05; also disconnecting a Google account and re-sync ask for confirmation (NFR-07).                                                       |
| Autosave or save-and-reopen        | Out of scope: admin forms save on submit, Payload's default.                                                                                     |
| Search and filter                  | FR-AUDIT-02; Payload list search on users and properties.                                                                                        |
| Keyboard shortcuts                 | Out of scope: Payload admin defaults only.                                                                                                       |
| Settings that persist              | Sync settings come from env vars (Stage 5); everything else is stored in the database.                                                           |
| First-run and onboarding           | FR-AUTH-02, plus the setup guide in the README (NFR-09).                                                                                         |
| Offline or bad connection          | Out of scope for the server. If Google is unreachable, answers come from history with a note that recent days couldn't be refreshed (FR-MCP-05). |
| Permissions per role               | FR-AUTH-01, FR-MCP-03.                                                                                                                           |
| Notifications                      | Out of scope for v1: no email. "Needs attention" shows in the dashboard (FR-GOOG-06).                                                            |
| Import and export                  | FR-AUDIT-04. History export out of scope for v1.                                                                                                 |
| Delete and restore                 | FR-USER-05 (hard delete, logs kept). No restore; disable instead.                                                                                |
| Audit log                          | FR-AUDIT-01 to FR-AUDIT-04.                                                                                                                      |
| Multi-language and RTL             | Out of scope: English dashboard (Stage 2).                                                                                                       |
| Accessibility                      | NFR-06.                                                                                                                                          |
| Mobile layout                      | Out of scope for the dashboard (desktop). The MCP sign-in page works on a phone (NFR-06).                                                        |
| Rate limits and quotas             | FR-SYNC-05, NFR-08.                                                                                                                              |

## Account and auth

Three ways in.

- Admins: email and password in the dashboard, created by the first-run screen or by another admin.
- Users: email and password set by an admin. They sign in on the MCP OAuth sign-in page, and in the dashboard for their own properties.
- MCP clients: OAuth 2.1 with dynamic client registration and PKCE, so Claude and ChatGPT connect with only the URL.
- No self sign-up. No email-based password reset or SSO in v1 either, since an admin hands out every account by hand and the user count stays small.

## Data the product handles

| Data                                  | What it holds                                                                                        | Kept                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Admin and user accounts               | Email, name, role, password hash, disabled flag, assigned properties                                 | Until deleted                                            |
| Google connections                    | Google or service account email, encrypted refresh token or key, status                              | Until disconnected. The secret is deleted on disconnect. |
| Properties                            | GSC and GA4 properties found through connections, enabled flag, sync status                          | Forever                                                  |
| GSC history                           | Daily rows of the standard set, plus saved results of other queries. Client data held by the agency. | Forever                                                  |
| GA4 history                           | Daily rows of the standard set, plus saved results of other reports                                  | Forever                                                  |
| URL inspections and sitemap snapshots | Results with fetch time. Treated as fresh for 24 hours.                                              | Forever                                                  |
| Sync jobs                             | Property, date range, status, progress, errors                                                       | 90 days                                                  |
| OAuth clients and tokens              | Registered MCP clients, issued tokens (hashed)                                                       | Expired tokens removed                                   |
| Audit log                             | MCP calls and admin actions                                                                          | Forever                                                  |

## Integrations

### Google Search Console API

`searchconsole` v1, data in only: search analytics, sitemaps, URL inspection, sites list. Auth is a Google OAuth refresh token with `webmasters.readonly`, or a service account. Google allows 1,200 queries a minute per site and per user, with load quotas that grow when grouping by page or query. URL inspection is capped at 2,000 a day and 600 a minute per property ([limits](https://developers.google.com/webmaster-tools/limits)). Data goes back 16 months.

### Google Analytics Data API

v1beta, data in only: runReport, runRealtimeReport, getMetadata, with `analytics.readonly`. A standard property gets 200,000 core tokens a day and 40,000 an hour, of which one Google Cloud project may use 14,000 an hour. Ten requests can run at once. Most requests cost 10 tokens or fewer ([quotas](https://developers.google.com/analytics/devguides/reporting/data/v1/quotas)).

### Google Analytics Admin API

Data in only: account summaries, property details, data streams, annotations.

### Google OAuth

The admin connects accounts here. Refresh tokens are stored encrypted. The unverified-app limits from Stage 1 apply.

### MCP clients

Claude and ChatGPT come in through the MCP endpoint, with OAuth in front.

## Non-functional requirements

- **NFR-01 [performance]** A question answered fully from history returns in under 1 second at the server. One that needs Google returns in under 15 seconds for a 28-day range. Measured on the dsrpt VPS.
- **NFR-02 [privacy and security]** Google refresh tokens and service account keys are encrypted at rest and never returned by any tool or the admin API. MCP tokens are stored hashed. Every tool checks property access on the server (FR-MCP-03), with tests that try each tool against an unassigned property. HTTPS only.
- **NFR-03 [availability]** Runs as a Docker service that restarts on failure. If Google is down, history still answers. A server restart loses no sync progress (FR-SYNC-06).
- **NFR-04 [scale]** 50 enabled properties, 50 users, 5 years of history, without slowing NFR-01. GSC query-with-page rows are the biggest table: plan for tens of millions of rows.
- **NFR-05 [platforms and clients]** Claude (web, desktop, iOS, Android, Claude Code) and ChatGPT custom connectors work at launch. Dashboard: current desktop browsers (Chrome, Safari, Firefox).
- **NFR-06 [accessibility and locale]** The MCP sign-in page meets WCAG 2.2 AA and works on a phone screen. Dashboard uses Payload admin's defaults. English only.
- **NFR-07 [dashboard clarity]** Every list has an empty state that says what to do next. Disconnect, delete and re-sync ask for confirmation.
- **NFR-08 [quota safety]** Almanac never triggers Google's server-error lockout or burns a property's daily GA4 tokens with sync alone; sync stops for the day at 50% of the daily GA4 token budget per property and leaves the rest for live questions.
- **NFR-09 [self-hosting]** A new install works from the README alone: Docker Compose, a Google Cloud project, env vars, first admin. No values specific to dsrpt in the code.
- **NFR-10 [licence]** MIT. Every dependency is compatible with MIT distribution.

## Out of scope for MVP

- Microsoft Clarity. Comes back in v2 (Stage 1).
- A client portal with branding or reports. Users see the saved numbers of their properties (FR-USER-07), and ask their AI assistant for the rest.
- Write tools such as sitemap submit or adding sites. Never, read-only by design.
- Email for invites, password reset or alerts. v2 if needed.
- History export as CSV or JSON. v2.
- Other sources like Google Ads or Bing Webmaster Tools. Later. (Umami was on this line until 2026-12-24, when Safi asked for it.)
- Several agencies on one install. Never. One install per agency.
- An Arabic dashboard. Not planned.

---

### Open questions

None.

### Assumptions confirmed

1. **Final days : RESOLVED.** Dates more than 7 days old are final and not refetched.
2. **Recent days : RESOLVED.** Refetched when the saved copy is over 1 hour old.
3. **Backfill : RESOLVED.** 16 months on enabling a property.
4. **URL Inspection : RESOLVED.** In v1, saved for 24 hours.
5. **Audit log : RESOLVED.** Every MCP call logged, kept forever.
6. **GSC sync set : RESOLVED.** Totals and five breakdowns per day, as in FR-SYNC-03.
7. **GA4 sync set : RESOLVED.** Totals and five breakdowns per day, as in FR-SYNC-04.
8. **Search types : RESOLVED.** All six GSC search types are synced.
9. **Google News query dimension : RESOLVED.** Checked in the first build milestone and skipped if unsupported.
10. **Sync budget : RESOLVED.** Sync stops at 50% of a property's daily GA4 tokens (NFR-08).
11. **Speed targets : RESOLVED.** Under 1 second from history, under 15 seconds with Google (NFR-01).
12. **Scale : RESOLVED.** 50 properties, 50 users, 5 years of history (NFR-04).
