import { expect, it } from 'vitest'

import { shortUrl } from '@/app/(dashboard)/admin/(shell)/[source]/[id]/search-words'
import { ticksFor } from '@/components/ui/line-chart'
import { countryName } from '@/lib/countries'

it('makes round scales that hold the highest value', () => {
  expect(ticksFor(85)).toEqual([0, 50, 100])
  expect(ticksFor(4)).toEqual([0, 1, 2, 3, 4])
  expect(ticksFor(2203)).toEqual([0, 1000, 2000, 3000])
  expect(ticksFor(9.5, 1)).toEqual([1, 5, 10])
  for (const max of [0.01, 0.043, 1, 7, 99, 100, 12_345]) {
    const ticks = ticksFor(max)
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(max)
    expect(ticks.length).toBeLessThanOrEqual(6)
  }
})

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
