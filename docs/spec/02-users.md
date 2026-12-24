# Users and usage

Status: signed off 2026-12-22

## Personas

### Primary: "Safi," the agency admin

- **Background:** Lead engineer at dsrpt, runs SEO work for clients in Australia and the GCC and his own sites (abdulkadersafi.com, binafold.com). Holds Search Console and GA4 access across two or more Google accounts.
- **What drives them:** Answers about any client's search performance from his phone, without opening four Google consoles. Wants clients served without handing out Google access.
- **Current workaround:** `mcp-gsc` on his Mac (GSC only, Mac must be on), the GSC and GA4 web consoles, and copying numbers into messages for clients.
- **Tech comfort:** High. Runs Docker on the VPS, edits env files, reads logs.
- **Relationship to client data access:** Gatekeeper. Wants every client to see exactly their own properties and nothing else, and to be able to cut access in one click.
- **Devices and environment:** Mac for the dashboard, iPhone for Claude, English.

### Secondary: "Hessa," the client marketing manager

- **Background:** Runs marketing for a dsrpt client, for example Rifai Aluminium in Kuwait. Uses Claude or ChatGPT at work. Not an SEO specialist.
- **What drives them:** Wants to know if the site is doing better this month and which pages bring people in, without waiting for dsrpt's monthly report.
- **Current workaround:** Asks dsrpt by WhatsApp or email and waits, or reads a PDF report once a month.
- **Tech comfort:** Medium. Can paste a URL into Claude's or ChatGPT's connector settings and sign in when shown how. Won't touch config files.
- **Relationship to client data access:** Doesn't care how it works. Cares that the numbers are right and match what dsrpt reports.
- **Devices and environment:** Laptop and phone, asks questions in English or Arabic.

Why secondary: Almanac is built around Safi's setup and control. Clients get value only once Safi has connected Google and assigned their properties.

### Also a user: dsrpt staff

Account managers and SEO staff at dsrpt get a normal user account with many properties assigned. Same permissions as a client, more properties.

### Not the target

- Agencies that want a white-label client portal with charts and branded reports. Almanac shows a user the saved numbers of their properties and has no branding or reports.
- People who want to change Google settings (submit sitemaps, add users) from AI. Almanac is read-only.
- Non-technical self-hosters. Setup needs Docker, a Google Cloud project and a domain.

## Roles and permissions

| Role  | Dashboard                                          | MCP                      | Google accounts                           | Users                                       | Properties                               |
| ----- | -------------------------------------------------- | ------------------------ | ----------------------------------------- | ------------------------------------------- | ---------------------------------------- |
| Admin | Full access, all collections                       | All properties           | Connect, disconnect, add service accounts | Create, edit, set password, disable, delete | Sync, enable or disable, assign to users |
| User  | Saved numbers of assigned properties, own password | Assigned properties only | None                                      | None                                        | None                                     |

Users have had the dashboard since 2026-12-24 (asked for by Safi). They change their own password there, and an admin can still set a new one.

## Jobs to be done

- When **Safi** takes on a new client, he wants to **assign their GSC and GA4 properties to a new login**, so he can **give the client AI access without sharing Google access**.
- When **Safi** is away from his desk, he wants to **ask Claude on his phone how any site is doing**, so he can **answer clients fast**.
- When **Safi** connects a second Google account, he wants to **see every property it can reach and pick which to enable**, so he can **manage all clients from one place**.
- When **Safi** ends work with a client, he wants to **disable their login in one step**, so he can **be sure they lose access immediately**.
- When **Hessa** wonders how the site did, she wants to **ask her own AI assistant**, so she can **get an answer without waiting for dsrpt**.
- When **Hessa** asks about a property that isn't hers, she wants **a clear "not available to you" answer**, so she **isn't confused and sees nothing private**.
- When **Safi** checks quota or freshness, he wants to **see when each property's history was last synced and what failed**, so he can **fix a broken Google connection before a client notices**.

## Primary user journey

Admin:

1. **Discovery:** Safi built it. Other self-hosters find it on GitHub through the README.
2. **Setup:** Deploy the Docker stack, create a Google Cloud OAuth client, set env vars, create the first admin. About 30 minutes with the docs.
3. **First use:** Sign in to the dashboard, connect a Google account, see the list of GSC and GA4 properties it can reach.
4. **Aha moment:** Asks Claude on his phone "compare binafold.com clicks this month against last month" and gets an answer, then sees the same question answered again instantly from history.
5. **Optional power-up:** Adds a second Google account or a service account, enables more properties.
6. **Finish:** Creates a user for a client, assigns their properties, sends them the MCP URL and password.
7. **Ongoing use:** Daily questions from his phone; occasional dashboard visits to add clients or check sync status.

Client user:

1. **Discovery:** dsrpt sends the MCP URL and sign-in details with short setup steps.
2. **Setup:** Adds a custom connector in Claude or ChatGPT, signs in once on Almanac's sign-in page. About 2 minutes.
3. **First use:** Asks "how did our site do last month?".
4. **Aha moment:** Gets real numbers for their own site in their own AI assistant, in their language.
5. **Optional power-up:** Asks follow-ups: top queries, pages losing clicks, traffic by country.
6. **Finish:** Uses the answer in their own work or forwards it.
7. **Ongoing use:** Returns whenever a question about the site comes up.

## Core loop

**The repeated action:** ask the AI a question -> Almanac checks the user's access -> answers from history, fetching only what's missing -> saves what it fetched.

**What pulls users back:**

- Answers come in seconds from any device, without opening Google's consoles.
- The history keeps growing, so year-on-year and long-range questions work past Google's 16-month GSC limit.

## Language and accessibility

- Dashboard and sign-in screen: English only, left to right.
- Tool results are data (numbers, URLs, queries), so the AI answers in whatever language the user asks in, Arabic included.
- Dates are ISO `YYYY-MM-DD`. Each GA4 property reports in its own time zone and currency, and results say which.
- Accessibility: Payload admin's defaults. The custom sign-in screen meets WCAG 2.2 AA (labels, contrast, keyboard use).

---

### Open questions

None.

### Assumptions confirmed

1. **Roles : RESOLVED.** Admin and user are the only roles. dsrpt staff are users with many properties assigned.
2. **Assignment : RESOLVED.** Per property: GSC properties and GA4 properties are assigned to users separately.
3. **Passwords : RESOLVED.** The admin sets the first password and sends it to the user, who can change it in the dashboard.
4. **Language : RESOLVED.** English-only dashboard and sign-in. The AI handles the user's language.
5. **Property list outside the AI : RESOLVED.** None. Users ask the AI which sites they can see, and a tool lists their assigned properties.
6. **Disabling a user : RESOLVED.** Cuts off signed-in AI sessions too. Their tokens fail on the next call.
