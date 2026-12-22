import { OAuth2Client } from 'google-auth-library'

import { publicUrl } from '../publicUrl'

/** Read-only. Without both, Almanac can't do its job, so the callback refuses a partial grant. */
export const dataScopes = [
  'https://www.googleapis.com/auth/webmasters.readonly',
  'https://www.googleapis.com/auth/analytics.readonly',
]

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

export const consentUrl = (client: OAuth2Client, state: string) =>
  client.generateAuthUrl({
    access_type: 'offline',
    // `consent` makes Google send a refresh token every time, not only on the first sign-in.
    prompt: 'select_account consent',
    scope: ['openid', 'email', ...dataScopes], // the email names the connection
    state,
  })
