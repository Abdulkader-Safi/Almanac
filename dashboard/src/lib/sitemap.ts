import { gunzipSync } from 'node:zlib'

import { fetchPublic, StatusError } from './oauth/fetchPublic'

const MAX_BYTES = 10 * 1024 * 1024
const MAX_FILES = 50
export const MAX_URLS = 50_000 // what one sitemap may hold

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (text: string) =>
  text.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(amp|lt|gt|quot|apos));/gi, (_, dec, hex, name) =>
    name ? entities[name.toLowerCase()] : String.fromCodePoint(dec ? +dec : parseInt(hex, 16)),
  )

/** The addresses in a sitemap, or in an index of sitemaps. */
export function readSitemap(xml: string) {
  // Up to the next "<" and no further, so a broken file can't make this slow.
  const urls: string[] = []
  for (const [, text] of xml.matchAll(/<loc>(?:\s*<!\[CDATA\[)?([^<]*)/g)) {
    urls.push(decode(text.replace(/\]\]>\s*$/, '').trim()))
    if (urls.length > MAX_URLS) break // one over, so that the caller can tell
  }
  return { isIndex: /<sitemapindex[\s>]/.test(xml), urls }
}

/** Follows up to three redirects, and checks each address like the first. */
async function download(address: string, signal: AbortSignal, hops = 3): Promise<string> {
  try {
    const accept = 'application/xml, text/xml, */*;q=0.5'
    const secure = address.replace(/^http:/, 'https:')
    const file = await fetchPublic(secure, { accept, maxBytes: MAX_BYTES, signal })
    const zipped = file[0] === 0x1f && file[1] === 0x8b
    return (zipped ? gunzipSync(file, { maxOutputLength: MAX_BYTES }) : file).toString('utf8')
  } catch (error) {
    if (!(error instanceof StatusError) || !error.location || !hops) throw error
    return download(new URL(error.location, address).href, signal, hops - 1)
  }
}

/** Every page in these sitemaps, each once, also through an index. `failed` are files that didn't open. */
export async function pagesOf(sitemaps: string[], signal: AbortSignal) {
  const files = new Set(sitemaps)
  const pages = new Set<string>()
  const failed: { sitemap: string; error: string }[] = []
  let read = 0
  // The set grows while it is read: an index adds its sitemaps at the end, to one over the limit.
  for (const file of files) {
    if (read === MAX_FILES || pages.size >= MAX_URLS) break
    read++
    try {
      const { isIndex, urls } = readSitemap(await download(file, signal))
      for (const url of urls) {
        if (!URL.canParse(url)) continue
        if (!isIndex) pages.add(url)
        else if (files.size <= MAX_FILES) files.add(url)
      }
    } catch (error) {
      failed.push({ sitemap: file, error: error instanceof Error ? error.message : 'unknown' })
    }
  }
  return {
    pages: [...pages].slice(0, MAX_URLS),
    failed,
    cut: read < files.size || pages.size > MAX_URLS,
  }
}
