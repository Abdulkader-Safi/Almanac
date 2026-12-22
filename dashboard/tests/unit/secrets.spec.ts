import { randomBytes } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'

import { decrypt, encrypt, encryptionKey } from '@/lib/secrets'

afterEach(() => vi.unstubAllEnvs())

it('round trips, with a new IV each time', () => {
  const secret = '1//refresh-token é 日本'
  const [a, b] = [encrypt(secret), encrypt(secret)]
  expect([decrypt(a), decrypt(b)]).toEqual([secret, secret])
  expect(a).not.toBe(b)
})

it('fails on any changed byte, a cut value and another key', () => {
  const value = encrypt('secret')
  const bytes = Buffer.from(value, 'base64')
  for (let i = 0; i < bytes.length; i++) {
    const changed = Buffer.from(bytes)
    changed[i] ^= 1
    expect(() => decrypt(changed.toString('base64')), `byte ${i}`).toThrow()
  }
  expect(() => decrypt(bytes.subarray(0, 20).toString('base64'))).toThrow()
  vi.stubEnv('ALMANAC_ENCRYPTION_KEY', randomBytes(32).toString('base64'))
  expect(() => decrypt(value)).toThrow()
})

it.each(['', 'short', randomBytes(31).toString('base64'), randomBytes(33).toString('base64')])(
  'refuses the key %j',
  (key) => {
    vi.stubEnv('ALMANAC_ENCRYPTION_KEY', key)
    expect(encryptionKey).toThrow('openssl rand -base64 32')
  },
)
