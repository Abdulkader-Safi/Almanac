import { gzipSync } from 'node:zlib'
import { beforeEach, expect, it, vi } from 'vitest'

import { fetchPublic, StatusError } from '@/lib/oauth/fetchPublic'
import { pagesOf, readSitemap } from '@/lib/sitemap'

vi.mock('@/lib/oauth/fetchPublic', async (original) => ({
  ...(await original<object>()),
  fetchPublic: vi.fn(),
}))
let files: Record<string, string | Buffer | Error>
beforeEach(() => {
  vi.mocked(fetchPublic).mockImplementation(async (address) => {
    const file = files[address] ?? new StatusError(404)
    if (file instanceof Error) throw file
    return Buffer.from(file)
  })
})
const site = 'https://cedar.example'
const list = (...urls: string[]) => `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join('')}</urlset>` // prettier-ignore
const read = (...sitemaps: string[]) => pagesOf(sitemaps, AbortSignal.timeout(1_000))

it('reads addresses the way sites write them', () => {
  const xml = `<urlset xmlns:image="x"><url>
    <loc>
      ${site}/a?b=1&amp;c=2&#038;d=3
    </loc>
    <image:image><image:loc>${site}/a.png</image:loc></image:image></url>
    <url><loc><![CDATA[${site}/b]]></loc></url></urlset>`
  expect(readSitemap(xml)).toEqual({
    isIndex: false,
    urls: [`${site}/a?b=1&c=2&d=3`, `${site}/b`],
  })
})

it('stays fast on a broken file', () => {
  const started = performance.now()
  readSitemap('<loc>'.repeat(500_000))
  expect(performance.now() - started).toBeLessThan(2_000)
})

it('follows an index, a redirect and a zipped file, and gives each page once', async () => {
  files = {
    [`${site}/index.xml`]: `<sitemapindex><sitemap><loc>${site}/1.xml</loc></sitemap><sitemap><loc>${site}/2.xml.gz</loc></sitemap><sitemap><loc>${site}/gone.xml</loc></sitemap><sitemap><loc>${site}/index.xml</loc></sitemap></sitemapindex>`,
    [`${site}/1.xml`]: new StatusError(301, '/one.xml'),
    [`${site}/one.xml`]: list(`${site}/a`, `${site}/b`, 'nonsense'),
    [`${site}/2.xml.gz`]: gzipSync(list(`${site}/b`, `${site}/c`)),
  }
  expect(await read('http://cedar.example/index.xml')).toEqual({
    pages: [`${site}/a`, `${site}/b`, `${site}/c`],
    failed: [{ sitemap: `${site}/gone.xml`, error: 'Status 404' }],
    cut: false,
  })
})

it('stops following a redirect that goes round in circles', async () => {
  files = { [`${site}/x.xml`]: new StatusError(302, '/x.xml') }
  expect((await read(`${site}/x.xml`)).failed).toHaveLength(1)
  expect(vi.mocked(fetchPublic).mock.calls.length).toBeLessThan(20)
})

it('reads 50 files of a huge index, quickly, and says that there is more', async () => {
  const many = Array.from({ length: 200_000 }, (_, i) => `<loc>${site}/${i}.xml</loc>`)
  files = { [`${site}/index.xml`]: `<sitemapindex>${many.join('')}</sitemapindex>` }
  vi.mocked(fetchPublic).mockClear()
  const started = performance.now()
  expect((await read(`${site}/index.xml`)).cut).toBe(true)
  expect(performance.now() - started).toBeLessThan(2_000)
  expect(fetchPublic).toHaveBeenCalledTimes(50)
})

it('stops at 50,000 pages, and says that there are more', async () => {
  files = { [`${site}/big.xml`]: list(...Array.from({ length: 60_000 }, (_, i) => `${site}/${i}`)) }
  const { pages, cut } = await read(`${site}/big.xml`)
  expect([pages.length, cut]).toEqual([50_000, true])
})
