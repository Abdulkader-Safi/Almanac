# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Almanac is a self-hosted MCP server giving AI assistants read-only access to Google Search Console, GA4 and Umami, scoped per user, with every answer from Google kept in Postgres.

## Where to start

- `docs/spec/06-build-spec.md` is the source of truth. Build milestone by milestone, in order (section 8), and follow section 13. Full field tables and endpoint details are in `docs/spec/05-tech-requirements.md`.
- `PROGRESS.md` (created in M0) records milestone status, decisions, and deviations from the spec.
- Read `dashboard/.claude/skills/payload/SKILL.md` before writing Payload code.
- If a spec decision turns out wrong, stop and explain before changing anything. Don't swap a stack choice silently, and don't build anything listed in section 11.

## Task board

Tasks are markdown cards in `docs/Almanac-Todo/`, one subfolder per milestone, in the format of the `md-kanban` skill. Keep each card's status current, one task at a time:

- Set `status: "in-progress"` before starting a task.
- Set `status: "done"` when it is finished and its "Done when" checks pass.
- Set `status: "review"` only when the task needs Safi (an account, a device, a decision). Say in the card exactly what is needed.

Refresh `modified` on every edit, and tick the card's checkboxes as you go. Work that turns up along the way gets its own card.

## Commands

The app is in `dashboard/`. Run everything from there, with pnpm only.

```sh
docker run -d --name almanac-dev-pg -e POSTGRES_USER=almanac -e POSTGRES_PASSWORD=almanac -e POSTGRES_DB=almanac -p 127.0.0.1:5440:5432 postgres:17
pnpm install
pnpm payload migrate        # the app never pushes the schema by itself
pnpm dev                    # http://localhost:3000, admin at /admin
pnpm build
pnpm lint
pnpm exec tsc --noEmit      # typecheck
pnpm test                   # Vitest on real Postgres; wipes the databases named like the one in DATABASE_URL plus "_test" and "_test_1" to "_test_4"
pnpm test:e2e               # Playwright on a fresh production build, port 3100, own database ("_e2e_test"), safe next to pnpm dev
pnpm exec vitest run tests/int/users.int.spec.ts -t "keeps users out"   # one test
pnpm generate:types         # after changing a collection
pnpm payload migrate:create # after any schema change; commit the result
docker compose up -d --build   # the real thing: app, worker, postgres
```

## Design

The dashboard at `/admin` is our own set of pages in shadcn/ui on top of Payload's auth and data, not Payload's stock admin. Screens come from Figma; each card lists its node IDs. Page content is at most 1600px wide, not counting the sidebar. Use the theme variables, never a raw colour. Every admin page and server action starts with `requireAdmin()`; the layout alone is not a guard. Users also sign in, for their own properties and password only: those pages start with `requireUser()` and look up properties through `canSee()`. `adminApi` closes `/api` to users. Compare Payload errors by `error.name`, because `instanceof` fails in the production build. Wording follows the brand page: "property" not "website", "AI app" not "client", "Reconnect" not "Re-authenticate".

## Architecture

One image runs as two containers: `app` (Next.js and Payload: `/admin`, `/mcp`, `/oauth/*`, `/.well-known/*`, `/api/google/*`) and `worker` (Payload jobs: backfill, nightly sync, connection checks, cleanup). Postgres is the only source of truth.

A tool call goes `/mcp` -> `resolveScope` -> tool -> Data Planner -> Postgres, with Google called through the quota limiter only for dates that are missing or stale. Sync jobs use the same planner at lower priority.

Rules that hold everywhere:

- Every tool calls `resolveScope(token)` first. It re-reads the user row on every call, with no cache, so disabling a user or unassigning a property bites on the next call. Unknown and unassigned properties return the same message ("This property isn't available to you") and make no Google call.
- Only the Data Planner fetches GSC and GA4 metrics.
- A date more than 7 days old, in the source's reporting time zone (Pacific for GSC, the property's own for GA4), is final and is fetched once ever unless an admin re-syncs. Realtime is never saved.
- Totals come from the `total` dataset, never from summing breakdown rows: GSC hides anonymised queries, so the sum is too low. CTR is clicks over impressions, position is impression-weighted.
- GA4 active users, total users, sessions and engaged sessions over a range are never summed from daily rows: a visit past midnight counts on both days. They come from a saved report for that exact range.
- An absent text dimension is `''`, never NULL, so the unique upsert keys work.
- `coverage` gets a row for every fetched date, even an empty one. That is how "no data" differs from "not fetched".
- Umami is read live and never saved, always through `lib/umami/reports.ts`. An admin can connect several servers. Its visitors are unique over the range asked, so they are never summed from rows.
- Google logins and Umami keys are encrypted and never returned by any API. MCP tokens are stored hashed. Neither goes into logs or `audit-log`.
- Domains, Google clients and schedules come from env vars. No install-specific value goes in code.
