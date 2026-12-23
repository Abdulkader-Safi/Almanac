# Emails

Six emails, designed by Safi. Each is a pair of files in `dashboard/src/emails`: `.html`, and `.txt` for mail apps that show no HTML. `dashboard/src/lib/mail.ts` fills them in and `lib/alerts.ts` decides when the three alerts go out.

| File               | Goes to                          | Subject                               | Placeholders                                                                                                       |
| ------------------ | -------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `reset-password`   | The person who asked             | Reset your Almanac password           | `email`, `resetUrl`, `expiresIn`                                                                                   |
| `password-changed` | The account's owner              | Your Almanac password was changed     | `email`, `changedAt`, `resetPageUrl`                                                                               |
| `connection-lost`  | Every admin                      | Google connection lost: `googleEmail` | `googleEmail`, `reason`, `stoppedCount`, `propertyCount`, `connectionUrl`                                          |
| `sync-failed`      | Every admin                      | Sync failed for 2 of 20 properties    | `summary`, `whatNext`, `overviewUrl`. In a row: `property`, `reason`, `kindNote`, `lastSyncAt`, `propertyUrl`      |
| `requests-failed`  | Every admin                      | 14 requests failed in Almanac         | `count`, `period`, `moreCount`, `auditLogUrl`. In a row: `reason`, `property`, `userEmail`, `appName`, `timesNote` |
| `test-email`       | The admin who pressed the button | Almanac test email                    | `smtpHost`, `fromAddress`, `sentAt`                                                                                |

## Changing a design

- Write a placeholder in double braces, such as `{{email}}`. Every email also has `{{homeUrl}}` and `{{logoReversedUrl}}` (35 by 32, for a dark background).
- The subject is the `<title>` of the HTML file.
- `<!-- row:start -->` and `<!-- row:end -->` stand around the part that repeats. `<!-- more:start -->` and `<!-- more:end -->` stand around a line that goes away when `moreCount` is empty.
- Values are escaped in the HTML, because an AI app picks its own name.
- Dates are written in full with the time zone: "December 23, 2026 at 10:06 AM (Kuwait time)". Reasons are plain sentences, never Google's error code.
- Change the `.txt` file too. Then `pnpm emails you@example.com` sends one of each with made-up content.
