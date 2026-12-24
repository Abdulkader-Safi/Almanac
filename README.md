# Almanac

Almanac is a self-hosted MCP server that lets AI assistants read your Google Search Console, Google Analytics 4 and self-hosted Umami data. It works with Claude, ChatGPT and Claude Code.

You connect your Google accounts once, in a dashboard. Then you create a login for each person and pick which properties they can see. They paste one URL into their AI app, sign in with the email and password you gave them, and ask questions. Someone assigned one property can query that property and nothing else.

Almanac saves every answer from Google in Postgres. Search Console drops data after 16 months; Almanac keeps it. Dates more than 7 days old are fetched from Google once, and newer dates refresh when the saved copy is over an hour old.

It never writes to Google.

## Status

Everything in the first version is built and tested on real Google accounts. It hasn't run on a public server yet, so expect rough edges. The plan is in [docs/spec](docs/spec), starting with the [build spec](docs/spec/06-build-spec.md), and the task board is in [docs/Almanac-Todo](docs/Almanac-Todo).

## What you can ask

- "Which pages lost the most clicks last month compared with the month before?"
- "What queries bring people to /pricing?"
- "Is this URL indexed, and when did Google last crawl it?"
- "Show me sessions by channel for the last 28 days."
- "Who is on the shop right now, and which pages are they reading?"

Behind those are 21 tools: eleven for Search Console, five for Analytics, four for Umami, and `list_my_properties`, which tells the assistant what the signed-in person can reach.

## How it runs

Each agency runs its own install with Docker Compose: the app, a background worker, and Postgres, behind a reverse proxy that handles HTTPS. The app is Next.js and Payload, and lives in [dashboard](dashboard). The worker backfills history and syncs every night at 03:00 Kuwait time by default.

Google refresh tokens and Umami API keys are encrypted in the database with AES-256-GCM. MCP tokens are stored as hashes. Every tool call goes into an audit log that admins can read and nobody can edit.

## Self-hosting

You need a server with Docker and Compose, a domain name that points at it, and a Google account. The examples use `almanac.example.com`. Put your own domain in its place everywhere.

### 1. Create a Google Cloud project

Almanac signs in to Google with your own Google Cloud project. The APIs it uses are free.

1. Create a project at [console.cloud.google.com](https://console.cloud.google.com).
2. Under "APIs & Services", open the library and enable these APIs: Google Search Console API, Google Analytics Data API and Google Analytics Admin API.
3. Open "Google Auth Platform" and fill in the app name and your email. Choose "External" as the audience, unless everyone who will connect an account is in your own Google Workspace.
4. Under "Data access", add the scopes `https://www.googleapis.com/auth/webmasters.readonly` and `https://www.googleapis.com/auth/analytics.readonly`. Both are read-only.
5. Under "Clients", create an OAuth client of type "Web application" with this redirect URI: `https://almanac.example.com/api/google/callback`. Copy the client ID and the secret now.
6. Under "Audience", press "Publish app" so the status says "In production". Leave it in "Testing" and Google ends every login after 7 days.

You don't have to send the app to Google for review. Without a review, whoever connects an account sees a warning first ("Google hasn't verified this app") and continues through "Advanced". Google also stops an unreviewed app at 100 users, counted over the project's whole life. Only the people who connect a Google account to Almanac count. The people who ask questions sign in to Almanac itself, so they never do.

### 2. Fill in the settings

```sh
git clone https://github.com/Abdulkader-Safi/Almanac.git
cd Almanac/dashboard
cp .env.example .env
```

Open `.env` and fill in the required part:

- `PAYLOAD_SECRET`: the output of `openssl rand -base64 32`
- `ALMANAC_PUBLIC_URL`: `https://almanac.example.com`
- `ALMANAC_ENCRYPTION_KEY`: the output of a second `openssl rand -base64 32`. It locks the Google logins in the database. Keep a copy somewhere safe: without it, every Google account has to be connected again.
- `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`: from step 1
- `POSTGRES_PASSWORD`: the output of `openssl rand -hex 24`. Use letters and digits only, because it becomes part of an address.
- `ALMANAC_ADMIN_EMAIL` and `ALMANAC_ADMIN_PASSWORD`: your own login. Leave them empty and the first person to open `/admin` creates the admin account.

Does the server run other apps? Set `ALMANAC_PORT` to a free port. Postgres has no port on the host, so it never clashes with another one. To run two installs on one server, give each its own folder, `ALMANAC_PORT` and `COMPOSE_PROJECT_NAME`.

### 3. Start it

```sh
docker compose up -d --build
docker compose ps
```

The first build takes a few minutes. After that `app` and `postgres` say "healthy", and `worker` is running.

### 4. Put HTTPS in front

AI apps only connect over HTTPS. With [Caddy](https://caddyserver.com) on the same server, add this to the Caddyfile and reload it. Caddy gets the certificate by itself.

```caddyfile
almanac.example.com {
	reverse_proxy 127.0.0.1:3000 {
		# Send every part of an answer at once.
		flush_interval -1
		transport http {
			# Claude waits up to 240 seconds for one tool call.
			read_timeout 240s
		}
	}
}
```

Change `3000` if you set `ALMANAC_PORT`. Another reverse proxy works too, as long as it doesn't buffer `/mcp`, waits 240 seconds, and passes on `Host`, `X-Forwarded-Proto` and `X-Forwarded-For`. Almanac counts failed sign-ins per address and takes the last one in `X-Forwarded-For`.

### 5. Connect Google and add people

1. Open `https://almanac.example.com/admin` and sign in.
2. Under "Connect accounts", press "Connect account" and choose Google. Tick both boxes on Google's page. An Umami server is connected in the same place, with its link and an API key from Umami's settings.
3. Turn on the properties you want. The worker starts saving their history, up to 16 months back.
4. Under "Users", create a login for each person and pick their properties.
5. Give them the address `https://almanac.example.com/mcp`. In Claude or ChatGPT they add it as a custom connector and sign in with the login you made. In Claude Code: `claude mcp add --transport http almanac https://almanac.example.com/mcp`, then `/mcp` to sign in.

The same login opens `https://almanac.example.com/admin`, where people see the saved numbers of their own properties and change their password.

A Google service account works in place of step 2. Create one in the same Google Cloud project, make a JSON key for it, and give its email address access in Search Console and Analytics (Viewer is enough). Then upload the key under "Connect accounts".

### 6. Turn on email (optional)

With mail settings, Almanac emails a link to people who forgot their password. It also tells every admin when a Google connection is lost, a sync fails or a question fails. Without them it sends nothing, and an admin sets new passwords by hand.

For Gmail, turn on 2-Step Verification, make an [app password](https://myaccount.google.com/apppasswords) and fill in `.env`:

```sh
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=you@gmail.com
SMTP_PASSWORD=   # the app password, without its spaces
```

Run `docker compose up -d`, then open the menu with your name at the bottom left of the dashboard and choose "Send test email".

The emails are plain files in `dashboard/src/emails`. During development, `pnpm emails you@example.com` sends one of each with made-up content.

### 7. Install it on a phone (optional)

The dashboard is also an app. It needs the HTTPS address from step 4.

- iPhone: open the dashboard in Safari, tap Share, then "Add to Home Screen".
- Android or a computer: open it in Chrome and choose "Install app" in the menu with your name.

Then open the menu and press "Turn on notifications". Each device has its own switch, and a first notification shows that it works. Admins hear about the same three things as by email: a lost Google connection, failed syncs and failed questions. This works without email, and there is nothing to add to `.env`. Notifications travel through the push service of the browser (Google, Apple, Mozilla or Microsoft), encrypted so that only the device can read them.

### Updating and backing up

To update, pull and build again. The database changes itself on start.

```sh
git pull
docker compose up -d --build
```

Back up the database and `.env` together. The history Google has already dropped exists only in this database.

```sh
docker compose exec -T postgres pg_dump -U almanac -Fc almanac > almanac.dump
```

## Development

The commands are in [CLAUDE.md](CLAUDE.md). To try the tools without Google, run `pnpm seed` on an empty, migrated development database. It makes an admin, a user and two made-up properties with 60 days of numbers.

`seed/load.ts` measures speed at size: 50 properties, 50 users and 5 years. It only runs on a database whose name ends in `_load`, and fills it first, which takes a while:

```sh
DATABASE_URL=postgres://almanac:almanac@127.0.0.1:5440/almanac_load pnpm payload migrate
DATABASE_URL=postgres://almanac:almanac@127.0.0.1:5440/almanac_load pnpm payload run seed/load.ts
```

## Licence

MIT. Built by [Safi](https://abdulkadersafi.com). Every dependency allows use in an MIT project. `pnpm licenses list --prod` prints their licences.
