# Tech decisions

Status: signed off 2026-12-22

For each decision: what was chosen, what else was considered, and why, traced to a requirement (Stage 3) or the mission and users (Stages 1 and 2).

> **Constraints going in:** Payload as the backend for login and database tables, plus full admin access (Stage 1, confirmed 11), so no hand-built auth system and no hand-written ORM schema. Postgres, not MongoDB (decided 2026-12-22). pnpm. Docker on a VPS behind Caddy. The domain is set per install: Safi plans one personal instance and one for dsrpt, so nothing in the code names a domain. The scaffold in `dashboard/` is Payload's blank template (Payload 3.97.0, Next 16.4.6, React 19.2.9).

## Overall architecture

- **Choice:** One Next.js app holds everything web-facing: Payload admin, the MCP endpoint, the OAuth server and the MCP sign-in page. A second container runs the same image as a jobs worker for sync. Both share one Postgres database. Caddy sits in front and handles HTTPS.
- **Considered:** Separate services for each part (more to deploy, no gain at 50 users). Keeping the Python `mcp-gsc` server and adding Payload beside it (two languages, two databases, access checks split across both).
- **Why:** One codebase and one database keep access checks in one place (FR-MCP-03, NFR-02). The separate worker keeps a long backfill from slowing live questions (FR-SYNC-05, NFR-01). One Compose file per install fits self-hosting and the two planned instances (NFR-09).

## App framework

- **Choice:** Next.js 16.4.6 (App Router) with Payload 3.97.0, Node.js 26 LTS (26.15.1, "Lithium", the current LTS line on 2026-12-22), TypeScript 5.7. The app lives in `dashboard/`, not the repo root, so the repo can hold docs and other parts beside it.
- **Considered:** Payload 4 (in beta as 4.0.0-beta.15 on 2026-12-22, not for production). Express or Hono with Payload (Payload 3 is built to run inside Next).
- **Why:** Payload 3 is the stable line and Safi's last Payload project (Payload-Atelier) used 3.96 with Next 16. Payload's Local API gives the MCP tools direct database access with the same access rules as the admin.
- **Landmines:** Payload 3.97 declares support for Node `^22.23.5 || ^24.22.3 || >=26.13.1`, so 26.15.1 is in range. The scaffold's Docker image is `node:22.23.5-alpine`; change it to `node:26-alpine`. Payload 4 will ship within the life of this project. Pin exact versions (no `^`) and treat the upgrade as its own task.

## Database

- **Choice:** PostgreSQL 17 through `@payloadcms/db-postgres` 3.97.0.
- **Considered:** MongoDB (the scaffold's default). SQLite (one file, but one writer at a time, and the worker and app write together).
- **Why:** The biggest data is daily metric rows read by date range and grouped by page or query (FR-HIST-01, NFR-04). Composite indexes and `INSERT ... ON CONFLICT` upserts suit that. Payload migrations still define every table.
- **Landmines:** Payload's per-document create is far too slow for bulk metric rows (a 16-month backfill can be millions of rows). Metric tables are still Payload collections, so Payload creates and migrates them, but the sync writes them with batched upserts through the adapter's Drizzle instance (`payload.db.drizzle`). This is the one place code touches Drizzle directly. Proven in spike M0-C.

## Admin dashboard

- **Choice:** Payload admin with custom views: connect Google account, property sync status, audit log filters. Built with `@payloadcms/ui` components.
- **Considered:** A separate custom dashboard in Next pages (more work, and Payload admin already has list and edit screens with access control).
- **Why:** Admin-only screens (Stage 2) that Payload's built-in lists and forms mostly cover (FR-USER-01 to FR-USER-06, FR-PROP-01). Custom views only where Payload has nothing: the Google OAuth flow and sync progress (FR-GOOG-01, FR-PROP-03).

## MCP server

- **Choice:** `mcp-handler` 2.6.0 with `@modelcontextprotocol/server` 2.6.0 and zod 4, mounted at `/mcp` as a Next route handler, Streamable HTTP only.
- **Considered:** The MCP SDK's transport wired by hand (more code for the same result). SSE transport (deprecated in the MCP spec, and Claude connectors use Streamable HTTP).
- **Why:** `mcp-handler` adapts the SDK to Next route handlers and ships `withMcpAuth` and `protectedResourceHandler`, which cover the resource-server half of MCP auth: the `401` with `WWW-Authenticate` and the protected resource metadata Claude and ChatGPT read (FR-MCP-01, FR-MCP-02).
- **Landmines:** `mcp-handler` 2.x needs the SDK v2 packages and zod 4; 1.x pairs with `@modelcontextprotocol/sdk` 1.x. Don't mix them ([mcp-handler README](https://github.com/vercel/mcp-handler)). Token checking is ours to write.

## OAuth server for MCP clients

- **Choice:** A small OAuth 2.1 authorization server written in Next route handlers, storing registered clients and issued tokens as Payload collections. Endpoints: authorization server metadata, dynamic client registration, client ID metadata documents, authorize (shows Almanac's sign-in page, checks the password against Payload's `users` collection), token (authorization code with S256 PKCE, refresh token).
- **Considered:** Better Auth's MCP plugin (a second user table beside Payload's). `oidc-provider` (complete but Koa-based and awkward inside Next). Clerk or WorkOS (paid, and harder for others to self-host, NFR-09).
- **Why:** One user table, the one the admin manages (FR-USER-01). Disabling a user or removing an assignment must bite on the next call (FR-USER-04, FR-USER-06), which is simplest when tokens are rows we check every time. ChatGPT supports both registration styles and prefers client ID metadata documents when the server advertises them ([OpenAI auth docs](https://developers.openai.com/apps-sdk/build/auth)). Claude supports dynamic registration. Offering both covers both.
- **Token format:** Opaque random tokens, stored as SHA-256 hashes. Access tokens last 1 hour, refresh tokens 30 days and rotate on use. Each call looks the token up, so revocation is instant.
- **Landmines:** ChatGPT's dynamically registered clients may not include the `openid` scope, so Almanac doesn't require it. An Auth0 thread from October 2026 reports ChatGPT's metadata document failing registration there, so test both registration styles against live ChatGPT in M0-A. Claude's redirect URI is `https://claude.ai/api/mcp/auth_callback`, and Claude Code uses loopback redirects on any port.

## Google APIs

- **Choice:** `googleapis` 191.0.0 for all three APIs (Search Console v1, Analytics Data v1beta, Analytics Admin), with `google-auth-library` for OAuth refresh tokens and service accounts.
- **Considered:** `@google-analytics/data` and `@google-analytics/admin` (gRPC clients, heavier and a second auth stack).
- **Why:** One library, REST only, one credential object per connection (FR-GOOG-01, FR-GOOG-03).
- **Landmines:** The Google OAuth app must be published to Production. In Testing, refresh tokens expire after 7 days (FR-GOOG-05). Unverified apps with these scopes are capped at 100 users for life, which only admins count toward ([Google](https://support.google.com/cloud/answer/15549945)). GA4 annotations live in the Admin API's alpha version and may change. Discover has no query dimension; Google News to be checked in M1.

## Background jobs

- **Choice:** Payload's jobs queue on Postgres. Tasks and resumable workflows for backfill and nightly sync, `schedule` cron for the nightly run, and a dedicated worker container running `pnpm payload jobs:run --cron`.
- **Considered:** BullMQ with Redis (another service to run). n8n (already on the VPS, but sync logic would live outside the repo).
- **Why:** Workflows resume from the failed task (FR-SYNC-06), jobs are claimed safely by one runner, and no extra service is needed (NFR-09).
- **Landmines:** Don't run `autoRun` in the app and the bin runner on the same queue: it queues duplicates ([Payload schedules](https://payloadcms.com/docs/jobs-queue/schedules)). Workflow retries default to 0; set them per task.

## Quota and rate control

- **Choice:** A per-property limiter in Postgres: GA4 token use read from each response's quota fields and summed per day, GSC calls counted per minute. Sync stops at 50% of the GA4 daily budget (NFR-08). Live questions run outside the sync queue and take priority.
- **Considered:** An in-memory limiter (lost on restart, and the app and worker are separate processes).
- **Why:** FR-SYNC-05, NFR-08.

## Secrets and encryption

- **Choice:** AES-256-GCM with Node's built-in `crypto`, key from `ALMANAC_ENCRYPTION_KEY`, for Google refresh tokens and service account keys. MCP tokens hashed with SHA-256. Payload hashes passwords itself.
- **Considered:** A secrets manager (too much for a self-hosted tool).
- **Why:** NFR-02.

## Hosting and deployment

- **Choice:** Docker Compose per install: `app`, `worker` and `postgres`. Caddy on the host proxies the install's domain to `app`. The README ships a sample Caddyfile and Compose file. Each instance (personal, dsrpt) is its own Compose project with its own `.env`, database and Google OAuth client.
- **Considered:** Vercel (serverless can't run the worker, and client data would leave the VPS).
- **Why:** NFR-03, NFR-09. Caddy is already on Safi's VPS.
- **Landmines:** Caddy must not buffer `/mcp` responses and needs a read timeout of at least 240 seconds, Claude's limit for one tool call. Forward `Host` and `X-Forwarded-Proto` so OAuth metadata URLs come out right.

## Logging

- **Choice:** Payload's built-in pino logger, JSON to stdout, read with `docker compose logs`. The audit log is a Payload collection (FR-AUDIT-01).
- **Considered:** A hosted log service (not needed at this size).
- **Why:** Simple to self-host.

## Testing

- **Choice:** Vitest 4 (already in the scaffold) for unit and integration tests against a real Postgres in Docker. Playwright 1.63 for the admin flows and sign-in page. MCP tests use the SDK client to walk the OAuth flow and call every tool as an admin, an assigned user and an unassigned user.
- **Considered:** Mocking Postgres (would hide the upsert and index behaviour that matters most).
- **Why:** The access test for every tool is a Must (FR-MCP-03, NFR-02). Google calls are mocked with recorded responses in tests; live checks against Google run by hand at milestone ends.

## CI

- **Choice:** GitHub Actions: lint, typecheck, Vitest with a Postgres service, on every push.
- **Why:** NFR-09. Playwright runs locally and before releases.

## Package manager

- **Choice:** pnpm. Remove `bun.lock`.
- **Why:** Payload's template and Dockerfile assume pnpm.

## Layers that don't apply

Email: none in v1 (Stage 3 out of scope). Payments: none. File storage: none (the scaffold's `Media` collection is removed). Search: Payload list search is enough. Product analytics: none.

## Reused from existing work

- `mcp-gsc` (`~/Documents/Safi/MCP/mcp-gsc/gsc_server.py`): tool list, argument shapes, and Search Console request building, ported to TypeScript.
- Google's `analytics-mcp`: GA4 tool shapes.
- Payload blank template (`dashboard/`), with the Payload Claude skill in `dashboard/.claude/skills/payload/`.
- Payload-Atelier: Safi's recent Payload 3 and Next 16 setup and test layout.

## Cost

- Runs on the existing VPS: no new hosting cost. Google APIs are free within quota.
- Storage, estimated: GSC query-with-page rows dominate. At 50 properties averaging 2,000 such rows a day each, that's about 36 million rows a year, around 6 GB in Postgres with indexes. Check VPS disk before enabling large sites, and watch it from the property page.

## Licensing

MIT for Almanac. Dependencies: Payload, Next, React, `@modelcontextprotocol/server` (MIT), `mcp-handler`, `googleapis` (Apache-2.0). Apache-2.0 dependencies are fine inside an MIT project. Recheck with a licence scan before the repo goes public.

## Top technical risks

1. **MCP OAuth with both Claude and ChatGPT** : two clients, two registration styles, a hand-written OAuth server. Spike M0-A: minimal OAuth server plus one `whoami` tool, connected from Claude web, Claude iOS, Claude Code and ChatGPT.
2. **GSC backfill volume** : six search types, five breakdowns and 16 months per property, with heavier quotas for page and query groupings. Spike M0-B: backfill one real property (abdulkadersafi.com) using multi-day requests with the `date` dimension, and time it. Fallback: query-with-page for web search only.
3. **Bulk writes through Payload** : millions of metric rows. Spike M0-C: upsert 1 million rows into a Payload-defined collection table through `payload.db.drizzle`, measure time, then query a 28-day range under 1 second (NFR-01).
4. **`mcp-handler` 2.x with Next 16** : both are recent. Covered by M0-A.
5. **Payload 4 upgrade** : breaking changes later. Pin versions, upgrade as a separate task once 4.0 is stable.

---

### Open questions

None.

### Assumptions confirmed

1. **Backend : RESOLVED.** Payload, for login and database tables, plus full admin access.
2. **Database : RESOLVED.** Postgres instead of MongoDB.
3. **MCP OAuth : RESOLVED.** Own OAuth server on Payload users, supporting both dynamic registration and client ID metadata documents.
4. **Reverse proxy : RESOLVED.** Caddy.
5. **Domain : RESOLVED.** Set per install through env vars. Personal and dsrpt instances planned, domains chosen at deploy time.
6. **Package manager : RESOLVED.** pnpm.
7. **Node : RESOLVED.** Node 26 LTS, the latest LTS line, which Payload 3.97 supports.
8. **Repo layout : RESOLVED.** The app stays in `dashboard/`. Docs stay in `docs/` at the repo root.
