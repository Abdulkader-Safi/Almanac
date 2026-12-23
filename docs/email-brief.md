# Email design brief

Almanac is a self-hosted app that lets AI apps (Claude, ChatGPT) read Google Search Console and Google Analytics data. Design 6 emails for it, as finished HTML files. A developer fills in the placeholders and sends them over SMTP.

## The emails

| File | Goes to | Sent when |
| --- | --- | --- |
| `reset-password.html` | The person who asked | Someone uses "Forgot password?" |
| `password-changed.html` | The account's owner | Their password was changed |
| `connection-lost.html` | Every admin | Google ended a login, so its properties stopped updating |
| `sync-failed.html` | Every admin | A sync gave up after its retries. One email covers all the properties that failed |
| `requests-failed.html` | Every admin | Questions from AI apps failed. One email an hour at most |
| `test-email.html` | The admin who pressed the button | An admin tests the mail settings |

### 1. Reset password

- Subject: `Reset your Almanac password`
- Content: greeting with the name, one sentence saying someone asked for a new password, the button, the same link as plain text, when the link stops working, and "If you didn't ask for this, ignore this email. Your password stays the same."
- Button: `Choose a new password`
- Placeholders: `{{name}}`, `{{email}}`, `{{resetUrl}}`, `{{expiresIn}}` (`1 hour`)

### 2. Password changed

- Subject: `Your Almanac password was changed`
- Content: which account, when, and what to do if it wasn't them: reset the password now and tell their admin.
- Button: `Reset password`
- Placeholders: `{{name}}`, `{{email}}`, `{{changedAt}}` (`23 Dec 2026, 10:42`), `{{resetPageUrl}}`

### 3. Google connection lost

- Subject: `Reconnect {{googleEmail}} to Almanac`
- Content: which Google account, why, when it last worked, how many properties stopped updating, and that saved history still answers questions.
- Button: `Reconnect`
- Placeholders: `{{googleEmail}}`, `{{reason}}` (`Google ended this login.`), `{{lastWorkedAt}}`, `{{stoppedCount}}` (`12`), `{{propertyCount}}` (`12 properties`), `{{connectionUrl}}`

### 4. Sync failed

- Subject: `Sync failed for {{summary}}` (`shop.example`, or `3 properties`)
- Content: one sentence with the count, then a list. Each row has the property, its source, which sync it was, the reason and when it last synced. Then a line saying saved history still answers questions.
- Button: `Open Almanac`
- Placeholders: `{{summary}}`, `{{whatNext}}` (who tries again), `{{overviewUrl}}`
- In each row: `{{property}}`, `{{source}}` (`Search Console` or `Analytics`), `{{kind}}` (`Nightly sync`, `First backfill` or `Re-sync`), `{{kindNote}}` (empty for a nightly sync, else `First backfill. ` or `Re-sync. `), `{{reason}}`, `{{lastSyncAt}}`, `{{propertyUrl}}`

Real reasons, to test the layout with short and long text:

- `The Search Console API didn't answer. Try again in a few minutes.`
- `Google refused access to the Google Analytics API.`
- `Google doesn't allow reports about this property through its API. That is how it treats its demo properties.`

### 5. Requests failed

- Subject: `{{count}} failed in Almanac` (`1 request`, or `14 requests`)
- Content: the period, then a list. The same failure repeated is one row with a count. Each row has the reason first, then who asked, from which AI app, about which property, with which tool, and when it last happened. At most 10 rows, then "and 4 more in the audit log".
- Button: `Open the audit log`
- Placeholders: `{{count}}`, `{{period}}` (`between 09:00 and 10:00`), `{{moreCount}}`, `{{auditLogUrl}}`
- In each row: `{{reason}}`, `{{userEmail}}`, `{{appName}}` (`Claude`), `{{property}}`, `{{tool}}` (`gsc_search_analytics`), `{{times}}` (`6 times`), `{{lastAt}}`

### 6. Test email

- Subject: `Almanac can send email`
- Content: one sentence saying the mail settings work, and which alerts will arrive at this address.
- No button
- Placeholders: `{{email}}`, `{{sentAt}}`

## Every email has

- The logo and the name `almanac` in lowercase at the top
- A hidden preview line for the inbox, different from the subject
- A footer: `Sent by Almanac at {{host}}` (`almanac.example.com`). The three alerts add `You get this because you are an admin.`

## Design

Three layouts cover all six: a message with a button (1, 2 and 6), a single alert (3) and an alert with a list (4 and 5).

| Colour | Light | Dark |
| --- | --- | --- |
| Page background | `#ebefee` | `#0b1413` |
| Card | `#ffffff` | `#13201f` |
| Text | `#10201f` | `#e8efed` |
| Quieter text | `#546462` | `#a0b2af` |
| Lines | `#d0d9d7` | `#2a3a38` |
| Button | `#0f4c5c`, white text | `#7cc4d2`, `#06232b` text |
| Problem | `#af241c` on `#fbe4e1` | `#f28b82` on `#3a1815` |
| Warning | `#875000` on `#fbebcf` | `#f0b65a` on `#35270d` |

- Font: Libre Franklin, then Arial and sans-serif. Many mail apps ignore web fonts, so it has to look right in Arial.
- Corners: 10px on the card, 6px on the button.
- Red or amber marks the problem only. The button stays teal.

## Wording

- Plain, short sentences. Say what happened, then what to do.
- "property", not "website". "AI app", not "client". "Reconnect", not "re-authenticate".
- Straight quotes, sentence case, no em dashes, no exclamation marks.

## Technical rules

- One complete HTML file per email, with table layout and inline CSS. A `<style>` block may hold only the phone and dark mode rules.
- At most 600px wide, and readable at 320px.
- No JavaScript, forms, SVG, background images or outside files. The logo is the only image: `<img src="{{logoUrl}}" width="32" height="32" alt="Almanac">`. The app hosts it as a PNG. On a dark background use `{{logoReversedUrl}}`, 35 by 32. Link the logo to `{{homeUrl}}`.
- The email must make sense with images turned off.
- Text contrast of at least 4.5 to 1 in light and dark.
- Keep placeholders exactly as written here, in double braces.
- In emails 4 and 5, put `<!-- row:start -->` and `<!-- row:end -->` around one sample row. The app repeats what is between them.
- In email 5, put `<!-- more:start -->` and `<!-- more:end -->` around the "and {{moreCount}} more" line. The app removes it when it isn't needed.
- For every email, also a plain text version with the same name ending in `.txt`, with the same placeholders and row marks.
- The subject goes in `<title>`.

## Hand back

12 files in one folder: 6 `.html` and 6 `.txt`. Use made-up names such as `shop.example` in any preview, because the project is public.
