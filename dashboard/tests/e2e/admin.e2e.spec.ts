import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'

const password = 'correct horse'
const owner = { name: 'Owner', email: 'owner@example.com' }
const second = { name: 'Second Admin', email: 'second@example.com' }
const member = { name: 'Member', email: 'member@example.com' }

const adminPages = ['', '/connections', '/gsc', '/ga4', '/users', '/audit-log'].map(
  (path) => `/admin${path}`,
)

async function signIn(page: Page, email: string, secret = password) {
  await page.goto('/admin/sign-in')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(secret)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const overview = (page: Page) => page.getByRole('heading', { name: 'Overview' })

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

  for (const user of [
    { ...second, role: 'admin' },
    { ...member, role: 'user' },
  ]) {
    const res = await page.request.post('/api/users', { data: { ...user, password } })
    expect(res.status()).toBe(201)
  }
})

test('signed out, every admin page shows sign-in', async ({ page }) => {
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

test('a user account is refused on every admin page', async ({ page }) => {
  await signIn(page, member.email)
  await expect(page.getByText("This account can't open the dashboard")).toBeVisible()
  await expectRefusedEverywhere(page)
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
  await expectRefusedEverywhere(other)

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
  await expect(page).toHaveURL('/admin/sign-in')

  await context.addCookies(cookies) // a copied cookie is no use after sign-out
  await expectRefusedEverywhere(page)
})

test('Google connections: empty, cancelled, and a file that is not a key', async ({ page }) => {
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.goto('/admin/connections?error=cancelled')
  await expect(page.getByText('The Google page was closed or declined')).toBeVisible()
  await expect(page.getByText('No Google accounts connected')).toBeVisible()

  await page.getByRole('button', { name: 'Add service account' }).click()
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

test('Google connections: every state, the switches and a disconnect', async ({ page }) => {
  const { env } = test.info().config.metadata as { env: Record<string, string> }
  execFileSync('pnpm', ['payload', 'run', 'tests/e2e/seed.ts'], { env: { ...process.env, ...env } })
  await signIn(page, owner.email)
  await expect(overview(page)).toBeVisible()
  await page.getByRole('link', { name: 'Google connections 4' }).click()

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

  await page.getByRole('link', { name: 'Google connections', exact: true }).click()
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
  await saves(page.getByRole('button', { name: 'Turn all GSC properties on' }).click())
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
    // The dashboard refuses user accounts with 403 after a right password, and says 401 to a wrong one.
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

test('ten wrong passwords lock the account', async ({ page }) => {
  for (let i = 0; i < 10; i++) {
    await page.request.post('/api/users/login', { data: { email: owner.email, password: 'nope' } })
  }
  await signIn(page, owner.email)
  await expect(page.getByText('Too many attempts, try again in 15 minutes')).toBeVisible()
})
