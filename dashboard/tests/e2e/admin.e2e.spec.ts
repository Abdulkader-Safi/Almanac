import {
  Client,
  StreamableHTTPClientTransport,
  type OAuthClientInformationMixed,
  type OAuthClientProvider,
  type OAuthTokens,
} from '@modelcontextprotocol/client'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { AddressInfo } from 'node:net'

import { startUmami } from '../umamiStub'
import { openMailbox } from './mailbox'

const password = 'correct horse'
const owner = { name: 'Owner', email: 'owner@example.com' }
const second = { name: 'Second Admin', email: 'second@example.com' }
const member = { name: 'Member', email: 'member@example.com' }

const adminPages = ['', '/connections', '/gsc', '/ga4', '/umami', '/users', '/audit-log'].map(
  (path) => `/admin${path}`,
)

async function signIn(page: Page, email: string, secret = password) {
  await page.goto('/admin/sign-in')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(secret)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

/** WCAG 2.2 AA, as far as a machine can tell. */
const accessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect.soft(violations.map(({ id, nodes }) => [id, ...nodes.map(({ html }) => html)])).toEqual([])
}
/** On a phone the day table scrolls. No head runs into the next one and nothing in it is cut. */
async function dayTableFits(page: Page) {
  const size = page.viewportSize()!
  for (const width of [440, 320]) {
    await page.setViewportSize({ width, height: 900 })
    const tight = await page.locator('details table').evaluate((table) =>
      [...table.querySelectorAll('th, td')]
        .filter((cell) => {
          const box = cell.getBoundingClientRect()
          const parts = [...cell.querySelectorAll('button, svg')].map((e) =>
            e.getBoundingClientRect(),
          )
          return (
            cell.scrollWidth > cell.clientWidth ||
            parts.some(({ left, right }) => left < box.left || right > box.right)
          )
        })
        .map((cell) => cell.textContent),
    )
    expect(tight, `${width}px`).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await page.setViewportSize(size)
}
/** A toast is there twice for a moment: on screen, and in the line screen readers get. */
const toasted = (page: Page, message: string | RegExp) =>
  expect(page.getByText(message).first()).toBeVisible()
const overview = (page: Page) => page.getByRole('heading', { name: 'Overview' })

/** A user who asks for an admin page gets their properties instead. */
async function expectOnlyProperties(page: Page) {
  for (const path of adminPages.filter((path) => !/(gsc|ga4|umami)$/.test(path))) {
    await page.goto(path)
    await expect(page, path).toHaveURL('/admin/gsc')
  }
}
async function expectRefusedEverywhere(page: Page) {
  for (const path of adminPages) {
    await page.goto(path)
    await expect(page, path).toHaveURL('/admin/sign-in')
  }
}

// One story on one database: each test starts where the last one ended.
test.describe.configure({ mode: 'serial' })

test('an empty database offers the first admin, once', async ({ page, browser }) => {
  const late = await (await browser.newContext()).newPage()
  for (const p of [page, late]) {
    await p.goto('/admin')
    await expect(p.getByRole('heading', { name: 'Create the first admin' })).toBeVisible()
  }
  for (const p of [page, late]) {
    await p.getByLabel('Name').fill(owner.name)
    await p.getByLabel('Email').fill(p === page ? owner.email : 'late@example.com')
    await p.getByLabel('Password').fill(password)
    await p.getByRole('button', { name: 'Create admin' }).click()
    // The second one still had the form open. It gets the sign-in page and no account.
    await expect(
      p.getByRole('heading', { name: p === page ? 'Overview' : 'Sign in' }),
    ).toBeVisible()
  }
  await expect(page.getByRole('link', { name: 'Users 1' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Set up Almanac' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Connect accounts' })).toHaveCount(2) // menu, step 1

  for (const user of [
    { ...second, role: 'admin' },
    { ...member, role: 'user' },
  ]) {
    const res = await page.request.post('/api/users', { data: { ...user, password } })
    expect(res.status()).toBe(201)
  }
})

test('signed out, every admin page shows sign-in', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL('/admin/sign-in')
  await expectRefusedEverywhere(page)
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})

test('a wrong password and an unknown email get the same message', async ({ page }) => {
  for (const [email, secret] of [
    [owner.email, 'nope'],
    ['stranger@example.com', password],
  ]) {
    await signIn(page, email, secret)
    await expect(page.getByText('Email or password is wrong')).toBeVisible()
    await expect(page.getByLabel('Email')).toHaveValue(email)
  }
})

test('a user without properties gets no admin page', async ({ page }) => {
  await signIn(page, member.email)
  await expect(page.getByText('Your admin can assign one to you.')).toBeVisible()
  await expect(page.getByRole('link', { name: /Connect/ })).toHaveCount(0)
  await expectOnlyProperties(page)
})

test('an admin made a user or disabled mid-session is out at once', async ({ page, browser }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  const other = await (await browser.newContext()).newPage()
  await signIn(other, second.email)
  await expect(overview(other)).toBeVisible()

  const change = (data: object) =>
    page.request.patch(`/api/users?where[email][equals]=${second.email}`, { data })

  expect((await change({ role: 'user' })).status()).toBe(200)
  await expectOnlyProperties(other)

  expect((await change({ role: 'admin', disabled: true })).status()).toBe(200)
  await expectRefusedEverywhere(other)
  await signIn(other, second.email)
  await expect(other.getByText('This account is disabled, ask your admin')).toBeVisible()

  // Moving between pages inside the app is checked too, not only a full load.
  expect((await change({ disabled: false })).status()).toBe(200)
  await other.goto('/admin')
  await expect(overview(other)).toBeVisible()
  expect((await change({ disabled: true })).status()).toBe(200)
  await other.getByRole('link', { name: 'Audit log' }).click()
  await expect(other).toHaveURL('/admin/sign-in')
})

test('the account menu signs out and ends the session', async ({ page, context }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  const cookies = await context.cookies()
  await page.getByRole('button', { name: owner.name }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL('/admin/sign-in?signed-out') // where the browser ends notifications

  await context.addCookies(cookies) // a copied cookie is no use after sign-out
  await expectRefusedEverywhere(page)
})

test('the account menu switches the theme, and the browser remembers it', async ({ page }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.goto('/')
  await expect(page).toHaveURL('/admin')
  const html = page.locator('html')
  const bar = page.locator('meta[name="theme-color"]')
  const choose = async (name: string) => {
    await page.getByRole('button', { name: owner.name }).click()
    await page.getByRole('menuitem', { name, exact: true }).click()
  }
  await expect(html).not.toHaveClass(/dark/)
  await choose('Use dark theme')
  await expect(html).toHaveClass(/dark/)
  await expect(bar).toHaveAttribute('content', '#0b1413')

  // It comes from the server, so the page never shows in light first. Sign-out keeps it.
  expect(await (await page.request.get('/admin')).text()).toMatch(/<html[^>]*\bdark\b/)
  await choose('Sign out')
  await expect(page).toHaveURL('/admin/sign-in?signed-out')
  await page.reload()
  await expect(html).toHaveClass(/dark/)

  await signIn(page, owner.email)
  await choose('Use light theme')
  await expect(html).not.toHaveClass(/dark/)
  await expect(bar).toHaveAttribute('content', '#ebefee')
  await page.reload()
  await expect(html).not.toHaveClass(/dark/)
})

test('Connect accounts: empty, cancelled, and a file that is not a key', async ({ page }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.goto('/admin/connections?error=cancelled')
  await expect(page.getByText('The Google page was closed or declined')).toBeVisible()
  await expect(page.getByText('No accounts connected')).toBeVisible()

  await page.getByRole('button', { name: 'Connect account' }).first().click()
  await expect(page.getByRole('menuitem', { name: /^Google account/ })).toHaveAttribute(
    'href',
    '/api/google/connect',
  )
  await page.getByRole('menuitem', { name: /^Google service account/ }).click()
  const dialog = page.getByRole('dialog')
  const add = dialog.getByRole('button', { name: 'Add service account' })
  const choose = (name: string, content: object) =>
    dialog.locator('input[type=file]').setInputFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(content)),
    })
  await choose('client_secret.json', { web: {} })
  await expect(dialog.getByText('This is an OAuth client file')).toBeVisible()
  await expect(add).toBeDisabled()
  const email = 'reader@project.iam.gserviceaccount.com'
  await choose('key.json', { type: 'service_account', client_email: email })
  await expect(dialog.getByText(email)).toBeVisible()
  await add.click() // it has no private key, so the server refuses it
  await expect(dialog.getByText("This isn't a service account key")).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
})

test('Connect accounts: every state, the switches and a disconnect', async ({ page }) => {
  const { env } = test.info().config.metadata as { env: Record<string, string> }
  execFileSync('pnpm', ['payload', 'run', 'tests/e2e/seed.ts'], { env: { ...process.env, ...env } })
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await expect(page.getByText('seo@cedarandsalt.example needs attention')).toBeVisible()
  await expect(page.getByText('of 15 Google shows')).toBeVisible()
  await page.getByRole('link', { name: '4 properties of seo@cedarandsalt.example' }).click()
  await expect(page.getByRole('heading', { name: 'seo@cedarandsalt.example' })).toBeVisible()
  await page.getByRole('link', { name: 'Connect accounts 4' }).click()

  const broken = page.getByText(/Its 4 enabled properties answer from history and don't sync/)
  await expect(broken).toBeVisible()
  await expect(page.getByRole('link', { name: 'Reconnect' })).toHaveAttribute(
    'href',
    '/api/google/connect?email=seo%40cedarandsalt.example',
  )
  await expect(page.getByText('Search Console only')).toBeVisible()

  await page.getByRole('link', { name: 'seo@cedarandsalt.example' }).click()
  await expect(page.getByText('Google ended this login on')).toBeVisible()
  await expect(page.getByText('No working connection')).toHaveCount(4)

  await page.getByRole('link', { name: 'Connect accounts', exact: true }).click()
  await page.getByRole('link', { name: 'team@foldworks.example' }).click()
  await expect(page.getByText("Google didn't give access")).toBeVisible()

  await page.goto('/admin/connections')
  await page.getByRole('link', { name: 'anna@mapleandpine.example' }).click()
  await expect(page.getByText('4 of 5 on')).toBeVisible()
  await expect(page.getByText('This connection, 1 fallback')).toHaveCount(1)
  // The screen changes first and saves after, so wait for the save before reloading.
  const saves = async (click: Promise<void>) => {
    const save = page.waitForResponse((res) => res.request().method() === 'PATCH')
    await click
    expect((await save).status()).toBe(200)
  }
  await saves(page.getByRole('switch', { name: 'sc-domain:pine-studio.example' }).click())
  await expect(page.getByText('3 of 5 on')).toBeVisible()
  await page.reload()
  await expect(page.getByText('3 of 5 on')).toBeVisible()
  await saves(page.getByRole('button', { name: 'Turn all on: GSC properties' }).click())
  await expect(page.getByText('5 of 5 on')).toBeVisible()
  await page.reload()
  await expect(page.getByText('5 of 5 on')).toBeVisible()

  await page.getByRole('button', { name: 'Disconnect' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('7 properties will stop syncing')).toBeVisible()
  await expect(
    dialog.getByText('sc-domain:foldworks.example switches to team@foldworks.example.'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('7 no longer sync. 1 moved to another connection.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Connect again' })).toBeVisible()
  await expect(page.getByText('Disconnected by')).toBeVisible()
  await expect(page.getByText('Owner, 2')).toHaveCount(1)
})

test('Users: create with properties, edit, disable, reset and delete', async ({ page }) => {
  const lina = { name: 'Lina Farah', email: 'lina@cedarandsalt.example' }
  const canSignIn = async (secret: string) => {
    // The API refuses user accounts with 403 after a right password, and says 401 to a wrong one.
    const data = { email: lina.email, password: secret }
    const res = await page.request.post('/api/users/login', { data })
    return res.status() === 403 ? (await res.json()).errors[0].message : false
  }
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.getByRole('link', { name: 'Users 3' }).click()
  await page.getByRole('link', { name: 'Create a user' }).click()

  await page.getByLabel('Name').fill(lina.name)
  await page.getByLabel('Email').fill(owner.email)
  const secret = await page.getByLabel('Password').inputValue()
  expect(secret).toMatch(/^[a-z]+-[a-z]+-\d\d-[a-z]+$/)
  await page.getByText('sc-domain:cedarandsalt.example').click()
  await page.getByText('Cedar & Salt Shop').click()
  await expect(page.getByText('1 of 9 picked')).toBeVisible()
  await page.getByRole('button', { name: 'Create user' }).click()
  await expect(page.getByText('Another account already uses this email.')).toBeVisible()
  await page.getByLabel('Email').fill(lina.email)
  await page.getByRole('button', { name: 'Create user' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Lina can sign in now')).toBeVisible()
  await expect(dialog.getByText(secret)).toBeVisible()
  await dialog.getByRole('button', { name: 'Done' }).click()
  expect(await canSignIn(secret)).toContain('Only admins')

  await page.getByLabel('Find a user').fill('lina')
  await expect(page.getByRole('row')).toHaveCount(2)
  await expect(page.getByText('1 GSC, 1 GA4')).toBeVisible()
  await page.getByRole('link', { name: lina.name }).click()

  await page.getByRole('button', { name: 'Remove Cedar & Salt Shop' }).click()
  await expect(page.getByText('Removed when you save')).toBeVisible()
  await page.getByLabel('Name').fill('Lina F')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('heading', { name: 'Lina F' })).toBeVisible()
  await expect(page.getByText('No GA4 properties')).toBeVisible()

  await page.getByRole('button', { name: 'Change GSC properties' }).click()
  await dialog.getByLabel('Find a property').fill('shop')
  await dialog.getByText('https://shop.cedarandsalt.example/').click()
  await expect(dialog.getByText('2 of 9 picked')).toBeVisible()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden() // it closes once the save is through
  await expect(page.getByText('2 of 9', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('https://shop.cedarandsalt.example/')).toBeVisible()

  await page.getByRole('switch', { name: 'Can sign in' }).click()
  await expect(page.getByText("Lina can't sign in")).toBeVisible()
  expect(await canSignIn(secret)).toContain('disabled')
  await page.getByRole('switch', { name: 'Can sign in' }).click()
  await expect(page.getByText("Lina can't sign in")).toBeHidden()

  await page.getByRole('button', { name: 'Set a new password' }).click()
  await dialog.getByLabel('New password').fill('copper-lantern-52-reef')
  await dialog.getByRole('button', { name: 'Set password' }).click()
  await expect(dialog).toBeHidden()
  expect(await canSignIn(secret)).toBe(false)
  expect(await canSignIn('copper-lantern-52-reef')).toContain('Only admins')

  await page.getByRole('button', { name: 'Delete' }).click()
  await dialog.getByRole('button', { name: 'Delete user' }).click()
  await expect(page).toHaveURL('/admin/users')
  await expect(page.getByText(lina.email)).toBeHidden()
  expect(await canSignIn('copper-lantern-52-reef')).toBe(false)
})

test('Your account: the only admin stays an admin who can sign in', async ({ page }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.getByRole('button', { name: owner.name }).click()
  await page.getByRole('menuitem', { name: 'Your account' }).click()
  await expect(page.getByText('first admin')).toBeVisible()
  await expect(page.getByText('You are the only admin, so this stays on')).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Can sign in' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await page.getByLabel('Role').selectOption('user')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('This is the only admin who can sign in.')).toBeVisible()
})

test('AI app sign-in: every state, on desktop and phone', async ({ page, browser }) => {
  const register = async (client_name: string, ...redirect_uris: string[]) => {
    const res = await page.request.post('/oauth/register', { data: { client_name, redirect_uris } })
    expect(res.status()).toBe(201)
    return (await res.json()).client_id as string
  }
  const link = (client_id: string, redirect_uri: string, extra = {}) =>
    `/oauth/authorize?${new URLSearchParams({
      client_id,
      redirect_uri,
      response_type: 'code',
      code_challenge: 'x'.repeat(43),
      code_challenge_method: 'S256',
      resource: 'http://localhost:3100/mcp',
      state: 'a&b',
      ...extra,
    })}`
  const back = 'https://app.example/cb'
  const web = await register('Claude', back)
  const local = await register('Claude Code', 'http://localhost/callback')

  const admin = await (await browser.newContext()).newPage()
  await signIn(admin, owner.email)
  await expect(overview(admin)).toBeVisible()
  const { docs } = await (await admin.request.get('/api/users?limit=100')).json()
  const { id } = docs.find((user: { email: string }) => user.email === member.email)
  const setDisabled = async (disabled: boolean) => {
    const res = await admin.request.patch(`/api/users/${id}`, { data: { disabled } })
    expect(res.status()).toBe(200)
  }

  const submit = async (secret: string, email = member.email) => {
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password').fill(secret)
    await page.getByRole('button', { name: 'Sign in' }).click()
  }

  for (const size of [
    { width: 1512, height: 944 },
    { width: 320, height: 640 },
  ]) {
    await page.setViewportSize(size)
    const fits = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(size.width)

    const opened = await page.goto(link(web, back))
    expect(opened!.headers()['x-frame-options']).toBe('DENY')
    await expect(
      page.getByRole('heading', { name: 'Claude wants to read your analytics through Almanac' }),
    ).toBeVisible()
    await expect(page.getByText('You go back to app.example after this.')).toBeVisible()
    await expect(page.getByText('an app on this computer')).toBeHidden()
    await fits()
    await accessible(page)

    await submit('nope')
    await expect(page.getByText('Email or password is wrong')).toBeVisible()
    await expect(page.getByLabel('Email')).toHaveValue(member.email)
    await fits()
    await accessible(page)

    await setDisabled(true)
    await submit(password)
    await expect(page.getByText('This account is disabled, ask your admin')).toBeVisible()
    await fits()
    await setDisabled(false)

    for (const extra of [
      { redirect_uri: 'https://evil.example/cb' },
      { client_id: 'unknown' },
      { code_challenge_method: 'plain' },
      { resource: 'https://other.example/mcp' },
    ]) {
      await page.goto(link(web, back, extra))
      await expect(page.getByRole('heading', { name: 'This sign-in link is broken' })).toBeVisible()
      await expect(page.getByText('Start again from your AI app.')).toBeVisible()
      await expect(page.getByLabel('Password')).toHaveCount(0)
    }
    await fits()
    await accessible(page)
  }

  // An app on this computer gets the warning, may use any port, and gets its code there.
  const port = 'http://localhost:45678/callback'
  for (const [client, address] of [
    [web, back],
    [local, port],
  ]) {
    await page.route(`${address}?*`, (route) => route.fulfill({ body: 'back in the app' }))
    await page.goto(link(client, address))
    await expect(page.getByText('This sends you to an app on this computer')).toBeVisible({
      visible: client === local,
    })
    await submit(password)
    await expect(page.getByText('back in the app')).toBeVisible()
    const url = new URL(page.url())
    expect(url.origin + url.pathname).toBe(address)
    expect(url.searchParams.get('code')).toMatch(/^[\w-]{43}$/)
    expect(url.searchParams.get('state')).toBe('a&b')
    expect(url.searchParams.get('iss')).toBe('http://localhost:3100')
  }

  // The dashboard shows which apps are signed in once they fetch their tokens, and signs them out.
  const code_verifier = 'v'.repeat(43)
  const code_challenge = createHash('sha256').update(code_verifier).digest('base64url')
  await page.goto(link(web, back, { code_challenge }))
  await submit(password)
  await expect(page.getByText('back in the app')).toBeVisible()
  const form = {
    grant_type: 'authorization_code',
    client_id: web,
    code: new URL(page.url()).searchParams.get('code')!,
    code_verifier,
    redirect_uri: back,
  }
  const res = await page.request.post('/oauth/token', { form })
  expect(res.status()).toBe(200)
  const { refresh_token } = await res.json()
  await admin.goto(`/admin/users/${id}`)
  await expect(admin.getByText('Claude', { exact: true })).toBeVisible()
  await admin.getByRole('button', { name: 'Set a new password' }).click()
  await expect(admin.getByRole('checkbox', { name: 'Sign out their AI apps too' })).toBeChecked()
  await admin.getByRole('button', { name: 'Set password' }).click()
  await expect(admin.getByText('No AI app')).toBeVisible()
  const again = { grant_type: 'refresh_token', client_id: web, refresh_token }
  expect((await page.request.post('/oauth/token', { form: again })).status()).toBe(400)

  // An email nobody has locks like a real one, so the message gives nothing away.
  await page.goto(link(web, back))
  for (let i = 0; i < 10; i++) {
    const data = { email: 'nobody@example.com', password: 'nope' }
    expect((await page.request.post('/api/users/login', { data })).status()).toBe(401)
  }
  await submit('nope', 'nobody@example.com')
  await expect(page.getByText('Too many attempts, try again in 15 minutes')).toBeVisible()
  await expect(page.getByLabel('Password')).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeDisabled()
})

test('an MCP client connects by itself: register, sign in, ask, refresh, lose access', async ({
  page,
  browser,
}) => {
  const admin = await (await browser.newContext()).newPage()
  await signIn(admin, owner.email)
  await expect(overview(admin)).toBeVisible()
  const found = await (await admin.request.get('/api/gsc-properties?limit=100&sort=siteUrl')).json()
  const { id: property, siteUrl } = found.docs.find((p: { enabled: boolean }) => p.enabled)
  const data = { name: 'Noor', email: 'noor@example.com', password, gscProperties: [property] }
  const made = await admin.request.post('/api/users', { data: { ...data, role: 'user' } })
  expect(made.status()).toBe(201)
  const user = `/api/users/${(await made.json()).doc.id}`

  const redirectUrl = 'http://localhost:45679/callback'
  let info: OAuthClientInformationMixed | undefined
  let tokens: OAuthTokens | undefined
  let verifier = ''
  let signInAt = ''
  const authProvider: OAuthClientProvider = {
    redirectUrl,
    clientMetadata: {
      client_name: 'Test app',
      redirect_uris: [redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    clientInformation: () => info,
    saveClientInformation: (next) => void (info = next),
    tokens: () => tokens,
    saveTokens: (next) => void (tokens = next),
    redirectToAuthorization: (url) => void (signInAt = url.href),
    saveCodeVerifier: (next) => void (verifier = next),
    codeVerifier: () => verifier,
  }
  const transport = () =>
    new StreamableHTTPClientTransport(new URL('http://localhost:3100/mcp'), { authProvider })
  const ask = async () => {
    const client = new Client({ name: 'test', version: '1' })
    await client.connect(transport())
    const { content } = await client.callTool({ name: 'list_my_properties', arguments: {} })
    await client.close()
    return JSON.parse((content as { text: string }[])[0].text)
  }

  const first = transport()
  await expect(new Client({ name: 'test', version: '1' }).connect(first)).rejects.toThrow()
  await page.route(`${redirectUrl}?*`, (route) => route.fulfill({ body: 'back in the app' }))
  await page.goto(signInAt)
  await page.getByLabel('Email').fill(data.email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('back in the app')).toBeVisible()
  await first.finishAuth(new URL(page.url()).searchParams)
  expect(await ask()).toMatchObject({ gsc: [{ site_url: siteUrl }], ga4: [] })

  // An access token that stopped working makes the client refresh without asking anyone.
  const before = tokens!
  tokens = { ...before, access_token: 'expired' }
  expect(await ask()).toMatchObject({ gsc: [{ site_url: siteUrl }] })
  expect(tokens.refresh_token).not.toBe(before.refresh_token)

  await admin.request.patch(user, { data: { gscProperties: [] } })
  expect(await ask()).toMatchObject({ gsc: [], ga4: [] })
  await admin.request.patch(user, { data: { disabled: true } })
  await expect(ask()).rejects.toThrow()

  // Every step above is in the audit log, and "See their calls" opens it for this user.
  await admin.goto('/admin/users')
  await expect(admin.getByRole('row', { name: /noor@example.com/ })).toContainText(/\d\d:\d\d/)
  await admin.getByRole('link', { name: 'Noor' }).click()
  await admin.getByRole('link', { name: 'See their calls' }).click()
  await expect(admin.getByRole('button', { name: /User noor@example.com/ })).toBeVisible()
  const rows = admin.getByRole('row')
  await expect(rows).toHaveCount(5) // the head, three questions, one sign-in
  await expect(rows.nth(1)).toContainText('list_my_properties')
  await expect(rows.nth(2)).toContainText(siteUrl)
  await expect(rows.nth(4)).toContainText('sign_in')
  await admin.getByRole('button', { name: /User noor@example.com/ }).click()
  await admin.getByRole('menuitemradio', { name: 'All' }).click()
  await expect(rows.nth(1)).toContainText('disable_user')
  await expect(rows.nth(1)).toContainText('noor@example.com')

  // An entry opens beside the list, and closing it goes back to the same place.
  await admin
    .getByRole('link', { name: /Open assign_property/ })
    .first()
    .click()
  const drawer = admin.getByRole('dialog', { name: 'assign_property' })
  await expect(drawer).toContainText(`assigned ${siteUrl} to noor@example.com`)
  await expect(drawer.getByRole('link', { name: 'Open Noor' })).toBeVisible()
  await admin.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(admin.getByRole('link', { name: /Open assign_property/ }).first()).toBeFocused()

  await admin.getByRole('button', { name: 'Tool All' }).click()
  await admin.getByRole('menuitemradio', { name: 'disable_user' }).click()
  await expect(admin.getByRole('button', { name: 'Tool disable_user' })).toBeVisible()
  const matches = parseInt(await admin.getByText(/^\d+ of \d+$/).innerText())
  await expect(rows).toHaveCount(matches + 1) // the head
  const file = admin.waitForEvent('download')
  await admin.getByRole('button', { name: 'Export CSV' }).click()
  expect((await file).suggestedFilename()).toMatch(/^almanac-audit-.*\.csv$/)
  const csv = readFileSync(await (await file).path(), 'utf8')
    .trimEnd()
    .split('\r\n')
  expect(csv).toHaveLength(matches + 1)
  expect(csv.slice(1).every((line) => line.includes('disable_user'))).toBe(true)
  await toasted(admin, /almanac-audit-.*csv downloaded/)

  await admin.getByRole('switch', { name: 'Errors and denied only' }).click()
  await expect(admin.getByRole('heading', { name: 'Nothing matches' })).toBeVisible()
  await expect(admin.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  await admin.getByRole('link', { name: 'Clear filters' }).click()
  await expect(rows.nth(1)).toContainText('disable_user')

  // The database sorts, so the order holds over every page, and a link keeps it.
  await admin.getByRole('button', { name: 'Tool or action' }).click()
  await expect(admin).toHaveURL(/sort=3$/)
  await expect(rows.nth(1)).toContainText('assign_property')
  await admin.getByRole('button', { name: 'Next' }).click()
  await expect(admin).toHaveURL(/sort=3&page=2/)
  await expect(admin.getByText(/^16 to /)).toBeVisible()
  await expect(admin.getByRole('columnheader', { name: 'Tool or action' })).toHaveAttribute(
    'aria-sort',
    'ascending',
  )
})

test('Properties: every sync state, a re-sync and a retry', async ({ page }) => {
  const { env } = test.info().config.metadata as { env: Record<string, string> }
  execFileSync('pnpm', ['payload', 'run', 'tests/e2e/seed.ts'], { env: { ...process.env, ...env } })
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.getByRole('link', { name: 'GSC properties 9' }).click()

  const rows = page.getByRole('row')
  await expect(rows).toHaveCount(10)
  await expect(rows.nth(1)).toContainText('Failed')
  await expect(rows.nth(4)).toContainText('62%')
  await expect(rows.last()).toContainText('old-portfolio.example')
  await page.getByRole('button', { name: 'Sync All' }).click()
  await page.getByRole('menuitemradio', { name: 'Failed' }).click()
  await expect(rows).toHaveCount(4)
  await page.getByLabel('Find a property').fill('nothing')
  await expect(page.getByText('No property matches')).toBeVisible()

  // A backfill shows how far it is.
  await page.goto('/admin/gsc')
  await page.getByRole('link', { name: 'sc-domain:mapleandpine.example' }).click()
  await expect(page.getByText('9 of 16 months saved')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Re-sync dates' })).toBeHidden()

  // Re-sync: wrong dates are refused in the dialog, right ones end up in the list of runs.
  await page.getByRole('link', { name: 'GSC properties', exact: true }).click()
  await page.getByRole('link', { name: 'sc-domain:foldworks.example' }).click()
  await expect(page.getByText('Took 48 seconds')).toBeVisible()
  await expect(page.getByText('In use')).toBeVisible()
  await expect(page.getByText('Fallback')).toBeVisible()
  await page.getByRole('button', { name: 'Re-sync dates' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Google keeps 16 months')).toBeVisible()
  const to = await dialog.getByLabel('To').inputValue()
  await dialog.getByLabel('From').fill('2020-01-01')
  await expect(dialog.getByRole('alert')).toContainText('Pick days from')
  await expect(dialog.getByRole('button', { name: 'Re-sync', exact: true })).toBeDisabled()
  await dialog.getByLabel('From').fill(to)
  await dialog.getByRole('button', { name: 'Re-sync 1 day' }).click()
  await toasted(page, 'Re-sync started')
  await expect(rows.nth(1)).toContainText('Queued')
  await expect(rows.nth(1)).toContainText(`Asked for by ${owner.name}`)

  // A failure says why. With a broken login it offers that login, otherwise another try.
  await page.goto('/admin/gsc')
  await page.getByRole('link', { name: 'sc-domain:cedarandsalt.example' }).click()
  await expect(page.getByText("seo@cedarandsalt.example can't sign in to Google.")).toBeVisible()
  await expect(page.getByRole('link', { name: 'Reconnect' })).toBeVisible()
  await page.goto('/admin/gsc')
  await page.getByRole('link', { name: 'https://journal.foldworks.example/' }).click()
  await page.getByRole('button', { name: 'Try again' }).click()
  await toasted(page, 'Sync started')
  await expect(rows.nth(1)).toContainText('Queued')

  // Switched off, and a GA4 property that waits for its quota.
  await page.goto('/admin/gsc')
  await page.getByRole('link', { name: 'sc-domain:old-portfolio.example' }).click()
  await expect(page.getByText('Off. Nothing is fetched.')).toBeVisible()
  await expect(page.getByText('No sync runs')).toBeVisible()
  await page.getByRole('switch', { name: 'Sync sc-domain:old-portfolio.example' }).click()
  await expect(page.getByText('Every night at 03:00')).toBeVisible()
  await expect(rows.nth(1)).toContainText('Backfill')
  await page.goto('/admin/ga4')
  await page.getByRole('link', { name: 'Foldworks' }).click()
  await expect(page.getByText(/Backfill paused until \d\d:\d\d/)).toBeVisible()
  await expect(page.getByText('Google tokens today')).toBeVisible()
  await expect(page.getByText('0 of 14,000 used this hour')).toBeVisible()
  expect((await page.goto('/admin/gsc/999999'))!.status()).toBe(404)
  expect((await page.goto('/admin/nonsense'))!.status()).toBe(404)
})

test('a link loads its page when pointed at, and not before', async ({ page }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  const ahead: string[] = []
  page.on('request', (request) => {
    if (request.headers()['next-router-prefetch'] || request.headers()['rsc'])
      ahead.push(new URL(request.url()).pathname)
  })
  await page.goto('/admin/gsc', { waitUntil: 'networkidle' })
  expect(ahead).toEqual([])

  const users = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Users' })
  await users.hover()
  await expect.poll(() => ahead).toContain('/admin/users')
  await page.waitForLoadState('networkidle')
  const asked = ahead.length
  await users.click()
  await expect(page.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible()
  expect(ahead).toHaveLength(asked)
})

test('A property shows its search data, and the sync one tab away', async ({ page }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.goto('/admin/gsc')
  await page.getByRole('link', { name: 'sc-domain:harborlight.example' }).click()
  await expect(page.getByText(/compared with/)).toBeVisible()
  await accessible(page)

  // Each figure switches its line on or off, the last one stays, and the arrow keys read them all.
  await expect(page.getByRole('heading', { name: 'Clicks per day' })).toBeVisible()
  const figures = page.getByRole('group', { name: 'What the chart shows' })
  const figure = (name: RegExp) => figures.getByRole('button', { name })
  await figure(/^Clicks/).press('Enter')
  await expect(figure(/^Clicks/)).toHaveAttribute('aria-pressed', 'true')
  await figure(/^Average position/).click()
  await expect(
    page.getByRole('heading', { name: 'Clicks and average position per day' }),
  ).toBeVisible()
  const chart = page.getByRole('application', { name: 'Clicks, Average position over time' })
  const reading = page.locator('.recharts-tooltip-wrapper:visible')
  await chart.focus()
  await page.keyboard.press('ArrowRight')
  const first = await reading.first().innerText()
  await page.keyboard.press('ArrowRight')
  await expect(reading.first()).not.toHaveText(first)
  await expect(reading.first()).toContainText('Clicks')
  await expect(reading.first()).toContainText('Average position')
  await page.getByText('Show as a table').click()
  const numbers = page.getByRole('region', { name: 'Clicks and average position as a table' })
  await expect(numbers.getByRole('columnheader')).toHaveText(['Day', 'Clicks', 'Average position'])
  await figure(/^Clicks/).click()
  await expect(page.getByRole('heading', { name: 'Average position per day' })).toBeVisible()
  await expect(page.getByText('Period before').first()).toBeVisible()
  await figure(/^Clicks/).click()
  await figure(/^Impressions/).click()
  await figure(/^Click rate/).click()
  await dayTableFits(page)

  const queries = page.getByRole('region', { name: 'Queries: Top' }).getByRole('row')
  await expect(queries).toHaveCount(11)

  // Sorting covers every page of the table, and starts it over at the first.
  const table = page.getByRole('region', { name: 'Queries: Top' })
  const next = page.getByRole('button', { name: 'Next page: Queries: Top' })
  const most = await queries.nth(1).innerText()
  await next.click()
  await expect(page.getByText(/^11 to 20 of/).first()).toBeVisible()
  await expect(queries.nth(1)).not.toHaveText(most)
  const clicks = table.getByRole('columnheader', { name: 'Clicks' })
  await clicks.getByRole('button').click()
  await expect(clicks).toHaveAttribute('aria-sort', 'descending')
  await expect(page.getByText(/^1 to 10 of/).first()).toBeVisible()
  expect(await queries.nth(1).innerText()).toBe(most)
  await clicks.getByRole('button').press('Enter')
  await expect(clicks).toHaveAttribute('aria-sort', 'ascending')
  expect(await queries.nth(1).innerText()).not.toBe(most)
  await table.getByRole('button', { name: 'Query' }).click()
  await expect(queries.nth(1)).toContainText('example search 1')
  await expect(queries.nth(2)).toContainText('example search 2')
  await page.getByRole('tab', { name: 'Fewer clicks' }).first().click()
  await expect(page.getByRole('region', { name: 'Queries: Fewer clicks' })).toBeVisible()

  await expect(
    page.getByRole('application', { name: 'Clicks: countries' }).getByText('Kuwait'),
  ).toBeVisible()
  await expect(page.getByText(/264\s*clicks came from AI answers/)).toBeVisible()
  await expect(page.getByText(/2 of 5\s*checked pages are in Google/)).toBeVisible()
  await page.getByText('Crawled - currently not indexed').click()
  await expect(page.getByRole('link', { name: '/old-offer' })).toBeVisible()
  await expect(page.getByText('2 errors')).toBeVisible()
  await accessible(page)

  // The period is in the address. With 60 days saved there is nothing before the last 3 months.
  await page.getByRole('button', { name: /^Period/ }).click()
  await page.getByRole('menuitemradio', { name: 'Last 3 months' }).click()
  await expect(page).toHaveURL(/days=91/)
  await expect(page.getByText(/nothing is compared/)).toBeVisible()

  await page.getByRole('link', { name: 'Sync and access' }).click()
  await expect(page.getByRole('heading', { name: 'Sync this property' })).toBeVisible()
  await expect(page.getByRole('switch', { name: /harborlight/ })).toBeVisible()

  // Without saved days the page opens on the sync, and the other tab says why it is empty.
  await page.goto('/admin/gsc')
  await page.getByRole('link', { name: 'sc-domain:foldworks.example' }).click()
  await page.getByRole('link', { name: 'Search data' }).click()
  await expect(page.getByText('No search numbers yet')).toBeVisible()
})

test('A GA4 property shows its Analytics data, and never a sum of daily users', async ({
  page,
}) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.goto('/admin/ga4')
  await page.getByRole('link', { name: 'Pine Studio' }).click()
  await expect(page.getByText(/compared with/)).toBeVisible()
  const figures = page.getByRole('group', { name: 'What the chart shows' })
  const figure = (name: RegExp) => figures.getByRole('button', { name })
  await expect(figure(/^Active users/)).toContainText('on an average day')
  await expect(page.getByRole('heading', { name: 'Active users per day' })).toBeVisible()

  // Four lines at most, so a fifth figure waits for a free place.
  for (const name of [/^Sessions/, /^Views/, /^Key events/]) await figure(name).click()
  await expect(
    page.getByRole('heading', {
      name: 'Active users, sessions, views and key events per day',
    }),
  ).toBeVisible()
  await expect(figure(/^New users/)).toBeDisabled()
  await figure(/^Key events/).click()
  await expect(figure(/^New users/)).toBeEnabled()

  await expect(page.getByRole('region', { name: 'Channels: Top' })).toContainText('Organic Search')
  await expect(page.getByRole('region', { name: 'Landing pages: Top' })).toContainText('/page-1')
  await page.getByRole('tab', { name: 'More views' }).first().click()
  await expect(page.getByRole('region', { name: 'Channels: More views' })).toBeVisible()
  await expect(
    page.getByRole('application', { name: 'Views: countries' }).getByText('Kuwait'),
  ).toBeVisible()
  await expect(page.getByRole('region', { name: 'Totals from Google' })).toContainText('18,204')
  await expect(page.getByText('New menu page')).toBeVisible()
  await expect(page.getByText('https://pine-studio.example')).toBeVisible()
  await accessible(page)

  // Weeks have the longest heads: "Engaged sessions a day".
  await page.goto(`${new URL(page.url()).pathname}?days=182`)
  for (const name of [/^Sessions/, /^Engaged sessions/, /^Engagement time/])
    await figure(name).click()
  await page.getByText('Show as a table').click()
  await expect(page.getByRole('columnheader', { name: 'Engaged sessions a day' })).toBeVisible()
  await dayTableFits(page)

  await page.getByRole('link', { name: 'Sync and access' }).click()
  await expect(page.getByText('Google tokens today')).toBeVisible()
})

for (const theme of ['light', 'dark'])
  test(`every page passes the accessibility scan, ${theme}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'theme', value: theme, url: baseURL }])
    await page.goto('/admin')
    await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^((?!dark).)*$/)
    await accessible(page) // sign-in
    await signIn(page, owner.email)
    await expect(overview(page)).toBeVisible()
    await accessible(page)
    for (const list of ['connections', 'gsc', 'ga4', 'users', 'audit-log']) {
      await page.goto(`/admin/${list}`)
      await accessible(page)
      // The first entry of each list, which is a page or a drawer.
      await page.locator('tbody a').first().click()
      await page.waitForURL(/\/\d+$|entry=/)
      await expect(page.getByRole('heading').first()).toBeVisible()
      await accessible(page)
    }
    // The two pages with charts.
    for (const [list, name] of [
      ['gsc', 'sc-domain:harborlight.example'],
      ['ga4', 'Pine Studio'],
    ]) {
      await page.goto(`/admin/${list}`)
      await page.getByRole('link', { name }).click()
      await expect(page.getByText(/compared with/)).toBeVisible()
      await accessible(page)
    }
    await page.goto('/admin/users/new')
    await accessible(page)
  })

test('A user sees their own properties, and nothing else', async ({ page, browser }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  const ids = async (slug: string) => {
    const { docs } = await (await page.request.get(`/api/${slug}?limit=0&depth=0`)).json()
    return (name: string): number =>
      docs.find((d: Record<string, string>) => [d.siteUrl, d.displayName, d.email].includes(name))
        .id
  }
  const [gsc, ga4, users] = [
    await ids('gsc-properties'),
    await ids('ga4-properties'),
    await ids('users'),
  ]
  const change = async (data: object) => {
    const res = await page.request.patch(`/api/users/${users(member.email)}`, { data })
    expect(res.status()).toBe(200)
  }
  const harbor = 'sc-domain:harborlight.example'
  // An earlier test gave them another password.
  await change({ password, gscProperties: [gsc(harbor)], ga4Properties: [ga4('Pine Studio')] })
  // What the browser sends for an admin's button, to send again as the user.
  const asked = page.waitForRequest((request) => 'next-action' in request.headers())
  await page.getByRole('button', { name: /Admin$/ }).click()
  await page.getByRole('menuitem', { name: 'Send test email' }).click()
  const adminAction = (await asked).headers()['next-action']

  const theirs = await (await browser.newContext()).newPage()
  await signIn(theirs, member.email)
  await expect(theirs).toHaveURL('/admin/gsc')
  await expectOnlyProperties(theirs)
  const menu = theirs.getByRole('navigation', { name: 'Main' })
  await expect(menu.getByRole('link')).toHaveText(['GSC properties1', 'GA4 properties1', /^Umami/])
  await expect(theirs.getByRole('row')).toHaveCount(2)
  await expect(theirs.getByRole('switch')).toHaveCount(0)
  await expect(theirs.getByRole('button', { name: 'Turn on notifications' })).toHaveCount(0)
  await accessible(theirs)

  // Neither the pages nor the data behind them name a connection, a person or another property.
  for (const path of ['/admin/gsc', '/admin/ga4', `/admin/gsc/${gsc(harbor)}`, '/admin/account']) {
    const source = await (await theirs.request.get(path)).text()
    expect(source, path).toContain(member.name)
    for (const secret of ['gserviceaccount', 'anna@', owner.email, 'foldworks', 'Foldworks']) {
      expect(source, path).not.toContain(secret)
    }
  }

  await theirs.getByRole('link', { name: harbor }).click()
  await expect(theirs.getByRole('heading', { name: 'Clicks per day' })).toBeVisible()
  await expect(theirs.getByText('Sync and access')).toHaveCount(0)
  await expect(theirs.getByRole('button', { name: /sync/i })).toHaveCount(0)
  await accessible(theirs)
  await theirs.goto(`/admin/gsc/${gsc(harbor)}?view=sync`)
  await expect(theirs.getByRole('heading', { name: 'Clicks per day' })).toBeVisible()
  await theirs.goto(`/admin/ga4/${ga4('Pine Studio')}`)
  await expect(theirs.getByRole('heading', { name: 'Active users per day' })).toBeVisible()

  // Another property looks like one that never existed.
  const answers = []
  for (const path of [
    `gsc/${gsc('sc-domain:foldworks.example')}`,
    `ga4/${ga4('Foldworks')}`,
    'gsc/999999',
  ]) {
    const response = await theirs.goto(`/admin/${path}`)
    answers.push([response!.status(), await theirs.locator('body').innerText()])
  }
  expect(answers[0][0]).toBe(404)
  expect(answers[1]).toEqual(answers[0])
  expect(answers[2]).toEqual(answers[0])

  // The whole API is closed to them, Payload's own collections included. Only the renewal works.
  for (const path of [
    'users',
    'users/me',
    `users/${users(member.email)}`,
    'gsc-properties',
    `gsc-properties/${gsc(harbor)}`,
    'google-connections',
    'umami-connections',
    'umami-properties',
    'audit-log',
    'payload-locked-documents',
    'payload-preferences/any',
    'payload-jobs/run',
  ]) {
    expect((await theirs.request.get(`/api/${path}`)).status(), path).toBe(403)
  }
  const myself = `/api/users/${users(member.email)}`
  for (const [path, data] of [
    [myself, { role: 'admin' }],
    [`/api/gsc-properties/${gsc(harbor)}`, { enabled: false }],
  ] as const) {
    expect((await theirs.request.patch(path, { data })).status(), path).toBe(403)
  }
  const locked = { data: { globalSlug: 'x' } }
  const lock = await theirs.request.post('/api/payload-locked-documents', locked)
  expect(lock.status()).toBe(403)
  const renewed = await theirs.request.post('/api/users/refresh-token')
  expect(renewed.status()).toBe(200)
  expect(await renewed.text()).not.toMatch(/"(hash|salt|secret)"|gserviceaccount/)

  const action = await theirs.request.post('/admin/gsc', {
    headers: { 'next-action': adminAction, 'content-type': 'text/plain;charset=UTF-8' },
    data: '[]',
    maxRedirects: 0,
  })
  expect(action.headers()['x-action-redirect']).toContain('/admin/gsc')

  // Taking a property away counts on the next click.
  await theirs.goto('/admin/gsc')
  await expect(theirs.getByRole('link', { name: harbor })).toBeVisible()
  await change({ gscProperties: [] })
  await theirs.getByRole('link', { name: harbor }).click()
  await expect(theirs.getByRole('heading', { name: 'Clicks per day' })).toHaveCount(0)
  await theirs.goto('/admin')
  await expect(theirs).toHaveURL('/admin/ga4') // the only kind they have left

  await theirs.setViewportSize({ width: 390, height: 844 })
  await expect(menu.getByRole('link')).toHaveText(['GSC', 'GA4', 'Umami'])
  for (const path of ['/admin/ga4', `/admin/ga4/${ga4('Pine Studio')}`, '/admin/account']) {
    await theirs.goto(path)
    await expect(theirs.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await theirs.evaluate(() => document.documentElement.scrollWidth), path).toBe(390)
    await accessible(theirs)
  }
  await change({ disabled: true })
  await theirs.goto('/admin/ga4')
  await expect(theirs).toHaveURL('/admin/sign-in')
  await change({ disabled: false })
})

test('A user changes their own password', async ({ page, browser }) => {
  const elsewhere = await (await browser.newContext()).newPage()
  for (const p of [elsewhere, page]) {
    await signIn(p, member.email)
    await expect(p).toHaveURL('/admin/ga4')
  }
  await page.getByRole('button', { name: /User$/ }).click()
  await page.getByRole('menuitem', { name: 'Your account' }).click()
  await expect(page).toHaveURL('/admin/account')
  await accessible(page)
  const change = async (current: string, next: string) => {
    await page.getByLabel('Current password').fill(current)
    await page.getByLabel('New password').fill(next)
    await page.getByRole('button', { name: 'Change password' }).click()
  }
  await change('not this one', 'amber-harbor-31-kite')
  await expect(page.getByText('This is not your current password.')).toBeVisible()
  await change(password, 'amber-harbor-31-kite')
  await expect(page.getByText('Your password is changed')).toBeVisible()

  await page.reload() // still signed in here, and nowhere else
  await expect(page).toHaveURL('/admin/account')
  await elsewhere.goto('/admin/ga4')
  await expect(elsewhere).toHaveURL('/admin/sign-in')
  await signIn(elsewhere, member.email)
  await expect(elsewhere.getByText('Email or password is wrong')).toBeVisible()
  await signIn(elsewhere, member.email, 'amber-harbor-31-kite')
  await expect(elsewhere).toHaveURL('/admin/ga4')

  await change('amber-harbor-31-kite', password)
  await expect(page.getByText('Your password is changed')).toBeVisible()
})

test('Umami: connect two servers, read a dashboard, and share one property', async ({
  page,
  browser,
  baseURL,
}) => {
  test.slow()
  const firstDay = new Date(Date.now() - 200 * 86_400_000).toISOString().slice(0, 10)
  const agency = await startUmami({
    key: 'agency-key',
    firstDay,
    websites: [
      { id: 'shop', name: 'Harbor Shop', domain: 'shop.harborlight.example' },
      { id: 'blog', name: 'Harbor Blog', domain: 'blog.harborlight.example' },
    ],
  })
  const own = await startUmami({
    key: 'own-key',
    firstDay: null,
    websites: [{ id: 'pine', name: 'Pine Notes', domain: 'notes.pine.example' }],
  })
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.getByRole('link', { name: 'Umami' }).click()
  await expect(page.getByRole('heading', { name: 'No Umami properties yet' })).toBeVisible()
  await accessible(page)

  const dialog = page.getByRole('dialog')
  const choose = async () => {
    await page.getByRole('button', { name: 'Connect account' }).click()
    await page.getByRole('menuitem', { name: /^Umami/ }).click()
  }
  const connect = async (name: string, link: string, key: string) => {
    await dialog.getByLabel('Name').fill(name)
    await dialog.getByLabel('Link').fill(link)
    await dialog.getByLabel('API key').fill(key)
    await dialog.getByRole('button', { name: 'Connect' }).click()
  }
  await expect(page.getByRole('button', { name: 'Connect Umami' })).toBeVisible()
  await page.getByRole('link', { name: /^Connect accounts/ }).click()
  await choose()
  await connect('Agency', agency.link, 'wrong')
  await expect(dialog.getByText(/Umami refused the API key/)).toBeVisible()
  await accessible(page)
  await connect('Agency', `${agency.link}/api/`, agency.key)
  await toasted(page, 'Connected. 2 properties found.')
  await choose()
  await connect('Own', own.link, own.key)
  await toasted(page, 'Connected. 1 property found.')

  const servers = page.getByRole('region', { name: 'Umami', exact: true })
  const properties = page.getByRole('region', { name: 'Properties', exact: true })
  await expect(servers.getByRole('row')).toHaveCount(3)
  await accessible(page)
  await expect(page.getByRole('link', { name: 'Connect accounts 6' })).toBeVisible()
  await page.getByRole('link', { name: 'Umami 3' }).click()
  await expect(properties.getByRole('row')).toHaveCount(4)
  await expect(servers).toHaveCount(0)
  await accessible(page)
  await page.goto('/admin/connections')
  expect(await (await page.request.get('/admin/connections')).text()).not.toContain(agency.key)
  const known = await page.request.get('/api/umami-connections')
  expect(await known.text()).not.toMatch(/"secret"|agency-key/)

  // A key that stops working, and a new one for the same server.
  agency.key = 'second-key'
  await servers.getByRole('button', { name: 'Actions for Agency' }).click()
  await page.getByRole('menuitem', { name: 'Look for properties' }).click()
  await expect(page.getByText('Agency needs attention')).toBeVisible()
  // The toast is still fading in, which reads as pale text.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  await accessible(page)
  await page.goto('/admin')
  await expect(page.getByText('Agency needs attention')).toBeVisible()
  await page.goto('/admin/umami')
  await page.getByRole('link', { name: 'Harbor Shop' }).click()
  await expect(page.getByText("The numbers can't be read right now")).toBeVisible()
  await accessible(page)
  await page.goBack()
  await page.getByRole('button', { name: 'Enter new key for Agency' }).click()
  await dialog.getByLabel('API key').fill(agency.key)
  await dialog.getByRole('button', { name: 'Save key' }).click()
  await expect(page.getByText('Agency needs attention')).toBeHidden()

  await page.getByRole('link', { name: 'Harbor Shop' }).click()
  await expect(page.getByRole('heading', { name: 'Harbor Shop' })).toBeVisible()
  await expect(page.getByText('3 online now')).toBeVisible()
  await expect(page.getByText(/compared with/)).toBeVisible()
  await expect(page.getByText('/pricing')).toBeVisible()
  await expect(page.getByText('Kuwait: 56 visitors')).toBeVisible()
  await expect(page.getByText('Organic search: 56 visitors')).toBeVisible()
  // Umami has two figures per day. The others can't go in the chart.
  await expect(
    page.getByRole('group', { name: 'What the chart shows' }).getByRole('button'),
  ).toHaveText([/^Visitors/, /^Views/])
  const shop = page.url()
  for (const theme of ['light', 'dark']) {
    await page.context().addCookies([{ name: 'theme', value: theme, url: baseURL! }])
    for (const path of [shop, `${shop}?days=182`, '/admin/connections', '/admin/umami']) {
      await page.goto(path)
      await accessible(page)
    }
  }
  await page.getByRole('link', { name: 'Pine Notes' }).click()
  await expect(page.getByRole('heading', { name: 'No full day yet' })).toBeVisible()
  await accessible(page)

  // One property for a user, picked on their page.
  await page.goto('/admin/users')
  await page.getByRole('link', { name: member.name }).click()
  await page.getByRole('button', { name: 'Change Umami properties' }).click()
  await dialog.getByText('Harbor Shop').click()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()
  const theirs = await (await browser.newContext({ baseURL })).newPage()
  await signIn(theirs, member.email)
  await theirs.getByRole('link', { name: 'Umami' }).click()
  await expect(theirs.getByRole('row')).toHaveCount(2)
  await expect(theirs.getByRole('switch')).toHaveCount(0)
  await expect(theirs.getByRole('button', { name: 'Connect Umami' })).toHaveCount(0)
  const source = await (await theirs.request.get('/admin/umami')).text()
  for (const secret of ['Agency', agency.link, 'Harbor Blog', 'Pine Notes', owner.email]) {
    expect(source).not.toContain(secret)
  }
  await accessible(theirs)
  await theirs.getByRole('link', { name: 'Harbor Shop' }).click()
  await expect(theirs.getByText('3 online now')).toBeVisible()
  const { docs } = await (await page.request.get('/api/umami-properties?limit=0')).json()
  for (const { id } of docs.filter((d: { name: string }) => d.name !== 'Harbor Shop')) {
    expect((await theirs.goto(`/admin/umami/${id}`))!.status()).toBe(404)
  }
  await theirs.setViewportSize({ width: 390, height: 844 })
  for (const path of [shop, '/admin/umami']) {
    await theirs.goto(path)
    await expect(theirs.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await theirs.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await accessible(theirs)
  }

  // Off is gone for them on the next click.
  await page.goto('/admin/umami')
  await page.getByRole('switch', { name: 'Harbor Shop' }).click()
  await expect(page.getByRole('switch', { name: 'Harbor Shop' })).not.toBeChecked()
  await expect
    .poll(async () => (await theirs.request.get(shop)).status()) // the switch saves by itself
    .toBe(404)

  await page.goto('/admin/connections')
  await servers.getByRole('button', { name: 'Actions for Own' }).click()
  await page.getByRole('menuitem', { name: 'Remove' }).click()
  await dialog.getByRole('button', { name: 'Remove' }).click()
  await expect(servers.getByRole('row')).toHaveCount(2)
  await page.goto('/admin/umami')
  await expect(page.getByText('Pine Notes')).toHaveCount(0)
  await expect(properties.getByRole('row')).toHaveCount(3)
  await page.goto('/admin/audit-log')
  await expect(page.getByText('Umami, Own').first()).toBeVisible()
  await Promise.all([agency.stop(), own.stop()])
})

test('On a phone: every page fits, the bar and the edge swipe work, and no answer says so', async ({
  browser,
  baseURL,
}) => {
  test.slow()
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  // As if it was opened from the Home Screen. Chrome's own emulation doesn't know this one.
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window)
    window.matchMedia = (query) =>
      real(query === '(display-mode: standalone)' ? '(min-width: 0)' : query)
  })
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()

  const fits = async () => {
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect.soft(width, page.url()).toBe(390)
    await accessible(page)
  }
  for (const path of [...adminPages, '/admin/users/new']) {
    await page.goto(path)
    await fits()
    const row = page.locator('tbody a').first()
    if (path === '/admin/audit-log' || !(await row.count())) continue
    await page.goto((await row.getAttribute('href'))!)
    await fits()
  }
  await page.goto('/admin/gsc')
  await page.getByRole('link', { name: 'sc-domain:harborlight.example' }).tap()
  await expect(page.getByRole('heading', { name: 'Clicks per day' })).toBeVisible()
  await fits()

  const bar = page.getByRole('navigation', { name: 'Main' })
  await bar.getByRole('link', { name: 'GSC' }).tap()
  await expect(page).toHaveURL('/admin/gsc')
  const menu = page.getByRole('dialog', { name: 'Menu' })
  await bar.getByRole('button', { name: 'Menu' }).tap()
  await expect(menu.getByText(`${new URL(baseURL!).host}/mcp`)).toBeVisible()
  await accessible(page)

  const swipe = async (from: number, to: number) => {
    const at = (x: number) => ({ touchPoints: [{ x, y: 400 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', ...at(from) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at((from + to) / 2) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', ...at(to) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await swipe(200, 60)
  await expect(menu).toBeHidden()
  await swipe(100, 300) // not from the edge
  await expect(menu).toBeHidden()
  await swipe(5, 200)
  await expect(menu).toBeVisible()
  await menu.getByRole('link', { name: 'Audit log' }).tap()
  await expect(page).toHaveURL('/admin/audit-log')
  await expect(menu).toBeHidden()

  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.goto('/admin/users')
  const silent = page.getByRole('heading', { name: "Almanac isn't answering" })
  await expect(silent).toBeVisible()
  await accessible(page)
  await context.setOffline(false)
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible() // by itself

  // An update: the server in front answers 502 with an empty page while the app restarts.
  let down = false
  const front = createServer((req, res) => {
    if (down) return res.writeHead(502).end()
    const { url: path, method, headers } = req
    const ask = request(new URL(path!, baseURL), { method, headers }, (answer) => {
      res.writeHead(answer.statusCode!, answer.headers)
      answer.pipe(res)
    })
    req.pipe(ask)
  }).listen(0)
  const { port } = front.address() as AddressInfo
  await page.goto(`http://localhost:${port}/admin/gsc`)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload() // now through the service worker
  await page.getByRole('link', { name: 'sc-domain:harborlight.example' }).tap()
  await expect(page.getByRole('heading', { name: 'Clicks per day' })).toBeVisible()
  down = true
  await page.getByRole('banner').getByRole('link', { name: 'GSC properties' }).tap()
  await expect(silent).toBeVisible()
  down = false
  await expect(page.getByRole('heading', { name: 'GSC properties' })).toBeVisible()
  front.closeAllConnections()
  front.close()
  await page.goto('/admin')

  const linked = (rel: string) =>
    page.locator(`link[rel="${rel}"]`).evaluate((link: HTMLLinkElement) => link.href)
  const manifest = await (await page.request.get(await linked('manifest'))).json()
  expect(manifest).toMatchObject({ start_url: '/admin', display: 'standalone' })
  for (const src of [
    ...manifest.icons.map((icon: { src: string }) => icon.src),
    await linked('apple-touch-icon'),
  ]) {
    expect((await page.request.get(src)).headers()['content-type'], src).toBe('image/png')
  }
  await context.close()
})

test('"Keep me signed in" keeps the cookie for 30 days, and only when ticked', async ({
  page,
  context,
}) => {
  const days = async () => {
    const { value, expires } = (await context.cookies()).find((c) => c.name.endsWith('-token'))!
    const { iat, exp } = JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString())
    return { cookie: expires < 0 ? null : Math.round((expires - iat) / 86_400), iat, exp }
  }
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  const kept = await days()
  expect(kept.cookie).toBe(30)
  expect(kept.exp - kept.iat).toBe(30 * 86_400)

  // What the dashboard asks for once a day.
  await page.waitForTimeout(1100) // tokens count in whole seconds
  expect(
    await page.evaluate(() =>
      fetch('/api/users/refresh-token', { method: 'POST' }).then((r) => r.status),
    ),
  ).toBe(200)
  expect((await days()).exp).toBeGreaterThan(kept.exp)
  await page.goto('/admin/users')
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()

  await context.clearCookies()
  await page.goto('/admin/sign-in')
  await page.getByLabel('Keep me signed in').click()
  await page.getByLabel('Email').fill(owner.email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(overview(page)).toBeVisible()
  const session = await days()
  expect(session.cookie).toBeNull()
  expect(session.exp - session.iat).toBe(86_400)
})

test('email: a test, and a forgotten password', async ({ page }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  const sendTest = async () => {
    await page.getByRole('button', { name: /Admin$/ }).click()
    await page.getByRole('menuitem', { name: 'Send test email' }).click()
  }
  await sendTest() // the mail server isn't running yet
  await expect(page.getByText("couldn't reach the mail server at 127.0.0.1")).toBeVisible()

  const mailbox = openMailbox()
  try {
    await sendTest()
    await toasted(page, 'Test email sent, check your inbox')
    expect(mailbox.mails[0]).toContain(`To: ${owner.email}`)
    expect(mailbox.mails[0]).toContain('Subject: Almanac test email')
    expect(mailbox.mails[0]).toContain('Server: 127.0.0.1\nFrom: almanac@example.com')
    expect(mailbox.mails[0]).not.toContain('{{')
    expect((await page.request.get('/email-logo-reversed.png')).status()).toBe(200)

    await page.context().clearCookies()
    await page.goto('/admin/sign-in')
    await page.getByRole('link', { name: 'Forgot password?' }).click()
    await accessible(page)
    await page.getByLabel('Email').fill('nobody@example.com')
    await page.getByRole('button', { name: 'Email me a link' }).click()
    await expect(page.getByText('If nobody@example.com has an account')).toBeVisible()

    await page.goto('/forgot-password')
    await page.getByLabel('Email').fill(owner.email)
    await page.getByRole('button', { name: 'Email me a link' }).click()
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
    await expect.poll(() => mailbox.mails.length).toBe(2) // none to nobody@example.com
    const link = /http:\/\/localhost:\d+(\/reset-password\?token=\w+)/.exec(mailbox.mails[1])![1]

    await page.goto(link)
    await accessible(page)
    await page.getByLabel('New password').fill(password)
    await page.getByRole('button', { name: 'Save password' }).click()
    await expect(overview(page)).toBeVisible()
    await expect.poll(() => mailbox.mails.length).toBe(3)
    expect(mailbox.mails[2]).toContain('Subject: Your Almanac password was changed')

    await page.goto(link)
    await expect(
      page.getByRole('heading', { name: "This link doesn't work any more" }),
    ).toBeVisible()
    await accessible(page)
  } finally {
    mailbox.close()
  }
})

test('ten wrong passwords lock the account', async ({ page }) => {
  for (let i = 0; i < 10; i++) {
    await page.request.post('/api/users/login', { data: { email: owner.email, password: 'nope' } })
  }
  await signIn(page, owner.email)
  await expect(page.getByText('Too many attempts, try again in 15 minutes')).toBeVisible()
})
