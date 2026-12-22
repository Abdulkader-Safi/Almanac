import config from '@payload-config'
import { createMcpHandler, withMcpAuth } from 'mcp-handler'
import { getPayload } from 'payload'

import { issuer } from '@/lib/oauth/metadata'
import { resolveScope } from '@/lib/oauth/resolveScope'

import { listMyProperties } from './listMyProperties'
import type { Tool } from './tool'

export const tools: Tool[] = [listMyProperties]

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] })
const failed = (message: string) => ({ ...text(message), isError: true })

/** The only way a tool runs: who is asking comes first, and errors come out as plain words. */
async function call(tool: Tool, args: unknown, token: string | undefined) {
  const payload = await getPayload({ config })
  try {
    const scope = token ? await resolveScope(payload, token) : null
    if (!scope) return failed('You are signed out of Almanac. Connect it again in your AI app.')
    return text(JSON.stringify(await tool.run(args as never, { payload, scope })))
  } catch (error) {
    // By name: the production build can hold two copies of a class.
    if (error instanceof Error && error.name === 'ToolError') return failed(error.message)
    payload.logger.error({ err: error, tool: tool.name }, 'A tool call failed')
    return failed('Something went wrong in Almanac. Try again, and tell your admin if it goes on.')
  }
}

const handler = createMcpHandler(
  (server) => {
    for (const tool of tools) {
      const { name, title, description, input: inputSchema } = tool
      const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
      server.registerTool(name, { title, description, inputSchema, annotations }, (args, context) =>
        call(tool, args, context.http?.authInfo?.token),
      )
    }
  },
  {
    serverInfo: { name: 'almanac', version: '1.0.0' },
    instructions:
      'Almanac answers questions about Google Search Console and Google Analytics 4. It only reads. Start with list_my_properties.',
  },
)

/** Answers `/mcp`. Without a good token it sends 401 and says where to sign in. */
export const mcp = withMcpAuth(
  handler,
  async (_, token) => {
    const scope = token && (await resolveScope(await getPayload({ config }), token))
    if (!scope) return undefined
    const expiresAt = Math.floor(scope.expiresAt.getTime() / 1000)
    return { token, clientId: scope.client.clientId, scopes: [], expiresAt }
  },
  {
    required: true,
    resourceMetadataPath: '/.well-known/oauth-protected-resource/mcp',
    resourceUrl: issuer(),
  },
)
