import config from '@payload-config'
import { REST_POST } from '@payloadcms/next/routes'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { sendAlerts } from '@/lib/alerts'
import { mailProblem, render, when } from '@/lib/mail'
import { emailResetLink, linkWorks, resetPassword } from '@/lib/resetPassword'
import { claimsOf, renewalDue } from '@/lib/session'
import type { User } from '@/payload-types'

let payload: Payload
let admin: User
let member: User
const password = 'correct horse'
type Mail = { to: string | string[]; subject: string; html: string; text: string }
const mails: Mail[] = []
const broken = { on: false }

beforeAll(async () => {
  payload = await getPayload({ config })
  vi.spyOn(payload, 'sendEmail').mockImplementation(async (mail) => {
    if (broken.on) throw Object.assign(new Error('no'), { code: 'EAUTH' })
    mails.push(mail as Mail)
  })
})
beforeEach(async () => {
  vi.stubEnv('SMTP_HOST', 'mail.example')
  vi.stubEnv('SMTP_FROM', 'almanac@example.com')
  broken.on = false
  await payload.kv.delete('alerts')
  for (const table of ['sync_runs', 'audit_log', 'gsc_properties', 'google_connections', 'users']) {
    await payload.db.drizzle.execute(`truncate ${table} restart identity cascade`)
  }
  admin = await payload.create({
    collection: 'users',
    data: { email: 'admin@example.com', name: 'Admin', password, role: 'admin' },
  })
  member = await payload.create({
    collection: 'users',
    data: { email: 'member@example.com', name: 'Member', password, role: 'user' },
    user: admin,
  })
  mails.length = 0
})
afterAll(() => payload.destroy())

const signIn = (email: string, secret: string) =>
  payload.login({ collection: 'users', data: { email, password: secret } })
const tokenIn = (mail: Mail) => /token=(\w+)/.exec(mail.text)![1]

describe('forgotten password', () => {
  it('sends a link that works once and ends the sessions', async () => {
    const { token: old } = await signIn(admin.email, password)
    await emailResetLink(payload, ' Admin@Example.com ')
    expect(mails).toMatchObject([{ to: admin.email, subject: 'Reset your Almanac password' }])
    const token = tokenIn(mails[0])
    expect(await linkWorks(payload, token)).toBe(true)

    // The database holds only the hash, and the hash is no key.
    const { rows } = await payload.db.drizzle.execute(
      `select reset_password_token as t from users where id = ${admin.id}`,
    )
    expect(rows[0].t).toMatch(/^[0-9a-f]{64}$/)
    expect(await linkWorks(payload, rows[0].t as string)).toBe(false)

    await resetPassword(payload, { token, password: 'new horse', apps: true })
    const headers = new Headers({ authorization: `JWT ${old}` })
    expect((await payload.auth({ headers })).user).toBeNull()
    await expect(signIn(admin.email, password)).rejects.toThrow()
    await signIn(admin.email, 'new horse')

    await expect(
      resetPassword(payload, { token, password: 'again', apps: false }),
    ).rejects.toMatchObject({ name: 'APIError' })
    await vi.waitFor(() => expect(mails).toHaveLength(2))
    expect(mails[1]).toMatchObject({ subject: 'Your Almanac password was changed' })
    const { docs } = await payload.find({ collection: 'audit-log', sort: 'id' })
    const tools = docs.map(({ tool }) => tool)
    expect(tools).toContain('reset_password')
    expect(tools).toContain('sign_out_apps')
    expect(JSON.stringify([docs, mails[1]])).not.toContain('new horse')
  })

  it('signs a user in too', async () => {
    await emailResetLink(payload, member.email)
    const token = tokenIn(mails[0])
    const session = await resetPassword(payload, { token, password: 'other', apps: false })
    const headers = new Headers({ authorization: `JWT ${session}` })
    expect((await payload.auth({ headers })).user).toMatchObject({ id: member.id })
  })

  it('sends nothing to strangers and disabled accounts, and an old link stops', async () => {
    await emailResetLink(payload, 'stranger@example.com')
    expect(mails).toHaveLength(0)
    await emailResetLink(payload, member.email)
    const token = tokenIn(mails[0])
    await payload.update({ collection: 'users', id: member.id, data: { disabled: true } })
    expect(await linkWorks(payload, token)).toBe(false)
    await expect(
      resetPassword(payload, { token, password: 'other', apps: false }),
    ).rejects.toMatchObject({ name: 'APIError' })
    await emailResetLink(payload, member.email)
    expect(mails).toHaveLength(1)
    await payload.update({ collection: 'users', id: member.id, data: { disabled: false } })
    await signIn(member.email, password) // unchanged
    expect(await linkWorks(payload, token)).toBe(false) // not even when enabled again

    await emailResetLink(payload, member.email)
    const late = tokenIn(mails[1])
    expect(await linkWorks(payload, late)).toBe(true)
    await payload.db.drizzle.execute(
      `update users set reset_password_expiration = now() - interval '1 minute'`,
    )
    expect(await linkWorks(payload, late)).toBe(false)
  })

  it('ends an open link when the password or the email changes, and only then', async () => {
    const link = async (email: string) => {
      mails.length = 0
      await emailResetLink(payload, email)
      return tokenIn(mails[0])
    }
    const change = (data: Partial<User>) =>
      payload.update({ collection: 'users', id: member.id, data, user: admin })
    const first = await link(member.email)
    await change({ name: 'Renamed' })
    expect(await linkWorks(payload, first)).toBe(true)
    await change({ password: 'set by an admin' })
    expect(await linkWorks(payload, first)).toBe(false)
    const second = await link(member.email)
    await change({ email: 'moved@example.com' })
    expect(await linkWorks(payload, second)).toBe(false)
    await expect(
      resetPassword(payload, { token: second, password: 'other', apps: false }),
    ).rejects.toMatchObject({ name: 'APIError' })
  })

  it('is closed on the API', async () => {
    for (const path of ['forgot-password', 'reset-password']) {
      const res = await REST_POST(config)(
        new Request(`http://localhost/api/users/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: admin.email, token: 'x', password: 'x' }),
        }),
        { params: Promise.resolve({ slug: ['users', path] }) },
      )
      expect(res.status).toBe(403)
    }
    expect(mails).toHaveLength(0)
  })
})

describe('sessions', () => {
  it('are renewed once a day, and only when kept', async () => {
    const { token } = await signIn(admin.email, password)
    const { iat, exp } = claimsOf(token!)
    expect(exp - iat).toBe(30 * 86_400)
    expect(renewalDue(token, iat + 3600)).toBe(false)
    expect(renewalDue(token, iat + 86_401)).toBe(true)
    const short = Buffer.from(JSON.stringify({ iat, exp: iat + 86_400 })).toString('base64url')
    expect(renewalDue(`x.${short}.x`, iat + 86_401)).toBe(false)
  })
})

describe('the files', () => {
  it('escape what comes from outside and never fill it in twice', async () => {
    const row = { reason: '<b>{{auditLogUrl}}</b> $& "x"', userEmail: 'a@example.com' }
    const { html, text, subject } = await render({
      name: 'requests-failed',
      data: { count: '2 requests', auditLogUrl: 'https://log.example' },
      rows: [row, row],
    })
    expect(subject).toBe('2 requests failed in Almanac')
    expect(html).not.toContain('<b>{{')
    expect(html.match(/&#60;b&#62;\{\{auditLogUrl\}\}/g)).toHaveLength(2)
    expect(text).toContain(row.reason)
    expect(html).not.toContain('more in the request log')
    expect(html + text).not.toMatch(/row:|more:start/)
  })
  it('write a date in full, with its time zone', () => {
    vi.stubEnv('ALMANAC_SYNC_TZ', 'Asia/Kuwait')
    expect(when('2026-12-23T07:06:00Z')).toBe('December 23, 2026 at 10:06 AM (Kuwait time)')
    vi.unstubAllEnvs()
  })
  it('explain a refused login without the password', () => {
    expect(mailProblem({ code: 'EAUTH', response: '535 no' })).toContain('SMTP_PASSWORD')
  })
})

describe('alerts', () => {
  const minutes = (n: number) => new Date(Date.now() + n * 60_000)
  const connect = () =>
    payload.create({
      collection: 'google-connections',
      data: { kind: 'oauth', email: 'g@example.com', secret: 'x', status: 'connected' } as never,
    })
  const property = (name: string, data: object = {}) =>
    payload.create({
      collection: 'gsc-properties',
      data: {
        siteUrl: `https://${name}.example/`,
        propertyType: 'url_prefix',
        enabled: true,
        ...data,
      } as never,
    })
  const run = (propertyRef: number, data: object = {}) =>
    payload.create({
      collection: 'sync-runs',
      data: {
        source: 'gsc',
        propertyRef,
        kind: 'nightly',
        dateStart: '2026-12-01',
        dateEnd: '2026-12-02',
        status: 'failed',
        error: 'Google took too long to answer.',
        finishedAt: new Date().toISOString(),
        ...data,
      } as never,
    })
  const question = (error: string, outcome = 'error') =>
    payload.create({
      collection: 'audit-log',
      data: {
        kind: 'mcp_call',
        user: member.id,
        userEmail: member.email,
        clientName: 'Claude',
        tool: 'gsc_search_analytics',
        properties: ['https://a.example/'],
        outcome,
        error,
      } as never,
    })

  it('sends nothing without mail settings or for what failed before them', async () => {
    await question('old')
    vi.stubEnv('SMTP_HOST', '')
    await sendAlerts(payload)
    vi.stubEnv('SMTP_HOST', 'mail.example')
    await sendAlerts(payload)
    expect(mails).toHaveLength(0)
  })

  it('tells about a lost connection once, and again after it worked', async () => {
    const { id } = await connect()
    const set = (status: 'connected' | 'needs_attention') =>
      payload.update({ collection: 'google-connections', id, data: { status } })
    await property('a', { access: [{ connection: id }] })
    await set('needs_attention')
    await sendAlerts(payload)
    await sendAlerts(payload)
    expect(mails).toHaveLength(1)
    expect(mails[0]).toMatchObject({
      to: [admin.email],
      subject: 'Google connection lost: g@example.com',
    })
    expect(mails[0].text).toContain('Properties: 1 stopped')
    expect(mails[0].html).toContain('1 property stopped updating')
    expect(mails[0].html + mails[0].text).not.toContain('{{')
    await set('connected')
    await sendAlerts(payload)
    await set('needs_attention')
    await sendAlerts(payload)
    expect(mails).toHaveLength(2)
  })

  it('puts a night of failed syncs in one email, when the night is over', async () => {
    const { id } = await connect()
    const on = { activeConnection: id, lastError: 'x' }
    const [a, b, fine] = [
      await property('a', on),
      await property('b', on),
      await property('fine', { activeConnection: id }),
    ]
    await sendAlerts(payload)
    await run(a.id)
    await run(fine.id) // a later sync worked
    const last = await run(b.id, { status: 'running', finishedAt: null })
    await sendAlerts(payload)
    expect(mails).toHaveLength(0)
    await payload.update({
      collection: 'sync-runs',
      id: last.id,
      data: { status: 'failed', error: 'Refused', finishedAt: new Date().toISOString() },
    })
    broken.on = true
    await sendAlerts(payload)
    broken.on = false
    await sendAlerts(payload)
    await sendAlerts(payload)
    expect(mails).toHaveLength(1)
    expect(mails[0].subject).toBe('Sync failed for 2 of 3 properties')
    expect(mails[0].text).toContain('Refused')
    expect(mails[0].text).toContain('https://a.example/ (Search Console)')
    expect(mails[0].text).not.toContain('fine.example')
    expect(mails[0].text).toContain('It will try again at the next nightly sync.')
    expect(mails[0].html.match(/Last good sync: never/g)).toHaveLength(2)
    expect(mails[0].html + mails[0].text).not.toMatch(/\{\{|row:/)

    await run(a.id, { kind: 'backfill' })
    await sendAlerts(payload)
    expect(mails[1].subject).toBe('Sync failed for 1 of 3 properties')
    expect(mails[1].text).toContain('press "Try again"')
    expect(mails[1].text).toContain('First backfill. Last good sync')
  })

  it('groups failed requests, one email an hour, and leaves refusals out', async () => {
    await sendAlerts(payload)
    await question('Bad date')
    await question('Bad date')
    await question("This property isn't available to you", 'denied')
    await sendAlerts(payload)
    expect(mails).toHaveLength(1)
    expect(mails[0].subject).toBe('2 requests failed in Almanac')
    expect(mails[0].text).toContain('Asked by member@example.com from Claude, 2 times')
    expect(mails[0].text).not.toContain("isn't available")
    for (let i = 0; i < 12; i++) await question(`Problem ${i}`)
    await sendAlerts(payload, minutes(30))
    expect(mails).toHaveLength(1)
    await sendAlerts(payload, minutes(61))
    expect(mails).toHaveLength(2)
    expect(mails[1].text).toContain('And 2 more in the request log.')
    expect(mails[1].html + mails[1].text).not.toMatch(/\{\{|row:|more:/)
  })
})
