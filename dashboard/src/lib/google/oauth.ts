import { OAuth2Client } from 'google-auth-library'

import { publicUrl } from '../publicUrl'

const gscScope = 'https://www.googleapis.com/auth/webmasters.readonly'
const ga4Scope = 'https://www.googleapis.com/auth/analytics.readonly'
export const dataScopes = [gscScope, ga4Scope]

/** What a login may read. Google lets people untick either box on its page. */
export const readsFrom = (scopes: string) => ({
  gsc: scopes.includes(gscScope),
  ga4: scopes.includes(ga4Scope),
})

export function oauthClient() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET
  if (!clientId || !clientSecret) return null
  return new OAuth2Client({
    clientId,
    clientSecret,
    redirectUri: publicUrl('/api/google/callback'),
  })
}

export const consentUrl = (client: OAuth2Client, state: string, email?: string) =>
  client.generateAuthUrl({
    access_type: 'offline',
    // `consent` makes Google send a refresh token every time, not only on the first sign-in.
    prompt: 'select_account consent',
    scope: ['openid', 'email', ...dataScopes], // the email names the connection
    state,
    login_hint: email, // when reconnecting, Google offers this account first
  })
