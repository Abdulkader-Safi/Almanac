import type { Client } from '@modelcontextprotocol/client'
import config from '@payload-config'
import { sql } from '@payloadcms/db-postgres'
import https from 'node:https'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { hash } from '@/lib/oauth/authorize'
import { mcp, tools } from '@/mcp/server'
import { defineTool, ToolError } from '@/mcp/tool'

import { ask, closeAll, connect as connectAs } from '../mcpClient'

const everything = { where: { id: { exists: true } } }
const token = 'lina-token'
let payload: Payload
let admin: number
let lina: number
let client: number
const gsc: Record<string, number> = {}
const ga4: Record<string, number> = {}

const connect = (bearer = token) => connectAs(bearer)
const list = async (app: Client) => {
  const { gsc, ga4 } = JSON.parse((await ask(app, 'list_my_properties')).text)
  return [...gsc.map((p: any) => p.site_url), ...ga4.map((p: any) => p.name)] // eslint-disable-line @typescript-eslint/no-explicit-any
}
/** The audit entries, oldest first. */
const auditEntries = async () =>
  (await payload.find({ collection: 'audit-log', sort: 'id', depth: 0, pagination: false })).docs
const give = (data: object) => payload.update({ collection: 'users', id: lina, data })
const addToken = (tokenHash: string, user: number, extra = {}) =>
  payload.create({
    collection: 'oauth-tokens',
    data: {
      tokenHash: hash(tokenHash),
      type: 'access',
      client,
      user,
      familyId: 'f',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      ...extra,
    },
  })

beforeAll(async () => {
  payload = await getPayload({ config })
})
beforeEach(async () => {
  for (const collection of [
    'users',
    'oauth-clients',
    'gsc-properties',
    'ga4-properties',
  ] as const) {
    await payload.delete({ collection, ...everything })
  }
  for (const [siteUrl, enabled] of [
    ['sc-domain:cedar.example', true],
    ['https://pine.example/', true],
    ['https://off.example/', false],
  ] as const) {
    const data = { siteUrl, enabled, propertyType: 'domain', backfillStatus: 'none' } as const
    gsc[siteUrl] = (await payload.create({ collection: 'gsc-properties', data })).id
  }
  for (const [n, displayName] of ['Cedar', 'Pine'].entries()) {
    const data = { propertyId: `properties/${n}`, displayName, enabled: true } as const
    const row = { ...data, backfillStatus: 'none' } as const
    ga4[displayName] = (await payload.create({ collection: 'ga4-properties', data: row })).id
  }
  const user = { name: 'A', email: 'a@example.com', password: 'correct horse' }
  const first = await payload.create({ collection: 'users', data: { ...user, role: 'admin' } })
  admin = first.id
  const second = { ...user, email: 'lina@example.com', role: 'user' } as const
  lina = (await payload.create({ collection: 'users', data: second, user: first })).id
  const app = { clientId: 'app', registration: 'dcr', clientName: 'App' } as const
  const row = { ...app, redirectUris: ['https://app.example/cb'] }
  client = (await payload.create({ collection: 'oauth-clients', data: row })).id
  await addToken(token, lina)
  await payload.db.drizzle.execute(sql`delete from audit_log`)
})
afterEach(async () => {
  vi.restoreAllMocks()
  await closeAll()
})
afterAll(() => payload.destroy())

it('sends 401 and the way to sign in without a good token', async () => {
  await addToken('refresh', lina, { type: 'refresh' })
  await addToken('expired', lina, { expiresAt: new Date(Date.now() - 1).toISOString() })
  await addToken('revoked', lina, { revokedAt: new Date().toISOString() })
  for (const bearer of [undefined, 'made-up', 'refresh', 'expired', 'revoked']) {
    const headers: Record<string, string> = bearer ? { authorization: `Bearer ${bearer}` } : {}
    const res = await mcp(
      new Request('http://localhost/mcp', { method: 'POST', body: '{}', headers }),
    )
    expect(res.status, bearer).toBe(401)
    expect(res.headers.get('www-authenticate')).toMatch(
      /^Bearer .*resource_metadata="https?:\/\/[^"]+\/\.well-known\/oauth-protected-resource\/mcp"/,
    )
  }
})

it('lists exactly the properties a user was given, and every one that is on for an admin', async () => {
  const app = await connect()
  expect(await list(app)).toEqual([])
  await give({ gscProperties: [gsc['sc-domain:cedar.example']], ga4Properties: [ga4.Pine] })
  expect(await list(app)).toEqual(['sc-domain:cedar.example', 'Pine'])
  await give({ gscProperties: [], ga4Properties: [ga4.Pine] })
  expect(await list(app)).toEqual(['Pine'])
  await payload.update({
    collection: 'ga4-properties',
    id: ga4.Pine,
    data: { enabled: false },
  })
  expect(await list(app)).toEqual([])

  await addToken('admin-token', admin)
  expect(await list(await connect('admin-token'))).toEqual([
    'https://pine.example/',
    'sc-domain:cedar.example',
    'Cedar',
  ])
})

it('says which dates are saved for each property', async () => {
  const saved = { historyFrom: '2025-08-22', historyTo: '2026-12-21' }
  const cedar = gsc['sc-domain:cedar.example']
  await payload.update({ collection: 'gsc-properties', id: cedar, data: saved })
  await payload.update({ collection: 'ga4-properties', id: ga4.Pine, data: saved })
  const on = [cedar, gsc['https://pine.example/']]
  await give({ gscProperties: on, ga4Properties: Object.values(ga4) })
  const answer = JSON.parse((await ask(await connect(), 'list_my_properties')).text)
  const dates = { from: '2025-08-22', to: '2026-12-21' }
  expect(answer.gsc.map((p: any) => p.history)).toEqual([null, dates]) // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(answer.ga4.map((p: any) => p.history)).toEqual([null, dates]) // eslint-disable-line @typescript-eslint/no-explicit-any
})

it('stops a disabled user on the next call', async () => {
  const app = await connect()
  await list(app)
  await give({ disabled: true })
  await expect(list(app)).rejects.toThrow()
  await give({ disabled: false })
  expect(await list(app)).toEqual([])
})

/** What each tool is asked for. A new tool has to be added here. */
const site_url = 'sc-domain:cedar.example' // exists, and isn't Lina's
const property_id = '0' // Cedar in GA4, the same
const website_id = 'cedar' // in Umami
const period = { start_date: '28daysAgo', end_date: 'yesterday' }
const about: Record<string, object> = {
  list_my_properties: {},
  gsc_search_analytics: { site_url },
  gsc_performance_overview: { site_url },
  gsc_compare_periods: { site_url, period_a: period, period_b: period },
  gsc_page_queries: { site_url, query: 'cedar' },
  gsc_traffic_drop: { site_url },
  gsc_property_details: { site_url },
  gsc_list_sitemaps: { site_url },
  gsc_sitemap_details: { site_url, sitemap_url: 'https://cedar.example/sitemap.xml' },
  gsc_inspect_url: { site_url, url: 'https://cedar.example/' },
  gsc_inspect_urls: { site_url, urls: ['https://cedar.example/'] },
  gsc_index_status: { site_url },
  ga4_run_report: { property_id, metrics: ['sessions'] },
  ga4_realtime: { property_id },
  ga4_property_details: { property_id },
  ga4_metadata: { property_id },
  ga4_annotations: { property_id },
  umami_overview: { website_id },
  umami_traffic: { website_id },
  umami_breakdown: { website_id, dimension: 'path' },
  umami_realtime: { website_id },
}

it('gives an unassigned user nothing from any tool, without a call to Google', async () => {
  const app = await connect()
  const calls = [vi.spyOn(globalThis, 'fetch'), vi.spyOn(https, 'request')]
  const { tools: offered } = await app.listTools()
  expect(offered.map((tool) => tool.name)).toEqual(Object.keys(about))
  for (const { name, annotations } of offered) {
    expect(annotations).toMatchObject({ readOnlyHint: true })
    const { isError, text } = await ask(app, name, about[name])
    if (name === 'list_my_properties') expect(JSON.parse(text)).toMatchObject({ gsc: [], ga4: [] })
    else
      expect({ isError, text }).toEqual({
        isError: true,
        text: "This property isn't available to you",
      })
    expect(text).not.toMatch(/cedar|pine/i)
  }
  for (const spy of calls) expect(spy).not.toHaveBeenCalled()
})

it('leaves one audit entry per call, with every field', async () => {
  await give({ gscProperties: [gsc['sc-domain:cedar.example']], ga4Properties: [ga4.Pine] })
  await payload.db.drizzle.execute(sql`delete from audit_log`)
  const app = await connect()
  const { text } = await ask(app, 'list_my_properties', { stray: token })
  const [entry, ...more] = await auditEntries()
  expect(more).toEqual([])
  expect(entry).toMatchObject({
    kind: 'mcp_call',
    user: lina,
    userEmail: 'lina@example.com',
    clientName: 'App',
    tool: 'list_my_properties',
    properties: ['sc-domain:cedar.example', 'properties/1'],
    args: {},
    source: 'history',
    googleCalls: 0,
    resultChars: text.length,
    outcome: 'ok',
    error: null,
  })
  expect(entry.durationMs).toBeGreaterThanOrEqual(0)
  expect(Date.now() - Date.parse(entry.at)).toBeLessThan(10_000)
  expect(JSON.stringify(entry)).not.toContain(token)
})

it('answers in plain words when something breaks', async () => {
  let error: Error = new ToolError('Ask for fewer days.')
  const broken = defineTool({
    name: 'broken',
    title: 'Broken',
    description: 'Breaks.',
    input: z.object({ days: z.number() }),
    run: () => Promise.reject(error),
  })
  tools.push(broken)
  try {
    const app = await connect()
    expect(await ask(app, 'broken', { days: 1 })).toEqual({
      isError: true,
      text: 'Ask for fewer days.',
    })
    error = new Error('password=hunter2 at /app/src/secret.ts:1')
    const logged = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
    const { isError, text } = await ask(app, 'broken', { days: 1 })
    expect(isError).toBe(true)
    expect(text).toMatch(/^Something went wrong in Almanac/)
    expect(text).not.toMatch(/hunter2|secret/)
    expect(logged).toHaveBeenCalledOnce()

    const wrong = await ask(app, 'broken', { days: 'x' })
    expect(wrong.isError).toBe(true)
    expect(wrong.text).toContain('days')
    expect(wrong.text).not.toMatch(/\n\s+at |node_modules/)

    error = new ToolError("This property isn't available to you", 'denied')
    expect((await ask(app, 'broken', { days: 2 })).isError).toBe(true)
    // The wrong arguments never reached the tool, and still count as a call.
    const seen = (await auditEntries()).map(({ outcome, args, error }) => [outcome, args, error])
    expect(seen).toEqual([
      ['error', { days: 1 }, 'Ask for fewer days.'],
      ['error', { days: 1 }, text],
      ['error', { days: 'x' }, wrong.text],
      ['denied', { days: 2 }, "This property isn't available to you"],
    ])

    // An answer that can't be logged is not given.
    vi.spyOn(payload, 'create').mockRejectedValueOnce(new Error('disk full'))
    expect(await ask(app, 'list_my_properties')).toMatchObject({ isError: true })
  } finally {
    tools.pop()
  }
})
