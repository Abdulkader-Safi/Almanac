import { describe, expect, it } from 'vitest'

import { redirectMatches } from '@/lib/oauth/clients'
import { fetchPublicJson, isPublicAddress } from '@/lib/oauth/fetchPublic'

describe('redirect addresses', () => {
  const registered = ['https://app.example/cb?a=1', 'http://127.0.0.1:3118/callback']
  it.each([
    ['https://app.example/cb?a=1', true],
    ['http://127.0.0.1:3118/callback', true],
    ['http://127.0.0.1:54321/callback', true], // a loopback port may change
    ['http://127.0.0.1/callback', true],
    ['http://localhost:3118/callback', false],
    ['http://127.0.0.1:3118/other', false],
    ['http://127.0.0.1:3118/callback?x=1', false],
    ['http://127.0.0.1:3118/callback#x', false],
    ['http://127.0.0.1.evil.example/callback', false],
    ['http://evil@127.0.0.1:3118/callback', false],
    ['https://app.example:444/cb?a=1', false], // only loopback
    ['https://app.example/cb', false],
    ['https://app.example/cb?a=1&b=2', false],
    ['https://app.example/CB?a=1', false],
    ['', false],
  ])('%s: %s', (asked, expected) => expect(redirectMatches(registered, asked)).toBe(expected))
})

describe('addresses Almanac may fetch from', () => {
  it.each([
    '8.8.8.8',
    '172.15.0.1',
    '172.32.0.1',
    '100.128.0.1',
    '2606:4700::1111',
    '2001:4860:4860::8888',
  ])('%s is public', (address) => expect(isPublicAddress(address)).toBe(true))
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254', // cloud metadata
    '100.100.100.100',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    '::ffff:127.0.0.1',
    '::ffff:8.8.8.8',
    'fe80::1',
    'fd00::1',
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
    '2001::1',
  ])('%s is not', (address) => expect(isPublicAddress(address)).toBe(false))

  it.each([
    'http://app.example/client.json',
    'https://127.0.0.1/client.json',
    'https://2130706433/client.json', // 127.0.0.1 as one number
    'https://[::1]/client.json',
    'https://app.example:8443/client.json',
    'https://localhost/client.json', // a name that points inside
  ])('refuses %s', async (address) => {
    await expect(fetchPublicJson(address)).rejects.toThrow(/public/)
  })
})
