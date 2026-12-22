import { randomBytes, timingSafeEqual } from 'node:crypto'
import { parseCookies, type Endpoint } from 'payload'

import { isAdmin } from '../access/isAdmin'
import { discoverProperties } from '../lib/google/discover'
import { consentUrl, dataScopes, oauthClient } from '../lib/google/oauth'
import { publicUrl } from '../lib/publicUrl'
import { encrypt } from '../lib/secrets'

const stateCookie = 'almanac-google-state'

export type ConnectError = 'setup' | 'cancelled' | 'expired' | 'scopes' | 'failed'

function redirect(path: string, state?: { value: string; maxAge: number }) {
  const headers = new Headers({ location: publicUrl(path), 'cache-control': 'no-store' })
  if (state) {
    const secure = publicUrl('/').startsWith('https://') ? '; Secure' : ''
    headers.append(
      'set-cookie',
      `${stateCookie}=${state.value}; Max-Age=${state.maxAge}; Path=/api/google; HttpOnly; SameSite=Lax${secure}`,
    )
  }
  return new Response(null, { status: 302, headers })
}

const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

/** Sends an admin to Google's consent page. */
const connect: Endpoint = {
  path: '/google/connect',
  method: 'get',
  handler: (req) => {
    if (!isAdmin({ req })) return redirect('/admin/sign-in')
    const client = oauthClient()
    if (!client) return redirect('/admin/connections?error=setup')
    const state = randomBytes(32).toString('hex')
    const response = redirect('/', { value: state, maxAge: 600 })
    response.headers.set('location', consentUrl(client, state))
    return response
  },
}

/** Google sends the admin back here. Saves the account, or updates it when it was connected before. */
const callback: Endpoint = {
  path: '/google/callback',
  method: 'get',
  handler: async (req) => {
    if (!isAdmin({ req })) return redirect('/admin/sign-in')
    const done = (query: string) =>
      redirect(`/admin/connections?${query}`, { value: '', maxAge: 0 })
    const fail = (error: ConnectError) => done(`error=${error}`)

    const client = oauthClient()
    if (!client) return fail('setup')
    const { code, state, error } = req.query as Record<string, unknown>
    // Only this browser has the cookie, so nobody can make an admin connect a stranger's account.
    const expected = parseCookies(req.headers).get(stateCookie)
    if (!expected || typeof state !== 'string' || !same(state, expected)) return fail('expired')
    if (error === 'access_denied') return fail('cancelled')
    if (typeof code !== 'string') return fail('failed')

    try {
      const { tokens } = await client.getToken(code)
      if (!tokens.access_token || !tokens.refresh_token) return fail('failed')
      const info = await client.getTokenInfo(tokens.access_token)
      // Google lets people untick single permissions.
      if (!dataScopes.every((scope) => info.scopes.includes(scope))) return fail('scopes')
      if (!info.email) return fail('failed')

      const email = info.email.toLowerCase()
      const data = {
        kind: 'oauth' as const,
        email,
        secret: encrypt(tokens.refresh_token),
        scopes: info.scopes.join(' '),
        status: 'connected' as const,
        lastError: null,
        lastCheckedAt: new Date().toISOString(),
      }
      const collection = 'google-connections'
      const { docs } = await req.payload.find({
        collection,
        where: { email: { equals: email } },
        limit: 1,
        req,
      })
      const { id } = docs[0]
        ? await req.payload.update({ collection, id: docs[0].id, data, req })
        : await req.payload.create({ collection, data: { ...data, addedBy: req.user!.id }, req })
      await discoverProperties(req.payload, id)
      return done(`connected=${encodeURIComponent(email)}`)
    } catch (err) {
      // The message only: the full error object holds the client secret and the code.
      const reason = err instanceof Error ? err.message : 'unknown error'
      req.payload.logger.error(`Google connect failed: ${reason}`)
      return fail('failed')
    }
  },
}

export const googleEndpoints = [connect, callback]
