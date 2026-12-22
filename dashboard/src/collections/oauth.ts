import type { CollectionConfig } from 'payload'

// Only the OAuth endpoints read and write these, so REST has no access at all, not even for admins.
const never = () => false
const access = { read: never, create: never, update: never, delete: never }

/** AI apps that asked to connect. */
export const OAuthClients: CollectionConfig = {
  slug: 'oauth-clients',
  access,
  fields: [
    { name: 'clientId', type: 'text', required: true, unique: true }, // random, or the CIMD address
    { name: 'registration', type: 'select', required: true, options: ['dcr', 'cimd'] },
    { name: 'clientName', type: 'text', required: true },
    { name: 'redirectUris', type: 'json', required: true },
    { name: 'metadata', type: 'json' },
    { name: 'fetchedAt', type: 'date' }, // CIMD only
    { name: 'lastUsedAt', type: 'date' }, // empty until someone signs in through it
  ],
}

export const OAuthCodes: CollectionConfig = {
  slug: 'oauth-codes',
  access,
  fields: [
    { name: 'codeHash', type: 'text', required: true, unique: true },
    { name: 'client', type: 'relationship', relationTo: 'oauth-clients', required: true },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    { name: 'redirectUri', type: 'text', required: true },
    { name: 'codeChallenge', type: 'text', required: true },
    { name: 'resource', type: 'text', required: true },
    { name: 'expiresAt', type: 'date', required: true, index: true },
    { name: 'usedAt', type: 'date' },
  ],
}

export const OAuthTokens: CollectionConfig = {
  slug: 'oauth-tokens',
  access,
  fields: [
    { name: 'tokenHash', type: 'text', required: true, unique: true },
    { name: 'type', type: 'select', required: true, options: ['access', 'refresh'] },
    { name: 'client', type: 'relationship', relationTo: 'oauth-clients', required: true },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true },
    { name: 'familyId', type: 'text', required: true, index: true },
    { name: 'expiresAt', type: 'date', required: true, index: true },
    { name: 'revokedAt', type: 'date' },
    { name: 'lastUsedAt', type: 'date' },
  ],
}
