import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { allow, forgive, ipOf } from '@/lib/attempts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('stops after the limit and starts again 15 minutes after the first try', () => {
  expect([1, 2, 3].map(() => allow('a', 2))).toEqual([true, true, false])
  expect(allow('b', 2)).toBe(true)
  vi.advanceTimersByTime(15 * 60 * 1000 - 1)
  expect(allow('a', 2)).toBe(false)
  vi.advanceTimersByTime(1)
  expect(allow('a', 2)).toBe(true)
})

it('takes a try back', () => {
  expect(allow('c', 1)).toBe(true)
  forgive('c')
  expect(allow('c', 1)).toBe(true)
  expect(allow('c', 1)).toBe(false)
})

it('trusts only the address the proxy added', () => {
  expect(ipOf(new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }))).toBe('2.2.2.2')
  expect(ipOf(new Headers())).toBe('')
})

it.each([
  ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
  ['2001:DB8:1:2::9', '2001:db8:1:2'],
  ['2001:db8:0001:0002::', '2001:db8:1:2'],
  ['2001:db8::1', '2001:db8:0:0'],
  ['::1', '0:0:0:0'],
  ['::ffff:1.2.3.4', '1.2.3.4'],
  ['1.2.3.4', '1.2.3.4'],
])('counts %s as %s', (ip, counted) => {
  expect(ipOf(new Headers({ 'x-forwarded-for': ip }))).toBe(counted)
})
