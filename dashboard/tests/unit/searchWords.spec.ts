import { expect, it } from 'vitest'

import { shortUrl } from '@/app/(dashboard)/admin/(shell)/[source]/[id]/search-words'
import { countryName } from '@/lib/countries'

it("writes out Google's country codes", () => {
  expect(['kwt', 'are', 'deu', 'zzz', 'odd1'].map(countryName)).toEqual([
    'Kuwait',
    'United Arab Emirates',
    'Germany',
    'Unknown',
    'odd1',
  ])
})

it('shortens addresses to what tells them apart', () => {
  const short = (url: string) => shortUrl(url, 'sc-domain:cedar.example')
  expect(short('https://www.cedar.example/menu')).toBe('/menu')
  expect(short('https://cedar.example/')).toBe('Home page')
  expect(short('https://shop.cedar.example/a')).toBe('shop.cedar.example/a')
  expect(short('https://cedar.example/%D9%82')).toBe('/\u0642')
  expect(short('https://cedar.example/%')).toBe('/%')
})
