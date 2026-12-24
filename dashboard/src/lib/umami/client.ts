import { isIP } from 'node:net'

import type { UmamiConnection } from '@/payload-types'

import { isPublicAddress } from '../oauth/fetchPublic'
import { decrypt } from '../secrets'

const TIME_LIMIT = 12_000

/** Its message is for people. It never holds the link or the key, because users see it too. */
export class UmamiError extends Error {
  name = 'UmamiError'
}

/**
 * The address of an Umami server as we save it, or a sentence that says what is wrong with it. The key
 * goes along with every request, so plain http is only for an address that isn't on the internet.
 */
export function umamiLink(text: string): { url: string } | { error: string } {
  const typed = text.trim()
  const parsed = URL.parse(/^[a-z]+:\/\//i.test(typed) ? typed : `https://${typed}`)
  if (!typed || !parsed || !/^https?:$/.test(parsed.protocol) || parsed.username) {
    return { error: 'Enter the link of your Umami, such as https://umami.example.com.' }
  }
  const host = parsed.hostname.replace(/[[\]]/g, '')
  const internal = isIP(host) ? !isPublicAddress(host) : !host.includes('.')
  if (parsed.protocol === 'http:' && !internal) {
    return { error: 'Use the https link. Over http anyone on the way could read the key.' }
  }
  return { url: (parsed.origin + parsed.pathname).replace(/\/+$/, '').replace(/\/api$/, '') }
}

/** Umami Cloud has its API at /v1, every other Umami at /api. */
const apiOf = (url: string) => (url.endsWith('/v1') ? url : `${url}/api`)

export type Params = Record<string, string | number | undefined>

/** Asks one Umami server. Throws an `UmamiError` in plain words. */
export async function askUmami<T>(
  { url, secret }: Pick<UmamiConnection, 'url' | 'secret'>,
  path: string,
  params: Params = {},
): Promise<T> {
  let key
  try {
    key = decrypt(secret!)
  } catch {
    throw new UmamiError("Almanac can't read the saved Umami key. Enter it again.")
  }
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) query.set(name, String(value))
  }
  let status
  let body
  try {
    const answer = await fetch(`${apiOf(url)}/${path}?${query}`, {
      headers: { accept: 'application/json', authorization: `Bearer ${key}` },
      redirect: 'manual', // a redirect would take the key to another address
      cache: 'no-store',
      signal: AbortSignal.timeout(TIME_LIMIT),
    })
    status = answer.status
    body = await answer.text()
  } catch (error) {
    const slow = error instanceof Error && error.name === 'TimeoutError'
    throw new UmamiError(
      slow ? 'Umami took too long to answer.' : "Almanac can't reach this Umami server.",
    )
  }
  if (status === 401 || status === 403) throw new UmamiError('Umami refused the API key.')
  if (status === 404) throw new UmamiError("Umami doesn't have this, or its version is too old.")
  if (status >= 300 && status < 400) {
    throw new UmamiError('This link sends to another address. Use the final link.')
  }
  if (status !== 200) throw new UmamiError(`Umami answered with an error (${status}).`)
  try {
    return JSON.parse(body) as T
  } catch {
    throw new UmamiError("The server at this link doesn't answer like Umami.")
  }
}
