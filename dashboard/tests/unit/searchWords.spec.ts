import { expect, it } from 'vitest'

import { place, shortUrl, time } from '@/app/(dashboard)/admin/(shell)/[source]/[id]/words'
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

it('writes seconds the way people say them', () => {
  expect([12.4, 245, 12_000, 59.6].map(time)).toEqual(['12s', '4m 5s', '3h 20m', '1m 0s'])
})

it('never rounds a small average down to nothing', () => {
  expect([0, 0.036, 0.107, 878.31].map(place)).toEqual(['0', 'under 0.1', '0.1', '878.3'])
})
