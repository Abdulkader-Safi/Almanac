import type { OAuth2Client } from 'google-auth-library'
import type { Payload } from 'payload'

import { ToolError } from '@/mcp/tool'

import { authFor } from '../google/auth'
import { checkConnection, type propertyCollections } from '../google/connections'
import { loginEnded } from '../google/errors'

/**
 * Runs `work` with the Google login that reads this property. When Google ended that login, marks it
 * and runs `work` again with the next account that can read the property.
 */
export async function withLogin<T>(
  payload: Payload,
  { collection, id }: { collection: (typeof propertyCollections)[number]; id: number },
  work: (auth: OAuth2Client) => Promise<T>,
): Promise<T> {
  let failed: { login: number; error: unknown } | undefined
  for (;;) {
    const property = await payload.findByID({ collection, id, depth: 0 })
    const login = property.activeConnection as number | null
    if (failed && (!login || login === failed.login)) throw failed.error
    if (!login) {
      throw new ToolError(
        'No connected Google account can read this property. Ask your Almanac admin to reconnect one.',
      )
    }
    const connection = await payload.findByID({
      collection: 'google-connections',
      id: login,
      depth: 0,
    })
    try {
      return await work(authFor(connection))
    } catch (error) {
      if (!loginEnded(error)) throw error
      await checkConnection(payload, connection)
      failed = { login, error }
    }
  }
}
