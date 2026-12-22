import { isIPv6 } from 'node:net'

type Window = { count: number; ends: number }

// ponytail: kept in memory, which is right for the one `app` container. A restart forgets it. Move it
// to Postgres if the app ever runs twice.
// On globalThis because the production build can load this file more than once.
const store = globalThis as { almanacAttempts?: Map<string, Window> }
const windows = (store.almanacAttempts ??= new Map())

/** Counts one try. False once `max` were counted in the 15 minutes that began with the first. */
export function allow(key: string, max: number) {
  const now = Date.now()
  if (windows.size > 10_000) {
    for (const [old, { ends }] of windows) if (ends <= now) windows.delete(old)
    // Still full: someone with thousands of addresses. Forget the oldest rather than run out of memory.
    for (const old of windows.keys()) if (windows.size > 10_000) windows.delete(old)
  }
  let window = windows.get(key)
  if (!window || window.ends <= now) {
    window = { count: 0, ends: now + 15 * 60 * 1000 }
    windows.set(key, window)
  }
  if (window.count >= max) return false
  window.count++
  return true
}

/** Takes one try back. */
export function forgive(key: string) {
  const window = windows.get(key)
  if (window && window.count > 0) window.count--
}

/** For things one address may do. Generous, because an office shares one address. */
export const PER_IP = 50

/**
 * The caller's address, or '' when there is none. A proxy adds the address it saw at the end, so
 * everything before the last one could be made up by the caller. One home or server gets a whole /64
 * of IPv6 addresses, so those count as one.
 */
export function ipOf(headers?: Headers) {
  const ip = headers?.get('x-forwarded-for')?.split(',').at(-1)?.trim().toLowerCase() ?? ''
  if (!isIPv6(ip)) return ip
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip)
  if (v4) return v4[1]
  const [start, end] = ip.split('%')[0].split('::')
  const parts = start.split(':').filter(Boolean)
  if (end !== undefined) {
    const rest = end.split(':').filter(Boolean)
    while (parts.length + rest.length < 8) parts.push('0')
    parts.push(...rest)
  }
  return parts
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(':')
}
