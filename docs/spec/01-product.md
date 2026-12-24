# Almanac

Status: signed off 2026-12-22

## Mission

Give any AI assistant (Claude, ChatGPT, or anything else that speaks MCP) safe, read-only access to a site's Search Console and Google Analytics data, with each person seeing only the sites they are allowed to see. Every answer is saved, so the history grows over time and Google is asked only for data the server doesn't already have.

It is free and open source under MIT, published under Safi's name as a portfolio piece. dsrpt runs one install for its clients as part of SEO work. Two things follow from that:

- Nothing about Safi's or dsrpt's setup is hard-coded. Every Google account and user is set in the dashboard or in environment variables, so anyone can self-host it.
- Open source is also a trust argument for clients: they can read exactly what the server does with their Google data.

## One-liner

A self-hosted MCP server that turns your Google Search Console and GA4 access into per-client, read-only AI access, backed by a saved history instead of live API calls.

## The problem

An agency like dsrpt holds Search Console and GA4 access for many client sites, spread over several Google accounts. Today there are two ways to put that data in front of an AI assistant, and both fall short:

- **Local single-user servers.** Google's own `analytics-mcp` (free, Apache-2.0) and the community `mcp-gsc` (free, MIT, the server Safi runs today) run on one person's computer with one Google login. They only work while that computer is on, they can't be shared with a client, and every question is a live Google API call. Google publishes no Search Console MCP server at all.
- **Hosted connector platforms.** Windsor.ai's MCP covers GSC and GA4 from $19 a month for three sources and $99 for seven, billed annually, with each GA4 property or GSC site counting as a source ([Windsor GSC MCP](https://windsor.ai/google-search-console-mcp/), [Coupler review](https://blog.coupler.io/windsor-ai-pricing-overview/)). Supermetrics includes MCP with any subscription, priced by quote, roughly $39 to $199+ a month by third-party estimates ([Supermetrics MCP](https://supermetrics.com/products/supermetrics-mcp), [1ClickReport](https://www.1clickreport.com/blog/supermetrics-alternatives-2026)). Client data passes through a third party, the price grows with every client site, and neither lets an agency hand a client a login that sees only that client's site.

The shared flaw: none of them separates who holds the Google access (the agency) from who asks the questions (the agency's staff and clients). Both hit Google live, so the same question twice costs two API calls and old data isn't kept beyond what Google keeps (16 months for GSC).

The gap: an agency-owned server where the admin connects Google once, assigns sites to people, and those people ask any AI assistant about their sites, answered from a growing local history.

## The value

The "after": Safi signs in to the dashboard, connects his Google account and a second dsrpt Google account, and the server lists every GSC property and GA4 property both can see. He creates a user for a client, Rifai Aluminium, and assigns their site. The client adds the MCP URL to their own Claude or ChatGPT, signs in, and asks "how did our clicks change this month?". The server answers from history for settled days, fetches only the last few days from Google, and saves those too. If the client asks about abdulkadersafi.com, the server says that site isn't available to them.

Versus the main competitor, Windsor.ai, the user gets:

- Per-user site access: a client sees only their own sites, so the agency can give clients direct AI access without exposing other clients.
- Self-hosted and free: no per-source fee, client data stays on the agency's server.
- A saved history: repeat questions cost no Google quota, and data older than Google's 16-month window is kept.
- Any MCP client: Claude or ChatGPT over standard MCP with OAuth, not one vendor's connector.

What it deliberately is not: a reporting product for clients (users can look at the saved numbers of their own properties, and that is all the dashboard does for them), a write tool (no sitemap submission, no settings changes), or a replacement for Looker Studio. Charts and reports are left to the AI assistant.

## Product category

A self-hosted MCP server for marketing data. It competes with Windsor.ai and Supermetrics on access to GSC and GA4 data from AI assistants, and with Google's `analytics-mcp` and `mcp-gsc` on being free. Its white space is multi-user, per-site access with a saved history, run by the agency itself.

## Business model and licence

- Free. dsrpt uses it as part of client SEO work. No billing in the app.
- MIT licence, public repo under Safi's GitHub.
- Each install uses its own Google Cloud project and OAuth client. A Google OAuth app with sensitive scopes that isn't verified shows an "unverified app" warning and is capped at 100 users over its lifetime ([Google: manage app audience](https://support.google.com/cloud/answer/15549945)). Only admins connecting Google accounts count toward that cap, not MCP users, so an unverified app is fine for an agency install. This goes in the setup docs.

## Platforms

- Server: Docker on a Linux VPS (dsrpt's install on the Hostinger VPS next to Umami and Listmonk).
- Admin dashboard: desktop browser.
- MCP users: any MCP client that supports remote servers with OAuth, on any device, phone included.

## What success looks like

An internal tool: no adoption or growth targets. The repo is public under MIT, but outside users are a side effect, not a goal.

One year in, dsrpt's install serves its SEO clients, each client asks their own AI assistant about their site without asking dsrpt for numbers, and Safi uses it daily from his phone.

Signals worth checking:

- Once the history has filled (after the first full nightly sync and a few weeks of use), most MCP calls are answered from history without a Google call. No fixed percentage.
- No user ever sees a site that isn't assigned to them. Tested on every release.

## UI and product references

- `mcp-gsc` (`~/Documents/Safi/MCP/mcp-gsc/`): the 21 Search Console tools and their argument shapes. Keep the tool coverage, drop the write tools.
- Google `analytics-mcp` ([repo](https://github.com/googleanalytics/google-analytics-mcp)): GA4 tool shapes (account summaries, property details, metadata, run report, realtime, annotations).
- Payload's default admin UI: the dashboard is Payload admin plus a few custom views (connect Google account, assign sites). No custom design system.
- Notion "Analytics MCP server spec" (15 Dec 2026): the earlier single-user plan. Its quotas, caching rules and deployment notes carry over.

---

### Open questions

None.

### Assumptions confirmed

1. **Who uses it : RESOLVED.** Admin (Safi) plus users he creates, including dsrpt clients. Each user sees only the sites assigned to them.
2. **Sites : RESOLVED.** Every GSC and GA4 property the connected Google accounts can see. The admin picks which are active.
3. **History : RESOLVED.** Both a nightly sync of settled data and on-demand fetches for gaps and fresh days, all saved.
4. **Licence : RESOLVED.** Open source, MIT, under Safi's name.
5. **Google access : RESOLVED.** Both: the admin connects Google accounts by signing in through the dashboard (main path), and service accounts are supported too.
6. **Business model : RESOLVED.** Free, used by dsrpt for its clients.
7. **Dashboard role : RESOLVED.** Admins connect Google accounts, create users and assign sites. Users see the saved numbers of their own properties and change their password (changed on 2026-12-24, asked for by Safi. Before, users had no dashboard).
8. **Clarity : RESOLVED.** Not in v1. Comes back in v2.
9. **ChatGPT : RESOLVED.** Claude and ChatGPT are both tested at launch.
10. **Success targets : RESOLVED.** Internal tool, no adoption targets. The history should answer most calls once it has filled.
11. **Payload : RESOLVED.** Kept as the backend for auth, users, tables and admin access, so no hand-built auth or ORM. Recorded as a fixed constraint for Stage 04.
12. **Name : RESOLVED.** Almanac. npm `almanac-mcp` is taken by an unrelated package, so the public repo is `almanac-analytics` (free on npm and GitHub as of 2026-12-22). The app isn't published to npm, so the package name only matters if that changes.
