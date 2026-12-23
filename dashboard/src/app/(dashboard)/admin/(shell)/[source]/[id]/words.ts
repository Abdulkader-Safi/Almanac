/** Rows a list gets. The browser sorts them, so this is also how far sorting reaches. */
export const MOST = 1000

export const count = (n: number) => n.toLocaleString('en')
/** Long tails of digits are never shown, and thousands of them make a page slow to send. */
export const hundredths = (n: number) => Math.round(n * 100) / 100
export const percent = (n: number) =>
  `${(n * 100).toLocaleString('en', { maximumFractionDigits: 1 })}%`
export const place = (n: number) =>
  n > 0 && n < 0.05 ? 'under 0.1' : n.toLocaleString('en', { maximumFractionDigits: 1 })
/** Seconds as "3h 20m", "4m 5s" or "12s". */
export function time(seconds: number) {
  const s = Math.round(seconds)
  if (s >= 3600) return `${count(Math.floor(s / 3600))}h ${Math.floor((s % 3600) / 60)}m`
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`
}
/** By name, because the server can't hand a function to a chart. */
export const formats = { count, percent, place, time }
export type Format = keyof typeof formats

const write = (date: string, year?: boolean) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: year ? 'numeric' : undefined,
    timeZone: 'UTC',
  })
export const day = (date: string) => write(date)
/** "Oct 2025" */
export const month = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
/** "24 Nov to 21 Dec", with the year at the end when asked, and at both when they differ. */
export const dates = ({ from, to }: { from: string; to: string }, year?: boolean) =>
  `${write(from, year && from.slice(0, 4) !== to.slice(0, 4))} to ${write(to, year)}`

type Range = { from: string; to: string }
type Numbers = Record<string, number | null>
/** One day or week on the chart. Null where a number is missing, which leaves a gap. */
export type Spot = {
  label: string
  /** Shorter, for under the chart. */
  tick: string
  now: Numbers
  before: Numbers
  beforeLabel?: string
}

/** Names the days or weeks of a chart, and reads their numbers. */
export function spotsOf<T>(
  points: (Range & { now: T | null; before: (T & Range) | null })[],
  read: (numbers: T) => Numbers,
): Spot[] {
  const weekly = points[0].from !== points[0].to
  const long = points.length > 40 && weekly // so the same day and month can come up twice
  const name = (range: Range) => (weekly ? dates(range, long) : day(range.to))
  return points.map(({ now, before, ...range }) => ({
    label: name(range),
    tick: long ? month(range.from) : day(range.from),
    now: now ? read(now) : {},
    before: before ? read(before) : {},
    beforeLabel: before ? name(before) : undefined,
  }))
}

/** An address without the parts that are the same on every row: only the path, on the site's own domain. */
export function shortUrl(url: string, siteUrl?: string) {
  const bare = (address: string) => address.replace(/^(sc-domain:|https?:\/\/)(www\.)?/, '')
  const host = siteUrl && bare(siteUrl).split('/')[0]
  let short = bare(url)
  if (host && short.startsWith(`${host}/`)) short = short.slice(host.length)
  if (short === '/') return 'Home page'
  try {
    return decodeURI(short) // Arabic addresses are unreadable otherwise
  } catch {
    return short
  }
}

/** Search Console's own reasons, in plain words. Google may add others, which show without one. */
export const reasons: Record<string, string> = {
  'Crawled - currently not indexed': 'Google read the page and decided to leave it out.',
  'Discovered - currently not indexed': "Google knows the page but hasn't read it yet.",
  'URL is unknown to Google': 'Google has never seen this page.',
  "Excluded by 'noindex' tag": 'The page itself asks Google to leave it out.',
  'Blocked by robots.txt': "The site's robots.txt doesn't let Google read it.",
  'Page with redirect': 'The address sends people to another page.',
  'Not found (404)': 'The page is gone.',
  'Soft 404': 'The page loads, but looks empty or missing to Google.',
  'Server error (5xx)': 'The site gave an error when Google tried to read it.',
  'Alternate page with proper canonical tag': 'It points to another page as the main one.',
  'Duplicate without user-selected canonical':
    'It is a copy of another page, and Google chose the other one.',
  'Duplicate, Google chose different canonical than user':
    'The page names itself as the main one, but Google chose another.',
}
