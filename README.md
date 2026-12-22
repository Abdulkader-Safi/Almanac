# Almanac

Almanac is a self-hosted MCP server that lets AI assistants read your Google Search Console and Google Analytics 4 data. It works with Claude, ChatGPT and Claude Code.

You connect your Google accounts once, in an admin dashboard. Then you create a login for each person and pick which properties they can see. They paste one URL into their AI app, sign in with the email and password you gave them, and ask questions. Someone assigned one property can query that property and nothing else.

Almanac saves every answer in Postgres. Search Console drops data after 16 months; Almanac keeps it. Dates more than 7 days old are fetched from Google once, and newer dates refresh when the saved copy is over an hour old.

It never writes to Google.

## Status

Early development. Nothing here is ready to install yet. The full plan is in [docs/spec](docs/spec), starting with the [build spec](docs/spec/06-build-spec.md), and the task board is in [docs/Almanac-Todo](docs/Almanac-Todo).

## What you can ask

- "Which pages lost the most clicks last month compared with the month before?"
- "What queries bring people to /pricing?"
- "Is this URL indexed, and when did Google last crawl it?"
- "Show me sessions by channel for the last 28 days."

Behind those are 16 tools: ten for Search Console, five for Analytics, and `list_my_properties`, which tells the assistant what the signed-in person can reach.

## How it runs

Each agency runs its own install with Docker Compose: the app, a background worker, and Postgres, behind a reverse proxy that handles HTTPS. The app is Next.js and Payload, and lives in [dashboard](dashboard). The worker backfills history and syncs every night at 03:00 Kuwait time by default.

Google refresh tokens are encrypted in the database with AES-256-GCM. MCP tokens are stored as hashes. Every tool call goes into an audit log that admins can read and nobody can edit.

## Self-hosting

Everything that could clash on a shared server is set in `dashboard/.env`: `ALMANAC_PORT` for the app's port and `COMPOSE_PROJECT_NAME` for the container and volume names. Postgres has no port on the host, so it never clashes with another one. To run two installs on one server, give each its own folder and its own values for both.

Set `ALMANAC_ADMIN_EMAIL` and `ALMANAC_ADMIN_PASSWORD` before the first start and Almanac creates that admin for you. If they are empty, the first person to open `/admin` creates the admin account, so do that right after installing.

The install guide, including the Google Cloud setup and a Caddy example, arrives with the first release (milestone M7 in the build spec).

## Licence

MIT. Built by [Safi](https://abdulkadersafi.com).
