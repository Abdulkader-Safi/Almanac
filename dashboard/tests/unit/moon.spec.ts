import { describe, expect, it } from 'vitest'

import { accessPhase, litPath, moonPhase } from '@/lib/moon'

const days = Array.from({ length: 31 }, (_, i) => i + 1)
const distance = (day: number, to: number) => {
  const d = Math.abs(moonPhase(2026, 12, day) - to)
  return Math.min(d, 1 - d)
}
const nearest = (to: number) => days.reduce((a, b) => (distance(b, to) < distance(a, to) ? b : a))

describe('moon', () => {
  it('is new on 9 December 2026 and full on the 24th', () => {
    expect(nearest(0)).toBe(9)
    expect(nearest(0.5)).toBe(24)
  })

  it('lights the right side while waxing and the left while waning', () => {
    expect(litPath(0)).toBeNull()
    expect(litPath(0.1)).toMatch(/^M9 1A8 8 0 0 1 9 17A.* 0 9 1Z$/)
    expect(litPath(0.4)).toMatch(/^M9 1A8 8 0 0 1 9 17A.* 1 9 1Z$/)
    expect(litPath(0.6)).toMatch(/^M9 1A8 8 0 0 0 9 17A.* 0 9 1Z$/)
    expect(litPath(0.9)).toMatch(/^M9 1A8 8 0 0 0 9 17A.* 1 9 1Z$/)
  })

  it('picks a phase from how much of the list a user can see', () => {
    expect([0, 1, 5, 9, 10].map((n) => accessPhase(n, 10))).toEqual([
      'none',
      'some',
      'half',
      'most',
      'all',
    ])
    expect(accessPhase(0, 0)).toBe('none')
  })
})
