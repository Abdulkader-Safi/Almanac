type Window = { count: number; ends: number }

// ponytail: kept in memory, which is right for the one `app` container. A restart forgets it, and
// Payload's own lock on a real account stays. Move it to Postgres if the app ever runs twice.
// On globalThis because the production build can load this file more than once.
const store = globalThis as { almanacAttempts?: Map<string, Window> }
const windows = (store.almanacAttempts ??= new Map())

/** Counts one try. False once `max` were counted in the 15 minutes that began with the first. */
export function allow(key: string, max: number) {
  const now = Date.now()
  if (windows.size > 10_000) {
    for (const [old, { ends }] of windows) if (ends <= now) windows.delete(old)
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
 * everything before the last one could be made up by the caller.
 */
export const ipOf = (headers?: Headers) =>
  headers?.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? ''
