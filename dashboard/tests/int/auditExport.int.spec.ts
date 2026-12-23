import config from '@payload-config'
import { REST_GET } from '@payloadcms/next/routes'
import { getPayload } from 'payload'
import { afterAll, beforeAll, expect, it } from 'vitest'

import { audit } from '@/lib/audit'
import {
  auditEntries,
  auditFilters,
  auditPage,
  auditSort,
  auditSorts,
  csvLine,
  whatHappened,
} from '@/lib/auditLog'

const payload = await getPayload({ config })
const everything = { where: { id: { exists: true } } }
const users: Record<string, { id: number; email: string; token: string }> = {}
const DAY = 86_400_000

const call = (user: string, tool: string, more: object = {}) =>
  audit({ payload }, users[user], { kind: 'mcp_call', clientName: 'Claude', tool, ...more })

beforeAll(async () => {
  await payload.delete({ collection: 'users', ...everything })
  for (const role of ['admin', 'user'] as const) {
    const data = { email: `${role}@example.com`, name: role, password: 'correct horse' }
    // Once an admin exists, only an admin can add someone.
    const by = users.admin && (await payload.findByID({ collection: 'users', id: users.admin.id }))
    const { id } = await payload.create({
      collection: 'users',
      data: { ...data, role },
      ...(by && { user: { ...by, collection: 'users' } }),
    })
    const token =
      role === 'admin' ? (await payload.login({ collection: 'users', data })).token! : ''
    users[role] = { id, email: data.email, token }
  }
  await payload.db.drizzle.execute('truncate audit_log cascade')

  const site = 'sc-domain:foldworks.example'
  await call('user', 'gsc_search_analytics', { properties: [site], args: { site_url: site } })
  await call('user', 'gsc_search_analytics', {
    args: { site_url: 'sc-domain:other.example' },
    outcome: 'denied',
    error: "This property isn't available to you",
  })
  await call('admin', 'ga4_run_report', { properties: ['properties/7'], outcome: 'error' })
  await call('admin', 'ga4_run_report', { args: { property_id: '7' }, outcome: 'denied' })
  await call('admin', 'list_my_properties', { properties: [site, 'properties/7'] })
  await call('user', 'gsc_page_queries', {
    properties: [site],
    args: { page: 'say "hi", twice' },
    clientName: '=HYPERLINK("https://bad.example")',
    at: new Date(Date.now() - 40 * DAY).toISOString(),
  })
})
afterAll(async () => {
  await payload.delete({ collection: 'users', ...everything })
  await payload.destroy()
})

const found = async (query: Record<string, string>) =>
  (await auditPage(payload, auditFilters(new URLSearchParams(query)), 1, 50)).docs
const get = async (query: string, token = users.admin.token) =>
  REST_GET(config)(
    new Request(`http://localhost/api/audit-log/export.csv?${query}`, {
      headers: { authorization: `JWT ${token}` },
    }),
    { params: Promise.resolve({ slug: ['audit-log', 'export.csv'] }) },
  )

it('sorts by every column, over all pages', async () => {
  const all = auditFilters(new URLSearchParams({ days: 'all' }))
  const page = async (sort: string, number: number) =>
    (await auditPage(payload, all, number, 4, auditSort(sort))).docs
  const tools = async (sort: string) =>
    [...(await page(sort, 1)), ...(await page(sort, 2))].map(({ tool }) => tool)
  const up = await tools('3')
  expect(up).toHaveLength(6)
  expect(up).toEqual([...up].sort())
  expect(await tools('-3')).toEqual([...up].reverse())
  for (const [i] of auditSorts.entries()) expect(await tools(`-${i}`)).toHaveLength(6)
  expect(['9', '--1', '1;', undefined].map(auditSort)).toEqual([null, null, null, null])
})

it('filters by user, property, tool, dates and errors', async () => {
  expect(await found({})).toHaveLength(5) // the last 30 days
  expect(await found({ days: 'all' })).toHaveLength(6)
  expect(await found({ user: String(users.user.id), days: 'all' })).toHaveLength(3)
  expect(await found({ tool: 'ga4_run_report' })).toHaveLength(2)
  expect(await found({ errors: '1' })).toHaveLength(3)
  expect(await found({ property: 'sc-domain:foldworks.example' })).toHaveLength(2)
  // Denied calls reached no property, and are found by the one they asked for.
  expect(await found({ property: 'sc-domain:other.example' })).toMatchObject([
    { outcome: 'denied' },
  ])
  expect(await found({ property: 'properties/7' })).toHaveLength(3)
  expect(await found({ property: "x' or 1=1 --", user: '1e99', days: '-5' })).toEqual([])
})

it('exports the rows of the filtered list, in the same order', async () => {
  const res = await get('days=all')
  expect(res.headers.get('content-disposition')).toMatch(
    /^attachment; filename="almanac-audit-\d{4}-\d\d-\d\d\.csv"$/,
  )
  const lines = (await res.text()).trimEnd().split('\r\n')
  expect(lines).toHaveLength(7)
  const list = await found({ days: 'all' })
  expect(lines.slice(1).map((l) => l.split(',')[0])).toEqual(
    list.map(({ at }) => at.slice(0, 19).replace('T', ' ')),
  )
  expect(lines[6]).toContain(`"'=HYPERLINK(""https://bad.example"")"`)
  expect(lines[6]).toContain(String.raw`"{""page"":""say \""hi\"", twice""}"`)

  const errors = await (await get('errors=1')).text()
  expect(errors.trimEnd().split('\r\n')).toHaveLength(4)
})

it('reads a long log in batches without skipping or repeating a row', async () => {
  const at = new Date().toISOString() // the same moment, so only the id tells them apart
  await Promise.all(Array.from({ length: 5 }, () => call('admin', 'same_moment', { at })))
  const ids: number[] = []
  const filters = auditFilters(new URLSearchParams({ days: 'all' }))
  for await (const batch of auditEntries(payload, filters, 2)) ids.push(...batch.map((e) => e.id))
  expect(ids).toEqual((await found({ days: 'all' })).map(({ id }) => id))
  expect(new Set(ids).size).toBe(11)
})

it('is for admins only', async () => {
  expect((await get('', 'nonsense')).status).toBe(403)
})

it('says what an admin did in one sentence', () => {
  const entry = { tool: 'assign_property', args: { user: 'noor@example.com' } } as never
  expect(whatHappened(entry, 'Safi', ['sc-domain:rifai.example'])).toBe(
    'Safi assigned sc-domain:rifai.example to noor@example.com',
  )
})

it('guards every place where a spreadsheet can start a cell', () => {
  const app = (clientName: string) => {
    const at = '2026-12-22T00:00:00.000Z'
    return csvLine({ at, userEmail: 'u', clientName, tool: 't' } as never).slice(22)
  }
  expect(app('=1+1')).toMatch(/^'=1\+1,/)
  expect(app('  @x')).toMatch(/^' {2}@x,/)
  expect(app('x;=1+1')).toMatch(/^x;'=1\+1,/)
  expect(app('x; "=1+1')).toMatch(/^"x;' ""=1\+1",/)
  expect(app('x\t-1')).toMatch(/^x\t'-1,/)
  expect(app('x\n+1')).toMatch(/^"x\n'\+1",/)
  expect(app('\n=1+1')).toMatch(/^"'\n'=1\+1",/)
  expect(app('\r=1+1')).toMatch(/^"'\r'=1\+1",/)
  expect(app('\t=1+1')).toMatch(/^'\t'=1\+1,/)
  expect(app('well-known a=b')).toMatch(/^well-known a=b,/)
})
