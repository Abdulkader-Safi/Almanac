/**
 * Data dates are plain "YYYY-MM-DD" strings in the time zone the source reports in: Pacific for
 * Search Console, the property's own for GA4. They sort and compare as text.
 */
export const GSC_TIME_ZONE = 'America/Los_Angeles'

/** A number from the environment. */
export const setting = (name: string, fallback: number) => {
  const value = Number(process.env[name])
  return value > 0 ? value : fallback
}

/** The date it is in `timeZone` at `at`. */
export const dateIn = (timeZone: string, at = new Date()) =>
  at.toLocaleDateString('sv-SE', { timeZone })

// Counted in UTC, where every day has 24 hours, so a clock change never skips or repeats a date.
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`)
const DAY = 86_400_000

export const addDays = (date: string, days: number) =>
  new Date(utc(date) + days * DAY).toISOString().slice(0, 10)

/** The moment a date starts in `timeZone`, in milliseconds. */
export function midnight(date: string, timeZone: string) {
  const ahead = (at: number) =>
    Date.parse(`${new Date(at).toLocaleString('sv-SE', { timeZone }).replace(' ', 'T')}Z`) - at
  // Looked up twice, because the clock can change between midnight there and midnight in UTC.
  return utc(date) - ahead(utc(date) - ahead(utc(date)))
}

export const daysBetween = (from: string, to: string) => (utc(to) - utc(from)) / DAY

/** The same day of the month, `months` earlier, or that month's last day when it has no such day. */
export function monthsBefore(date: string, months: number) {
  const [y, m, d] = date.split('-').map(Number)
  const lastOfMonth = new Date(Date.UTC(y, m - months, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastOfMonth))).toISOString().slice(0, 10)
}

/** The first date Search Console still has: it keeps 16 months. */
export const oldestGscDate = (today: string) => monthsBefore(today, 16)
/** Google Analytics 4 started in this month. */
export const OLDEST_GA4_DATE = '2019-08-01'

/** The whole calendar month before the one `date` is in. */
export function lastMonth(date: string) {
  const to = addDays(`${date.slice(0, 7)}-01`, -1)
  return { from: `${to.slice(0, 7)}-01`, to }
}

/** Every date from `from` to `to`, both included. Empty when `from` is later. */
export const datesFrom = (from: string, to: string) =>
  Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i))

/** Reads "2026-12-01", "today", "yesterday" or "28daysAgo". Null when it is none of them. */
export function resolveDate(text: string, timeZone: string, now = new Date()) {
  const today = dateIn(timeZone, now)
  if (text === 'today') return today
  if (text === 'yesterday') return addDays(today, -1)
  const ago = /^(\d{1,5})daysAgo$/.exec(text)
  if (ago) return addDays(today, -Number(ago[1]))
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(utc(text))) return null
  return addDays(text, 0) === text ? text : null // 2026-02-30 would roll over to March
}

/** Google has finished counting a date once it is more than 7 days old. */
export const isFinal = (date: string, timeZone: string, at = new Date()) =>
  daysBetween(date, dateIn(timeZone, at)) > setting('ALMANAC_FINAL_AFTER_DAYS', 7)

/** How long, in milliseconds, a saved copy of recent numbers is good for. */
export const recentFor = () => setting('ALMANAC_RECENT_TTL_MINUTES', 60) * 60_000

/**
 * Whether a saved date still answers questions. A copy fetched after the date was final is good for
 * ever. One fetched earlier may be missing late clicks, so it lasts an hour while the date is recent,
 * and is fetched one last time once the date is final.
 */
export function isFresh(date: string, fetchedAt: Date, timeZone: string, now = new Date()) {
  if (isFinal(date, timeZone, fetchedAt)) return true
  if (isFinal(date, timeZone, now)) return false
  return now.getTime() - fetchedAt.getTime() < recentFor()
}
