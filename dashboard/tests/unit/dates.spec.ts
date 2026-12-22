import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  addDays,
  dateIn,
  datesFrom,
  daysBetween,
  GSC_TIME_ZONE as PACIFIC,
  isFinal,
  isFresh,
  resolveDate,
} from '@/lib/dates'

const KUWAIT = 'Asia/Kuwait'
const at = (iso: string) => new Date(iso)
afterEach(() => vi.unstubAllEnvs())

describe('today', () => {
  it('differs between Kuwait and Pacific for most of the day', () => {
    const kuwaitMidnight = at('2026-12-21T21:00:00Z')
    expect(dateIn(KUWAIT, kuwaitMidnight)).toBe('2026-12-22')
    expect(dateIn(PACIFIC, kuwaitMidnight)).toBe('2026-12-21')
    expect(dateIn(PACIFIC, at('2026-12-22T07:59:59Z'))).toBe('2026-12-21')
    expect(dateIn(PACIFIC, at('2026-12-22T08:00:00Z'))).toBe('2026-12-22')
  })

  it('follows Pacific midnight when the clocks change', () => {
    // 8 March 2026 has 23 hours in Los Angeles, 1 November has 25.
    expect(dateIn(PACIFIC, at('2026-03-08T07:59:59Z'))).toBe('2026-03-07')
    expect(dateIn(PACIFIC, at('2026-03-08T08:00:00Z'))).toBe('2026-03-08')
    expect(dateIn(PACIFIC, at('2026-03-09T06:59:59Z'))).toBe('2026-03-08')
    expect(dateIn(PACIFIC, at('2026-03-09T07:00:00Z'))).toBe('2026-03-09')
    expect(dateIn(PACIFIC, at('2026-11-01T07:00:00Z'))).toBe('2026-11-01')
    expect(dateIn(PACIFIC, at('2026-11-02T07:59:59Z'))).toBe('2026-11-01')
    expect(dateIn(PACIFIC, at('2026-11-02T08:00:00Z'))).toBe('2026-11-02')
  })
})

describe('counting days', () => {
  it('gives each date once across clock changes, a leap day and new year', () => {
    expect(datesFrom('2026-03-07', '2026-03-09')).toEqual([
      '2026-03-07',
      '2026-03-08',
      '2026-03-09',
    ])
    expect(new Set(datesFrom('2026-01-01', '2026-12-31')).size).toBe(365)
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31')
    expect(daysBetween('2026-10-31', '2026-11-02')).toBe(2)
    expect(datesFrom('2026-01-02', '2026-01-02')).toEqual(['2026-01-02'])
    expect(datesFrom('2026-01-02', '2026-01-01')).toEqual([])
  })
})

describe('resolveDate', () => {
  const now = at('2026-12-21T21:00:00Z') // already the 22nd in Kuwait

  it.each([
    ['today', PACIFIC, '2026-12-21'],
    ['today', KUWAIT, '2026-12-22'],
    ['yesterday', PACIFIC, '2026-12-20'],
    ['28daysAgo', PACIFIC, '2026-11-23'],
    ['0daysAgo', KUWAIT, '2026-12-22'],
    ['2024-02-29', PACIFIC, '2024-02-29'],
  ])('reads %s in %s', (text, zone, date) => {
    expect(resolveDate(text, zone, now)).toBe(date)
  })

  it.each(['', '2026-02-30', '2026-13-01', '22/12/2026', '2026-1-1', '-1daysAgo', '7 days ago'])(
    'refuses "%s"',
    (text) => expect(resolveDate(text, PACIFIC, now)).toBeNull(),
  )
})

describe('final and fresh', () => {
  const now = at('2026-12-22T20:00:00Z') // noon on the 22nd in Los Angeles

  it('is final when more than 7 days old, in the zone of the source', () => {
    expect(isFinal('2026-12-14', PACIFIC, now)).toBe(true)
    expect(isFinal('2026-12-15', PACIFIC, now)).toBe(false)
    const evening = at('2026-12-22T21:30:00Z') // the 23rd in Kuwait
    expect(isFinal('2026-12-15', KUWAIT, evening)).toBe(true)
    expect(isFinal('2026-12-15', PACIFIC, evening)).toBe(false)
  })

  it('keeps a recent date for an hour', () => {
    expect(isFresh('2026-12-20', at('2026-12-22T19:01:00Z'), PACIFIC, now)).toBe(true)
    expect(isFresh('2026-12-20', at('2026-12-22T19:00:00Z'), PACIFIC, now)).toBe(false)
  })

  it('keeps a final date for ever, once it was fetched as final', () => {
    expect(isFresh('2026-01-01', at('2026-01-09T20:00:00Z'), PACIFIC, now)).toBe(true)
    // Fetched at two days old, before Google had finished counting. One more fetch settles it.
    expect(isFresh('2026-01-01', at('2026-01-03T20:00:00Z'), PACIFIC, now)).toBe(false)
    expect(isFresh('2026-01-01', now, PACIFIC, now)).toBe(true)
  })

  it('takes both limits from the settings, and ignores empty or broken ones', () => {
    vi.stubEnv('ALMANAC_FINAL_AFTER_DAYS', '3')
    vi.stubEnv('ALMANAC_RECENT_TTL_MINUTES', '10')
    expect(isFinal('2026-12-18', PACIFIC, now)).toBe(true)
    expect(isFresh('2026-12-20', at('2026-12-22T19:45:00Z'), PACIFIC, now)).toBe(false)
    vi.stubEnv('ALMANAC_FINAL_AFTER_DAYS', '')
    vi.stubEnv('ALMANAC_RECENT_TTL_MINUTES', 'soon')
    expect(isFinal('2026-12-15', PACIFIC, now)).toBe(false)
    expect(isFresh('2026-12-20', at('2026-12-22T19:45:00Z'), PACIFIC, now)).toBe(true)
  })
})
