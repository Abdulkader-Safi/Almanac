import config from '@payload-config'
import { createMcpHandler, withMcpAuth } from 'mcp-handler'
import { getPayload } from 'payload'
import { z } from 'zod'

import { audit } from '@/lib/audit'
import { issuer } from '@/lib/oauth/metadata'
import { resolveScope } from '@/lib/oauth/resolveScope'
import type { AuditLog } from '@/payload-types'

import { annotations } from './ga4/annotations'
import { metadata } from './ga4/metadata'
import { ga4PropertyDetails } from './ga4/propertyDetails'
import { realtime } from './ga4/realtime'
import { runReport } from './ga4/runReport'
import { comparePeriods } from './gsc/comparePeriods'
import { indexStatus } from './gsc/indexStatus'
import { inspectUrl, inspectUrls } from './gsc/inspectUrls'
import { pageQueries } from './gsc/pageQueries'
import { performanceOverview } from './gsc/performanceOverview'
import { gscPropertyDetails } from './gsc/propertyDetails'
import { searchAnalytics } from './gsc/searchAnalytics'
import { listSitemaps, sitemapDetails } from './gsc/sitemaps'
import { trafficDrop } from './gsc/trafficDrop'
import { listMyProperties } from './listMyProperties'
import { umamiBreakdown, umamiOverview, umamiRealtime, umamiTraffic } from './umami/tools'
import { ToolError, type Log, type Tool } from './tool'

export const tools: Tool[] = [
  listMyProperties,
  searchAnalytics,
  performanceOverview,
  comparePeriods,
  pageQueries,
  trafficDrop,
  gscPropertyDetails,
  listSitemaps,
  sitemapDetails,
  inspectUrl,
  inspectUrls,
  indexStatus,
  runReport,
  realtime,
  ga4PropertyDetails,
  metadata,
  annotations,
  umamiOverview,
  umamiTraffic,
  umamiBreakdown,
  umamiRealtime,
]

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] })
const failed = (message: string) => ({ ...text(message), isError: true })

const broken = 'Something went wrong in Almanac. Try again, and tell your admin if it goes on.'

/** The arguments the tool knows, for the audit log. Anything else an app sends is not kept. */
function known(tool: Tool, args: unknown) {
  const kept = Object.entries(args ?? {}).filter(([name]) => name in tool.input.shape)
  const result = Object.fromEntries(kept)
  return JSON.stringify(result).length > 10_000 ? { note: 'Too long to keep' } : result
}

/**
 * The only way a tool runs: who is asking comes first, errors come out as plain words, and every
 * call leaves one entry in the audit log. An answer that can't be logged is not given.
 */
async function call(
  tool: Tool,
  args: unknown,
  token: string | undefined,
  progress?: (done: number, total: number) => Promise<void>,
) {
  const started = performance.now()
  const payload = await getPayload({ config })
  try {
    const scope = token ? await resolveScope(payload, token) : null
    if (!scope) return failed('You are signed out of Almanac. Connect it again in your AI app.')

    const log: Log = { properties: [], source: 'none', googleCalls: 0 }
    let outcome: AuditLog['outcome'] = 'ok'
    let answer: string
    try {
      const input = tool.input.safeParse(args ?? {})
      if (!input.success) throw new ToolError(z.prettifyError(input.error))
      answer = JSON.stringify(await tool.run(input.data, { payload, scope, log, progress }))
    } catch (error) {
      // By name: the production build can hold two copies of a class.
      const plain = error instanceof Error && error.name === 'ToolError'
      outcome = plain ? (error as ToolError).outcome : 'error'
      answer = plain ? error.message : broken
      if (!plain) payload.logger.error({ err: error, tool: tool.name }, 'A tool call failed')
    }
    const durationMs = Math.round(performance.now() - started)
    await audit({ payload }, scope.user, {
      kind: 'mcp_call',
      tool: tool.name,
      clientName: scope.client.clientName,
      args: known(tool, args),
      ...log,
      resultChars: answer.length,
      durationMs,
      outcome,
      error: outcome === 'ok' ? null : answer,
    })
    const { source, googleCalls } = log
    payload.logger.info(
      { tool: tool.name, user: scope.user.id, durationMs, source, googleCalls, outcome },
      'Tool call',
    )
    return outcome === 'ok' ? text(answer) : failed(answer)
  } catch (error) {
    payload.logger.error({ err: error, tool: tool.name }, 'A tool call failed')
    return failed(broken)
  }
}

/** Shows apps the real input, but lets a wrong one through to `call`, so it is logged too. */
const unchecked = <T extends z.ZodObject>(input: T) =>
  ({
    '~standard': { ...input['~standard'], validate: (value: unknown) => ({ value }) },
  }) as unknown as T

const handler = createMcpHandler(
  (server) => {
    for (const tool of tools) {
      const { name, title, description, input } = tool
      const inputSchema = unchecked(input)
      const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
      server.registerTool(
        name,
        { title, description, inputSchema, annotations },
        (args, context) => {
          const progressToken = context.mcpReq._meta?.progressToken
          const progress = (done: number, total: number) =>
            context.mcpReq
              .notify({
                method: 'notifications/progress',
                params: { progressToken, progress: done, total },
              })
              .catch(() => {}) // the app is gone or doesn't listen, the answer matters more
          return call(
            tool,
            args,
            context.http?.authInfo?.token,
            progressToken === undefined ? undefined : progress,
          )
        },
      )
    }
  },
  {
    serverInfo: { name: 'almanac', version: '1.0.0' },
    instructions:
      'Almanac answers questions about Google Search Console, Google Analytics 4 and Umami. It only reads. Start with list_my_properties.',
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
