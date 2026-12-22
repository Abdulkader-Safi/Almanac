import { expect, it } from 'vitest'

import { suggestPassword } from '@/lib/suggestPassword'

it('suggests a password with no gaps, and rarely the same one twice', () => {
  // Enough tries to use every word many times: a list shorter than 256 would give "undefined".
  const all = Array.from({ length: 5000 }, suggestPassword)
  for (const one of all) expect(one).toMatch(/^(?!.*undefined)[a-z]+-[a-z]+-\d\d-[a-z]+$/)
  expect(new Set(all).size).toBeGreaterThan(4990)
})
