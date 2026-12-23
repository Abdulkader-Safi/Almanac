import { cookies } from 'next/headers'
import { jwtSign, type Payload } from 'payload'

const DAY = 24 * 60 * 60

/** What Payload signed into a token. Only read it from a token that was checked, or just made. */
export const claimsOf = (token: string) =>
  JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as {
    iat: number
    exp: number
  }

/**
 * Signs a browser in to the dashboard. `keep` is "Keep me signed in": 30 days that start again with
 * each visit. Without it the browser forgets the cookie when it closes, and the token ends after a
 * day for browsers that bring their tabs and cookies back.
 */
export async function startSession(payload: Payload, token: string, keep: boolean) {
  const { cookies: options, tokenExpiration } = payload.collections.users.config.auth
  if (!keep) {
    const { iat: _iat, exp: _exp, ...fieldsToSign } = claimsOf(token)
    const { secret } = payload
    token = (await jwtSign({ fieldsToSign, secret, tokenExpiration: DAY })).token
  }
  ;(await cookies()).set(`${payload.config.cookiePrefix}-token`, token, {
    httpOnly: true,
    ...(keep && { maxAge: tokenExpiration }),
    path: '/',
    sameSite: 'lax',
    secure: Boolean(options.secure),
  })
}

/** True once a day, for a session that is kept. */
export function renewalDue(token: string | undefined, now = Date.now() / 1000) {
  if (!token) return false
  const { iat, exp } = claimsOf(token)
  return exp - iat > DAY && now - iat > DAY
}
