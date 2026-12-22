import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

import type { Payload } from 'payload'

import { hash } from '@/lib/oauth/authorize'
import { mcp } from '@/mcp/server'

const open: Client[] = []

/** A real MCP client whose requests go straight to the route. */
export async function connect(bearer: string) {
  const app = new Client({ name: 'test', version: '1' })
  await app.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost:3000/mcp'), {
      fetch: (url, init) => mcp(new Request(url, init)),
      requestInit: { headers: { authorization: `Bearer ${bearer}` } },
    }),
  )
  open.push(app)
  return app
}
export const closeAll = () => Promise.all(open.splice(0).map((app) => app.close()))

export async function ask(app: Client, name: string, args = {}) {
  const answer = await app.callTool({ name, arguments: args })
  const [content] = answer.content as { type: string; text: string }[]
  return { isError: Boolean(answer.isError), text: content.text }
}

/** Leaves one admin in Almanac, signed in through an app with this token. */
export async function signIn(payload: Payload, bearer: string) {
  for (const collection of ['users', 'oauth-clients'] as const) {
    await payload.delete({ collection, where: { id: { exists: true } } })
  }
  const user = await payload.create({
    collection: 'users',
    data: { name: 'A', email: 'a@example.com', password: 'correct horse', role: 'admin' },
  })
  const { id: client } = await payload.create({
    collection: 'oauth-clients',
    data: { clientId: 'app', registration: 'dcr', clientName: 'App', redirectUris: [] },
  })
  await payload.create({
    collection: 'oauth-tokens',
    data: {
      tokenHash: hash(bearer),
      type: 'access',
      client,
      user: user.id,
      familyId: 'f',
      expiresAt: '2030-01-01T00:00:00Z',
    },
  })
  return user
}
