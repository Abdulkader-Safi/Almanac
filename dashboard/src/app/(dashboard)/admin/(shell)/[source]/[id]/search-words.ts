export const count = (n: number) => n.toLocaleString('en')
export const percent = (n: number) =>
  `${(n * 100).toLocaleString('en', { maximumFractionDigits: 1 })}%`
export const place = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 1 })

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
