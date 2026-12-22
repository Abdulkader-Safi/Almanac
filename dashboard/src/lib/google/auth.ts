import { JWT, type OAuth2Client } from 'google-auth-library'

import type { GoogleConnection } from '@/payload-types'

import { decrypt } from '../secrets'
import { dataScopes, oauthClient } from './oauth'

export type ServiceAccountKey = {
  client_email: string
  private_key: string
  private_key_id?: string
}

/** The parts Almanac needs from an uploaded key file, or null when it isn't one. */
export function parseServiceAccountKey(value: unknown): ServiceAccountKey | null {
  const key = value as Record<string, unknown> | null
  if (typeof key !== 'object' || key?.type !== 'service_account') return null
  const { client_email, private_key, private_key_id } = key
  if (typeof client_email !== 'string' || !client_email.endsWith('.gserviceaccount.com'))
    return null
  if (typeof private_key !== 'string' || !private_key.includes('PRIVATE KEY')) return null
  return {
    client_email: client_email.toLowerCase(),
    private_key,
    private_key_id: typeof private_key_id === 'string' ? private_key_id : undefined,
  }
}

// Only these fields go in. The file also names a token address, and following it would let an
// uploaded file send Almanac's requests anywhere.
export const serviceAccountAuth = (key: ServiceAccountKey) =>
  new JWT({
    email: key.client_email,
    key: key.private_key,
    keyId: key.private_key_id,
    scopes: dataScopes,
  })

/** Throws when the saved login can't be read, for example after the encryption key changed. */
export function authFor(connection: GoogleConnection): OAuth2Client {
  if (!connection.secret) throw new Error('no saved login')
  const secret = decrypt(connection.secret)
  if (connection.kind === 'service_account') return serviceAccountAuth(JSON.parse(secret))
  const auth = oauthClient()
  if (!auth) throw new Error('GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET are not set')
  auth.setCredentials({ refresh_token: secret })
  return auth
}
